import { isPublicProfileActivity } from './public-profile-service.js';
import { timestampToDate } from '../utils.js';

/**
 * Shared, dependency-free helpers for the Tefsen text-first Web UI.
 * These are UI guards and draft utilities, NOT substitutes for trusted
 * Cloud Functions / Firestore rules.
 */
export const FREE_POST_CHARS = 300;
export const PAID_POST_CHARS = 1000;
export const FREE_POSTS_PER_DAY = 20;
export const PAID_POSTS_PER_DAY = 40;
const DRAFT_PREFIX = 'tefsen-web-text-draft-v1:';

export function communityPostTitle(title, body) {
  const heading = String(title || '').trim();
  const text = String(body || '').trim();
  // Android and older Web posts generated their titles at different lengths.
  return heading === text.slice(0, FREE_POST_CHARS).trimEnd() || heading === text.slice(0, 100).trimEnd() ? '' : heading;
}

export function postLimits({ subscribed = false, admin = false } = {}) {
  return {
    maxChars: subscribed || admin ? PAID_POST_CHARS : FREE_POST_CHARS,
    dailyPosts: admin || subscribed ? PAID_POSTS_PER_DAY : FREE_POSTS_PER_DAY
  };
}

export function validateTextPost(text, limits) {
  const content = String(text || '').trim();
  if (!content) return { valid:false, message:'Write something before posting.', content };
  if (content.length > limits.maxChars) {
    return { valid:false, message:'This post is over your ' + limits.maxChars + '-character limit.', content };
  }
  return { valid:true, message:'', content };
}

export function draftStorageKey(userId, replyTo = '') {
  const id = String(userId || '').trim();
  if (!id) throw new Error('Drafts require a signed-in account.');
  return DRAFT_PREFIX + encodeURIComponent(id) + (replyTo ? ':reply:' + encodeURIComponent(replyTo) : '');
}

export function loadDraft(storage, userId, replyTo) {
  try {
    const record = JSON.parse(storage.getItem(draftStorageKey(userId, replyTo)) || 'null');
    return record && record.uid === String(userId) && typeof record.text === 'string'
      ? record.text.slice(0, 1000) : '';
  } catch { return ''; }
}

export function saveDraft(storage, userId, text, replyTo) {
  try {
    const value = String(text || '').slice(0, 1000);
    if (!value) return clearDraft(storage, userId, replyTo);
    const key = draftStorageKey(userId, replyTo);
    const previous = JSON.parse(storage.getItem(key) || 'null');
    const sameText = previous?.uid === String(userId) && previous.text === value;
    storage.setItem(key, JSON.stringify({
      uid: String(userId), text: value,
      attemptId: sameText ? previous.attemptId : undefined,
      variant: sameText ? previous.variant : undefined
    }));
    return true;
  } catch { return false; }
}

export function clearDraft(storage, userId, replyTo) {
  try { storage.removeItem(draftStorageKey(userId, replyTo)); return true; }
  catch { return false; }
}

export function draftSubmissionId(storage, userId, text, replyTo, fallback = null, variant = '') {
  const key = draftStorageKey(userId, replyTo);
  try {
    const record = JSON.parse(storage.getItem(key) || 'null');
    if (record?.uid === String(userId) && record.text.trim() === text &&
        (record.variant || '') === variant && /^[a-f0-9-]{36}$/.test(record.attemptId || '')) {
      return record.attemptId;
    }
  } catch {
    // The current form can still retry in browsers that block storage.
  }
  const attemptId = fallback?.text === text && (fallback.variant || '') === variant ? fallback.id : crypto.randomUUID();
  try {
    storage.setItem(key, JSON.stringify({ uid: String(userId), text, attemptId, variant }));
  } catch {
    // The caller retains the ID for the life of the form.
  }
  return attemptId;
}

export function finishDraftSubmission(storage, userId, attemptId, replyTo) {
  try {
    const key = draftStorageKey(userId, replyTo);
    if (JSON.parse(storage.getItem(key) || 'null')?.attemptId === attemptId) storage.removeItem(key);
  } catch {
    // Preserve any newer draft.
  }
}
export function normalizeSearch(value) {
  return String(value||'').trim().toLocaleLowerCase('en').normalize('NFC')
    .replace(/^@/,'').replace(/\s+/g,' ');
}

export function chooseSearchMode(query, mode = 'people') {
  return String(query || '').trim().startsWith('@') ? 'people'
    : mode === 'posts' ? 'posts' : 'people';
}

export function recentSearchEntries(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap(entry => {
    const query = typeof entry?.query === 'string' ? entry.query.trim().slice(0, 120) : '';
    return normalizeSearch(query) && ['people', 'posts'].includes(entry.mode)
      ? [{query, mode:chooseSearchMode(query, entry.mode)}] : [];
  }).slice(0, 6);
}

export function updatedRecentSearches(entries, input, selectedMode) {
  const query = String(input || '').trim().slice(0, 120);
  const mode = chooseSearchMode(query, selectedMode);
  const previous = recentSearchEntries(entries);
  const key = normalizeSearch(query);
  if (!key) return previous;
  return [{query, mode}, ...previous.filter(row => row.mode !== mode || normalizeSearch(row.query) !== key)].slice(0, 6);
}

// Read deadlines leave time for the user to retry. They never retry mutations.
export async function boundedRead(request, ms = 15000) {
  let timer;
  try {
    return await Promise.race([request, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Read timed out')), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export function rankPeople(rows,query,blocked = new Set()) {
  const term=normalizeSearch(query);
  if (!term) return [];
  const score=user => {
    const handle=normalizeSearch(user.username || user.handle);
    const name=normalizeSearch(user.fullName || user.displayName);
    if (handle===term) return 0;
    if (name===term) return 1;
    if (handle.startsWith(term)) return 2;
    if (name.startsWith(term)) return 3;
    if (handle.includes(term)) return 4;
    if (name.includes(term)) return 5;
    return Infinity;
  };
  return (Array.isArray(rows)?rows:[])
    .filter(user => user && user.isActive !== false && blocked &&
      ![user.uid,user.id,user.localUserId].some(id => id && blocked.has(id)))
    .map(user=>({user,rank:score(user)}))
    .filter(item=>Number.isFinite(item.rank))
    .sort((a,b)=>a.rank-b.rank || String(a.user.fullName||'').localeCompare(String(b.user.fullName||'')))
    .map(item=>item.user);
}

export function filterPosts(rows, query) {
  const term=normalizeSearch(query);
  if(!term) return [];
  return (Array.isArray(rows)?rows:[])
    .filter(p=>[p.title,p.content,p.body,p.authorName,p.authorUsername].some(v=>normalizeSearch(v).includes(term)));
}

export const UNFILED_SAVED_FOLDER = '.';

export function savedLibraryPosts(posts, folders, selected, query, oldestFirst, withNotes = false) {
  const term = normalizeSearch(query);
  const folderIds = new Set(folders.map(folder => folder.id));
  const matches = posts.filter(post => {
    if (selected === UNFILED_SAVED_FOLDER && folderIds.has(post._folderId)) return false;
    if (selected && selected !== UNFILED_SAVED_FOLDER && post._folderId !== selected) return false;
    if (withNotes && (typeof post._bookmarkNote !== 'string' || !post._bookmarkNote.trim())) return false;
    return !term || [post.title, post.content, post.authorName, post.authorUsername, post._bookmarkNote]
      .some(value => normalizeSearch(value).includes(term));
  });
  const publication = post => timestampToDate(post.createdAt)?.getTime() || Number(post.createdAtMillis) || 0;
  return matches.sort((a, b) => (oldestFirst ? publication(a) - publication(b) : publication(b) - publication(a)) ||
    String(a.id).localeCompare(String(b.id)));
}

export function mergeSearchPublicPosts(...sources){
  const byId=new Map();
  for(const source of sources){
    for(const post of Array.isArray(source)?source:[]){
      if(!post?.id || !isPublicProfileActivity(post)) continue;
      byId.set(String(post.id),post);
    }
  }
  return [...byId.values()];
}
