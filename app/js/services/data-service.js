import { auth, db, storage } from '../firebase-client.js';
import { preparePhotoBase64, updateProfilePhoto } from './profile-photo-callable.js';
import { publishCommunityReply, removeCommunityPost, socialAction } from './community-write-service.js?v=92';
import { SCHEMA, FIELD_ALIASES } from '../config/schema.js?v=82';
import { pick, uid, timestampToDate } from '../utils.js';
import { DEMO_USERS, DEMO_POSTS, DEMO_COMMENTS } from './demo-data.js';
import { isPublicProfileActivity, projectPublicUser, resolveProfilePhotoForUpdate, validatePublicProfileDraft } from './public-profile-service.js';
import { validateSuccessStoryDraft } from './success-story-service.js';
import { validateJourneyStoryDraft } from './journey-story-service.js';
import { isDevicePalette, normalizeUserSettings, readSettingsCache, writeSettingsCache } from './settings-service.js?v=82';
import { mergeNotificationReadIds, notificationReadStatePayload, mergeActivityNotificationRecords } from './notification-state-service.js';
import { watchFollowingPosts } from './following-feed.mjs';
import {
  collection, doc, setDoc, getDoc, getDocFromServer, getDocs, deleteDoc, updateDoc,
  onSnapshot, query, where, limit, serverTimestamp, documentId, orderBy
} from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-firestore.js';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-storage.js';

const C = SCHEMA.collections;
const S = SCHEMA.subcollections;
const ALLOWED_ROLES = new Set(['student', 'HS_STUDENT', 'UNI_STUDENT', 'MENTOR', 'ADMIN']);
const userProfileCache = new Map();
const SEARCH_USER_SCAN_LIMIT = 250;
const SEARCH_POST_SCAN_LIMIT = 300;

function likedCacheKey(userId) {
  return `tefsen_liked_${String(userId || 'guest')}`;
}

function readLikedCache(userId) {
  try {
    return new Set(JSON.parse(localStorage.getItem(likedCacheKey(userId)) || '[]'));
  } catch {
    return new Set();
  }
}

function writeLikedCache(userId, values) {
  try {
    localStorage.setItem(likedCacheKey(userId), JSON.stringify([...values].slice(-500)));
  } catch {
    // localStorage may be unavailable in private contexts.
  }
}

function updateLikedCache(userId, postId, active) {
  const liked = readLikedCache(userId);
  active ? liked.add(String(postId)) : liked.delete(String(postId));
  writeLikedCache(userId, liked);
}

function savedCacheKey(userId) {
  return `tefsen_saved_posts_${String(userId || 'guest')}`;
}

function readSavedCache(userId) {
  try {
    const parsed = JSON.parse(localStorage.getItem(savedCacheKey(userId)) || '{}');
    if (Array.isArray(parsed)) {
      return new Map(parsed.map(id => [String(id), 0]));
    }
    return new Map(Object.entries(parsed || {}).map(([id,millis]) => [
      String(id),
      Math.max(0, Number(millis || 0))
    ]));
  } catch {
    return new Map();
  }
}

function writeSavedCache(userId, values) {
  try {
    const entries = [...values.entries()]
      .filter(([id]) => Boolean(id))
      .slice(-500);
    localStorage.setItem(savedCacheKey(userId), JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // localStorage may be unavailable in private contexts.
  }
}

function updateSavedCache(userId, postId, active, savedAtMillis = Date.now()) {
  const saved = readSavedCache(userId);
  active ? saved.set(String(postId), Math.max(0, Number(savedAtMillis || Date.now()))) : saved.delete(String(postId));
  writeSavedCache(userId, saved);
}

function savedReferenceCollection(userId) {
  return collection(db, C.users, String(userId), S.savedPosts || 'savedPosts');
}

function userSettingsDocument(userId) {
  return doc(db, C.users, String(userId), 'settings', 'preferences');
}

function publicProfileDocument(userId) {
  return doc(db, C.publicProfiles, String(userId));
}

function settingsPermissionDenied(error) {
  const code = String(error?.code || '').trim().toLowerCase();
  return code === 'permission-denied' || code === 'firestore/permission-denied';
}

export async function getUserSettings(mode, userId) {
  const cached = readSettingsCache(userId);
  if (!userId) return cached;
  if (mode === 'demo') return cached;

  try {
    const snap = await getDoc(userSettingsDocument(userId));
    if (!snap.exists()) return cached;

    const raw = snap.data() || {};
    const remote = normalizeUserSettings(raw);
    const remoteSchema = Number(raw.schemaVersion || 0);

    // Settings schema v1 only supported dark mode. Preserve a local v2
    // appearance choice while production rules/documents are being migrated.
    const settings = remoteSchema < 2 || isDevicePalette(cached.theme)
      ? normalizeUserSettings({ ...remote, theme:cached.theme })
      : remote;

    writeSettingsCache(userId, settings);
    return settings;
  } catch {
    return cached;
  }
}

export async function saveUserSettings(mode, userId, draft = {}) {
  if (!userId) throw new Error('Sign in to save settings.');
  const settings = normalizeUserSettings(draft);

  if (mode === 'demo') {
    writeSettingsCache(userId, settings);
    return settings;
  }

  const ref = userSettingsDocument(userId);
  const payload = {
    ...settings,
    uid:String(userId),
    userId:String(userId),
    documentType:'preferences',
    updatedAt:serverTimestamp()
  };

  try {
    if (isDevicePalette(settings.theme)) {
      const remoteTheme = (await getDoc(ref)).data()?.theme;
      payload.theme = ['system', 'light', 'dark'].includes(remoteTheme) ? remoteTheme : 'system';
    }
    await setDoc(ref, payload);
    writeSettingsCache(userId, settings);
    return settings;
  } catch (error) {
    if (!settingsPermissionDenied(error)) throw error;

    // Keep appearance usable on this browser if production Firestore still has
    // the legacy schema-v1 dark-only rule. This does not weaken access control:
    // only the signed-in user's local cache is written here.
    writeSettingsCache(userId, settings);

    // Best-effort backward-compatible write keeps the other existing private
    // preferences synced until the production rules accept schema v2.
    try {
      await setDoc(ref, {
        ...payload,
        schemaVersion:1,
        theme:'dark'
      });
    } catch {
      // Local settings remain available even if the legacy write is also denied.
    }

    return { ...settings, __localOnly:true };
  }
}

async function getSavedPostReferences(mode, userId) {
  const cached = readSavedCache(userId);
  if (!userId) return [];

  if (mode === 'demo') {
    return [...cached.entries()].map(([postId, savedAtMillis]) => ({ postId, savedAtMillis }));
  }

  try {
    const snap = await getDocs(query(savedReferenceCollection(userId), limit(500)));
    const refs = snap.docs.map(row => {
      const raw = row.data() || {};
      const savedAtMillis = Number(raw.savedAtMillis || timestampToDate(raw.savedAt)?.getTime() || timestampToDate(raw.createdAt)?.getTime() || 0);
      return {
        postId:String(raw.postId || row.id),
        savedAtMillis:Math.max(0,savedAtMillis),
        folderId: typeof raw.folderId === 'string' ? raw.folderId : null,
        note: typeof raw.note === 'string' ? raw.note : ''
      };
    }).filter(row => row.postId);

    const next = new Map(refs.map(row => [row.postId,row.savedAtMillis]));
    writeSavedCache(userId,next);
    return refs;
  } catch {
    return [...cached.entries()].map(([postId, savedAtMillis]) => ({ postId, savedAtMillis }));
  }
}

function toBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    return ['true', '1', 'yes', 'verified'].includes(value.trim().toLowerCase());
  }
  return false;
}

function normalizeRoleValue(role) {
  const raw = String(role || '').trim();
  if (ALLOWED_ROLES.has(raw)) return raw;
  if (raw.toLowerCase() === 'admin') return 'ADMIN';
  if (raw.toLowerCase() === 'hs_student') return 'HS_STUDENT';
  if (raw.toLowerCase() === 'uni_student') return 'UNI_STUDENT';
  if (raw.toLowerCase() === 'mentor') return 'MENTOR';
  return 'student';
}

function resolveSubscription(raw = {}) {
  const nested = raw.subscription && typeof raw.subscription === 'object'
    ? raw.subscription
    : (raw.premiumSubscription && typeof raw.premiumSubscription === 'object' ? raw.premiumSubscription : {});
  const direct = toBoolean(pick(raw, FIELD_ALIASES.subscriptionActive, false))
    || toBoolean(nested.active)
    || toBoolean(nested.isActive)
    || toBoolean(nested.subscribed);
  const status = String(pick(raw, FIELD_ALIASES.subscriptionStatus, '') || nested.status || '').trim().toLowerCase();
  const plan = String(pick(raw, FIELD_ALIASES.subscriptionPlan, '') || nested.plan || nested.tier || nested.productId || '').trim();
  const expiresAt = pick(raw, FIELD_ALIASES.subscriptionExpiresAt, null)
    || nested.expiresAt
    || nested.expiryDate
    || nested.endAt
    || null;
  const expiresDate = timestampToDate(expiresAt);
  const statusActive = ['active', 'trialing', 'trial', 'subscribed', 'premium', 'paid'].includes(status);
  const notExpired = expiresDate ? expiresDate.getTime() > Date.now() : false;
  return {
    active: Boolean((direct || statusActive || notExpired) && (!expiresAt || notExpired)),
    status: status || (direct ? 'active' : ''),
    plan: plan || ((direct || statusActive || notExpired) && (!expiresAt || notExpired) ? 'Tefsen Plus' : 'Free'),
    expiresAt
  };
}

export function getWebPostingPolicy(profile = {}, { admin = false } = {}) {
  if (admin === true) {
    return {
      subscribed: true,
      admin: true,
      name: 'Admin Full Access',
      maxImagesPerPost: 2,
      maxTotalImageBytes: 6 * 1024 * 1024,
      dailyImagePosts: Infinity,
      dailyTextPosts: Infinity,
      maxChars: 1000
    };
  }

  const subscribed = Boolean(profile?.subscriptionActive);
  if (subscribed) {
    return {
      subscribed: true,
      admin: false,
      name: 'Tefsen Plus',
      maxImagesPerPost: 2,
      maxTotalImageBytes: 6 * 1024 * 1024,
      dailyImagePosts: 6,
      dailyTextPosts: 40,
      maxChars: 1000
    };
  }

  return {
    subscribed: false,
    admin: false,
    name: 'Free',
    maxImagesPerPost: 1,
    maxTotalImageBytes: 2 * 1024 * 1024,
    dailyImagePosts: 2,
    dailyTextPosts: 20,
    maxChars: 300
  };
}

function utcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function isWebPostForToday(post, dayKey) {
  const created = timestampToDate(post.createdAt);
  if (!created || utcDayKey(created) !== dayKey) return false;
  return post.webPost === true || String(post.sourcePlatform || '').toLowerCase() === 'web';
}

export function normalizeUser(raw = {}, id = '') {
  const subscription = resolveSubscription(raw);
  return {
    ...raw,
    id: id || raw.id || raw.uid || '',
    uid: raw.uid || id || raw.id || '',
    fullName: pick(raw, FIELD_ALIASES.userName, 'Tefsen User'),
    photoUrl: raw.profilePhotoRemoved === true ? '' : pick(raw, FIELD_ALIASES.userPhoto, ''),
    role: normalizeRoleValue(pick(raw, FIELD_ALIASES.userRole, 'student')),
    verified: toBoolean(pick(raw, FIELD_ALIASES.userVerified, false)),
    subscriptionActive: subscription.active,
    subscriptionStatus: subscription.status,
    subscriptionPlan: subscription.plan,
    subscriptionExpiresAt: subscription.expiresAt,
    username: raw.username || raw.handle || '',
    bio: raw.bio || raw.about || ''
  };
}

function cleanPublicText(value, max = 180) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, max);
}

function isSaveablePublicPost(mode, post) {
  if (!post) return false;
  if (mode === 'demo') return isPublicProfileActivity(post);
  return String(post.status || '').toLowerCase() === 'published'
    && String(post.visibility || '').toLowerCase() === 'public';
}

function normalizePublicPostMetadata(raw = {}) {
  const allowedTypes = new Set(['discussion', 'success_story', 'journey_story']);
  const postType = allowedTypes.has(raw.postType) ? raw.postType : 'discussion';
  const successRaw = raw.successData && typeof raw.successData === 'object' ? raw.successData : {};
  const successData = postType === 'success_story' ? {
    university: cleanPublicText(successRaw.university, 180),
    opportunityName: cleanPublicText(successRaw.opportunityName, 180),
    country: cleanPublicText(successRaw.country, 120),
    subject: cleanPublicText(successRaw.subject, 120),
    studyLevel: cleanPublicText(successRaw.studyLevel, 100),
    intake: cleanPublicText(successRaw.intake, 80),
    fundingType: cleanPublicText(successRaw.fundingType, 100)
  } : {};

  const milestoneSource = Array.isArray(raw.publicMilestones) ? raw.publicMilestones : [];
  const publicMilestones = postType === 'journey_story'
    ? milestoneSource.slice(0, 8).map(item => ({
        stage: cleanPublicText(item?.stage, 80),
        month: cleanPublicText(item?.month, 20),
        note: cleanPublicText(item?.note, 300)
      })).filter(item => item.stage || item.note)
    : [];

  const communityUniversity = cleanPublicText(
    raw.communityUniversity || successData.university,
    180
  );
  const communityIntake = cleanPublicText(
    raw.communityIntake || successData.intake,
    80
  );
  const communitySubject = cleanPublicText(
    raw.communitySubject || successData.subject || raw.subject,
    120
  );

  return { postType, successData, publicMilestones, communityUniversity, communityIntake, communitySubject };
}

export function normalizePost(raw = {}, id = '') {
  const likesValue = pick(raw, FIELD_ALIASES.likeCount, 0);
  const commentsValue = pick(raw, FIELD_ALIASES.commentCount, 0);
  const primaryImage = pick(raw, FIELD_ALIASES.postImage, '');
  const rawImages = pick(raw, FIELD_ALIASES.postImages, []);
  const imageUrls = Array.isArray(rawImages) ? rawImages.filter(Boolean).slice(0, 2) : [];
  if (!imageUrls.length && primaryImage) imageUrls.push(primaryImage);
  const publicMetadata = normalizePublicPostMetadata(raw);

  return {
    ...raw,
    id: id || raw.id || '',
    title: pick(raw, FIELD_ALIASES.postTitle, ''),
    content: pick(raw, FIELD_ALIASES.postBody, ''),
    imageUrl: primaryImage || imageUrls[0] || '',
    imageUrls,
    authorId: pick(raw, FIELD_ALIASES.postAuthorId, ''),
    authorName: pick(raw, FIELD_ALIASES.postAuthorName, 'Tefsen User'),
    authorPhotoUrl: pick(raw, FIELD_ALIASES.postAuthorPhoto, ''),
    createdAt: pick(raw, FIELD_ALIASES.createdAt, null),
    likeCount: Array.isArray(likesValue) ? likesValue.length : Number(likesValue || 0),
    commentCount: Array.isArray(commentsValue) ? commentsValue.length : Number(commentsValue || 0),
    saveCount: Number(pick(raw, FIELD_ALIASES.saveCount, 0) || 0),
    subject: raw.subject || raw.category || raw.topic || 'General',
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    ...publicMetadata,
    role: normalizeRoleValue(raw.authorRole || raw.role || raw.userRole || 'student'),
    verified: toBoolean(raw.authorVerified)
      || toBoolean(raw.verified)
      || toBoolean(raw.isVerified)
      || toBoolean(raw.hasVerifiedBadge)
  };
}

function applyPostAuthor(post, user) {
  if (!user) return post;
  return {
    ...post,
    authorName: user.fullName || post.authorName,
    authorUsername: user.username || post.authorUsername,
    authorPhotoUrl: user.profilePhotoRemoved ? '' : user.photoUrl || post.authorPhotoUrl,
    role: user.role || post.role,
    verified: Boolean(user.verified || post.verified)
  };
}

export async function enrichPostAuthor(mode, post) {
  const authorId = post?.firebaseUid || post?.authorId;
  if (!authorId) return post;
  try {
    return applyPostAuthor(post, await getUserById(mode, authorId));
  } catch {
    return post;
  }
}

async function enrichPostAuthors(mode, posts = []) {
  return Promise.all(posts.map(post => enrichPostAuthor(mode, post)));
}

async function enrichAuthorRecord(mode, item = {}) {
  const authorId = String(item.firebaseUid || item.authorId || item.userId || item.uid || '');
  if (!authorId) return item;
  try {
    const user = await getUserById(mode, authorId);
    if (!user) return item;
    return {
      ...item,
      authorId,
      authorName: user.fullName || item.authorName || item.userName,
      authorPhotoUrl: user.profilePhotoRemoved ? '' : user.photoUrl || item.authorPhotoUrl || item.profileImageUrl,
      authorRole: user.role || item.authorRole || item.role,
      role: user.role || item.role || item.authorRole,
      authorVerified: Boolean(user.verified || item.authorVerified || item.verified),
      verified: Boolean(user.verified || item.verified || item.authorVerified)
    };
  } catch {
    return item;
  }
}

let demoPosts = [...DEMO_POSTS];
let demoComments = structuredClone(DEMO_COMMENTS);

export async function getUserById(mode, userId, { fresh = false } = {}) {
  if (!userId) return null;
  const reader = auth?.currentUser;
  const key = `${mode}:${reader?.uid || ''}:${userId}`;
  const cached = userProfileCache.get(key);
  if (cached && !fresh && cached.expiresAt > Date.now()) return cached.request;

  if (mode === 'demo') {
    const user = DEMO_USERS.find(row => row.uid === userId || row.id === userId);
    const normalized = user ? projectPublicUser(normalizeUser(user, userId), userId) : null;
    return normalized;
  }

  if (!reader) return null;
  const request = (async () => {
    const read = fresh ? getDocFromServer : getDoc;
    const snap = await read(publicProfileDocument(userId));
    if (auth.currentUser !== reader || !snap.exists()) return null;
    const raw = snap.data();
    return {
      ...projectPublicUser(raw, snap.id),
      profilePhotoRemoved: raw.profilePhotoRemoved === true,
      isPrivate: raw.isPrivate === true,
      accountCreatedAtMillis: Number.isSafeInteger(raw.accountCreatedAtMillis) ? raw.accountCreatedAtMillis : null
    };
  })();
  const entry = { request, expiresAt: Date.now() + 30000, profile:null };
  userProfileCache.set(key, entry);
  request.then(profile => { entry.profile = profile; }, () => {
    if (userProfileCache.get(key)?.request === request) userProfileCache.delete(key);
  });
  return request;
}

export async function getProfileFollowStatus(actorUid, targetUid) {
  const actor = auth?.currentUser;
  if (actor?.uid !== actorUid || actorUid === targetUid) return null;
  const [following, request] = await Promise.all([
    getDocFromServer(doc(db, C.users, actorUid, S.following, targetUid)),
    getDocFromServer(doc(db, C.users, targetUid, 'follow_requests', actorUid))
  ]);
  if (auth.currentUser !== actor) return null;
  if (following.exists()) return 'following';
  return request.exists() ? 'requested' : 'none';
}

export async function getProfile(mode, user) {
  if (!user) return null;
  if (mode === 'demo') {
    return normalizeUser(DEMO_USERS.find(row => row.uid === user.uid) || user, user.uid);
  }

  const snap = await getDoc(doc(db, C.users, user.uid));
  const fallback = {
    uid: user.uid,
    fullName: user.displayName || 'Tefsen User',
    email: user.email || '',
    profileImageUrl: user.photoURL || '',
    role: 'student'
  };
  const raw = snap.exists() ? snap.data() : {};
  return normalizeUser({ ...fallback, ...raw, ...ownerPhotoFields(raw, user.photoURL) }, user.uid);
}

function ownerPhotoFields(raw, authPhoto) {
  const profilePhotoRemoved = raw.profilePhotoRemoved === true;
  const photoUrl = profilePhotoRemoved ? '' : pick(raw, FIELD_ALIASES.userPhoto, '') || resolveProfilePhotoForUpdate(raw, authPhoto);
  return { photoUrl, profileImageUrl: photoUrl, profilePhotoRemoved };
}

export function watchOwnProfilePhoto(mode, user, onChange) {
  if (mode === 'demo') return () => {};
  return onSnapshot(doc(db, C.users, user.uid), { includeMetadataChanges: true }, snapshot => {
    if (!snapshot.exists() || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    onChange(ownerPhotoFields(snapshot.data(), user.photoURL));
  }, () => {});
}

export function watchTopicPreferences(userId, onChange, onError) {
  return onSnapshot(doc(db, C.users, userId, 'communityPreferences', 'topics'), { includeMetadataChanges:true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const data = snapshot.data() || {};
    onChange({
      muted: Array.isArray(data.mutedTopics) ? data.mutedTopics : [],
      weeklyRoundup: Number.isSafeInteger(data.nextRoundupAtMillis)
    });
  }, onError);
}

export function subscribePosts(mode, callback, errorCallback = console.error) {
  if (mode === 'demo') {
    const rows = demoPosts
      .map(post => normalizePost(post, post.id))
      .filter(post => post.status !== 'hidden')
      .sort((a, b) => (timestampToDate(b.createdAt)?.getTime() || 0) - (timestampToDate(a.createdAt)?.getTime() || 0));
    void enrichPostAuthors(mode, rows).then(callback).catch(() => callback(rows));
    return () => {};
  }

  const q = query(
    collection(db, C.posts),
    where('status', '==', 'published'),
    where('visibility', '==', 'public'),
    limit(50)
  );

  let revision = 0;
  let authorFrame = 0;
  const stop = onSnapshot(q, snap => {
    const version = ++revision;
    cancelAnimationFrame(authorFrame);
    authorFrame = 0;
    const now = Date.now();
    const readerId = auth?.currentUser?.uid || '';
    const rows = snap.docs
      .map(row => {
        const post = { ...normalizePost(row.data(), row.id), authorPhotoUrl:'' };
        const author = userProfileCache.get(`${mode}:${readerId}:${post.firebaseUid || post.authorId}`);
        return author?.expiresAt > now ? applyPostAuthor(post, author.profile) : post;
      })
      .sort((a, b) => (timestampToDate(b.createdAt)?.getTime() || b.createdAtMillis || 0) -
        (timestampToDate(a.createdAt)?.getTime() || a.createdAtMillis || 0));
    const display = [...rows];
    callback(rows);
    rows.forEach((post, index) => {
      void enrichPostAuthor(mode, post).then(next => {
        if (version !== revision || (next.authorName === post.authorName && next.authorUsername === post.authorUsername &&
          next.authorPhotoUrl === post.authorPhotoUrl && next.role === post.role && next.verified === post.verified)) return;
        display[index] = next;
        if (!authorFrame) authorFrame = requestAnimationFrame(() => {
          authorFrame = 0;
          if (version === revision) callback([...display]);
        });
      });
    });
  }, error => {
    revision++;
    cancelAnimationFrame(authorFrame);
    authorFrame = 0;
    errorCallback(error);
  });
  return () => {
    revision++;
    cancelAnimationFrame(authorFrame);
    stop();
  };
}

function subscribeFollowedAuthors(mode, userId, onChange, onError) {
  if (mode === 'demo') {
    onChange(new Set(['demo-kasuni', 'demo-amaya']));
    return () => {};
  }

  const following = collection(db, C.users, userId, S.following);
  return onSnapshot(following, { includeMetadataChanges: true }, snapshot => {
    if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) {
      onChange(new Set(snapshot.docs.map(row => row.id)));
    }
  }, onError);
}

function subscribeFollowerOnlyPosts(mode, authorId, onChange, onError) {
  if (mode === 'demo') {
    onChange([]);
    return () => {};
  }

  const posts = query(collection(db, C.posts), where('firebaseUid', '==', authorId),
    where('status', '==', 'published'), where('visibility', '==', 'followers'));
  let revision = 0;
  return onSnapshot(posts, { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const version = ++revision;
    const rows = snapshot.docs.map(row => normalizePost(row.data(), row.id))
      .filter(post => !post.hidden && (!post.visibilityStatus || post.visibilityStatus === 'VISIBLE'));
    onChange(rows);
    void enrichPostAuthors(mode, rows).then(enriched => {
      if (version === revision && enriched.some((post, index) => post.authorPhotoUrl !== rows[index].authorPhotoUrl)) {
        onChange(enriched);
      }
    });
  }, error => { revision++; onError(error); });
}

export function subscribeFollowingFeed(mode, userId, onChange, onError) {
  return watchFollowingPosts(
    (next, fail) => subscribeFollowedAuthors(mode, userId, next, fail),
    (author, next, fail) => subscribeFollowerOnlyPosts(mode, author, next, fail),
    onChange, onError
  );
}

export async function getDailyPostUsage(mode, userId) {
  const dayKey = utcDayKey();
  if (!userId) return { dayKey, textPosts: 0, imagePosts: 0, totalPosts: 0 };

  if (mode === 'demo') {
    const rows = demoPosts
      .map(post => normalizePost(post, post.id))
      .filter(post => String(post.authorId) === String(userId) && isWebPostForToday(post, dayKey));
    const imagePosts = rows.filter(post => (post.imageUrls?.length || 0) > 0 || Boolean(post.imageUrl)).length;
    return { dayKey, imagePosts, textPosts: rows.length - imagePosts, totalPosts: rows.length };
  }

  const q = query(
    collection(db, C.posts),
    where('authorId', '==', userId),
    where('status', '==', 'published'),
    where('visibility', '==', 'public'),
    limit(100)
  );
  const snap = await getDocs(q);
  const rows = snap.docs
    .map(row => normalizePost(row.data(), row.id))
    .filter(post => isWebPostForToday(post, dayKey));
  const imagePosts = rows.filter(post => (post.imageUrls?.length || 0) > 0 || Boolean(post.imageUrl)).length;
  return { dayKey, imagePosts, textPosts: rows.length - imagePosts, totalPosts: rows.length };
}

export async function createPost(mode, user, profile, payload, { admin = false } = {}) {
  const policy = getWebPostingPolicy(profile, { admin });

  if (String(payload?.postType || '') === 'success_story') {
    const draft = validateSuccessStoryDraft({
      title:payload.title,
      content:payload.content,
      ...(payload.successData || {})
    });
    if (!draft.valid) {
      throw new Error(draft.errors[0]?.message || 'Check the success story before publishing.');
    }
    payload = {
      ...payload,
      title:draft.value.title,
      content:draft.value.content,
      subject:draft.value.subject || 'Student Success',
      successData:{
        university:draft.value.university,
        opportunityName:draft.value.opportunityName,
        country:draft.value.country,
        subject:draft.value.subject,
        studyLevel:draft.value.studyLevel,
        intake:draft.value.intake,
        fundingType:draft.value.fundingType
      },
      communityUniversity:draft.value.university,
      communityIntake:draft.value.intake,
      communitySubject:draft.value.subject
    };
  }

  if (String(payload?.postType || '') === 'journey_story') {
    const draft = validateJourneyStoryDraft({
      title:payload.title,
      content:payload.content,
      subject:payload.communitySubject || payload.subject,
      university:payload.communityUniversity,
      intake:payload.communityIntake,
      publicMilestones:payload.publicMilestones
    });
    if (!draft.valid) {
      throw new Error(draft.errors[0]?.message || 'Check the Journey story before publishing.');
    }
    payload = {
      ...payload,
      title:draft.value.title,
      content:draft.value.content,
      subject:draft.value.subject || 'Student Journey',
      publicMilestones:draft.value.publicMilestones,
      communitySubject:draft.value.subject,
      communityUniversity:draft.value.university,
      communityIntake:draft.value.intake
    };
  }

  const publicMetadata = normalizePublicPostMetadata(payload);
  if ([...String(payload.content||'').trim()].length > policy.maxChars)
    throw new Error('Post exceeds the '+policy.maxChars+'-character limit for this account.');
  const imageFiles = (Array.isArray(payload.imageFiles) ? payload.imageFiles : [payload.imageFile])
    .filter(file => file && file.size);
  if (imageFiles.length) throw new Error('Tefsen public posts are text-only. Profile photos are managed separately.');
  const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
  const totalImageBytes = imageFiles.reduce((sum, file) => sum + Number(file.size || 0), 0);

  if (imageFiles.length > policy.maxImagesPerPost) {
    throw new Error(`${policy.name} can add up to ${policy.maxImagesPerPost} image${policy.maxImagesPerPost === 1 ? '' : 's'} per post.`);
  }
  for (const file of imageFiles) {
    if (!allowedTypes.has(file.type)) throw new Error('Only PNG, JPG and WebP images are allowed.');
    if (file.size >= 10 * 1024 * 1024) throw new Error('Each image must be smaller than 10 MB.');
  }
  if (totalImageBytes > policy.maxTotalImageBytes) {
    throw new Error(`${policy.name} image uploads are limited to ${Math.round(policy.maxTotalImageBytes / 1024 / 1024)} MB total per post.`);
  }

  const usage = await getDailyPostUsage(mode, user.uid);
  const isImagePost = imageFiles.length > 0;
  if (isImagePost && usage.imagePosts >= policy.dailyImagePosts) {
    throw new Error(`Daily image-post limit reached (${policy.dailyImagePosts}). Try again tomorrow.`);
  }
  if (!isImagePost && Number.isFinite(policy.dailyTextPosts) && usage.textPosts >= policy.dailyTextPosts) {
    throw new Error(`Daily text-post limit reached (${policy.dailyTextPosts}). Try again tomorrow.`);
  }

  if (mode === 'demo') {
    const imageUrls = imageFiles.map(file => URL.createObjectURL(file));
    const local = normalizePost({
      id: `local-${uid('post')}`,
      authorId: user.uid,
      userId: user.uid,
      authorName: profile?.fullName || user.displayName || 'Tefsen User',
      authorPhotoUrl: profile?.photoUrl || user.photoURL || '',
      authorRole: profile?.role || 'student',
        title: payload.title,
      content: payload.content,
      subject: payload.subject || 'General',
      tags: payload.tags || [],
      ...publicMetadata,
      imageUrl: imageUrls[0] || '',
      imageUrls,
      status: 'published',
      visibility: 'public',
      sourcePlatform: 'web',
      webPost: true,
      createdAt: new Date().toISOString(),
      likeCount: 0,
      commentCount: 0
    });
    demoPosts.unshift(local);
    return local;
  }

  const postRef = doc(collection(db, C.posts));
  const imageUrls = [];
  for (const [index,file] of imageFiles.entries()) {
    const slot=String(index+1);
    const objectRef = ref(
      storage,
      `post_images/${user.uid}/${postRef.id}/${slot}`
    );
    const upload = await uploadBytes(objectRef, file, {
      contentType:file.type,
      customMetadata:{
        ownerUid:String(user.uid),
        postId:String(postRef.id),
        slot
      }
    });
    imageUrls.push(await getDownloadURL(upload.ref));
  }

  const base = {
    title: payload.title,
    questionTitle: payload.title,
    content: payload.content,
    description: payload.content,
    subject: payload.subject || 'General',
    tags: payload.tags || [],
    ...publicMetadata,
    imageUrl: imageUrls[0] || '',
    imageUrls,
    imageCount: imageUrls.length,
    totalImageBytes,
    authorId: user.uid,
    firebaseUid: user.uid,
    userId: user.uid,
    authorName: profile?.fullName || user.displayName || 'Tefsen User',
    authorPhotoUrl: profile?.photoUrl || user.photoURL || '',
    type: 'question',
    status: 'published',
    visibility: 'public',
    sourcePlatform: 'web',
    webPost: true,
    likeCount: 0,
    commentCount: 0,
    answerCount: 0,
    saveCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await setDoc(postRef, base);
  return normalizePost(base, postRef.id);
}

export async function getPost(mode, postId, { requireServer = false, withAuthor = true } = {}) {
  if (mode === 'demo') {
    const post = demoPosts.find(row => String(row.id) === String(postId));
    if (!post) return null;
    const row = normalizePost(post, postId);
    return withAuthor ? enrichPostAuthor(mode, row) : row;
  }
  const reference = doc(db, C.posts, postId);
  const snap = await (requireServer ? getDocFromServer(reference) : getDoc(reference));
  if (!snap.exists()) return null;
  const row = normalizePost(snap.data(), snap.id);
  return withAuthor ? enrichPostAuthor(mode, row) : { ...row, authorPhotoUrl:'' };
}

export function watchPostAvailability(postId, onUnavailable, visibility = null) {
  return onSnapshot(doc(db, C.posts, postId), { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const post = snapshot.data();
    if (post?.status !== 'published' || post.hidden || !['public', 'followers'].includes(post.visibility) ||
      (visibility !== null && post.visibility !== visibility)) {
      onUnavailable();
    }
  }, onUnavailable);
}

async function getPublicPostById(mode, postId) {
  const canonicalPostId=String(postId || '');
  if(!canonicalPostId) return null;

  if(mode === 'demo'){
    const post=demoPosts.find(row=>String(row.id)===canonicalPostId);
    if(!post) return null;
    const normalized=normalizePost(post,canonicalPostId);
    return isSaveablePublicPost(mode,normalized)
      ? enrichPostAuthor(mode,normalized)
      : null;
  }

  const snap=await getDocs(query(
    collection(db,C.posts),
    where(documentId(),'==',canonicalPostId),
    where('status','==','published'),
    where('visibility','==','public'),
    limit(1)
  ));
  if(snap.empty) return null;
  const row=snap.docs[0];
  return enrichPostAuthor(mode,normalizePost(row.data(),row.id));
}

export async function deletePost(mode, userId, postId, { admin = false } = {}) {
  if (!userId || !postId) throw new Error('Missing user or post ID.');
  if (mode === 'demo') {
    demoPosts = demoPosts.filter(post => String(post.id) !== String(postId));
    delete demoComments[postId];
    return true;
  }
  await removeCommunityPost(String(postId), admin);
  if (!admin) {
    // Existing Web posts can still have deterministic owner image slots.
    await Promise.allSettled(['1','2'].map(async slot => {
      try {
        await deleteObject(ref(storage,`post_images/${userId}/${postId}/${slot}`));
      } catch (error) {
        if (error?.code !== 'storage/object-not-found') throw error;
      }
    }));
  }
  return true;
}

export async function getReactionIds(mode, userId) {
  if (!userId) return { saved: new Set(), liked: new Set() };
  const refs = await getSavedPostReferences(mode,userId);
  return {
    saved:new Set(refs.map(row=>row.postId)),
    liked:readLikedCache(userId)
  };
}

export async function getSavedCommunityPosts(mode, userId, knownPosts = []) {
  if (!userId) return { posts:[], savedIds:[], referenceCount:0, staleCount:0 };

  const refs = await getSavedPostReferences(mode,userId);
  const known = new Map(
    (Array.isArray(knownPosts)?knownPosts:[])
      .filter(post=>post?.id)
      .map(post=>[String(post.id),post])
  );

  const rows = await Promise.all(refs.slice(0,100).map(async refRow => {
    const postId=String(refRow.postId||'');
    if(!postId) return null;

    let post=known.get(postId)||null;
    if(!post || (mode !== 'demo' && post.visibility === 'followers')){
      post=await getPost(mode,postId,{requireServer:true}).catch(()=>null);
    }
    if(!post || post.hidden || post.status !== 'published' ||
       !['public','followers'].includes(post.visibility)) return null;

    return {
      ...post,
      _savedAtMillis:Math.max(0,Number(refRow.savedAtMillis||0)),
      _folderId: refRow.folderId || null,
      _bookmarkNote: refRow.note || ''
    };
  }));

  const posts=rows.filter(Boolean);
  return {
    posts,
    savedIds:refs.map(row=>row.postId),
    referenceCount:refs.length,
    staleCount:Math.max(0,refs.length-posts.length)
  };
}

export async function hydratePostLikeState(mode, userId, postIds = []) {
  const ids = [...new Set((postIds || []).map(value => String(value || '').trim()).filter(Boolean))].slice(0, 20);
  const liked = readLikedCache(userId);
  const counts = new Map();
  if (!userId || !ids.length || mode === 'demo') return { liked, counts };

  await Promise.allSettled(ids.map(async postId => {
    const likeRef = doc(db, C.posts, postId, S.likes, userId);
    const mine = await getDoc(likeRef);
    mine.exists() ? liked.add(postId) : liked.delete(postId);
  }));

  writeLikedCache(userId, liked);
  return { liked, counts };
}

export async function toggleLike(mode, userId, postId) {
  if (!userId || !postId) throw new Error('Missing user or post ID.');
  if (mode === 'demo') {
    const liked = readLikedCache(userId);
    const active = liked.has(postId);
    active ? liked.delete(postId) : liked.add(postId);
    writeLikedCache(userId, liked);
    return !active;
  }

  const likeRef = doc(db, C.posts, String(postId), S.likes, String(userId));
  const snap = await getDoc(likeRef);
  const active = snap.exists();

  if (active) {
    await deleteDoc(likeRef);
  } else {
    await setDoc(likeRef, {
      uid: String(userId),
      userId: String(userId),
      postId: String(postId),
      createdAt: serverTimestamp()
    });
  }

  updateLikedCache(userId, postId, !active);
  return !active;
}

export async function toggleSave(mode, userId, postId) {
  if (!userId || !postId) throw new Error('Missing user or post ID.');
  const canonicalPostId=String(postId);

  if (mode === 'demo') {
    const post=demoPosts.find(row=>String(row.id)===canonicalPostId);
    if(!post || !isSaveablePublicPost(mode,post)) throw new Error('Only public Community posts can be saved.');
    const saved=readSavedCache(userId);
    const active=saved.has(canonicalPostId);
    updateSavedCache(userId,canonicalPostId,!active,Date.now());
    return !active;
  }

  const saveRef=doc(db,C.users,String(userId),S.savedPosts || 'savedPosts',canonicalPostId);
  const snap=await getDocFromServer(saveRef);
  const active=snap.exists();

  const result = await socialAction(userId, 'bookmarkSet', { postId: canonicalPostId, enabled: !active });
  updateSavedCache(userId,canonicalPostId,result.saved === true,Date.now());
  return result.saved === true;
}

function normalizeReply(row) {
  const data = row.data();
  return { ...data, id: row.id, content: data.body || data.content || data.text || '',
    authorPhotoUrl: data.authorProfilePhotoUrl || data.authorPhotoUrl || '' };
}

export function subscribeComments(mode, postId, callback, errorCallback = console.error, { confirmedOnly = false, linkedReplyId = null } = {}) {
  if (mode === 'demo') {
    callback((demoComments[postId] || []).map(item => ({ ...item })));
    return () => {};
  }

  const answersRef = collection(db, C.posts, String(postId), S.answers || 'answers');
  const q = query(
    answersRef,
    where('status', '==', 'published'),
    where('visibility', '==', 'public'),
    limit(100)
  );

  let latest = null;
  let linked = null;
  let snapshotVersion = 0;
  let active = true;
  function publish() {
    if (!latest) return;
    const hasLinked = linked && latest.some(reply => reply.id === linkedReplyId);
    callback(linked && !hasLinked ? [linked, ...latest] : latest);
  }
  const stopComments = onSnapshot(q, { includeMetadataChanges: confirmedOnly }, snap => {
    if (confirmedOnly && (snap.metadata.fromCache || snap.metadata.hasPendingWrites)) return;
    const version = ++snapshotVersion;
    const rows = snap.docs
      .map(normalizeReply)
      .sort((a, b) => {
        const at = timestampToDate(a.createdAt)?.getTime() || Number(a.createdAtMillis || 0) || 0;
        const bt = timestampToDate(b.createdAt)?.getTime() || Number(b.createdAtMillis || 0) || 0;
        return at - bt;
      });
    // A snapshot already has the reply text and author name. Profile reads can arrive later.
    latest = rows.map(item => ({ ...item, authorPhotoUrl: '', profileImageUrl: '' }));
    publish();
    void Promise.all(rows.map(item => enrichAuthorRecord(mode, item))).then(enriched => {
      if (!active || version !== snapshotVersion) return;
      if (enriched.every((item, index) => !item.authorPhotoUrl &&
          item.authorName === latest[index].authorName && item.authorId === latest[index].authorId &&
          item.role === latest[index].role && item.authorRole === latest[index].authorRole &&
          item.verified === latest[index].verified && item.authorVerified === latest[index].authorVerified)) return;
      latest = enriched;
      publish();
    });
  }, errorCallback);
  if (!linkedReplyId) return () => { active = false; stopComments(); };
  const stopLinked = onSnapshot(doc(db, C.posts, String(postId), S.answers || 'answers', linkedReplyId),
    { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      const data = snapshot.data();
      linked = data?.status === 'published' && data.visibility === 'public' && data.hidden !== true &&
        (data.visibilityStatus == null || data.visibilityStatus === 'VISIBLE') ? normalizeReply(snapshot) : null;
      publish();
    }, () => { linked = null; publish(); });
  return () => { active = false; stopComments(); stopLinked(); };
}

export async function addComment(mode, user, profile, postId, text, { commentId, guestPublic = false, replyToId = null } = {}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) throw new Error('Answer cannot be empty.');
  if (cleanText.length > 1000) throw new Error('Keep your reply to 1,000 characters.');

  if (mode === 'demo') {
    const item = {
      id: uid('answer'),
      authorId: user.uid,
      userId: user.uid,
      authorName: profile?.fullName || 'Tefsen User',
      authorPhotoUrl: profile?.photoUrl || user.photoURL || '',
      authorRole: profile?.role || 'student',
      content: cleanText,
      text: cleanText,
      replyToId,
      status: 'published',
      visibility: 'public',
      createdAt: new Date().toISOString(),
      likeCount: 0
    };
    demoComments[postId] = [...(demoComments[postId] || []), item];
    return item;
  }

  return publishCommunityReply(user.uid, String(postId), commentId, cleanText, guestPublic, replyToId);
}

function notificationReadKey(userId) {
  return `tefsen_notification_reads_${String(userId || 'guest')}`;
}

function writeNotificationReadIds(userId, values) {
  const ids = mergeNotificationReadIds(values);
  if (!userId) return ids;
  try {
    localStorage.setItem(notificationReadKey(userId), JSON.stringify([...ids]));
  } catch {
    // localStorage may be unavailable in private contexts.
  }
  return ids;
}

export function getNotificationReadIds(userId) {
  try {
    return mergeNotificationReadIds(JSON.parse(localStorage.getItem(notificationReadKey(userId)) || '[]'));
  } catch {
    return new Set();
  }
}

function notificationReadStateDocument(userId) {
  return doc(db, C.users, String(userId), 'notificationState', 'read');
}

export async function getSyncedNotificationReadIds(mode, userId) {
  const local = getNotificationReadIds(userId);
  if (!userId || mode === 'demo') return local;

  try {
    const snap = await getDoc(notificationReadStateDocument(userId));
    const remote = snap.exists() && Array.isArray(snap.data()?.readIds)
      ? snap.data().readIds
      : [];
    return writeNotificationReadIds(userId, mergeNotificationReadIds(local, remote));
  } catch {
    return local;
  }
}

async function persistNotificationReadState(mode, userId, values) {
  const ids = writeNotificationReadIds(userId, values);
  if (!userId || mode === 'demo') return ids;

  try {
    const payload = notificationReadStatePayload(userId, ids);
    await setDoc(notificationReadStateDocument(userId), {
      ...payload,
      updatedAt:serverTimestamp()
    }, { merge:true });
  } catch {
    // Local per-user read state remains authoritative until the private
    // notification-state rules are deployed.
  }
  return ids;
}

function normalizeNotificationRecord(raw = {}, id = '') {
  const createdAt = raw.createdAt || raw.timestamp || raw.updatedAt || null;
  const createdAtMillis = Number(
    raw.createdAtMillis ||
    timestampToDate(createdAt)?.getTime() ||
    0
  );
  return {
    ...raw,
    id:String(id || raw.id || ''),
    type:String(raw.type || raw.notificationType || 'update'),
    actorName:String(raw.actorName || raw.fromUserName || raw.senderName || ''),
    text:String(raw.text || raw.message || raw.body || ''),
    postId:String(raw.postId || raw.questionId || raw.parentPostId || ''),
    opportunityId:String(raw.opportunityId || ''),
    actorId:String(raw.actorId || raw.fromUserId || raw.senderId || ''),
    read:Boolean(raw.read || raw.isRead),
    createdAt,
    createdAtMillis,
    sortTime:createdAtMillis,
    source:'activity'
  };
}

async function notificationQueryByField(userId, fieldName) {
  try {
    const snap = await getDocs(query(
      collection(db, C.notifications),
      where(fieldName, '==', String(userId)),
      limit(80)
    ));
    return snap.docs.map(row => normalizeNotificationRecord(row.data(), row.id));
  } catch {
    return [];
  }
}

export async function getNotifications(mode, userId) {
  if (!userId || mode === 'demo') return [];

  // Production history can contain both canonical userId records and older
  // recipientId records for the same account. Query both shapes, then merge
  // and deduplicate by notification document ID.
  const [canonical, legacy, inbox] = await Promise.all([
    notificationQueryByField(userId, 'userId'),
    notificationQueryByField(userId, 'recipientId'),
    getDocs(query(collection(db, C.users, userId, C.notifications), orderBy('createdAt', 'desc'), limit(80)))
      .then(snapshot => snapshot.docs.map(row => normalizeNotificationRecord({ ...row.data(), accountInbox: true }, row.id)))
      .catch(() => [])
  ]);
  return mergeActivityNotificationRecords(inbox, mergeActivityNotificationRecords(canonical, legacy));
}

async function markActivityNotificationRead(notification = {}, userId) {
  const id = String(notification?.id || '');
  const serverId = id.startsWith('activity:') ? id.slice('activity:'.length) : id;
  if (!serverId) return;

  try {
    if (notification.accountInbox) {
      await updateDoc(doc(db, C.users, userId, C.notifications, serverId), { read: true });
      return;
    }
    await updateDoc(doc(db, C.notifications, serverId), {
      read:true,
      isRead:true,
      readAt:serverTimestamp(),
      updatedAt:serverTimestamp()
    });
  } catch {
    // Private account read-state still records the acknowledgement when a
    // legacy notification document is immutable under current production rules.
  }
}

export async function markNotificationsRead(mode, userId, notifications = []) {
  if (!userId) return false;
  const rows = (Array.isArray(notifications) ? notifications : [])
    .filter(row => row?.id);
  if (!rows.length) return true;

  const ids = mergeNotificationReadIds(
    getNotificationReadIds(userId),
    rows.map(row => String(row.id))
  );
  await persistNotificationReadState(mode, userId, ids);

  if (mode !== 'demo') {
    await Promise.all(rows
      .filter(row => row?.source === 'activity')
      .map(row => markActivityNotificationRead(row, userId)));
  }
  return true;
}

export async function markNotificationRead(mode, userId, notification = {}) {
  if (!notification?.id) return false;
  return markNotificationsRead(mode, userId, [notification]);
}


export async function searchAll(mode, term, category = null) {
  const qText = String(term || '').trim().toLowerCase();
  if (!qText) {
    return {
      users: [],
      posts: [],
      coverage: {
        people:{ scanned:0, limit:SEARCH_USER_SCAN_LIMIT, complete:true },
        community:{ scanned:0, limit:SEARCH_POST_SCAN_LIMIT, complete:true }
      }
    };
  }

  if (mode === 'demo') {
    const users = DEMO_USERS
      .map(row => projectPublicUser(normalizeUser(row, row.uid || row.id), row.uid || row.id));
    const posts = demoPosts
      .map(post => normalizePost(post, post.id))
      .filter(isPublicProfileActivity);
    return {
      users,
      posts,
      coverage: {
        people:{ scanned:DEMO_USERS.length, limit:SEARCH_USER_SCAN_LIMIT, complete:true },
        community:{ scanned:demoPosts.filter(isPublicProfileActivity).length, limit:SEARCH_POST_SCAN_LIMIT, complete:true }
      }
    };
  }

  const [usersSnap, postsSnap] = await Promise.all([
    category === 'posts' ? null : getDocs(query(collection(db, C.publicProfiles), limit(SEARCH_USER_SCAN_LIMIT + 1))),
    category === 'people' ? null : getDocs(query(
      collection(db, C.posts),
      where('status', '==', 'published'),
      where('visibility', '==', 'public'),
      limit(SEARCH_POST_SCAN_LIMIT + 1)
    ))
  ]);

  const userDocs = usersSnap?.docs.slice(0, SEARCH_USER_SCAN_LIMIT) || [];
  const postDocs = postsSnap?.docs.slice(0, SEARCH_POST_SCAN_LIMIT) || [];

  const users = userDocs
    .map(row => projectPublicUser(row.data(), row.id));

  const posts = postDocs
    .map(row => normalizePost(row.data(), row.id))
    .filter(isPublicProfileActivity);

  return {
    users,
    posts: await enrichPostAuthors(mode, posts),
    coverage: {
      people:{
        scanned:userDocs.length,
        limit:SEARCH_USER_SCAN_LIMIT,
        complete:!usersSnap || usersSnap.docs.length <= SEARCH_USER_SCAN_LIMIT
      },
      community:{
        scanned:postDocs.length,
        limit:SEARCH_POST_SCAN_LIMIT,
        complete:!postsSnap || postsSnap.docs.length <= SEARCH_POST_SCAN_LIMIT
      }
    }
  };
}

export async function updateUserProfile(mode, userId, data) {
  const validation = validatePublicProfileDraft({
    fullName:data.fullName,
    username:data.username,
    bio:data.bio
  });
  if (!validation.valid) throw new Error(validation.errors[0]?.message || 'Check the public profile fields.');
  const { fullName, username, bio } = validation.value;

  if (mode === 'demo') {
    const existing = DEMO_USERS.find(row => row.uid === userId || row.id === userId) || {};
    const { profileImageFile } = data;
    Object.assign(existing, { fullName, displayName:fullName, username, bio });
    if (profileImageFile instanceof File && profileImageFile.size) {
      existing.profileImageUrl = `data:image/jpeg;base64,${await preparePhotoBase64(profileImageFile)}`;
      existing.photoURL = existing.profileImageUrl;
      existing.profilePhotoRemoved = false;
    }
    return normalizeUser(existing, userId);
  }

  const userRef = doc(db, C.users, userId);
  const account = auth?.currentUser;
  if (account?.uid !== userId) throw new Error('Sign in again to update your profile.');
  const snap = await getDoc(userRef);
  if (!snap.exists()) throw new Error('Account profile is unavailable. Sign out and sign in again to restore it.');
  const current = snap.data();
  const photoFile = data.profileImageFile instanceof File && data.profileImageFile.size
    ? data.profileImageFile
    : null;
  const imageBase64 = photoFile ? await preparePhotoBase64(photoFile) : '';
  const currentProfile = normalizeUser(current, userId);
  const details = {};
  if (fullName !== currentProfile.fullName) Object.assign(details, { fullName, displayName: fullName });
  if (username !== currentProfile.username) details.username = username;
  if (bio !== currentProfile.bio) details.bio = bio;
  if (auth?.currentUser?.uid !== userId) throw new Error('Sign in again to update your profile.');
  if (Object.keys(details).length) await updateDoc(userRef, { ...details, updatedAt: serverTimestamp() });

  let photo = {};
  if (imageBase64) {
    if (auth?.currentUser?.uid !== userId) throw new Error('Sign in again to update your photo.');
    const response = await updateProfilePhoto('upload', imageBase64);
    if (!response.profileImageUrl) throw new Error('The photo service did not return an image URL.');
    photo = { profileImageUrl: response.profileImageUrl, photoURL: null, profilePhotoRemoved: false };
  }
  const updated = { ...current, ...details, ...photo };
  const profile = normalizeUser({ ...updated, ...ownerPhotoFields(updated, account.photoURL) }, userId);
  userProfileCache.delete(`${mode}:${userId}:${userId}`);
  return profile;
}

export async function removeProfilePhoto(mode,userId) {
  if(!userId)throw new Error('Missing user ID.');
  if(mode==='demo'){
    const existing=DEMO_USERS.find(row=>row.uid===userId||row.id===userId);
    if(existing){existing.profileImageUrl='';existing.photoURL='';existing.photoUrl='';existing.profilePhotoRemoved=true;}
    return existing?normalizeUser(existing,userId):null;
  }
  if (auth?.currentUser?.uid !== userId) throw new Error('Sign in again to remove your photo.');
  const result=await updateProfilePhoto('remove');
  userProfileCache.delete(`${mode}:${userId}:${userId}`);
  const currentSnap = await getDoc(doc(db, C.users, userId)).catch(() => null);
  const photo = { profileImageUrl: String(result.profileImageUrl || ''), photoURL: null, photoUrl: '', profilePhotoRemoved: true };
  if (!currentSnap?.exists()) return photo;
  const profile = normalizeUser({ ...currentSnap.data(), ...photo }, userId);
  return profile;
}


