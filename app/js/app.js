import { initFirebase, appCheck, auth } from './firebase-client.js';
import {mountAvatarCropper} from './services/avatar-cropper.js';
import {validatePhotoSource} from './services/profile-photo-policy.mjs';
import {postLimits, validateTextPost, loadDraft, saveDraft, clearDraft, draftSubmissionId, finishDraftSubmission, chooseSearchMode, rankPeople, filterPosts, communityPostTitle, mergeSearchPublicPosts, savedLibraryPosts, UNFILED_SAVED_FOLDER} from './services/text-first-workflow.mjs?v=85';
import { publishCommunityPost, setCommunityFollow, socialAction } from './services/community-write-service.js?v=83';
import {
  storedPollDraft, readPollEditor, readPollDraft, validatePollDraft, pollEditorMarkup, pollMarkup,
  foldersMarkup, folderPickerMarkup, queueMentionSuggestions, insertMention
} from './social-controls.js?v=85';
import { state, setState } from './store.js';
import { observeAuth, signIn, register, signInGoogle, resetPassword, logout, sendConfirmationEmail, refreshConfirmationStatus, NEW_PASSWORD_MIN_LENGTH } from './services/auth-service.js?v=82';
import {
  getProfile, watchOwnProfilePhoto, subscribePosts, subscribeFollowingFeed, createPost, deletePost, getPost, watchPostAvailability, getReactionIds, getSavedCommunityPosts, toggleLike, toggleSave,
  subscribeComments, addComment, getNotifications, getNotificationReadIds, getSyncedNotificationReadIds, markNotificationRead, markNotificationsRead,
  getUserSettings, saveUserSettings,
  searchAll, updateUserProfile, removeProfilePhoto,
  normalizeUser, getUserById, getProfileFollowStatus, getWebPostingPolicy, getDailyPostUsage,
  hydratePostLikeState
} from './services/data-service.js?v=86';
import { isPublicProfileActivity, validatePublicProfileDraft } from './services/public-profile-service.js';
import { buildNotificationCenterModel } from './services/notification-service.js?v=83';
import { buildAppCheckReadiness } from './services/app-check-readiness-service.js';
import { buildPrivacyRequestMailto } from './services/privacy-request-service.js';
import {
  APPEARANCE_OPTIONS, appearanceLabel, defaultUserSettings, isDevicePalette,
  normalizeUserSettings, readSettingsCache, writeSettingsCache, buildSettingsModel,
  applyNotificationPreferences, applyRuntimeSettings
} from './services/settings-service.js?v=82';
import { createPublicFeedView, feedIntroMarkup } from './public-feed-view.js?v=86';
import { brandMark, signalArtwork } from './signal-design.js';
import { validPublicEntryId } from './services/public-feed-model.mjs?v=86';
import { REPORT_REASONS, buildModerationQueue } from './services/moderation-model.js';
import { submitPostReport, getAdminCapability, listAdminReports, reviewReport } from './services/moderation-service.js?v=82';
import {
  icon, escapeHTML, nl2br, initials, safeUrl, relativeTime, timestampToDate, formatCount,
  routeParts, go, toast, copyText, roleClass, normalizeRole
} from './utils.js';

const root = document.getElementById('app-root');
const modalRoot = document.getElementById('modal-root');
const skipLink = document.querySelector('.skip-link');
const guestFeed = createPublicFeedView(root);
const DIALOG_FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let modalReturnFocus = null;
let modalActive = false;
let modalHeadingCounter = 0;

function currentDialog() {
  return modalRoot.querySelector('.modal');
}

let accessibleFieldCounter = 0;

function normalizeRenderedAccessibility(scope) {
  if (!scope?.querySelectorAll) return;

  scope.querySelectorAll('.field').forEach(field => {
    const label = field.querySelector('label');
    const control = field.querySelector('input:not([type="hidden"]), select, textarea');
    if (!label || !control) return;

    if (!control.id) control.id = `tefsen-field-${++accessibleFieldCounter}`;
    if (!label.hasAttribute('for')) label.setAttribute('for', control.id);
  });

  scope.querySelectorAll('.form-error, .field-error').forEach(error => {
    if (!error.hasAttribute('role')) error.setAttribute('role','status');
    if (!error.hasAttribute('aria-live')) error.setAttribute('aria-live','polite');
  });
}

function dialogFocusableElements(dialog = currentDialog()) {
  if (!dialog) return [];
  return [...dialog.querySelectorAll(DIALOG_FOCUSABLE_SELECTOR)]
    .filter(element => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
}

function normalizeDialogAccessibility(dialog) {
  if (!dialog) return;
  dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-modal','true');

  const heading = dialog.querySelector('h1, h2, h3');
  if (!dialog.hasAttribute('aria-label') && !dialog.hasAttribute('aria-labelledby') && heading) {
    if (!heading.id) heading.id = `tefsen-dialog-title-${++modalHeadingCounter}`;
    dialog.setAttribute('aria-labelledby', heading.id);
  }

  dialog.querySelectorAll('[data-close-modal]').forEach(button => {
    if (button.tagName === 'BUTTON' && !button.hasAttribute('type')) button.setAttribute('type','button');
    if (button.classList.contains('close-btn') && !button.hasAttribute('aria-label')) {
      button.setAttribute('aria-label','Close dialog');
    }
  });

  if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex','-1');
}

function activateModalAccessibility() {
  const dialog = currentDialog();
  if (!dialog) return;
  if (!modalActive) {
    modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modalActive = true;
  }
  root.inert = true;
  if (skipLink) skipLink.inert = true;
  normalizeDialogAccessibility(dialog);
  normalizeRenderedAccessibility(dialog);

  queueMicrotask(() => {
    const activeDialog = currentDialog();
    if (!activeDialog) return;
    const preferred = activeDialog.querySelector('[autofocus]') ||
      activeDialog.querySelector('input:not([type="hidden"]), select, textarea, button, a[href]');
    (preferred || activeDialog).focus({ preventScroll:true });
  });
}

function deactivateModalAccessibility() {
  if (!modalActive) return;
  modalActive = false;
  root.inert = false;
  if (skipLink) skipLink.inert = false;
  const returnTarget = modalReturnFocus;
  modalReturnFocus = null;
  queueMicrotask(() => {
    if (returnTarget instanceof HTMLElement && returnTarget.isConnected) {
      returnTarget.focus({ preventScroll:true });
    }
  });
}

function trapModalKeyboard(event) {
  const dialog = currentDialog();
  if (!dialog) return false;

  if (event.key === 'Escape') {
    event.preventDefault();
    modalRoot.innerHTML = '';
    return true;
  }

  if (event.key !== 'Tab') return false;
  const focusable = dialogFocusableElements(dialog);
  if (!focusable.length) {
    event.preventDefault();
    dialog.focus();
    return true;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;

  if (event.shiftKey && (active === first || !dialog.contains(active))) {
    event.preventDefault();
    last.focus();
    return true;
  }
  if (!event.shiftKey && (active === last || !dialog.contains(active))) {
    event.preventDefault();
    first.focus();
    return true;
  }
  return false;
}

const modalAccessibilityObserver = new MutationObserver(() => {
  currentDialog() ? activateModalAccessibility() : deactivateModalAccessibility();
});
modalAccessibilityObserver.observe(modalRoot,{ childList:true });
let stopAuth = null;
let stopPosts = null;
let stopOwnPhoto = null;
let stopFollowing = null;
let followingFeed = null;
let followingFailed = false;
let stopComments = null;
let stopPostAvailability = null;
let pollDeadlineTimer;
let followerThread = null;
let postDetailVersion = 0;
let reactionState = { saved: new Set(), liked: new Set() };
let currentComments = [];
let replyTarget = null;
let activeThreadTools = null;
let savedFolders = [];
let activeSavedFolder = null;
let savedLibrarySource = [];
let savedSearch = '';
let savedOldestFirst = false;
let savedRenderVersion = 0;
const likeRequests = new Set();
const replyRequests = new Set();
let adminCapability = false;
let currentAdminReports = [];
let profileRenderVersion = 0;
const followRequests = new Set();
let settingsTab = 'overview';
let currentUserSettings = defaultUserSettings();
const GOOGLE_PLAY_APP_URL = 'https://play.google.com/store/apps/details?id=com.tefsen.app';
const GOOGLE_PLAY_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';
let appStarted = false;
let authStatusKnown = false;
let feedHasLoaded=false;
let unreadAlertsOnly = false;
let recoveryIdentifier = '';
let lastRenderedRoute='';
const scrollByRoute=new Map();
let activeSearchMode = 'people';
let activeSearchGeneration = 0;
let likeHydrationKey = '';
let likeHydrationAt = 0;
let likeHydrationRun = 0;

function avatarPhoto(user) {
  return user?.profilePhotoRemoved === true ? '' : safeUrl(user?.photoUrl || user?.profileImageUrl || user?.photoURL || user?.authorPhotoUrl || '');
}

function avatar(user, size = '', extra = '') {
  const name = user?.fullName || user?.displayName || user?.authorName || 'Tefsen User';
  const safePhoto = avatarPhoto(user);
  const cls = `avatar ${size} ${extra} ${safePhoto ? 'has-photo' : ''}`.trim();
  const fallback = `<span class="avatar-fallback" aria-hidden="true">${escapeHTML(initials(name))}</span>`;
  return `<div class="${cls}" aria-label="${escapeHTML(name)}">${fallback}${safePhoto ? `<img class="protected-avatar-image" src="${safePhoto}" alt="${escapeHTML(name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" draggable="false">` : ''}</div>`;
}

function rolePill(role) {
  const label = String(role || '').toLowerCase();
  if (label !== 'admin' && label !== 'mentor') return '';
  const title = label === 'admin' ? 'Admin' : 'Mentor';
  return `<span class="role-pill ${roleClass(title)}">${title}</span> &nbsp; `;
}

function verifiedMark(value, role) {
  const active = value === true || value === 1 || ['true', '1', 'yes', 'verified'].includes(String(value || '').trim().toLowerCase());
  if (!active) return '';
  const normalized = normalizeRole(role);
  const lower = normalized.toLowerCase();
  const isUniversity = lower.includes('university') || /(^|\s)uni(\s|$)/.test(lower) || lower.includes('campus student');
  const tone = lower.includes('admin') ? 'admin' : isUniversity ? 'university' : 'student';
  const label = lower.includes('admin') ? 'Admin verified' : 'Verified member';
  return `<span class="verified-badge verified-${tone}" title="${label}" aria-label="${label}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path class="verified-badge-fill" d="M12 2.3l2.2 1.5 2.7-.2 1.1 2.5 2.4 1.3-.5 2.7 1.5 2.2-1.5 2.2.5 2.7-2.4 1.3-1.1 2.5-2.7-.2L12 21.7l-2.2-1.5-2.7.2L6 17.9l-2.4-1.3.5-2.7L2.6 12l1.5-2.2-.5-2.7L6 5.8l1.1-2.5 2.7.2L12 2.3Z"/><path class="verified-badge-check" d="m8.1 12.2 2.4 2.4 5.4-5.5"/></svg></span>`;
}

function currentRoute() { return routeParts()[0] || 'home'; }

function normalizeSharedReplyLink() {
  const link = new URL(location.href);
  const replyId = link.searchParams.get('reply');
  const [route, postId, ...extra] = routeParts();
  if (route !== 'post' || extra.length || !validPublicEntryId(postId) || !validPublicEntryId(replyId)) return;
  link.searchParams.delete('reply');
  link.hash = `/post/${postId}/${replyId}`;
  history.replaceState(history.state, '', link);
}

function browserTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; }
  catch { return ''; }
}

function humanError(error) {
  const code = error?.code || '';
  const map = {
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/invalid-login-credentials': 'Email or password is incorrect.',
    'auth/email-already-in-use': 'An account already exists with this email.',
    'auth/weak-password': `Use a password with at least ${NEW_PASSWORD_MIN_LENGTH} characters.`,
    'auth/password-does-not-meet-requirements': `Use a password with at least ${NEW_PASSWORD_MIN_LENGTH} characters.`,
    'auth/popup-closed-by-user': 'Google sign-in was closed before completion.',
    'auth/unauthorized-domain': 'Add this website domain to Firebase Authentication authorized domains.',
    'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
    'permission-denied': 'You do not have permission to do that.',
    'firestore/permission-denied': 'You do not have permission to do that.'
  };
  return map[code] || error?.message?.replace(/^Firebase:\s*/i, '') || 'Something went wrong. Please try again.';
}

async function boot() {
  if(appStarted)return;
  appStarted=true;
  applyRuntimeSettings(readSettingsCache('guest'));
  root.innerHTML=loadingScreen();
  try{
    const env=await initFirebase();
    if(env.mode==='demo' && window.TEFSEN_FORCE_DEMO_MODE!==true)
      throw new Error('Production Firebase is unavailable.');
    setState({mode:env.mode,initialized:true});
    stopAuth=observeAuth(env.mode,handleAuthChange);
  }catch(error){
    console.error(error);
    appStarted=false;
    root.innerHTML='<main id="app-main" class="app-error-screen"><div><h1>Tefsen is unavailable</h1><p>Unable to connect to Firebase. Check your internet connection and try again.</p><button class="btn btn-primary" type="button" data-retry-boot>Retry</button></div></main>';
  }
}
async function handleAuthChange(user) {
  const previousUser = state.user;
  if (previousUser && previousUser.uid !== user?.uid) modalRoot.innerHTML = '';
  authStatusKnown = true;
  stopPosts?.();stopPosts=null;
  stopOwnPhoto?.();stopOwnPhoto=null;
  stopFollowing?.();stopFollowing=null;
  followingFeed=null;
  followingFailed=false;
  leavePostDetail();
  reactionState={saved:new Set(),liked:new Set()};
  feedHasLoaded=false;
  unreadAlertsOnly = false;
  recoveryIdentifier = '';
  adminCapability=false;
  replyTarget = null;
  savedFolders = [];
  activeSavedFolder = null;
  savedLibrarySource = [];
  savedSearch = '';
  savedOldestFirst = false;
  savedRenderVersion++;
  currentUserSettings=readSettingsCache(user?.uid || 'guest');
  applyRuntimeSettings(currentUserSettings);
  setState({user,profile:null,posts:[],notifications:[],unreadCount:0,activeFeedTab:'recent'});
  if (!user) {
    if (previousUser) {
      history.replaceState(null, '', '#/home');
      lastRenderedRoute = '';
      scrollByRoute.clear();
    }
    renderRoute();
    return;
  }
  guestFeed.leave({ reset: true });
  if(state.mode==='firebase' && user.email && user.emailVerified!==true && !(user.providerData||[]).some(p=>p.providerId==='google.com')){
    renderEmailConfirmation();return;
  }
  root.innerHTML=loadingScreen('Opening your Tefsen space…');
  const userId=user.uid;
  try{
    const profile=await getProfile(state.mode,user).catch(()=>normalizeUser({
      uid:user.uid,fullName:user.displayName||user.email||'Tefsen User',email:user.email||''
    },user.uid));
    if(state.user?.uid!==userId)return;
    setState({profile});
    stopOwnPhoto = watchOwnProfilePhoto(state.mode, user, photo => {
      if (state.user?.uid !== userId || (state.profile?.photoUrl === photo.photoUrl &&
        Boolean(state.profile?.profilePhotoRemoved) === photo.profilePhotoRemoved)) return;
      setState({ profile: { ...state.profile, ...photo }, posts: state.posts.map(post =>
        postBelongsToUser(post, userId) ? { ...post, authorPhotoUrl: photo.photoUrl } : post) });
      const [route, profileId] = routeParts();
      if (route === 'home' || (route === 'profile' && (!profileId || profileId === userId))) renderRoute();
    });
    // Auth + essential profile are sufficient to render. Other account calls
    // are optional and must never leave the app on a perpetual spinner.
    if (['sign-in', 'join'].includes(currentRoute())) {
      history.replaceState(null, '', authReturnPath());
    }
    renderRoute();
    stopPosts = subscribePosts(state.mode, posts => {
      if(state.user?.uid!==userId)return;
      feedHasLoaded=true;
      setState({ posts });
      renderRoute();

      // Reconcile the current user's exact like documents and server counts.
      // This avoids stale hearts/counts after refresh when collection-group
      // queries or post counter writes are blocked by Firestore rules.
      const visibleIds = posts.slice(0, 20).map(post => post.id).filter(Boolean);
      const hydrationKey = `${state.user?.uid || ''}:${visibleIds.join('|')}`;
      const now = Date.now();
      if (visibleIds.length && (hydrationKey !== likeHydrationKey || now - likeHydrationAt > 30000)) {
        likeHydrationKey = hydrationKey;
        likeHydrationAt = now;
        const run = ++likeHydrationRun;
        void hydratePostLikeState(state.mode, state.user.uid, visibleIds).then(result => {
          if (run !== likeHydrationRun || state.user?.uid!==userId) return;
          reactionState.liked = result.liked;
          let changed = false;
          for (const post of posts) {
            if (!result.counts.has(post.id)) continue;
            const next = result.counts.get(post.id);
            if (Number(post.likeCount || 0) !== next) { post.likeCount = next; changed = true; }
          }
          if (changed) setState({ posts: [...posts] });
          renderRoute();
        }).catch(error => console.warn('Like-state reconciliation failed:', error));
      }
    }, error => {
      if(state.user?.uid!==userId)return;
      feedHasLoaded=true;
      console.error(error);
      toast('Could not load posts. Check Firestore rules and collection mapping.', 'error');
      renderRoute();
    });
    stopFollowing = subscribeFollowingFeed(state.mode, userId, feed => {
      if (state.user?.uid !== userId) return;
      const previousAuthors = followingFeed?.authors;
      followingFeed = feed;
      followingFailed = false;
      if (followerThread && !feed.authors.has(followerThread.author)) followerThread.revoke();
      if (currentRoute() === 'home' && state.activeFeedTab === 'following') renderHome();
      if (currentRoute() === 'profile') {
        const target = routeParts()[1];
        if (target && previousAuthors?.has(target) !== feed.authors.has(target)) renderRoute();
      }
      if (currentRoute() === 'saved' && previousAuthors && [...previousAuthors].some(id => !feed.authors.has(id))) {
        renderRoute();
      }
    }, () => {
      if (state.user?.uid !== userId) return;
      followingFeed = null;
      followingFailed = true;
      followerThread?.revoke();
      if (currentRoute() === 'home' && state.activeFeedTab === 'following') renderHome();
      if (currentRoute() === 'profile' && routeParts()[1]) renderRoute();
      if (currentRoute() === 'saved') renderRoute();
    });

    void Promise.all([
      getUserSettings(state.mode,userId).catch(()=>defaultUserSettings({timeZone:browserTimeZone()})),
      getReactionIds(state.mode,userId).catch(()=>({saved:new Set(),liked:new Set()})),
      getNotifications(state.mode,userId).catch(()=>[]),
      getSyncedNotificationReadIds(state.mode,userId).catch(()=>getNotificationReadIds(userId)),
      getAdminCapability(state.mode,user,profile).catch(()=>false)
    ]).then(([settings,reactions,activityNotifications,readIds,isAdmin])=>{
      if(state.user?.uid!==userId)return;
      currentUserSettings=normalizeUserSettings(settings,{timeZone:browserTimeZone()});
      applyRuntimeSettings(currentUserSettings);
      reactionState.saved=reactions.saved;
      adminCapability = isAdmin === true;
      const model=applyNotificationPreferences(buildNotificationCenterModel({
        activityNotifications,readIds
      }),currentUserSettings);
      setState({notifications:model.items,unreadCount:model.unreadCount});
      renderRoute();
    }).catch(error=>console.warn('Optional account data unavailable',error));
  }catch(error){
    if(state.user?.uid!==userId)return;
    console.error(error);
    root.innerHTML='<main id="app-main" class="app-error-screen"><div><h1>Unable to open your account</h1><p>Account information could not load.</p><button class="btn btn-primary" type="button" data-retry-profile>Try again</button></div></main>';
  }
}

function loadingScreen(text = 'Opening Tefsen Web…') {
  return `<main id="app-main" class="signal-launch" tabindex="-1">
    ${brandMark()}<p role="status">${escapeHTML(text)}</p>
  </main>`;
}

function authReturnPath() {
  const [, route, id, replyId, ...extra] = routeParts();
  return route === 'post' && validPublicEntryId(id) && (replyId === undefined || validPublicEntryId(replyId)) && !extra.length
    ? `#/post/${id}${replyId ? `/${replyId}` : ''}` : '#/home';
}

function authMastheadMarkup(isRegister) {
  const feed = authReturnPath();
  return `<header class="signal-auth-header">
    <a class="public-brand" href="#/home">${brandMark()}<strong>Tefsen</strong></a>
    <a class="public-sign-in" href="${feed}">${feed === '#/home' ? 'Browse feed' : 'Back to thread'} ${icon('arrow-right', 16)}</a>
  </header>${isRegister === undefined ? '' : `<div class="signal-segment" role="group" aria-label="Account access">
    <button type="button" data-auth-switch="login" aria-pressed="${!isRegister}">Sign in</button>
    <button type="button" data-auth-switch="register" aria-pressed="${isRegister}">Create account</button>
  </div>`}`;
}

function authHeroMarkup(title, description, glyph) {
  return `<section class="signal-panel signal-auth-hero">${signalArtwork()}
    <div><h1>${title}</h1><p>${description}</p></div><span class="signal-auth-icon">${icon(glyph, 23)}</span>
  </section>`;
}

function renderAuth(mode = 'login') {
  const isRegister = mode === 'register';
  root.innerHTML = `
    <main id="app-main" class="signal-auth" tabindex="-1">
      ${authMastheadMarkup(isRegister)}
      ${authHeroMarkup(isRegister ? 'Create your account' : 'Welcome back',
        isRegister ? 'Join the conversation and share your thoughts.' : 'Sign in with your email or username.', isRegister ? 'user' : 'lock')}
      ${state.mode === 'demo' ? `<div class="demo-banner"><span><b>Preview mode:</b> Firebase is not connected yet.</span><a href="#" data-demo-info>Setup</a></div>` : ''}
      <form class="form-grid signal-auth-form" data-auth-form="${isRegister ? 'register' : 'login'}">
        ${isRegister ? `<div class="field"><label for="fullName">Full name</label><div class="signal-input">${icon('user', 19)}<input class="input" id="fullName" name="fullName" autocomplete="name" required maxlength="80"></div></div>` : ''}
        <div class="field"><label for="${isRegister ? 'email' : 'identifier'}">${isRegister ? 'Email' : 'Email or username'}</label><div class="signal-input">${icon('at', 19)}
          ${isRegister
            ? '<input class="input" id="email" name="email" type="email" autocomplete="email" required>'
            : '<input class="input" id="identifier" name="identifier" autocomplete="username" autocapitalize="none" spellcheck="false" required>'}
        </div></div>
        <div class="field"><label for="password">Password</label><div class="signal-input">${icon('lock', 20)}
          <input class="input" id="password" name="password" type="password" autocomplete="${isRegister ? 'new-password' : 'current-password'}" ${isRegister ? `minlength="${NEW_PASSWORD_MIN_LENGTH}"` : ''} required>
          <button class="public-icon" type="button" data-password-toggle aria-label="Show password">${icon('eye', 20)}</button>
        </div></div>
        ${!isRegister ? '<button class="signal-auth-forgot" type="button" data-forgot>Forgot password?</button>' : ''}
        <div class="form-error" data-auth-error></div>
        <button class="signal-primary" type="submit">${isRegister ? 'Create account' : 'Sign in'}</button>
      </form>
      <button class="signal-outline" type="button" data-google><span class="google-mark" aria-hidden="true"></span> Continue with Google</button>
      ${state.mode === 'demo' ? `<button class="signal-outline" type="button" data-demo-login>${icon('eye',18)} Preview the social app</button>` : ''}
    </main>`;
  normalizeRenderedAccessibility(root);
}

function renderEmailConfirmation() {
  root.innerHTML=`<main id="app-main" class="signal-auth" tabindex="-1">
    <header class="signal-auth-header"><span class="public-brand">${brandMark()}<strong>Tefsen</strong></span></header>
    ${authHeroMarkup('Confirm your email', 'Open the confirmation link in your inbox, then come back here.', 'at')}
    <button type="button" class="signal-primary" data-verify-check>I've verified my email</button>
    <button type="button" class="signal-outline" data-verify-resend>Resend verification email</button>
    <button type="button" class="signal-outline" data-logout>Sign out</button>
    <p class="form-help">Check Spam if the email doesn’t arrive.</p>
    </main>`;
}

function renderPasswordRecovery() {
  const returnPath = authReturnPath();
  const back = returnPath.startsWith('#/post/') ? '#/sign-in' + returnPath.slice(1) : '#/sign-in';
  root.innerHTML = `<main id="app-main" class="signal-auth" tabindex="-1">
    <header class="signal-auth-header">
      <a class="public-icon" href="${back}" aria-label="Back to sign in">${icon('arrow-left', 22)}</a>
      <a class="public-brand" href="#/home">${brandMark()}<strong>Tefsen</strong></a>
    </header>
    ${authHeroMarkup('Account recovery', 'Enter your email or username to request a password reset link.', 'lock')}
    <form class="form-grid signal-auth-form" data-recovery-form>
      <div class="field"><label for="recovery-identifier">Email or username</label>
        <div class="signal-input">${icon('at', 19)}<input class="input" id="recovery-identifier" name="identifier" value="${escapeHTML(recoveryIdentifier)}" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
      </div>
      <p class="signal-auth-status" role="status" data-recovery-status></p>
      <button class="signal-primary" type="submit">Send reset link</button>
    </form>
  </main>`;
}

function demoBanner() {
  if (state.mode !== 'demo') return '';
  return `<div class="demo-banner"><span><b>Interface preview mode.</b> Add your Firebase Web config to sync real Tefsen accounts and data.</span><a href="#" data-demo-info>View setup</a></div>`;
}

function unreadBadgeMarkup() {
  return state.unreadCount ? `<small>${Math.min(99,state.unreadCount)}</small>` : '';
}

function renderShell(content, options = {}) {
  const route = currentRoute();
  const showProfileActive = route === 'saved' || (route === 'profile' && (!routeParts()[1] || routeParts()[1] === state.user?.uid));
  const targetScroll=lastRenderedRoute===route?window.scrollY:(scrollByRoute.get(route)||0);
  if(lastRenderedRoute && lastRenderedRoute!==route)scrollByRoute.set(lastRenderedRoute,window.scrollY);
  lastRenderedRoute=route;
  root.innerHTML = `
    <div class="app-shell tefsen-text-social">
      <header class="topbar social-topbar">
        <button class="topbar-brand social-brand" type="button" data-route="home" aria-label="Tefsen home">
          ${brandMark()}<span>Tefsen</span>
        </button>
        <div class="topbar-actions">
          <button class="icon-button" type="button" data-route="search" aria-label="Search people and posts">${icon('search',22)}</button>
          ${quickThemeButtonMarkup()}
          <button class="icon-button" type="button" data-profile-menu aria-label="More options" aria-haspopup="menu" aria-expanded="${state.ui.profileMenu ? 'true' : 'false'}">${icon('more',22)}</button>
        </div>
      </header>
      <main id="app-main" class="main-area social-main" tabindex="-1">
        <div class="content-wrap ${options.wide ? 'wide' : ''}">${content}</div>
      </main>
      <nav class="mobile-bottom social-mobile-nav" aria-label="Main navigation">
        <div class="social-dock">
          <button class="${route === 'home' ? 'active' : ''}" type="button" data-route="home" aria-label="Home" ${route === 'home' ? 'aria-current="page"' : ''}>${icon('home',22)}<span>Home</span></button>
          <button class="${route === 'notifications' ? 'active' : ''}" type="button" data-route="notifications" aria-label="Alerts" ${route === 'notifications' ? 'aria-current="page"' : ''}>${icon('bell',22)}<span>Alerts</span>${unreadBadgeMarkup()}</button>
          <button class="${showProfileActive ? 'active' : ''}" type="button" data-route="profile" aria-label="Profile" ${showProfileActive ? 'aria-current="page"' : ''}>${icon('user',22)}<span>Profile</span></button>
        </div>
        <button class="social-dock-post" type="button" data-action="compose" aria-label="Create post">${icon('plus',18)}<span>Post</span></button>
      </nav>
    </div>
    ${state.ui.profileMenu ? renderProfileDropdown() : ''}`;
  normalizeRenderedAccessibility(root);
  requestAnimationFrame(()=>{if(currentRoute()===route)window.scrollTo(0,targetScroll);});
}
function renderProfileDropdown() {
  const p = state.profile || {};
  return `<div class="profile-menu-backdrop" data-profile-menu-dismiss aria-hidden="true"></div>
    <section class="dropdown profile-dropdown" data-dropdown role="menu" aria-label="Account menu">
      <div class="dropdown-user">${avatar(p,'sm')}<div><b>${escapeHTML(p.fullName || 'Tefsen User')}</b><small>Public text community</small></div></div>
      <button type="button" data-route="profile" role="menuitem">${icon('user',17)} <span>Your profile</span></button>
      <button type="button" data-route="saved" role="menuitem">${icon('bookmark',17)} <span>Saved posts</span></button>
      <button type="button" data-route="subscription" role="menuitem">${icon('info',17)} <span>Tefsen Verification</span></button>
      <button type="button" data-route="settings" role="menuitem">${icon('settings',17)} <span>Settings and privacy</span></button>
      ${adminCapability ? `<button type="button" data-route="admin" role="menuitem">${icon('check',17)} Moderation</button>` : ''}
      <div class="dropdown-separator"></div>
      <button type="button" class="dropdown-danger" data-logout role="menuitem">${icon('logout',17)} Sign out</button>
    </section>`;
}
function syncProfileMenu() {
  document.querySelectorAll('.profile-menu-backdrop, .profile-dropdown').forEach(el => el.remove());
  const trigger = document.querySelector('[data-profile-menu]');
  if (!state.ui.profileMenu) {
    trigger?.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('profile-menu-open');
    return;
  }
  root.insertAdjacentHTML('afterend', renderProfileDropdown());
  trigger?.setAttribute('aria-expanded', 'true');
  document.documentElement.classList.add('profile-menu-open');
}

function scorePost(p) { return Number(p.trendingScore || 0) || Number(p.likeCount || 0) * 2 + Number(p.commentCount || 0) * 3; }

function postBelongsToUser(post, userId) {
  const target = String(userId || '').trim();
  if (!target) return false;
  const ids = [
    post?.authorId, post?.firebaseUid, post?.userId, post?.uid, post?.ownerId,
    post?.createdBy, post?.authorUid, post?.user?.uid, post?.author?.uid
  ].map(value => String(value || '').trim()).filter(Boolean);
  return ids.includes(target);
}

function getFilteredPosts(tab = state.activeFeedTab) {
  const posts = [...state.posts];
  if (tab === 'trending') return posts.sort((a,b) => scorePost(b) - scorePost(a));
  if (tab === 'saved') return posts.filter(p => reactionState.saved.has(p.id));
  if (tab === 'liked') return posts.filter(p => reactionState.liked.has(p.id));
  return posts;
}

function postCard(post) {
  const liked = reactionState.liked.has(post.id);
  const saved = reactionState.saved.has(post.id);
  const title = String(post.title || '').trim();
  const body = String(post.content || '').trim();
  const heading = body ? communityPostTitle(title, body) : '';
  const published = timestampToDate(post.createdAt);
  const followersOnly = post.visibility === 'followers';
  const authorRoute = `profile/${encodeURIComponent(post.firebaseUid || post.authorId || '')}`;
  const handle = String(post.authorUsername || '').replace(/^@/, '');
  return `<article class="panel post-card social-post-card" data-post-id="${escapeHTML(post.id)}">
    <header class="post-head">
      <button class="social-avatar-button" type="button" data-route="${authorRoute}">${avatar({fullName:post.authorName,photoUrl:post.authorPhotoUrl})}</button>
      <div class="post-head-main">
        <button class="user-name-link" type="button" data-route="${authorRoute}"><b>${escapeHTML(post.authorName || 'Tefsen User')} ${verifiedMark(post.verified,post.role)}</b></button>
        <small>${followersOnly ? `${icon('lock', 13)} Followers only · ` : post.guestPublic === true ? icon('globe', 13) : ''}${handle ? `@${escapeHTML(handle)} · ` : ''}${escapeHTML(published?.toLocaleDateString(undefined, { dateStyle: 'medium' }) || 'Date unavailable')}</small>
      </div>
      <button class="post-menu" type="button" data-post-menu="${escapeHTML(post.id)}" aria-label="Post options">${icon('more',20)}</button>
    </header>
    <div class="post-body" data-route="post/${encodeURIComponent(post.id)}" role="link" tabindex="0" aria-label="Read post">
      ${heading ? `<h3>${escapeHTML(heading)}</h3>` : ''}
      <p>${nl2br((body || title).slice(0,620))}${(body || title).length > 620 ? '…' : ''}</p>
      ${Array.isArray(post.poll?.options) ? '<small class="social-subtle">Poll · Open post to vote or see results</small>' : ''}
      ${(body || title).length > 620 ? '<span class="social-read-more">Read more</span>' : ''}
    </div>
    <footer class="post-actions">
      <button class="action-btn like ${liked ? 'active' : ''}" data-like="${escapeHTML(post.id)}" aria-pressed="${liked}" aria-label="Like post">${icon('heart',21)}<span class="action-count">${formatCount(post.likeCount)}</span></button>
      <button class="action-btn" data-route="post/${encodeURIComponent(post.id)}" aria-label="Read replies">${icon('comment',20)}<span class="action-count">${formatCount(post.commentCount)}</span></button>
      <button class="action-btn ${saved ? 'active' : ''}" data-save="${escapeHTML(post.id)}" aria-label="${saved ? 'Remove saved post' : 'Save post'}">${icon('bookmark',21)}</button>
      ${followersOnly ? '' : `<button class="action-btn" data-share="${escapeHTML(post.id)}" aria-label="Share post">${icon('share',21)}</button>`}
    </footer>
  </article>`;
}
async function renderHome() {
  const following = state.activeFeedTab === 'following';
  const publicPosts = getFilteredPosts(state.activeFeedTab === 'trending' ? 'trending' : 'recent');
  const posts = following ? [
    ...new Map([
      ...publicPosts.filter(post => followingFeed?.authors.has(post.firebaseUid || post.authorId)),
      ...(followingFeed?.posts || [])
    ].map(post => [post.id, post])).values()
  ].sort((a, b) => (timestampToDate(b.createdAt)?.getTime() || b.createdAtMillis || 0) -
    (timestampToDate(a.createdAt)?.getTime() || a.createdAtMillis || 0)) : publicPosts;
  let cards;
  if (following && followingFailed) {
    cards = '<section class="social-empty" role="status"><h2>Couldn’t load your Following feed</h2><p>Check your connection and reload the page.</p></section>';
  } else if (posts.length) {
    cards = posts.map(postCard).join('');
  } else if (!feedHasLoaded || (following && (!followingFeed || followingFeed.loading))) {
    cards = '<section class="social-empty" role="status"><h2>Loading posts…</h2></section>';
  } else if (following) {
    cards = `<section class="social-empty"><div>${icon('user',28)}</div><h2>${followingFeed.authors.size ? 'No posts yet' : 'Find your people'}</h2><p>Posts from people you follow appear here.</p><button class="social-secondary" type="button" data-feed-tab="recent">Explore everyone</button></section>`;
  } else {
    cards = `<section class="social-empty"><div>${icon('message',28)}</div><h2>Start a conversation</h2><p>Share a thought, a question, or something you learned.</p><button class="social-secondary" type="button" data-action="compose">Write a post</button></section>`;
  }
  const content = `${demoBanner()}
    <div class="social-feed-tabs" role="group" aria-label="Feed selection">
      <button type="button" class="${following ? '' : 'active'}" data-feed-tab="recent" aria-pressed="${!following}">Public feed</button>
      <button type="button" class="${following ? 'active' : ''}" data-feed-tab="following" aria-pressed="${following}">Following</button>
    </div>
    ${following ? '' : feedIntroMarkup(true)}
    ${following && followingFeed?.partial ? '<p class="social-subtle" role="status">Some Following posts couldn’t load.</p>' : ''}
    <div class="social-feed-list" aria-live="polite">${cards}</div>`;
  renderShell(content,{right:false});
}
function drawSavedLibraryResults() {
  const list = root.querySelector('[data-saved-results]');
  if (!list) return;
  const posts = savedLibraryPosts(savedLibrarySource, savedFolders, activeSavedFolder, savedSearch, savedOldestFirst);
  const count = root.querySelector('[data-saved-count]');
  count.textContent = `${posts.length} ${posts.length === 1 ? 'bookmark' : 'bookmarks'}`;
  const actions = root.querySelector('[data-folder-actions]');
  if (actions) actions.hidden = !savedFolders.some(folder => folder.id === activeSavedFolder);
  if (posts.length) {
    list.innerHTML = posts.map(post => `<div>${postCard(post)}${folderPickerMarkup(post, savedFolders)}</div>`).join('');
  } else if (savedSearch.trim()) {
    list.innerHTML = emptyState('search', 'No matching posts', 'Try another keyword, name, or @username.');
  } else if (activeSavedFolder === UNFILED_SAVED_FOLDER) {
    list.innerHTML = emptyState('bookmark', 'No unfiled posts', 'New bookmarks appear here until you move them to a folder.');
  } else if (activeSavedFolder) {
    list.innerHTML = emptyState('bookmark', 'This folder is empty', 'Move a saved post into this folder to see it here.');
  } else {
    list.innerHTML = emptyState('bookmark', 'No saved posts yet', 'Save posts to find them again here.');
  }
  normalizeRenderedAccessibility(list);
}

async function renderSavedCommunity() {
  const viewer = state.user.uid;
  const version = ++savedRenderVersion;
  const isCurrent = () => savedRenderVersion === version && state.user?.uid === viewer && currentRoute() === 'saved';
  if (root.querySelector('[data-saved-library]')?.dataset.savedLibrary !== viewer) {
    renderShell('<div class="social-section-heading"><h1>Saved posts</h1></div><section class="social-empty">Loading saved posts…</section>', {right:false});
  }
  try {
    const [loaded, folders] = await Promise.all([
      getSavedCommunityPosts(state.mode, viewer, [...state.posts, ...(followingFeed?.posts || [])]),
      state.mode === 'firebase' ? socialAction(viewer, 'folderList').catch(() => null) : null
    ]);
    if (!isCurrent()) return;
    reactionState.saved=new Set(loaded.savedIds||[]);
    savedFolders = folders?.folders || [];
    savedLibrarySource = loaded.posts || [];
    if (!folders || (activeSavedFolder !== UNFILED_SAVED_FOLDER && !savedFolders.some(folder => folder.id === activeSavedFolder))) {
      activeSavedFolder = null;
    }
    const controls = folders ? foldersMarkup(savedFolders, activeSavedFolder) : state.mode === 'firebase'
      ? '<button class="social-secondary" type="button" data-retry-folders>Retry loading folders</button>' : '';
    if (!root.querySelector('[data-saved-library]')) {
      renderShell(`${demoBanner()}<section class="social-saved" data-saved-library="${escapeHTML(viewer)}">
        <div class="social-section-heading"><h1>Saved posts</h1></div>${profileTabs('saved')}
        <div class="social-folder-controls">
          <label>Search your library <input class="input" type="search" data-saved-search value="${escapeHTML(savedSearch)}" placeholder="Post text, name or @username"></label>
          <label>Sort by <select class="select" data-saved-sort>
            <option value="newest" ${savedOldestFirst ? '' : 'selected'}>Newest posts</option>
            <option value="oldest" ${savedOldestFirst ? 'selected' : ''}>Oldest posts</option>
          </select></label>
        </div>
        <div data-saved-folder-controls></div><p class="social-subtle" data-saved-count role="status"></p>
        <div class="social-feed-list" data-saved-results></div></section>`, {right:false});
    } else {
      const alerts = root.querySelector('.social-mobile-nav [data-route="notifications"]');
      alerts?.querySelector('small')?.remove();
      alerts?.insertAdjacentHTML('beforeend', unreadBadgeMarkup());
    }
    root.querySelector('[data-saved-folder-controls]').innerHTML = controls;
    drawSavedLibraryResults();
  } catch(error) {
    console.error(error);
    if (isCurrent()) {
      renderShell('<section class="social-empty"><h2>Saved posts unavailable</h2><button class="social-secondary" type="button" data-retry-folders>Retry</button></section>',{right:false});
    }
  }
}

function openSavedFolderDialog(action) {
  const folder = savedFolders.find(item => item.id === activeSavedFolder);
  if (action !== 'folderCreate' && !folder) return;
  const removing = action === 'folderDelete';
  const title = removing ? 'Delete folder?' : action === 'folderRename' ? 'Rename folder' : 'New folder';
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal">
    <header class="modal-head"><h2>${title}</h2><button class="close-btn" type="button" data-close-modal aria-label="Close">${icon('close',19)}</button></header>
    <div class="modal-body"><form class="form-grid" data-folder-form="${action}" data-folder-id="${escapeHTML(folder?.id || '')}">
    ${removing ? '<p>Posts in this folder will move to Unfiled and stay saved.</p>' : `<label>Folder name
      <input class="input" name="name" maxlength="40" required value="${escapeHTML(action === 'folderRename' ? folder.name : '')}"></label>`}
    <p class="form-error" data-folder-error></p><button class="btn ${removing ? 'btn-danger' : 'btn-primary'}" type="submit">${removing ? 'Delete folder' : 'Save'}</button>
    </form></div></section></div>`;
}

async function handleSavedFolderForm(form) {
  const user = state.user;
  if (!user || currentRoute() !== 'saved' || form.dataset.pending) return;
  form.dataset.pending = 'true';
  await withButton(form.querySelector('button[type="submit"]'), async () => {
    try {
      const action = form.dataset.folderForm;
      const result = await socialAction(user.uid, action, {
        folderId: form.dataset.folderId || null, name: form.elements.namedItem('name')?.value || ''
      });
      if (state.user !== user || currentRoute() !== 'saved') return;
      activeSavedFolder = result.id || null;
      modalRoot.innerHTML = '';
      await renderSavedCommunity();
    } catch (error) {
      form.querySelector('[data-folder-error]').textContent = humanError(error);
    } finally {
      delete form.dataset.pending;
    }
  });
}
function emptyState(ic, title, text) {
  return `<div class="panel empty-state"><div class="empty-icon">${icon(ic,26)}</div><h3>${escapeHTML(title)}</h3><p>${escapeHTML(text)}</p></div>`;
}

function leavePostDetail() {
  postDetailVersion++;
  clearTimeout(pollDeadlineTimer);
  activeThreadTools = null;
  followerThread = null;
  stopPostAvailability?.(); stopPostAvailability = null;
  stopComments?.(); stopComments = null;
}

async function renderPostDetail(postId, focusReplyId = '') {
  leavePostDetail();
  const version = postDetailVersion;
  const userId = state.user?.uid;
  const isCurrent = () => postDetailVersion === version && state.user?.uid === userId &&
    currentRoute() === 'post' && routeParts()[1] === postId;
  function focusedReply() {
    const field = document.activeElement;
    if (field?.tagName !== 'TEXTAREA' || field.form?.dataset.commentForm !== postId ||
        field.form.dataset.commentOwner !== userId) return null;
    return { value: field.value, start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection };
  }
  let replyFocusBeforeLoad;
  let post = state.posts.find(p => p.id === postId);
  if (!post) {
    replyFocusBeforeLoad = focusedReply();
    renderShell(`<div class="loading-card"></div>`);
    post = await getPost(state.mode, postId, { requireServer: true }).catch(() => null);
  }
  if (!isCurrent()) return;
  const unavailable = () => {
    if (!isCurrent()) return;
    leavePostDetail();
    currentComments = [];
    renderShell(emptyState('info','Post unavailable','It may have been removed or you may not have permission to view it.'));
  };
  if (!post) return unavailable();

  const followersOnly = post.visibility === 'followers';
  if (followersOnly) {
    const author = post.firebaseUid || post.authorId;
    if (post.status !== 'published' || post.hidden || (author !== userId &&
      (followingFailed || (followingFeed && !followingFeed.authors.has(author))))) return unavailable();
    if (author !== userId) followerThread = { author, revoke: unavailable };
    stopPostAvailability = watchPostAvailability(postId, unavailable);
  }

  const legacyStory = post.postType === 'success_story' || post.postType === 'journey_story';
  if (!followersOnly && legacyStory && (post.status !== 'published' || post.visibility !== 'public') &&
      post.authorId !== userId && !adminCapability) return unavailable();

  currentComments = [];
  const title = String(post.title || '').trim();
  const body = String(post.content || '').trim();
  const heading = body ? communityPostTitle(title, body) : '';
  const own = ownsPost(post, userId);
  const tools = { thread: null, pinned: false, busy: false, error: '' };
  let highlighted = false;
  function renderPoll() {
    if (!isCurrent()) return;
    const region = root.querySelector('[data-thread-poll]');
    if (!region) return;
    const poll = tools.thread?.poll;
    const hadFocus = region.contains(document.activeElement);
    const now = Date.now();
    region.innerHTML = pollMarkup(poll, now);
    if (hadFocus) {
      (region.querySelector('[data-thread-action="refresh-poll"]') || region.querySelector('h2'))?.focus({ preventScroll: true });
    }
    clearTimeout(pollDeadlineTimer);
    const remaining = poll?.closesAtMillis - now;
    if (!poll?.closed && remaining > 0) pollDeadlineTimer = setTimeout(renderPoll, remaining);
  }
  function focusReply(id) {
    const row = document.getElementById(`reply-${id}`);
    if (!row) return false;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center' });
    return true;
  }
  async function loadTools() {
    if (state.mode !== 'firebase') return;
    try {
      const [thread, pin] = await Promise.all([
        socialAction(userId, 'thread', { postId }),
        own ? socialAction(userId, 'pinGet', { targetUid: userId }).catch(() => null) : null
      ]);
      if (!isCurrent()) return;
      tools.thread = thread;
      tools.pinned = pin?.postId === postId;
      tools.error = '';
    } catch (error) {
      if (!isCurrent()) return;
      tools.error = humanError(error);
    }
    draw();
  }
  const replyContext = () => {
    const target = replyTarget?.postId === postId ? replyTarget.id : null;
    const reply = target && currentComments.find(row => row.id === target);
    return { target, label: reply ? `Replying to ${reply.authorName || 'a member'} · ${reply.content.slice(0, 110)}` : 'Earlier reply unavailable' };
  };
  const draw = () => {
    const replyFocus = focusedReply() || (document.activeElement === document.body ? replyFocusBeforeLoad : null);
    const focusedLinkedReply = focusReplyId && document.activeElement?.id === `reply-${focusReplyId}`;
    replyFocusBeforeLoad = null;
    const liked = reactionState.liked.has(post.id), saved = reactionState.saved.has(post.id);
    const guestVisible = !followersOnly && post.guestPublic === true;
    const { target, label } = replyContext();
    const content = `<div class="social-conversation-header"><button type="button" class="public-icon" data-back aria-label="Back">${icon('arrow-left',22)}</button><h1>Conversation</h1><button type="button" class="public-icon" data-jump-replies aria-label="Jump to replies">${icon('comment',21)}</button></div>
      <div class="signal-panel public-conversation">
      <div class="public-conversation-label">${signalArtwork()}${icon(followersOnly ? 'lock' : guestVisible ? 'globe' : 'message', 15)} ${followersOnly ? 'Followers only' : guestVisible ? 'Public post' : 'Original post'}</div>
      <article class="panel detail-card">
        <header class="post-head"><button class="avatar-route-button" type="button" data-route="profile/${encodeURIComponent(post.authorId || '')}">${avatar({fullName:post.authorName,photoUrl:post.authorPhotoUrl})}</button><div class="post-head-main"><button class="user-name-link" type="button" data-route="profile/${encodeURIComponent(post.authorId || '')}"><b>${escapeHTML(post.authorName)} ${verifiedMark(post.verified, post.role)}</b></button><small>${rolePill(post.role)}${relativeTime(post.createdAt)}</small></div><button class="post-menu" data-post-menu="${escapeHTML(post.id)}">${icon('more',20)}</button></header>
        <div class="post-body">${heading ? `<h2>${escapeHTML(heading)}</h2>` : ''}<p>${nl2br(body || title)}</p></div>
        <footer class="post-actions"><button class="action-btn like ${liked?'active':''}" data-like="${escapeHTML(post.id)}" aria-label="Like post" aria-pressed="${liked}"><span class="action-icon">${icon('heart',17)}</span><span class="action-count">${formatCount(post.likeCount)}</span></button><button class="action-btn" aria-label="Replies"><span class="action-icon">${icon('comment',17)}</span><span class="action-count">${formatCount(currentComments.length || post.commentCount)}</span></button>${followersOnly ? '' : `<button class="action-btn ${saved?'active':''}" data-save="${escapeHTML(post.id)}"><span>${icon('bookmark',17)}</span>${saved?'Saved':'Save'}</button><button class="action-btn" data-share="${escapeHTML(post.id)}"><span>${icon('share',17)}</span>Share</button>`}</footer>
      </article></div>
      <div data-thread-poll></div>
      ${tools.thread ? `<div class="social-thread-tools">
        <button class="social-secondary" type="button" data-thread-action="mute">${tools.thread.muted ? 'Unmute conversation' : 'Mute conversation'}</button>
        ${own ? `<button class="social-secondary" type="button" data-thread-action="pin">${tools.pinned ? 'Unpin from profile' : 'Pin to profile'}</button>` : ''}</div>` : ''}
      ${tools.error ? `<p role="status">${escapeHTML(tools.error)}</p>${!tools.thread ? '<button type="button" class="social-secondary" data-thread-action="retry">Retry conversation tools</button>' : ''}` : ''}
      <div class="answers-head" id="conversation-replies" tabindex="-1"><h2>${guestVisible ? 'Public replies' : 'Replies'}</h2><span class="social-reply-count" aria-label="${currentComments.length} replies">${currentComments.length}</span></div>
      <div class="social-reply-list">${currentComments.length ? currentComments.map(answer => answerCard(answer, replyIndex.get(answer.replyToId), guestVisible && validPublicEntryId(postId))).join('') : emptyState('comment','No replies yet','Be the first to reply.')}</div>
      <section class="panel answer-form"><form data-comment-form="${escapeHTML(post.id)}" data-comment-owner="${escapeHTML(userId)}" data-guest-public="${guestVisible}" data-reply-target="${escapeHTML(target || '')}">
        <div class="social-reply-context" data-reply-context ${target ? '' : 'hidden'}><span>${escapeHTML(label)}</span><button type="button" class="social-secondary" data-clear-reply-target>Clear</button></div>
        <textarea class="textarea" name="content" aria-label="Your reply" placeholder="${guestVisible ? 'Public reply' : 'Write a reply'}" required maxlength="1000">${escapeHTML(loadDraft(localStorage, state.user.uid, post.id))}</textarea>
        <div class="social-mention-results" data-mention-results aria-label="Suggested people"></div>
        <div class="social-reply-actions"><small>${guestVisible ? 'Anyone can read your reply.' : 'Be clear and respectful.'}</small><button class="signal-primary" type="submit">Send ${icon('send',17)}</button></div>
      </form></section>`;
    renderShell(content);
    renderPoll();
    if (replyFocus) {
      const field = root.querySelector('[data-comment-form] textarea');
      field.value = replyFocus.value;
      field.focus({ preventScroll: true });
      field.setSelectionRange(replyFocus.start, replyFocus.end, replyFocus.direction);
      if (!field.readOnly) queueMentionSuggestions(field, userId);
    } else if (focusReplyId && (!highlighted || focusedLinkedReply)) requestAnimationFrame(() => {
      if (isCurrent() && (!highlighted || focusedLinkedReply)) highlighted = focusReply(focusReplyId);
    });
  };
  let replyIndex = new Map();
  activeThreadTools = {
    focusReply,
    async update(button, action) {
      if (!isCurrent() || tools.busy) return;
      tools.busy = true;
      tools.error = '';
      await withButton(button, async () => {
        try {
          if (action === 'retry') { await loadTools(); return; }
          if (!tools.thread) return;
          if (action === 'mute') {
            const result = await socialAction(userId, 'mute', { postId, enabled: !tools.thread.muted });
            tools.thread.muted = result.muted;
          } else if (action === 'pin' && own) {
            const result = await socialAction(userId, 'pinSet', { postId: tools.pinned ? null : postId, expectedPostId: postId });
            tools.pinned = result.postId === postId;
          } else if (action === 'vote') {
            const result = await socialAction(userId, 'vote', { postId, selected: Number(button.dataset.pollVote) });
            tools.thread.poll = result.poll;
          } else if (action === 'refresh-poll') {
            const result = await socialAction(userId, 'thread', { postId });
            tools.thread.poll = result.poll;
          }
        } catch (error) {
          if (action === 'vote' || action === 'refresh-poll') {
            if (isCurrent()) toast(humanError(error), 'error');
          } else {
            tools.error = humanError(error);
          }
        } finally {
          tools.busy = false;
          if (action === 'vote' || action === 'refresh-poll') {
            renderPoll();
          } else if (isCurrent()) {
            draw();
          }
        }
      });
    }
  };
  draw();
  void loadTools();
  stopComments = subscribeComments(state.mode, postId, comments => {
    if (!isCurrent()) return;
    currentComments = comments;
    replyIndex = new Map(comments.map(reply => [reply.id, reply]));
    draw();
  }, error => {
    if (!isCurrent()) return;
    if (followersOnly && error.code === 'permission-denied') unavailable();
    else toast(humanError(error), 'error');
  }, { confirmedOnly: followersOnly, linkedReplyId: validPublicEntryId(focusReplyId) ? focusReplyId : null });
}

function answerCard(answer, parent, shareable) {
  const user = { fullName: answer.authorName || answer.userName || 'Tefsen User', photoUrl: answer.authorPhotoUrl || answer.profileImageUrl || '' };
  const authorId = answer.authorId || answer.userId || answer.uid || '';
  const avatarHtml = authorId ? `<button class="avatar-route-button" type="button" data-route="profile/${encodeURIComponent(authorId)}">${avatar(user,'sm')}</button>` : avatar(user,'sm');
  const nameHtml = authorId ? `<button class="user-name-link" type="button" data-route="profile/${encodeURIComponent(authorId)}"><b>${escapeHTML(user.fullName)} ${verifiedMark(answer.verified || answer.authorVerified, answer.role || answer.authorRole)}</b></button>` : `<b>${escapeHTML(user.fullName)} ${verifiedMark(answer.verified || answer.authorVerified, answer.role || answer.authorRole)}</b>`;
  const context = parent ? `<button type="button" class="social-reply-parent" data-focus-reply="${escapeHTML(parent.id)}">Replying to ${escapeHTML(parent.authorName || 'a member')} · ${escapeHTML((parent.content || '').slice(0, 110))}</button>`
    : answer.replyToId ? '<small>Earlier reply unavailable</small>' : '';
  const share = shareable && answer.guestPublic === true && answer.hidden !== true &&
    answer.visibilityStatus === 'VISIBLE' && validPublicEntryId(answer.id)
    ? `<button type="button" class="social-secondary" data-share-reply="${answer.id}">Copy reply link</button>` : '';
  return `<article class="panel answer-card" id="reply-${escapeHTML(answer.id)}" tabindex="-1"><header class="post-head">${avatarHtml}<div class="post-head-main">${nameHtml}<small>${rolePill(answer.role || answer.authorRole)}${relativeTime(answer.createdAt)}</small></div></header>${context}<p>${nl2br(answer.content || answer.text || '')}</p><div class="social-thread-tools"><button type="button" class="social-secondary" data-pick-reply="${escapeHTML(answer.id)}">Reply</button>${share}</div></article>`;
}

async function refreshNotificationCenterData() {
  if(!state.user?.uid) return buildNotificationCenterModel();
  const [activityNotifications,readIds]=await Promise.all([
    getNotifications(state.mode,state.user.uid).catch(()=>[]),
    getSyncedNotificationReadIds(state.mode,state.user.uid).catch(()=>getNotificationReadIds(state.user.uid))
  ]);
  const model=applyNotificationPreferences(buildNotificationCenterModel({
    activityNotifications,
    readIds
  }),currentUserSettings);
  setState({notifications:model.items,unreadCount:model.unreadCount});
  return model;
}
function notificationIconName(n) {
  if(n.type==='reply') return 'comment';
  if(n.type==='like') return 'heart';
  return 'bell';
}

function notification21Item(n) {
  const time=n.timeLabel || (n.createdAt ? relativeTime(n.createdAt) : '');
  return `<button class="notification21-item ${n.read?'read':'unread'} priority-${escapeHTML(n.priority||'info')}" type="button"
    data-notification="${escapeHTML(n.id)}" data-notification-route="${escapeHTML(n.route||'')}">
    <span class="notification21-icon">${icon(notificationIconName(n),18)}</span>
    <span class="notification21-copy">
      ${time ? `<span class="notification21-meta"><small>${escapeHTML(time)}</small></span>` : ''}
      <strong>${escapeHTML(n.title||'Tefsen update')}</strong>
      <p>${escapeHTML(n.message||'')}</p>
    </span>
    ${n.read?'':'<span class="notification21-dot" aria-label="Unread"></span>'}
  </button>`;
}

async function renderNotifications() {
  const userId = state.user?.uid;
  renderShell('<div class="social-notifications"><h1>Notifications</h1><p class="social-subtle">Loading community activity…</p></div>',{right:false});
  try {
    const model = await refreshNotificationCenterData();
    if (state.user?.uid !== userId || currentRoute() !== 'notifications') return;
    const activity = model.sections?.activity || [];
    renderInbox(activity);
  } catch (error) {
    console.error(error);
    if (state.user?.uid === userId && currentRoute() === 'notifications') renderShell('<section class="social-empty"><h2>Notifications unavailable</h2><button class="social-secondary" type="button" data-inbox-retry>Retry inbox</button></section>',{right:false});
  }
}

function renderInbox(activity) {
  const unread = activity.filter(item => !item.read);
  const visible = unreadAlertsOnly ? unread : activity;
  const content = `${demoBanner()}<section class="social-notifications"><div class="social-section-heading"><h1>Notifications</h1></div>
      <section class="signal-panel social-inbox-summary">${signalArtwork()}<h2>${unread.length} unread</h2>
        ${unread.length ? '<button class="signal-outline" type="button" data-notifications-mark-all>Mark all read</button>' : ''}
      </section>
      <div class="signal-segment" role="group" aria-label="Notification filter">
        <button type="button" data-inbox-filter="all" aria-pressed="${!unreadAlertsOnly}">All (${activity.length})</button>
        <button type="button" data-inbox-filter="unread" aria-pressed="${unreadAlertsOnly}">Unread (${unread.length})</button>
      </div>
      ${visible.length ? `<div class="social-notification-list">${visible.map(notification21Item).join('')}</div>`
      : `<div class="social-empty social-alert-empty"><div>${icon('bell',30)}</div><h2>${unreadAlertsOnly ? 'No unread notifications' : 'You’re all caught up'}</h2>
        ${unreadAlertsOnly && activity.length ? '<button class="social-secondary" type="button" data-inbox-filter="all">See all notifications</button>' : '<p>Replies and activity from your community will appear here.</p>'}</div>`}
    </section>`;
    renderShell(content,{right:false});
}
function profileTabs(current = 'posts') {
  return `<nav class="signal-segment social-profile-tabs" aria-label="Your profile views">
    <a href="#/profile" ${current === 'posts' ? 'aria-current="page"' : ''}>${icon('message',17)} Posts</a>
    <a href="#/saved" ${current === 'saved' ? 'aria-current="page"' : ''}>${icon('bookmark',17)} Saved</a>
  </nav>`;
}

async function renderProfile(userId = '') {
  const currentUserId = state.user.uid;
  const version = ++profileRenderVersion;
  const own = !userId || userId === currentUserId;
  let profile = state.profile;
  let followStatus = null;
  if (!own) {
    profile = await getUserById(state.mode,userId,{ fresh: true }).catch(()=>null);
    if (profile && state.mode === 'firebase') {
      followStatus = await getProfileFollowStatus(currentUserId, userId).catch(() => null);
    }
    if (version !== profileRenderVersion || state.user?.uid !== currentUserId || currentRoute() !== 'profile' || routeParts()[1] !== userId) return;
    profile ||= {uid:userId,fullName:'Tefsen User',role:'Student'};
  }
  const followLabel = { none: 'Follow', following: 'Unfollow', requested: 'Cancel follow request' }[followStatus];
  const followPending = followRequests.has(`${currentUserId}:${userId}`);
  let pinned = null;
  if (profile?.uid && state.mode === 'firebase') {
    const pin = await socialAction(currentUserId, 'pinGet', { targetUid: profile.uid }).catch(() => null);
    if (pin?.postId) pinned = await getPost(state.mode, pin.postId, { requireServer: true }).catch(() => null);
    if (version !== profileRenderVersion || state.user?.uid !== currentUserId || currentRoute() !== 'profile') return;
    if (pinned?.hidden || pinned && pinned.status !== 'published') pinned = null;
  }
  const posts = state.posts.filter(p => p.id !== pinned?.id && postBelongsToUser(p, profile?.uid || '') && isPublicProfileActivity(p));
  const displayName=profile?.fullName || profile?.displayName || 'Tefsen User';
  const handle=profile?.username ? '@'+String(profile.username).replace(/^@/,'') : '';
  const accountDate = timestampToDate(profile?.accountCreatedAtMillis || profile?.createdAt);
  const joined = accountDate ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(accountDate) : '';
  const school = profile?.university || profile?.school;
  const stats = [['Posts', posts.length], ['Followers', profile?.followerCount], ['Following', profile?.followingCount]];
  const content = `${demoBanner()}<section class="social-profile">
    <div class="social-section-heading"><h1>${own?'Your profile':'Profile'}</h1>${own?`<button class="social-icon-button" type="button" data-route="settings" aria-label="Settings">${icon('settings',22)}</button>`:''}</div>
    ${own ? profileTabs() : ''}
    <div class="signal-panel social-profile-overview">
      <div class="social-profile-identity">${signalArtwork()}
        <div class="social-profile-top"><div class="social-profile-avatar">${avatar(profile,'lg')}</div>
          <div><h2>${escapeHTML(displayName)} ${verifiedMark(profile?.verified,profile?.role)}</h2>
            ${handle ? `<p class="social-handle">${escapeHTML(handle)}</p>` : ''}
            ${joined ? `<p class="social-joined">Joined ${escapeHTML(joined)}</p>` : ''}
          </div>
        </div>
        <div class="social-profile-actions">
          ${profile?.isPrivate === true ? `<span>${icon('lock', 13)} Private</span>` : ''}
          ${followLabel ? `<button class="social-secondary" type="button" data-profile-follow="${escapeHTML(userId)}" data-follow-action="${followStatus === 'none'}" ${followPending ? 'disabled' : ''}>${followPending ? 'Please wait…' : followLabel}</button>` : ''}
          ${own ? `<button class="social-secondary" type="button" data-edit-profile>${icon('edit',16)} Edit profile</button>`
            : '<button class="social-secondary" type="button" data-profile-activity-jump>View posts</button>'}
        </div>
      </div>
      <div class="social-profile-details">
        ${school ? `<p class="social-school">${icon('globe',16)} ${escapeHTML(school)}</p>` : ''}
        ${profile?.bio ? `<p class="social-bio">${escapeHTML(profile.bio)}</p>` : ''}
        <div class="social-profile-stats">${stats.filter(([, value]) => Number.isSafeInteger(value) && value >= 0)
          .map(([label, value]) => `<span><strong>${formatCount(value)}</strong>${label}</span>`).join('')}</div>
      </div>
    </div>
    ${own?`<button type="button" data-route="subscription" class="social-plus-card"><span>${icon('check',24)}</span><span><strong>Tefsen Verification</strong><small>Explore badges and longer posts.</small></span>${icon('arrow-right',20)}</button>`:''}
    <div class="social-feed-list" id="profile-public-activity">
      ${pinned ? `<section aria-label="Pinned post"><p class="social-subtle">Pinned post</p>${postCard(pinned)}</section>` : ''}
      ${posts.length ? posts.map(postCard).join('') : pinned ? '' : `<section class="social-empty"><h2>No posts yet.</h2>${own?'<button class="social-secondary" type="button" data-action="compose">Create your first post</button>':''}</section>`}
    </div>
  </section>`;
  renderShell(content,{right:false});
}

async function handleProfileFollow(button) {
  const actor = state.user;
  const targetUid = button.dataset.profileFollow;
  if (state.mode !== 'firebase' || !actor || !targetUid || actor.uid === targetUid) return;
  const key = `${actor.uid}:${targetUid}`;
  if (followRequests.has(key)) return;
  followRequests.add(key);
  button.disabled = true;
  button.textContent = 'Please wait…';
  try {
    const status = await setCommunityFollow(targetUid, button.dataset.followAction === 'true');
    if (state.user === actor && status === 'requested') toast('Follow request sent.', 'success');
  } catch (error) {
    if (state.user === actor) toast(humanError(error), 'error');
  } finally {
    followRequests.delete(key);
    if (state.user === actor && currentRoute() === 'profile' && routeParts()[1] === targetUid) {
      await renderProfile(targetUid);
    }
  }
}
async function renderSubscription() {
  const policy=getWebPostingPolicy(state.profile||{},{admin:adminCapability});
  let usage={textPosts:0};
  try{usage=await getDailyPostUsage(state.mode,state.user.uid)}catch{}
  const isPlus=policy.subscribed===true;
  const limit=Number.isFinite(policy.dailyTextPosts)?String(policy.dailyTextPosts):'Unlimited';
  const content=`${demoBanner()}<section class="social-subscription"><div class="social-section-heading"><h1>Tefsen Verification</h1></div><div class="signal-panel social-plan">${signalArtwork()}<h2>${isPlus?'Active subscription':'More room for your ideas'}</h2><p>Your current plan allows ${limit} text posts per day.</p><div class="social-plan-metrics"><span><strong>${usage.textPosts||0}</strong> Text posts today</span><span><strong>${limit}</strong> Daily text-post allowance</span></div><a class="social-plan-action" href="${isPlus?GOOGLE_PLAY_SUBSCRIPTIONS_URL:GOOGLE_PLAY_APP_URL}" target="_blank" rel="noopener noreferrer">${isPlus?'Manage on Google Play':'View Tefsen on Google Play'}</a><small>Google Play shows current prices and subscription terms.</small></div></section>`;
  renderShell(content,{right:false});
}
function settingsToggleMarkup(key, checked, label) {
  return `<button class="settings25-toggle ${checked ? 'active' : ''}" type="button" data-settings-toggle="${key}" aria-label="${escapeHTML(label)}" aria-pressed="${checked}"></button>`;
}

function settingsThemeMarkup(selected = 'system') {
  return `<div class="settings25-theme-options" role="radiogroup" aria-label="Appearance">
    ${APPEARANCE_OPTIONS.map(([value,label,detail]) => `<button class="settings25-theme-choice ${selected === value ? 'active' : ''}" type="button" data-settings-theme="${value}" role="radio" aria-checked="${selected === value}">
      <span class="appearance-swatch" data-swatch="${value}" aria-hidden="true"></span>
      <span><b>${label}</b><small>${detail}</small></span>
    </button>`).join('')}
  </div>`;
}

function quickThemeButtonMarkup() {
  return `<button class="icon-button theme-quick-button" type="button" data-open-appearance aria-label="Appearance">${icon('palette', 22)}</button>`;
}

function openAppearance() {
  const selected = currentUserSettings.theme;
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal appearance-dialog">
    <header class="modal-head"><h2>Appearance</h2><button class="close-btn" data-close-modal>${icon('close', 20)}</button></header>
    <div class="modal-body"><fieldset class="appearance-options"><legend class="sr-only">Choose a theme</legend>
      ${APPEARANCE_OPTIONS.map(([value, label, detail]) => `<label class="appearance-option">
        <input type="radio" name="appearance" value="${value}" data-appearance-option ${selected === value ? 'checked autofocus' : ''}>
        <span class="appearance-swatch" data-swatch="${value}" aria-hidden="true"></span>
        <span><strong>${label}</strong><small>${detail}</small></span>
      </label>`).join('')}
    </fieldset></div>
  </section></div>`;
}

async function persistCurrentSettings(patch = {}) {
  const userId = state.user.uid;
  const next = normalizeUserSettings(
    { ...currentUserSettings, ...patch },
    { timeZone: browserTimeZone() }
  );
  if (isDevicePalette(patch.theme)) {
    currentUserSettings = writeSettingsCache(userId, next);
    applyRuntimeSettings(currentUserSettings);
    return { ...currentUserSettings, __localOnly: true };
  }
  const saved = await saveUserSettings(state.mode, userId, next);
  if (state.user?.uid !== userId) return saved;
  const localOnly = saved?.__localOnly === true;
  currentUserSettings = normalizeUserSettings(saved, { timeZone: browserTimeZone() });
  applyRuntimeSettings(currentUserSettings);
  return { ...currentUserSettings, __localOnly:localOnly };
}

async function handleSettingsPreferencesSave(form) {
  const fd = new FormData(form);
  const submit = form.querySelector('button[type="submit"]');
  const status = form.querySelector('[data-settings-save-state]');
  if (status) status.textContent = 'Saving…';
  await withButton(submit, async () => {
    try {
      await persistCurrentSettings({
        region:String(fd.get('region') || '').trim(),
        timeZone:String(fd.get('timeZone') || browserTimeZone()).trim()
      });
      if (status) status.textContent = 'Saved';
      toast('Preferences saved.', 'success');
      renderSettings();
    } catch (error) {
      if (status) status.textContent = 'Couldn’t save';
      toast(humanError(error), 'error');
    }
  });
}

function renderSettings() {
  const p = state.profile || {};
  const model = buildSettingsModel({ profile:p, user:state.user || {}, settings:currentUserSettings, adminAuthorized:adminCapability });
  const s = model.settings;
  const privacyIdentity = {
    fullName:model.identity.name,
    email:model.identity.email,
    username:p.username || ''
  };
  const deletionRequestHref = buildPrivacyRequestMailto('deletion', privacyIdentity);
  const accessRequestHref = buildPrivacyRequestMailto('access', privacyIdentity);
  const portabilityRequestHref = buildPrivacyRequestMailto('portability', privacyIdentity);
  const tabButton = (id, label) => `<button class="${settingsTab === id ? 'active' : ''}" type="button" data-settings-tab="${id}" role="tab" aria-selected="${settingsTab === id}">${label}</button>`;
  const panelClass = id => `settings25-panel ${settingsTab === id ? 'active' : ''}`;
  const providerIsPassword = model.identity.provider === 'Email and password';

  const overview = `
    <section class="${panelClass('overview')}" data-settings-panel="overview" role="tabpanel">
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Account overview</h2><p>Your private account controls are kept separate from your public profile.</p></div><button class="btn btn-secondary" type="button" data-route="profile">Open public profile</button></div>
        <div class="settings25-identity">
          <div class="settings25-fact"><small>Primary email</small><strong>${escapeHTML(model.identity.email || 'No email available')}</strong></div>
          <div class="settings25-fact"><small>Sign-in provider</small><strong>${escapeHTML(model.identity.provider)}</strong></div>
          <div class="settings25-fact"><small>Email status</small><strong>${model.identity.emailVerified ? 'Verified' : 'Not verified / provider managed'}</strong></div>
          <div class="settings25-fact"><small>Current plan</small><strong>${escapeHTML(model.plan.label)}</strong></div>
        </div>
      </article>
      <article class="settings25-card">
        <div class="settings25-plan"><div><span class="section-kicker">PLAN & BILLING</span><strong>${escapeHTML(model.plan.label)}</strong><p>${model.plan.admin ? 'Administrative access is controlled by Tefsen authorization.' : model.plan.subscribed ? 'Your existing Tefsen subscription is active on this account.' : 'Your account currently uses the free plan.'}</p></div><button class="btn btn-secondary" type="button" data-route="subscription">View subscription</button></div>
      </article>
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Public profile is edited separately</h2><p>Name, username, bio and profile photo belong to your public identity. Your saved posts and account settings are private.</p></div><button class="btn btn-primary" type="button" data-edit-profile>Edit public profile</button></div>
      </article>
    </section>`;

  const preferences = `
    <section class="${panelClass('preferences')}" data-settings-panel="preferences" role="tabpanel">
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Web experience</h2><p>These preferences are saved to your private Tefsen account and restored only for you.</p></div></div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>Compact Community cards</b><p>Reduce vertical spacing in public Community discussions.</p></div>${settingsToggleMarkup('compactFeed',s.compactFeed,'Compact Community cards')}</div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>Reduced motion</b><p>Minimize nonessential animations and transitions across Tefsen Web.</p></div>${settingsToggleMarkup('reducedMotion',s.reducedMotion,'Reduced motion')}</div>
      </article>
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Appearance & language</h2><p>Choose a theme or follow your device’s setting.</p></div></div>
        ${settingsThemeMarkup(s.theme)}
        <div class="settings25-identity settings25-language-fact">
          <div class="settings25-fact"><small>Current appearance</small><strong>${escapeHTML(appearanceLabel(s.theme))}</strong></div>
          <div class="settings25-fact"><small>Interface language</small><strong>English</strong></div>
        </div>
      </article>
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Region & time zone</h2><p>Choose your region and time zone.</p></div></div>
        <form class="settings25-form" data-settings-preferences-form>
          <div class="settings25-form-grid">
            <div class="field"><label for="settings-region">Country / region</label><input id="settings-region" class="input" name="region" maxlength="80" value="${escapeHTML(s.region)}" placeholder="Optional"><small>Used only as your private preference context.</small></div>
            <div class="field"><label for="settings-timezone">Time zone</label><input id="settings-timezone" class="input" name="timeZone" maxlength="100" value="${escapeHTML(s.timeZone || browserTimeZone())}"><small>Example: Asia/Colombo, Europe/London, America/New_York.</small></div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Save region settings</button><span class="settings25-saved" data-settings-save-state></span></div>
        </form>
      </article>
    </section>`;

  const notifications = `
    <section class="${panelClass('notifications')}" data-settings-panel="notifications" role="tabpanel">
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Notification preferences</h2><p>These controls affect the real Tefsen notification center. Turning a category off removes those supported alerts from your notification view.</p></div><button class="btn btn-secondary" type="button" data-route="notifications">Open Notifications</button></div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>Community activity</b><p>Supported replies, likes and public Community activity records for your posts.</p></div>${settingsToggleMarkup('notificationCommunityActivity',s.notificationCommunityActivity,'Community activity notifications')}</div>
      </article>
      <article class="settings25-card"><div class="settings25-security-note"><b>Essential account and security messages are not disabled here.</b> If Tefsen needs to communicate an important account or safety issue, it should not be hidden behind an engagement preference.</div></article>
    </section>`;

  const privacy = `
    <section class="${panelClass('privacy')}" data-settings-panel="privacy" role="tabpanel">
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Privacy boundaries</h2><p>A simple view of what stays in your account and what can be visible when you deliberately publish it.</p></div></div>
        <div class="settings25-privacy-grid">
          <div class="settings25-privacy-box"><span>PRIVATE TO YOUR ACCOUNT</span><ul class="settings25-list">${model.privacy.privateItems.map(item=>`<li>${escapeHTML(item)}</li>`).join('')}</ul></div>
          <div class="settings25-privacy-box"><span>POTENTIALLY PUBLIC</span><ul class="settings25-list">${model.privacy.publicItems.map(item=>`<li>${escapeHTML(item)}</li>`).join('')}</ul></div>
        </div>
      </article>
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Privacy documents & requests</h2><p>Read Tefsen’s published privacy information or start a privacy request from your signed-in account. Requests open your email app; nothing is sent automatically.</p></div></div>
        <div class="account-actions">
          <a class="btn btn-secondary" href="../privacy-policy/">Privacy policy</a>
          <a class="btn btn-secondary" href="${escapeHTML(accessRequestHref)}">Request access to my data</a>
          <a class="btn btn-secondary" href="${escapeHTML(portabilityRequestHref)}">Request portable data</a>
          <a class="btn btn-secondary" href="../delete-account/">Account deletion information</a>
        </div>
      </article>
    </section>`;

  const security = `
    <section class="${panelClass('security')}" data-settings-panel="security" role="tabpanel">
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Sign-in & security</h2><p>Tefsen shows the authentication method attached to this session without exposing internal Firebase identifiers.</p></div></div>
        <div class="settings25-identity">
          <div class="settings25-fact"><small>Provider</small><strong>${escapeHTML(model.identity.provider)}</strong></div>
          <div class="settings25-fact"><small>Email</small><strong>${escapeHTML(model.identity.email || 'Unavailable')}</strong></div>
        </div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>Password management</b><p>${providerIsPassword ? 'This account uses email/password authentication. Tefsen can send a secure password-reset email.' : `Your password is managed by ${escapeHTML(model.identity.provider)}. Tefsen does not have access to that provider password.`}</p></div>${providerIsPassword ? '<button class="btn btn-secondary" type="button" data-settings-reset-password>Send reset email</button>' : '<span class="settings25-status good">Provider managed</span>'}</div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>Current session</b><p>Signing out removes this authenticated session. Private caches are keyed by account so another signed-in member does not inherit your settings.</p></div><button class="btn btn-secondary" type="button" data-logout>Sign out</button></div>
      </article>
      <article class="settings25-card settings25-danger">
        <div class="settings25-card-head"><div><h2>Account deletion</h2><p>Tefsen Web does not delete the account immediately from this browser. You can review the deletion scope and timeline, then send a verified deletion request to Tefsen support.</p></div></div>
        <div class="settings25-security-note"><b>Google Play subscriptions are separate.</b> Deleting your Tefsen account does not automatically cancel a Google Play subscription. Cancel it in Google Play if you no longer want renewal charges.</div>
        <div class="account-actions">
          <a class="btn btn-secondary" href="../delete-account/">Review deletion details</a>
          <a class="btn btn-danger" href="${escapeHTML(deletionRequestHref)}">Request account deletion</a>
        </div>
      </article>
    </section>`;

  const content = `${demoBanner()}<div class="settings25-page">
    <section class="settings25-hero">
      <div class="settings25-hero-main">${avatar(p,'lg')}<div class="settings25-hero-copy"><span>ACCOUNT CONTROL CENTER</span><h1>${escapeHTML(model.identity.name)}</h1><p>Manage private preferences, notifications, privacy, security and your Tefsen plan from one place.</p></div></div>
      <div class="settings25-hero-actions"><button class="btn btn-secondary" type="button" data-route="profile">Public profile</button><button class="btn btn-primary" type="button" data-route="subscription">Plan & billing</button></div>
    </section>
    <div class="settings25-grid">
      <aside class="settings25-nav" role="tablist" aria-label="Settings sections">${tabButton('overview','Overview')}${tabButton('preferences','Preferences')}${tabButton('notifications','Notifications')}${tabButton('privacy','Privacy')}${tabButton('security','Security')}</aside>
      <div>${overview}${preferences}${notifications}${privacy}${security}</div>
    </div>
  </div>`;
  renderShell(content,{wide:true,right:false});
}

function adminReportCard(report) {
  const active=['open','in_review'].includes(report.status);
  const sourceLabel=report.source==='support_requests'?'Legacy report':'Canonical report';
  const created=report.createdAt ? relativeTime(report.createdAt) : '';
  return `<article class="admin-row moderation27-row">
    <div>
      <div class="moderation27-meta">
        <span class="admin-status ${report.status==='open'?'pending':report.status==='in_review'?'stale':'fresh'}">${escapeHTML(report.status.replace('_',' '))}</span>
        <span class="report-chip">${escapeHTML(sourceLabel)}</span>
        <span class="report-chip">${escapeHTML(report.reason)}</span>
        ${created?`<small>${escapeHTML(created)}</small>`:''}
      </div>
      <h3>${escapeHTML(report.targetTitle||'Reported Community post')}</h3>
      ${report.targetExcerpt?`<p class="moderation27-excerpt">${escapeHTML(report.targetExcerpt)}</p>`:''}
      ${report.details?`<div class="moderation27-details"><b>Reporter context</b><span>${escapeHTML(report.details)}</span></div>`:''}
      ${!active&&report.resolution?`<p class="moderation27-resolution">Outcome: ${escapeHTML(report.resolution.replaceAll('_',' '))}</p>`:''}
    </div>
    <div class="admin-row-actions">
      <button class="btn btn-secondary" type="button" data-route="post/${encodeURIComponent(report.postId)}">Review post</button>
      ${active?`<button class="btn btn-danger" type="button" data-admin-moderation-action="hide_post" data-admin-report-id="${escapeHTML(report.id)}" data-admin-report-source="${escapeHTML(report.source)}">Hide post</button>
      <button class="btn btn-secondary" type="button" data-admin-moderation-action="resolve" data-admin-report-id="${escapeHTML(report.id)}" data-admin-report-source="${escapeHTML(report.source)}">Resolve</button>
      <button class="btn btn-ghost" type="button" data-admin-moderation-action="dismiss" data-admin-report-id="${escapeHTML(report.id)}" data-admin-report-source="${escapeHTML(report.source)}">Dismiss</button>`:''}
    </div>
  </article>`;
}

async function renderAdmin() {
  const userId = state.user?.uid;
  if (!adminCapability) {
    const adminUid = escapeHTML(state.user?.uid || 'Unavailable');
    renderShell(`
      ${emptyState('info','Admin authorization required','Tefsen protects publishing and moderation with a Firebase Auth custom claim. Your public username or profile role cannot grant admin access by itself.')}
      <section class="panel section-card" style="margin-top:16px">
        <div class="panel-title"><div><h2>Secure admin setup</h2><small>Firebase Auth custom claim required</small></div></div>
        <div class="community-banner" style="margin-bottom:14px">
          <b>Signed-in Firebase UID</b><br>
          <code style="display:block;margin-top:8px;word-break:break-all;user-select:all">${adminUid}</code>
        </div>
        <p style="color:var(--muted);line-height:1.7;margin:0">
          Grant this exact Firebase Authentication user the custom claim <code>admin: true</code> from a trusted Firebase Admin SDK environment, then sign out and sign back in so the ID token refreshes. Do not grant admin by matching the username <b>JsJr</b> in browser code.
        </p>
      </section>`, { wide:true, right:false });
    return;
  }

  renderShell(`<header class="page-head"><div><h1>Admin review</h1><p>Loading community reports…</p></div></header><div class="loading-card"></div>`, { wide:true, right:false });
  try {
    const reports = await listAdminReports(state.mode, state.user, state.profile);
    if (state.user?.uid !== userId || currentRoute() !== 'admin') return;
    currentAdminReports = reports;
    const moderationModel=buildModerationQueue(reports);
    const reportsPanel=`<div class="moderation27-panel">
      <section class="moderation27-note">${icon('info',16)}<span>Reports are private moderation signals, not proof that content violates policy. Review the post and context before taking action.</span></section>
      <section class="admin-list">${moderationModel.active.length?moderationModel.active.map(adminReportCard).join(''):'<div class="panel moderation27-note">No active Community reports need review.</div>'}</section>
      ${moderationModel.resolved.length?`<section class="moderation27-history"><header><span class="section-kicker">RECENT OUTCOMES</span><h2>Reviewed reports</h2></header><div class="admin-list">${moderationModel.resolved.slice(0,30).map(adminReportCard).join('')}</div></section>`:''}
    </div>`;

    const appCheckReadiness=buildAppCheckReadiness({
      mode:state.mode,
      siteKey:window.TEFSEN_APPCHECK_SITE_KEY,
      initialized:Boolean(appCheck)
    });
    const hero = `<section class="admin-hero moderation27-hero"><div><span class="section-kicker">TRUST &amp; SAFETY</span><h1>Community moderation</h1><p>Review reports, inspect posts, and record moderation outcomes.</p></div><div class="admin-stats"><div class="admin-stat"><small>Active reports</small><strong>${moderationModel.active.length}</strong></div><div class="admin-stat"><small>Reviewed reports</small><strong>${moderationModel.resolved.length}</strong></div></div></section>`;
    const content = `${demoBanner()}<div class="admin-shell">
      ${state.mode === 'firebase' && appCheckReadiness.state==='missing-key' ? '<div class="community-banner"><b>Launch blocker:</b> Web App Check site key is missing. Configure the reCAPTCHA v3 App Check key, validate real traffic, then enable enforcement service-by-service in Firebase Console.</div>' : ''}
      ${state.mode === 'firebase' && appCheckReadiness.state==='initialization-failed' ? '<div class="community-banner"><b>Launch blocker:</b> An App Check key is configured, but App Check did not initialize in this session. Fix initialization before considering enforcement.</div>' : ''}
      ${state.mode === 'firebase' && appCheckReadiness.state==='client-ready' ? '<div class="community-banner"><b>App Check client initialized.</b> This does not prove enforcement is enabled. Verify valid traffic first, then confirm enforcement separately for Firestore, Storage and other protected Firebase services in Firebase Console.</div>' : ''}
      ${hero}
      ${reportsPanel}
    </div>`;
    renderShell(content,{wide:true,right:false});
  } catch (error) {
    console.error(error);
    if (state.user?.uid === userId && currentRoute() === 'admin') renderShell(emptyState('info','Admin tools unavailable',humanError(error)),{wide:true});
  }
}

async function renderSearch(term = '') {
  const query=String(term||'').trim().slice(0,120);
  state.searchQuery=query;
  activeSearchMode=chooseSearchMode(query,activeSearchMode);
  const generation=++activeSearchGeneration;
  const surface=(content='')=>`${demoBanner()}<section class="social-search"><div class="social-section-heading"><h1>Search</h1></div>
    <form class="social-search-form" data-global-search-form><input class="input" type="search" name="q" value="${escapeHTML(query)}" maxlength="120" placeholder="Search public posts and people…" aria-label="Search public posts and people" autocomplete="off"><button class="social-secondary" type="submit">Search</button></form>
    <div class="social-search-tabs" role="group" aria-label="Search category">
      <button type="button" data-search-mode="people" class="${activeSearchMode==='people'?'active':''}" aria-pressed="${activeSearchMode==='people'}">People</button>
      <button type="button" data-search-mode="posts" class="${activeSearchMode==='posts'?'active':''}" aria-pressed="${activeSearchMode==='posts'}">Posts</button>
    </div>${content}</section>`;
  const searchHint = activeSearchMode === 'people' ? 'Find members by name or @username.' : 'Find public posts by keyword.';
  renderShell(surface(query?'<p class="social-subtle" role="status">Searching…</p>':`<p class="social-subtle">${searchHint}</p>`),{right:false});
  if(!query)return;
  try {
    const loaded=await searchAll(state.mode,query.replace(/^@/,''));
    if(generation!==activeSearchGeneration || currentRoute()!=='search')return;
    const people=rankPeople(loaded.users||[],query).slice(0,50);
    const posts=filterPosts(mergeSearchPublicPosts(state.posts,loaded.posts),query).slice(0,50);
    const result=activeSearchMode==='people'
      ? (people.length? `<div class="social-people">${people.map(p=>`<button class="social-person-row" data-route="profile/${encodeURIComponent(p.uid||p.id||'')}" type="button">${avatar(p,'sm')}<span><strong>${escapeHTML(p.fullName||p.displayName||'Tefsen member')}</strong><small>${escapeHTML(p.username?'@'+p.username:'Public profile')}</small></span>${icon('chevron-right',19)}</button>`).join('')}</div>` : '<div class="social-empty"><h2>No matching people in this search window</h2><p>Try a different name or username.</p></div>')
      : (posts.length? `<div class="social-feed-list">${posts.map(postCard).join('')}</div>` : '<div class="social-empty"><h2>No matching public posts</h2><p>Try a different keyword.</p></div>');
    renderShell(surface('<p class="social-subtle">Showing a limited set of public results.</p>'+result),{right:false});
  }catch(error){
    if(generation!==activeSearchGeneration || currentRoute()!=='search')return;
    renderShell(surface('<p class="social-subtle" role="alert">Search could not load. Try again.</p><button class="social-secondary" type="button" data-search-retry>Retry</button>'),{right:false});
  }
}
const RETIRED_ROUTES = new Set([
  'passport', 'opportunities', 'opportunity', 'journeys', 'journey',
  'explore', 'subject', 'university', 'intake'
]);

function renderRoute() {
  if (!authStatusKnown) return;
  let [route, param, param2, ...extra] = routeParts();
  if (RETIRED_ROUTES.has(route)) {
    history.replaceState(history.state, '', '#/home');
    route = 'home';
  }
  if (!state.user) {
    if (!route || route === 'home' || route === 'post') {
      const validReply = param2 === undefined || validPublicEntryId(param2);
      guestFeed.show(route === 'post' ? (!extra.length && validReply ? param || '' : '') : null,
        route === 'post' && validReply && !extra.length ? param2 : null);
    } else {
      guestFeed.leave();
      if (route === 'recover') renderPasswordRecovery();
      else renderAuth(route === 'join' ? 'register' : 'login');
    }
    return;
  }
  if (!state.profile) return;
  if(route!=='search')activeSearchGeneration++;
  state.ui.profileMenu = false;
  document.documentElement.classList.remove('profile-menu-open');
  document.querySelectorAll('.profile-menu-backdrop, .profile-dropdown').forEach(el => el.remove());
  if (route !== 'post') leavePostDetail();
  if (route !== 'profile') profileRenderVersion++;
  switch (route || 'home') {
    case 'home': renderHome(); break;
    case 'saved': renderSavedCommunity(); break;
    case 'notifications': renderNotifications(); break;
    case 'messages': go('home'); break;
    case 'leaderboard': go('home'); break;
    case 'profile': renderProfile(param || ''); break;
    case 'settings': {
      const allowedSettingsTabs = new Set(['overview','preferences','notifications','privacy','security']);
      if (param && allowedSettingsTabs.has(param)) settingsTab = param;
      renderSettings();
      break;
    }
    case 'admin': renderAdmin(); break;
    case 'subscription': renderSubscription(); break;
    case 'post': renderPostDetail(param || '', param2 || ''); break;
    case 'search': renderSearch(param || new URLSearchParams(location.hash.split('?')[1] || '').get('q') || ''); break;
    default: renderHome();
  }
}


function openComposer() {
  if(!state.user?.uid) return;
  const policy=getWebPostingPolicy(state.profile||{},{admin:adminCapability});
  const limits=postLimits({subscribed:policy.subscribed,admin:policy.admin});
  const draft=loadDraft(localStorage,state.user.uid);
  const pollDraft = state.mode === 'firebase' ? storedPollDraft(localStorage, state.user.uid) : null;
  modalRoot.innerHTML=`<div class="modal-backdrop social-compose-backdrop" data-modal-backdrop><section class="modal social-compose-modal" role="dialog" aria-modal="true" aria-labelledby="compose-title">
    <form data-compose-form>
    <header class="modal-head"><button class="close-btn" type="button" data-close-modal aria-label="Back">${icon('arrow-left',22)}</button><h2 id="compose-title" tabindex="-1">New post</h2><button class="btn btn-primary" type="submit" ${draft.trim()?'':'disabled'}>Post</button></header>
    <div class="modal-body form-grid">
    <div class="signal-panel social-compose-audience">${signalArtwork()}${avatar(state.profile,'sm')}<span><strong>${escapeHTML(state.profile?.fullName || 'Posting profile')}</strong>${state.profile?.username ? `<small>@${escapeHTML(state.profile.username.replace(/^@+/, ''))}</small>` : ''}</span><span role="img" aria-label="Public feed">${icon('globe',19)}</span></div>
    <div class="form-error" data-compose-error role="status"></div>
    <div class="signal-segment" role="group" aria-label="Post editor view"><button type="button" data-compose-tab="write" aria-pressed="true">Write</button><button type="button" data-compose-tab="preview" aria-pressed="false">Preview</button></div>
    <div class="social-compose-field"><label for="social-compose-text">Your post</label><textarea class="textarea social-compose-text" id="social-compose-text" name="content" maxlength="${limits.maxChars}" required placeholder="An idea, a lesson, or news worth sharing…">${escapeHTML(draft)}</textarea>
    <div class="social-mention-results" data-mention-results aria-label="Suggested people"></div></div>
    ${state.mode === 'firebase' ? pollEditorMarkup(pollDraft) : ''}
    <section class="social-compose-preview" data-compose-preview hidden><h3 tabindex="-1">Post preview</h3><div class="social-compose-author">${avatar(state.profile,'sm')}<b>${escapeHTML(state.profile?.fullName || 'Tefsen member')}</b></div><p data-compose-preview-text></p><ul data-compose-preview-poll hidden></ul><small data-compose-confirm-note hidden>Anyone can read your post, display name, and username. Flagged posts stay private during review.</small></section>
    <div class="social-compose-meta"><span data-compose-draft-status>${draft.trim() ? 'Draft saved on this device' : 'Character limit'}</span><span data-compose-count>${draft.trim().length}/${limits.maxChars}</span></div>
    <progress class="social-compose-progress" aria-label="Draft length" data-compose-progress value="${draft.trim().length}" max="${limits.maxChars}"></progress>
    <div class="social-compose-draft" data-compose-draft-controls ${draft.trim() ? '' : 'hidden'}><button type="button" data-compose-clear>Clear draft</button></div>
    <div class="social-compose-rule">${icon('info',20)}<div><strong>Before you post</strong><p>Keep it respectful. Posts with flagged words stay private during review. Add a source link when sharing news.</p></div></div>
    </div></form></section></div>`;
  modalRoot.querySelector('#compose-title')?.focus();
}
function openReportModal(postId) {
  const options=REPORT_REASONS.map(reason=>`<option value="${escapeHTML(reason)}">${escapeHTML(reason)}</option>`).join('');
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal" role="dialog" aria-modal="true"><header class="modal-head"><h2>Report content</h2><button class="close-btn" data-close-modal>${icon('close',19)}</button></header><div class="modal-body"><form class="form-grid" data-report-form="${escapeHTML(postId)}"><div class="community-banner"><b>Reports are private.</b> They go to authorized Tefsen moderation review and are not shown to the post author or Community.</div><div class="field"><label>Reason</label><select class="select" name="reason" required><option value="">Choose a reason</option>${options}</select></div><div class="field"><label>Details (optional)</label><textarea class="textarea" name="details" maxlength="1000" placeholder="Add only information needed to explain the concern."></textarea></div><button class="btn btn-danger" type="submit">Submit private report</button></form></div></section></div>`;
}

function ownsPost(post, userId) {
  if (post.firebaseUid === userId) return true;
  const owner = post.authorId || post.userId || post.uid || post.ownerId || post.authorUid || post.creatorId;
  return Boolean(owner) && [userId, state.profile?.localUserId, state.profile?.appUserId].includes(owner);
}

function canDeletePost(post) {
  return Boolean(post && state.user?.uid && (ownsPost(post, state.user.uid) || adminCapability));
}

async function openPostMenu(postId) {
  const userId = state.user?.uid;
  let post = state.posts.find(item => item.id === postId);
  if (!post) post = await getPost(state.mode, postId, { requireServer: true }).catch(() => null);
  if (!post || state.user?.uid !== userId) return;
  const ownPost = canDeletePost(post);
  const share = post.visibility === 'followers' ? '' : `<button class="btn btn-secondary" data-share="${escapeHTML(postId)}">${icon('share',17)} Copy share link</button>`;
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal" style="max-width:420px"><header class="modal-head"><h2>Post options</h2><button class="close-btn" data-close-modal>${icon('close',19)}</button></header><div class="modal-body" style="display:grid;gap:10px">${share}${ownPost ? `<button class="btn btn-danger" data-delete-post="${escapeHTML(postId)}">Delete post</button>` : `<button class="btn btn-danger" data-report="${escapeHTML(postId)}">Report content</button>`}</div></section></div>`;
}

function openDeletePostModal(postId) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal" style="max-width:440px" role="dialog" aria-modal="true"><header class="modal-head"><h2>Delete post?</h2><button class="close-btn" data-close-modal>${icon('close',19)}</button></header><div class="modal-body"><p style="margin:0 0 18px;color:var(--muted);line-height:1.6">This will permanently remove your post. This action cannot be undone.</p><div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap"><button class="btn btn-ghost" type="button" data-close-modal>Cancel</button><button class="btn btn-danger" type="button" data-confirm-delete-post="${escapeHTML(postId)}">Delete post</button></div></div></section></div>`;
}

function openEditProfile() {
  const p = state.profile || {};
  const hasPhoto = Boolean(avatarPhoto(p));
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>
    <section class="modal v4-profile-modal profile13-editor-modal" role="dialog" aria-modal="true" aria-labelledby="edit-profile-title">
      <header class="modal-head"><div><span class="profile13-modal-kicker">PUBLIC PROFILE</span><h2 id="edit-profile-title">Edit your public profile</h2></div><button class="close-btn" data-close-modal aria-label="Close">${icon('close',19)}</button></header>
      <div class="modal-body">
        <form class="form-grid profile13-editor-form" data-profile-form data-profile-modal>
          <section class="v4-photo-editor profile13-photo-editor">
            <div class="v4-photo-preview" data-profile-photo-preview>${avatar(p,'lg')}</div>
            <div class="v4-photo-editor-copy">
              <b>Profile photo</b>
              <p>This image is public. Choose JPG, PNG or WebP up to 5 MB. Drag to position, zoom, and confirm the preview before saving.</p>
              <input class="sr-only" type="file" name="profileImage" accept="image/jpeg,image/png,image/webp" data-profile-photo-input>
              <div class="v4-photo-editor-actions">
                <button class="btn btn-secondary" type="button" data-profile-photo-choose>${hasPhoto ? 'Choose a new photo' : 'Choose photo'}</button>
                ${hasPhoto ? '<button class="btn btn-ghost v4-remove-photo" type="button" data-profile-photo-remove>Remove current photo</button>' : ''}
              </div>
              <small class="profile13-photo-state" data-profile-photo-state>${hasPhoto ? 'Current public photo' : 'No public photo yet'}</small>
            </div>
          </section>

          <section class="profile13-public-fields">
            <div class="profile13-editor-note">${icon('info',16)}<p><b>These fields are public.</b> They can appear next to your posts.</p></div>

            <div class="field">
              <label>Public name</label>
              <input class="input" name="fullName" value="${escapeHTML(p.fullName || '')}" required maxlength="80" autocomplete="name">
              <small>The name shown on posts and your profile.</small>
              <span class="field-error" data-profile-error="fullName" hidden></span>
            </div>

            <div class="field">
              <label>Username <small>Optional</small></label>
              <div class="profile13-username-input"><span>@</span><input class="input" name="username" value="${escapeHTML(p.username || '')}" maxlength="40" autocomplete="off" placeholder="yourname"></div>
              <small>Letters, numbers, dots, underscores and hyphens only.</small>
              <span class="field-error" data-profile-error="username" hidden></span>
            </div>

            <div class="field">
              <div class="profile13-field-label"><label>Bio <small>Optional</small></label><small><span data-profile-bio-count>${String(p.bio || '').length}</span>/500</small></div>
              <textarea class="textarea" name="bio" maxlength="500" placeholder="Tell people a little about yourself.">${escapeHTML(p.bio || '')}</textarea>
              <span class="field-error" data-profile-error="bio" hidden></span>
            </div>

            <div class="profile13-editor-summary" data-profile-summary hidden></div>
          </section>

          <div class="v4-profile-modal-footer">
            <button class="btn btn-ghost" type="button" data-close-modal>Cancel</button>
            <button class="btn btn-primary" type="submit">Save public profile</button>
          </div>
        </form>
      </div>
    </section>
  </div>`;
  const form = modalRoot.querySelector('[data-profile-form]');
  if (form) updatePublicProfileValidation(form);
}

function openRemoveProfilePhotoModal() {
  const p = state.profile || {};
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>
    <section class="modal v4-confirm-modal" role="dialog" aria-modal="true">
      <header class="modal-head"><h2>Remove profile photo?</h2><button class="close-btn" data-close-modal aria-label="Close">${icon('close',19)}</button></header>
      <div class="modal-body">
        <div class="v4-remove-photo-preview">${avatar(p,'lg')}</div>
        <p>Your current profile photo will be removed from Tefsen Storage and your public profile will return to initials.</p>
        <div class="v4-profile-modal-footer"><button class="btn btn-ghost" type="button" data-close-modal>Keep photo</button><button class="btn btn-danger" type="button" data-confirm-remove-profile-photo>Remove photo</button></div>
      </div>
    </section>
  </div>`;
}

function openDemoInfo() {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal"><header class="modal-head"><h2>Connect the real Tefsen Firebase project</h2><button class="close-btn" data-close-modal>${icon('close',19)}</button></header><div class="modal-body"><p style="color:var(--muted)">This package is fully interactive in preview mode. To use the same real accounts and data as your Android app:</p><ol style="line-height:1.9;color:#cbd9e5"><li>Firebase Console → Project settings → General.</li><li>Add/select the Web app.</li><li>Copy its <code>firebaseConfig</code> values.</li><li>Edit <code>app/js/config/firebase-config.js</code>.</li><li>Confirm collection names in <code>app/js/config/schema.js</code>.</li><li>Add <code>tefsen.com</code> to Firebase Authentication authorized domains.</li></ol><p style="color:#ffda91"><b>Never</b> paste a service-account private key into GitHub.</p><button class="btn btn-primary" data-close-modal>Got it</button></div></section></div>`;
}

async function handleClick(event) {
  const mention = event.target.closest('[data-select-mention]');
  if (mention) { insertMention(mention); return; }
  const tool = event.target.closest('[data-thread-action], [data-poll-vote]');
  if (tool) { await activeThreadTools?.update(tool, tool.dataset.threadAction || 'vote'); return; }
  const parent = event.target.closest('[data-focus-reply]');
  if (parent) { activeThreadTools?.focusReply(parent.dataset.focusReply); return; }
  const reply = event.target.closest('[data-pick-reply], [data-clear-reply-target]');
  if (reply) {
    const form = root.querySelector('[data-comment-form]');
    if (!form || !state.user || replyRequests.has(`${state.user.uid}:${form.dataset.commentForm}`)) return;
    const target = currentComments.find(row => row.id === reply.dataset.pickReply);
    replyTarget = target ? { postId: form.dataset.commentForm, id: target.id } : null;
    form.dataset.replyTarget = target?.id || '';
    const context = form.querySelector('[data-reply-context]');
    context.hidden = !target;
    context.querySelector('span').textContent = target
      ? `Replying to ${target.authorName || 'a member'} · ${String(target.content || '').slice(0, 110)}` : '';
    form.elements.namedItem('content').focus();
    return;
  }
  const folder = event.target.closest('[data-folder-manage]');
  if (folder) { openSavedFolderDialog(folder.dataset.folderManage); return; }
  if (event.target.closest('[data-retry-folders]')) { await renderSavedCommunity(); return; }
  if (event.target.closest('[data-open-appearance]')) { openAppearance(); return; }
  const settingsTabEl = event.target.closest('[data-settings-tab]');
  if (settingsTabEl) { settingsTab = settingsTabEl.dataset.settingsTab || 'overview'; renderSettings(); return; }

  const themeChoice = event.target.closest('[data-settings-theme]');
  if (themeChoice) {
    const theme = themeChoice.dataset.settingsTheme;
    if (!APPEARANCE_OPTIONS.some(([value]) => value === theme)) return;
    themeChoice.disabled = true;
    try {
      const saved = await persistCurrentSettings({ theme });
      toast(saved.__localOnly
        ? `${appearanceLabel(theme)} is active on this device.`
        : `${appearanceLabel(theme)} appearance saved.`, 'success');
      renderSettings();
    } catch (error) {
      themeChoice.disabled = false;
      toast(humanError(error), 'error');
    }
    return;
  }

  const settingsToggle = event.target.closest('[data-settings-toggle]');
  if (settingsToggle) {
    const key = settingsToggle.dataset.settingsToggle;
    const allowed = new Set(['compactFeed','reducedMotion','notificationCommunityActivity']);
    if (!allowed.has(key)) return;
    settingsToggle.disabled = true;
    try {
      await persistCurrentSettings({ [key]: !Boolean(currentUserSettings[key]) });
      toast('Setting saved.', 'success');
      renderSettings();
    } catch (error) {
      settingsToggle.disabled = false;
      toast(humanError(error), 'error');
    }
    return;
  }
  if (event.target.closest('[data-settings-reset-password]')) {
    const email = state.user?.email || state.profile?.email || '';
    if (!email) { toast('No account email is available for password reset.', 'error'); return; }
    try {
      await resetPassword(state.mode, email);
      toast('Password reset email sent.', 'success');
    } catch (error) {
      toast(humanError(error), 'error');
    }
    return;
  }
  const routeEl = event.target.closest('[data-route]');
  const syncSubscription = event.target.closest('[data-sync-subscription]');
  if (syncSubscription) {
    try { const profile = await getProfile(state.mode, state.user); state.profile = profile; toast('Subscription status synced.', 'success'); renderSubscription(); }
    catch (error) { toast(humanError(error), 'error'); }
    return;
  }
  if (routeEl) {
    event.preventDefault();
    state.ui.profileMenu = false;
    document.documentElement.classList.remove('profile-menu-open');
    document.querySelectorAll('.profile-menu-backdrop, .profile-dropdown').forEach(el => el.remove());
    go(routeEl.dataset.route);
    return;
  }
  const switchEl = event.target.closest('[data-auth-switch]');
  if (switchEl) {
    if (switchEl.getAttribute('aria-pressed') === 'true') return;
    const mode = switchEl.dataset.authSwitch;
    if (['sign-in', 'join'].includes(currentRoute())) {
      const returnPath = authReturnPath();
      go(`${mode === 'register' ? 'join' : 'sign-in'}${returnPath.startsWith('#/post/') ? returnPath.slice(1) : ''}`);
    } else {
      renderAuth(mode);
    }
    return;
  }
  const passwordToggle = event.target.closest('[data-password-toggle]');
  if (passwordToggle) {
    const field = passwordToggle.form.elements.namedItem('password');
    const visible = field.type === 'password';
    field.type = visible ? 'text' : 'password';
    passwordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    return;
  }
  if (event.target.closest('[data-google]')) { await withButton(event.target.closest('[data-google]'), () => signInGoogle(state.mode).catch(e=>toast(humanError(e),'error'))); return; }
  if (event.target.closest('[data-demo-login]')) { await signIn(state.mode,'demo@tefsen.com','demo123'); return; }
  if (event.target.closest('[data-demo-info]')) { event.preventDefault(); openDemoInfo(); return; }
  if (event.target.closest('[data-forgot]')) {
    recoveryIdentifier = root.querySelector('[data-auth-form] input[name="identifier"]')?.value.trim() || '';
    const returnPath = authReturnPath();
    go('recover' + (returnPath.startsWith('#/post/') ? returnPath.slice(1) : ''));
    return;
  }
  if(event.target.closest('[data-retry-boot]')){appStarted=false;await boot();return;}
  if(event.target.closest('[data-retry-profile]')){if(state.user)await handleAuthChange(state.user);return;}
  const confirmation=event.target.closest('[data-verify-check]');
  if(confirmation) {
    await withButton(confirmation,async()=>{
      try {
        const verified=await refreshConfirmationStatus(state.mode);
        if(verified)await handleAuthChange(auth.currentUser);
        else toast('Your email is not verified yet. Check the link in your inbox.','error');
      }catch(error){toast(humanError(error),'error');}
    });
    return;
  }
  const resend=event.target.closest('[data-verify-resend]');
  if(resend) {
    await withButton(resend,async()=>{
      try{await sendConfirmationEmail(state.mode);toast('Verification email requested. Check your inbox.','success');}
      catch(error){toast(humanError(error),'error');}
    });
    return;
  }
  if (event.target.closest('[data-action="compose"]')) { openComposer(); return; }
  const composeTab = event.target.closest('[data-compose-tab]');
  if (composeTab) {
    if (composeTab.form.dataset.submitting || composeTab.getAttribute('aria-pressed') === 'true') return;
    showComposePreview(composeTab.form, composeTab.dataset.composeTab);
    return;
  }
  if (event.target.closest('[data-compose-clear]')) {
    if (state.user?.uid) {
      clearDraft(localStorage,state.user.uid);
      storedPollDraft(localStorage, state.user.uid, null);
    }
    const form = modalRoot.querySelector('[data-compose-form]');
    const toggle = form?.elements.namedItem('addPoll');
    if (toggle) {
      toggle.checked = false;
      form.querySelector('[data-poll-fields]').hidden = true;
      for (const field of form.querySelectorAll('[data-poll-option]')) field.value = '';
    }
    const textarea=modalRoot.querySelector('[data-compose-form] textarea');
    if(textarea){textarea.value='';textarea.dispatchEvent(new Event('input',{bubbles:true}));textarea.focus();}
    return;
  }
  if (event.target.closest('[data-close-modal]')) { modalRoot.querySelector('[data-profile-form]')?.__avatarCrop?.dispose?.(); modalRoot.innerHTML=''; return; }
  if (event.target.matches('[data-modal-backdrop]')) { modalRoot.querySelector('[data-profile-form]')?.__avatarCrop?.dispose?.(); modalRoot.innerHTML=''; return; }
  const searchModeButton=event.target.closest('[data-search-mode]');
  if(searchModeButton){activeSearchMode=searchModeButton.dataset.searchMode==='posts'?'posts':'people';renderSearch(state.searchQuery);return;}
  if(event.target.closest('[data-search-retry]')){renderSearch(state.searchQuery);return;}
  const tab = event.target.closest('[data-feed-tab]');
  if (tab) { if(state.activeFeedTab!==tab.dataset.feedTab){state.activeFeedTab=tab.dataset.feedTab;renderHome();} return; }
  const adminModeration = event.target.closest('[data-admin-moderation-action]');
  if (adminModeration) { await handleAdminModeration(adminModeration); return; }
  const like = event.target.closest('[data-like]');
  if (like) { await handleLike(like.dataset.like); return; }
  const save = event.target.closest('[data-save]');
  if (save) { await handleSave(save.dataset.save); return; }
  const shareReply = event.target.closest('[data-share-reply]');
  if (shareReply && currentRoute() === 'post') {
    const [, postId] = routeParts();
    const replyId = shareReply.dataset.shareReply;
    if (validPublicEntryId(postId) && validPublicEntryId(replyId)) {
      const link = new URL(location.pathname, location.origin);
      link.searchParams.set('reply', replyId);
      link.hash = `/post/${postId}`;
      await copyText(link.href);
    }
    return;
  }
  const share = event.target.closest('[data-share]');
  if (share) { await copyText(`${location.origin}${location.pathname}#/post/${share.dataset.share}`); modalRoot.innerHTML=''; return; }
  const postMenu = event.target.closest('[data-post-menu]');
  if (postMenu) { await openPostMenu(postMenu.dataset.postMenu); return; }
  const deletePostButton = event.target.closest('[data-delete-post]');
  if (deletePostButton) { openDeletePostModal(deletePostButton.dataset.deletePost); return; }
  const confirmDeletePost = event.target.closest('[data-confirm-delete-post]');
  if (confirmDeletePost) { await handleDeletePost(confirmDeletePost.dataset.confirmDeletePost, confirmDeletePost); return; }
  const report = event.target.closest('[data-report]');
  if (report) { openReportModal(report.dataset.report); return; }
  if (event.target.closest('[data-notifications-mark-all]')) { await handleNotificationsMarkAll(event.target.closest('[data-notifications-mark-all]')); return; }
  if (event.target.closest('[data-inbox-retry]')) { await renderNotifications(); return; }
  const notificationFilter = event.target.closest('[data-inbox-filter]');
  if (notificationFilter) {
    const filter = notificationFilter.dataset.inboxFilter;
    if (unreadAlertsOnly === (filter === 'unread')) return;
    unreadAlertsOnly = filter === 'unread';
    const activity = state.notifications.filter(item => item.category === 'activity');
    renderInbox(activity);
    root.querySelector(`.signal-segment [data-inbox-filter="${filter}"]`)?.focus({ preventScroll: true });
    return;
  }
  const notification = event.target.closest('[data-notification]');
  if (notification) { await handleNotification(notification); return; }
  if (event.target.closest('[data-back]')) { history.length > 1 ? history.back() : go('home'); return; }
  if (event.target.closest('[data-profile-menu]')) { state.ui.profileMenu = !state.ui.profileMenu; syncProfileMenu(); return; }
  if (event.target.closest('[data-profile-menu-dismiss]')) { state.ui.profileMenu = false; syncProfileMenu(); return; }
  if (event.target.closest('[data-logout]')) { await logout(state.mode); return; }
  const profilePhotoEdit = event.target.closest('[data-profile-photo-edit]');
  if (profilePhotoEdit) {
    openEditProfile();
    document.querySelector('[data-profile-photo-input]')?.click();
    return;
  }
  const profilePhotoChoose = event.target.closest('[data-profile-photo-choose]');
  if (profilePhotoChoose) {
    document.querySelector('[data-profile-photo-input]')?.click();
    return;
  }
  if (event.target.closest('[data-profile-photo-remove]')) { openRemoveProfilePhotoModal(); return; }
  const confirmRemoveProfilePhoto = event.target.closest('[data-confirm-remove-profile-photo]');
  if (confirmRemoveProfilePhoto) { await handleProfilePhotoRemove(confirmRemoveProfilePhoto); return; }
  const followButton = event.target.closest('[data-profile-follow]');
  if (followButton) { await handleProfileFollow(followButton); return; }
  if (event.target.closest('[data-profile-activity-jump]')) {
    document.getElementById('profile-public-activity')?.scrollIntoView({ behavior:'smooth', block:'start' });
    return;
  }
  if (event.target.closest('[data-jump-replies]')) {
    const heading = document.getElementById('conversation-replies');
    heading?.focus();
    heading?.scrollIntoView({ block: 'start' });
    return;
  }
  if (event.target.closest('[data-edit-profile]')) { openEditProfile(); return; }

}

async function handleSubmit(event) {
  const form = event.target;
  if (form.matches('[data-folder-form]')) { event.preventDefault(); await handleSavedFolderForm(form); return; }
  if (form.matches('[data-auth-form]')) { event.preventDefault(); await handleAuthForm(form); return; }
  if (form.matches('[data-recovery-form]')) { event.preventDefault(); await handleForgot(form); return; }
  if (form.matches('[data-global-search-form]')) { event.preventDefault(); const term = new FormData(form).get('q')?.trim(); if (term) go(`search/${encodeURIComponent(term)}`); return; }
  if (form.matches('[data-compose-form]')) { event.preventDefault(); await handleCompose(form); return; }
  if (form.matches('[data-comment-form]')) { event.preventDefault(); await handleComment(form); return; }
  if (form.matches('[data-settings-preferences-form]')) { event.preventDefault(); await handleSettingsPreferencesSave(form); return; }
  if (form.matches('[data-profile-form]')) { event.preventDefault(); await handleProfileSave(form); return; }
  if (form.matches('[data-report-form]')) { event.preventDefault(); await handleReport(form); return; }
}

async function handleAuthForm(form) {
  const fd = new FormData(form), mode = form.dataset.authForm;
  const errorEl = form.querySelector('[data-auth-error]');
  errorEl.textContent = '';
  const submit = form.querySelector('button[type="submit"]');
  await withButton(submit, async () => {
    try {
      if (mode === 'register') {
        await register(state.mode, {fullName:fd.get('fullName').trim(),email:fd.get('email').trim(),password:fd.get('password')});
        if(state.mode==='firebase'){
          try{await sendConfirmationEmail(state.mode);}
          catch(e){toast('Account created. Use Resend verification email if the first email did not arrive.','error');}
        }
      }
      else await signIn(state.mode, fd.get('identifier').trim(), fd.get('password'));
    } catch (error) { errorEl.textContent = humanError(error); }
  });
}

async function handleForgot(form) {
  const status = form.querySelector('[data-recovery-status]');
  const identifier = String(new FormData(form).get('identifier') || '').trim();
  if (!identifier) { status.textContent = 'Enter your email or username.'; return; }
  await withButton(form.querySelector('button[type="submit"]'), async () => {
    status.textContent = '';
    status.classList.remove('form-error');
    try {
      await resetPassword(state.mode, identifier);
      status.textContent = state.mode === 'demo'
        ? 'Password recovery is ready when Firebase is connected.'
        : 'If an account matches, check its email for a reset link.';
    } catch (error) {
      status.classList.add('form-error');
      status.textContent = humanError(error);
    }
  });
}

async function handleCompose(form) {
  if (!state.user || form.dataset.submitting==='true') return;
  const errorEl=form.querySelector('[data-compose-error]'), submit=form.querySelector('button[type="submit"]');
  const policy=getWebPostingPolicy(state.profile||{},{admin:adminCapability});
  const limits=postLimits({subscribed:policy.subscribed,admin:policy.admin});
  const validation=validateTextPost(new FormData(form).get('content'),limits);
  const pollEditor = readPollEditor(form);
  const poll = readPollDraft(form);
  errorEl.textContent='';
  if(!validation.valid){ errorEl.textContent=validation.message; return; }
  const pollError = validatePollDraft(poll);
  if (pollError) { errorEl.textContent = pollError; showComposePreview(form, 'write'); return; }
  if (form.dataset.confirming !== 'true') {
    showComposePreview(form, 'confirm');
    return;
  }
  const { user, mode, profile } = state;
  const variant = poll ? JSON.stringify(poll) : '';
  const postId = draftSubmissionId(localStorage, user.uid, validation.content, undefined, form.submissionAttempt, variant);
  form.submissionAttempt = { text: validation.content, id: postId, variant };
  form.dataset.submitting='true';
  await withButton(submit, async()=>{
    try {
      const post = mode === 'demo'
        ? await createPost(mode, user, profile, { title: validation.content.slice(0, 100), content: validation.content }, { admin: adminCapability })
        : await publishCommunityPost(user.uid, postId, validation.content, poll);
      const result = mode === 'demo' ? 'approved' : post?.moderationStatus;
      if (!['approved', 'pending'].includes(result)) throw new Error('The post could not be published. Your draft is still available.');
      finishDraftSubmission(localStorage, user.uid, postId);
      if (pollEditor && JSON.stringify(storedPollDraft(localStorage, user.uid)) === JSON.stringify(pollEditor)) {
        storedPollDraft(localStorage, user.uid, null);
      }
      if (state.user?.uid !== user.uid) return;
      if (mode === 'demo') state.posts = [post, ...state.posts];
      if (form.isConnected) modalRoot.innerHTML = '';
      toast(result === 'pending' ? 'Submitted for review. It stays private while under review.' : 'Post published.', 'success');
      if (currentRoute() === 'home') renderRoute();
      else go('home');
    } catch(error) {
      errorEl.textContent=humanError(error);
    } finally { delete form.dataset.submitting; }
  });
}

function showComposePreview(form, mode) {
  const showingPreview = mode !== 'write';
  const confirming = mode === 'confirm';
  form.dataset.confirming = String(confirming);
  const field = form.elements.namedItem('content');
  field.closest('.social-compose-field').hidden = showingPreview;
  const editor = form.querySelector('[data-poll-editor]');
  if (editor) editor.hidden = showingPreview;
  form.querySelector('[data-compose-draft-controls]').hidden = showingPreview || !field.value.trim();
  form.querySelector('[data-compose-tab="write"]').setAttribute('aria-pressed', String(!showingPreview));
  form.querySelector('[data-compose-tab="preview"]').setAttribute('aria-pressed', String(showingPreview));
  const preview = form.querySelector('[data-compose-preview]');
  const heading = preview.querySelector('h3');
  preview.hidden = !showingPreview;
  heading.textContent = confirming ? 'Publish to the public feed?' : 'Post preview';
  preview.querySelector('[data-compose-preview-text]').textContent = field.value.trim() || 'Write something to see your post here.';
  const poll = readPollDraft(form);
  const pollPreview = preview.querySelector('[data-compose-preview-poll]');
  pollPreview.hidden = !poll;
  pollPreview.innerHTML = poll ? poll.options.map(option => `<li>${escapeHTML(option)}</li>`).join('') : '';
  preview.querySelector('[data-compose-confirm-note]').hidden = !confirming;
  form.querySelector('button[type="submit"]').textContent = confirming ? 'Publish post' : 'Post';
  (showingPreview ? heading : field).focus();
}
function syncLikeButtons(postId, active, count, pending = false) {
  document.querySelectorAll('[data-like]').forEach((button) => {
    if (button.dataset.like !== postId) return;
    button.classList.toggle('active', active);
    button.classList.toggle('is-pending', pending);
    button.setAttribute('aria-pressed', String(active));
    button.disabled = pending;
    button.innerHTML = `<span class="action-icon">${icon('heart',17)}</span><span class="action-count">${formatCount(count)}</span>`;
  });
}

async function handleLike(postId) {
  if (!postId || likeRequests.has(postId)) return;

  const post = state.posts.find(item => item.id === postId) || followingFeed?.posts.find(item => item.id === postId);
  const wasLiked = reactionState.liked.has(postId);
  const optimisticLiked = !wasLiked;
  const previousCount = Math.max(0, Number(post?.likeCount || 0));
  const optimisticCount = Math.max(0, previousCount + (optimisticLiked ? 1 : -1));

  // Optimistic UI: update immediately so the interaction feels native,
  // then reconcile with Firebase in the background.
  optimisticLiked ? reactionState.liked.add(postId) : reactionState.liked.delete(postId);
  if (post) post.likeCount = optimisticCount;
  likeRequests.add(postId);
  syncLikeButtons(postId, optimisticLiked, optimisticCount, true);

  try {
    const serverLiked = await toggleLike(state.mode, state.user.uid, postId);
    const finalCount = Math.max(0, optimisticCount + (serverLiked === optimisticLiked ? 0 : (serverLiked ? 1 : -1)));
    serverLiked ? reactionState.liked.add(postId) : reactionState.liked.delete(postId);
    if (post) post.likeCount = finalCount;
    syncLikeButtons(postId, serverLiked, finalCount, false);

    // The Liked tab needs an immediate list refresh when an item is removed.
    if (state.activeFeedTab === 'liked') renderRoute();
  } catch (error) {
    // Roll back the optimistic change if Firebase rejects the write.
    wasLiked ? reactionState.liked.add(postId) : reactionState.liked.delete(postId);
    if (post) post.likeCount = previousCount;
    syncLikeButtons(postId, wasLiked, previousCount, false);
    toast(humanError(error), 'error');
  } finally {
    likeRequests.delete(postId);
    document.querySelectorAll('[data-like]').forEach((button) => {
      if (button.dataset.like === postId) button.disabled = false;
    });
  }
}
async function handleSave(postId) {
  try { const active=await toggleSave(state.mode,state.user.uid,postId); active?reactionState.saved.add(postId):reactionState.saved.delete(postId); toast(active?'Saved for later':'Removed from saved','success'); renderRoute(); }
  catch(e){ toast(humanError(e),'error'); }
}


async function handleDeletePost(postId, button) {
  const userId = state.user?.uid;
  const post = state.posts.find(item => item.id === postId) || await getPost(state.mode, postId).catch(() => null);
  if (!userId || state.user?.uid !== userId) return;
  if (!canDeletePost(post)) {
    modalRoot.innerHTML = '';
    toast('You can delete only your own posts.', 'error');
    return;
  }
  await withButton(button, async () => {
    try {
      await deletePost(state.mode, userId, postId, { admin: adminCapability && !ownsPost(post, userId) });
      if (state.user?.uid !== userId) return;
      state.posts = state.posts.filter(item => item.id !== postId);
      reactionState.saved.delete(postId);
      reactionState.liked.delete(postId);
      modalRoot.innerHTML = '';
      toast('Post deleted successfully.', 'success');
      const [route, param] = routeParts();
      if (route === 'post' && param === postId) go('profile');
      else renderRoute();
    } catch (error) {
      toast(humanError(error), 'error');
    }
  });
}
async function handleComment(form) {
  const { user, mode, profile } = state;
  const postId = form.dataset.commentForm;
  const field = form.elements.namedItem('content');
  const text = field.value.trim();
  if (!user || !text) return;
  if (text.length > 1000) { toast('Keep your reply to 1,000 characters.', 'error'); return; }
  const key = `${user.uid}:${postId}`;
  if (replyRequests.has(key)) return;
  replyRequests.add(key);
  const replyToId = form.dataset.replyTarget || null;
  const commentId = draftSubmissionId(localStorage, user.uid, text, postId, form.submissionAttempt, replyToId || '');
  form.submissionAttempt = { text, id: commentId, variant: replyToId || '' };
  field.readOnly = true;
  try {
    await withButton(form.querySelector('button[type="submit"]'), async () => {
      const result = await addComment(mode, user, profile, postId, text, { commentId, replyToId, guestPublic: form.dataset.guestPublic === 'true' });
      if (result?.status !== 'published') throw new Error('Your reply wasn’t published. You can edit your draft and try again.');
      finishDraftSubmission(localStorage, user.uid, commentId, postId);
      if (state.user?.uid !== user.uid) return;
      if (replyTarget?.postId === postId && replyTarget.id === replyToId) replyTarget = null;
      if (currentRoute() === 'post' && routeParts()[1] === postId) {
        const currentField = root.querySelector('[data-comment-form] textarea[name="content"]');
        if (currentField?.value.trim() === text) currentField.value = '';
        const currentForm = currentField?.form;
        if (currentForm?.dataset.replyTarget === (replyToId || '')) {
          currentForm.dataset.replyTarget = '';
          currentForm.querySelector('[data-reply-context]').hidden = true;
        }
        if (mode === 'demo') renderPostDetail(postId, result.id);
      }
      toast('Reply published.', 'success');
    });
  } catch (error) {
    if (state.user?.uid === user.uid) toast(humanError(error), 'error');
  } finally {
    field.readOnly = false;
    replyRequests.delete(key);
  }
}
function updatePublicProfileValidation(form) {
  const fd = new FormData(form);
  const draft = {
    fullName:String(fd.get('fullName') || ''),
    username:String(fd.get('username') || ''),
    bio:String(fd.get('bio') || '')
  };
  const validation = validatePublicProfileDraft(draft);

  form.querySelectorAll('[data-profile-error]').forEach(el => {
    el.hidden = true;
    el.textContent = '';
  });
  form.querySelectorAll('.field-error-state').forEach(el => el.classList.remove('field-error-state'));

  for (const error of validation.errors) {
    const field = form.elements.namedItem(error.field);
    if (field instanceof HTMLElement) field.classList.add('field-error-state');
    const errorEl = form.querySelector('[data-profile-error="' + error.field + '"]');
    if (errorEl) {
      errorEl.hidden = false;
      errorEl.textContent = error.message;
    }
  }

  const bioCount = form.querySelector('[data-profile-bio-count]');
  const bio = form.elements.namedItem('bio');
  if (bioCount && bio instanceof HTMLTextAreaElement) bioCount.textContent = String(bio.value.length);

  const summary = form.querySelector('[data-profile-summary]');
  if (summary) {
    const messages = [
      ...validation.errors.map(item => item.message),
      ...validation.warnings.map(item => item.message)
    ];
    summary.hidden = messages.length === 0;
    summary.classList.toggle('has-error', validation.errors.length > 0);
    summary.textContent = messages.join(' ');
  }

  return { draft:validation.value, validation };
}

async function handleProfileSave(form) {
  const fd = new FormData(form);
  const { draft, validation } = updatePublicProfileValidation(form);
  if (!validation.valid) {
    const first = validation.errors[0];
    const field = form.elements.namedItem(first?.field || '');
    if (field instanceof HTMLElement) field.focus();
    toast('Check the highlighted public profile field before saving.', 'error');
    return;
  }

  const submit = form.querySelector('button[type="submit"]');
  const selectedPhoto = fd.get('profileImage');
  const userId = state.user.uid;
  if(form.dataset.photoCropBusy==='true'){
    toast('Wait for the photo preview to finish loading.','error');return;
  }
  await withButton(submit, async () => {
    try {
      const outputPhoto=(selectedPhoto instanceof File && selectedPhoto.size)
        ? (form.__avatarCrop ? await form.__avatarCrop.toFile() : null) : null;
      if(selectedPhoto instanceof File && selectedPhoto.size && !outputPhoto)
        throw new Error('Crop the selected image before saving.');
      const profile = await updateUserProfile(state.mode, userId, {
        fullName:draft.fullName,
        username:draft.username,
        bio:draft.bio,
        profileImageFile:outputPhoto
      });
      if (state.user?.uid !== userId) return;
      state.profile = { ...state.profile, ...profile };
      state.posts = state.posts.map(post => postBelongsToUser(post, userId)
        ? { ...post, authorName:profile.fullName, authorPhotoUrl:profile.photoUrl || '' }
        : post);
      form.__avatarCrop?.dispose?.();
      modalRoot.innerHTML = '';
      toast(selectedPhoto instanceof File && selectedPhoto.size ? 'Public profile and photo updated.' : 'Public profile updated.', 'success');
      renderRoute();
    } catch (error) {
      toast(humanError(error), 'error');
    }
  });
}

async function handleProfilePhotoRemove(button) {
  const userId = state.user.uid;
  await withButton(button, async () => {
    try {
      const profile = await removeProfilePhoto(state.mode, userId);
      if (state.user?.uid !== userId) return;
      state.profile = {
        ...state.profile,
        ...(profile || {}),
        photoUrl: '',
        profileImageUrl: '',
        photoURL: ''
      };
      state.posts = state.posts.map(post => postBelongsToUser(post, userId)
        ? { ...post, authorPhotoUrl: '' }
        : post);
      modalRoot.innerHTML = '';
      toast('Profile photo removed.', 'success');
      renderRoute();
    } catch (error) {
      toast(humanError(error), 'error');
    }
  });
}
async function handleAdminModeration(button) {
  if(!adminCapability)return;
  const id=button.dataset.adminReportId||'', source=button.dataset.adminReportSource||'reports', action=button.dataset.adminModerationAction||'';
  const report=currentAdminReports.find(row=>row.id===id&&row.source===source);
  if(!report){toast('Moderation report not found.','error');return;}
  await withButton(button,async()=>{
    try{
      await reviewReport(state.mode,state.user,state.profile,report,action);
      toast(action==='hide_post'?'Reported post hidden and action audited.':action==='dismiss'?'Report dismissed and audited.':'Report resolved and audited.','success');
      await renderAdmin();
    }catch(error){toast(humanError(error),'error');}
  });
}

async function handleReport(form) {
  const fd=new FormData(form); try { await submitPostReport(state.mode,state.user.uid,form.dataset.reportForm,String(fd.get('reason')||''),String(fd.get('details')||'')); modalRoot.innerHTML=''; toast('Private report submitted for moderation review.','success'); } catch(e){toast(humanError(e),'error');}
}
async function handleNotification(el) {
  try{
    const n=state.notifications.find(x=>x.id===el.dataset.notification);
    if(!n)return;
    await markNotificationRead(state.mode,state.user.uid,n);
    n.read=true;
    setState({
      notifications:[...state.notifications],
      unreadCount:state.notifications.filter(row=>!row.read).length
    });
    const route=el.dataset.notificationRoute || n.route || '';
    if(route) go(route); else renderNotifications();
  }catch(e){
    toast(humanError(e),'error');
  }
}

async function handleNotificationsMarkAll(button) {
  const unread=state.notifications.filter(row=>!row.read);
  await withButton(button,async()=>{
    await markNotificationsRead(state.mode,state.user.uid,unread);
    for(const row of unread) row.read=true;
    setState({notifications:[...state.notifications],unreadCount:0});
    await renderNotifications();
  });
}
async function withButton(button, task) {
  if (!button) return task();
  const old=button.innerHTML; button.disabled=true; button.textContent='Please wait…';
  try { return await task(); } finally { button.disabled=false; button.innerHTML=old; }
}

function handleInput(event) {
  const field = event.target;
  if (field.matches('[data-saved-folder]')) { activeSavedFolder = field.value || null; drawSavedLibraryResults(); return; }
  if (field.matches('[data-saved-sort]')) { savedOldestFirst = field.value === 'oldest'; drawSavedLibraryResults(); return; }
  if (field.matches('[data-post-folder]')) {
    const viewer = state.user;
    if (!viewer) return;
    field.disabled = true;
    void socialAction(viewer.uid, 'folderAssign', { postId: field.dataset.postFolder, folderId: field.value || null })
      .catch(error => { if (state.user === viewer) toast(humanError(error), 'error'); })
      .finally(() => { if (state.user === viewer && currentRoute() === 'saved') void renderSavedCommunity(); });
    return;
  }
  if (field.matches('[data-poll-draft]') && field.form.matches('[data-compose-form]')) {
    field.form.querySelector('[data-poll-fields]').hidden = !field.form.elements.namedItem('addPoll').checked;
    storedPollDraft(localStorage, state.user.uid, readPollEditor(field.form));
    return;
  }
  if (event.target.matches('[data-profile-photo-input]')) {
    const input = event.target;
    const file = input.files?.[0] || null;
    const preview = input.form?.querySelector('[data-profile-photo-preview]');
    if (!file) return;

    const form=input.form;
    try{ validatePhotoSource(file); }
    catch(error){toast(error.message,'error');input.value='';return;}
    const changeId=Number(form.dataset.photoCropChange||0)+1;
    form.dataset.photoCropChange=String(changeId);
    form.dataset.photoCropBusy='true';
    form.__avatarCrop?.dispose?.();
    form.__avatarCrop=null;
    const stateEl=form.querySelector('[data-profile-photo-state]');
    if(stateEl)stateEl.textContent='Preparing the crop preview…';
    void mountAvatarCropper(file,preview).then(editor=>{
      if(form.dataset.photoCropChange!==String(changeId) || !form.isConnected){
        editor.dispose();return;
      }
      form.__avatarCrop=editor;
      delete form.dataset.photoCropBusy;
      if(stateEl)stateEl.textContent='Drag or use arrow keys to position. Save the profile to upload.';
    }).catch(error=>{
      delete form.dataset.photoCropBusy;
      if(stateEl)stateEl.textContent='Photo crop could not be prepared. Select another image.';
      toast(error.message||'Photo preparation failed.','error');
      input.value='';
    });
    return;
  }


}

async function handleAppearanceChange(event) {
  const input = event.target.closest('[data-appearance-option]');
  if (!input?.checked || !APPEARANCE_OPTIONS.some(([value]) => value === input.value)) return;
  if (!state.user) {
    currentUserSettings = writeSettingsCache('guest', { ...currentUserSettings, theme: input.value });
    applyRuntimeSettings(currentUserSettings);
    return;
  }
  const fieldset = input.closest('fieldset');
  fieldset.disabled = true;
  try {
    await persistCurrentSettings({ theme: input.value });
    if (currentRoute() === 'settings') renderSettings();
  } catch (error) {
    const selected = [...fieldset.querySelectorAll('input')].find(option => option.value === currentUserSettings.theme);
    if (selected) selected.checked = true;
    toast(humanError(error), 'error');
  } finally {
    fieldset.disabled = false;
    if (input.isConnected && currentDialog()?.contains(input)) input.focus({ preventScroll: true });
  }
}

document.addEventListener('error', event => {
  const img = event.target;
  if (img instanceof HTMLImageElement && img.closest('.avatar, .top-avatar')) {
    img.remove();
  }
}, true);

function handleProfileMenuCapture(event) {
  const trigger = event.target.closest?.('[data-profile-menu]');
  if (!trigger) return;
  event.preventDefault();
  event.stopPropagation();
  state.ui.profileMenu = !state.ui.profileMenu;
  syncProfileMenu();
}

function protectDisplayedAvatarMedia(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (!target.closest('.avatar, .top-avatar')) return;
  event.preventDefault();
}

normalizeSharedReplyLink();
window.addEventListener('hashchange', () => {
  if (!state.user && currentDialog()) modalRoot.innerHTML = '';
  renderRoute();
});
skipLink?.addEventListener('click', event => {
  const main = document.getElementById('app-main');
  if (!main) return;
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
});
// Capture phase makes the top-right avatar reliable on mobile even when the
// search/header layers overlap or the image itself receives the tap.
document.addEventListener('click', handleProfileMenuCapture, true);
document.addEventListener('contextmenu', protectDisplayedAvatarMedia, true);
document.addEventListener('dragstart', protectDisplayedAvatarMedia, true);
document.addEventListener('click', handleClick);
document.addEventListener('submit', handleSubmit);
document.addEventListener('change', handleInput);
document.addEventListener('change', handleAppearanceChange);
document.addEventListener('input', event => {
  if (event.target.matches('[data-saved-search]')) {
    savedSearch = event.target.value;
    drawSavedLibraryResults();
    return;
  }
  if (event.target.matches('[data-poll-option]') && state.user?.uid) {
    storedPollDraft(localStorage, state.user.uid, readPollEditor(event.target.form));
    return;
  }
  if (event.target.matches('[data-comment-form] textarea[name="content"]') && state.user?.uid) {
    const { form, value } = event.target;
    saveDraft(localStorage, state.user.uid, value, form.dataset.commentForm);
    if (state.mode === 'firebase') queueMentionSuggestions(event.target, state.user.uid);
    return;
  }
  if(event.target.matches('[data-compose-form] textarea[name="content"]')) {
    const field=event.target;
    if(state.user?.uid)saveDraft(localStorage,state.user.uid,field.value);
    if (state.mode === 'firebase') queueMentionSuggestions(field, state.user?.uid);
    const length = field.value.trim().length;
    field.form.querySelector('[data-compose-count]').textContent = `${length}/${field.maxLength}`;
    field.form.querySelector('[data-compose-progress]').value = length;
    field.form.querySelector('[data-compose-draft-status]').textContent = length ? 'Draft saved on this device' : 'Character limit';
    field.form.querySelector('[data-compose-draft-controls]').hidden = !length;
    if (field.form.dataset.submitting !== 'true') field.form.querySelector('button[type="submit"]').disabled = !length;
    return;
  }
  const profileForm = event.target.closest?.('[data-profile-form]');
  if (profileForm) updatePublicProfileValidation(profileForm);
});
document.addEventListener('keydown', event => {
  if (trapModalKeyboard(event)) return;
  if (state.user && (event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k') {
    event.preventDefault();
    const search = document.querySelector('[data-global-search-form] input');
    if (search) search.focus();
    else go('search');
  }
  if (event.key==='Escape' && state.ui.profileMenu) { state.ui.profileMenu = false; syncProfileMenu(); }
});

if ('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));

boot();
