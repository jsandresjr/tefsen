import {hasPro, restricted, discover, creatorReport, templates, appendTemplate, localDay, recentUnique} from './member-tools.mjs?v=112';
import {memberCall, pendingRequests, watchRestrictions, liveMembers} from './member-network.js?v=113';
import {createPlaySpace} from './play-space.mjs?v=113';
import {membership} from './services/membership.mjs';
import { writingPages, writingHeading, hasWritingDraft } from './my-writing.mjs?v=111';
import { initFirebase, appCheck, auth } from './firebase-client.js';
import { setInterfaceLanguage, languagePickerMarkup, preferredPostTranslationLanguage, rememberPostTranslationLanguage,
  uiText, uiMarkup } from './interface-language.mjs?v=92';
import {mountAvatarCropper} from './services/avatar-cropper.js';
import {validatePhotoSource} from './services/profile-photo-policy.mjs';
import {groupFollowedConversations, offlineOwnerKey, offlinePosts, pinnedSearches, quoteExcerpt,
  quotedDraft, reactionLabels, saveOfflinePost, searchPinKey, undoReplyMillis} from './services/community-enhancements.mjs';
import {mountSharedFolders} from './shared-folders.mjs';
import {postLimits, validateTextPost, loadDraft, saveDraft, clearDraft, draftSubmissionId, finishDraftSubmission, chooseSearchMode, recentSearchEntries, updatedRecentSearches, boundedRead, rankPeople, filterPosts, communityPostTitle, mergeSearchPublicPosts, savedLibraryPosts, UNFILED_SAVED_FOLDER} from './services/text-first-workflow.mjs?v=116';
import { publishCommunityPost, setCommunityFollow, socialAction, readSharedCollection, readPublicProfileReplies,
  translateCommunityText, recordMemberActivity, listAdminMemberActivity } from './services/community-write-service.js?v=109';
import {
  storedPollDraft, readPollEditor, readPollDraft, validatePollDraft, pollEditorMarkup, pollMarkup,
  foldersMarkup, folderPickerMarkup, queueMentionSuggestions, insertMention
} from './social-controls.js?v=109';
import { state, setState } from './store.js';
import { observeAuth, signIn, register, signInGoogle, resetPassword, logout, sendConfirmationEmail, refreshConfirmationStatus, NEW_PASSWORD_MIN_LENGTH } from './services/auth-service.js?v=82';
import {
  getProfile, readProfilePosts, watchOwnProfilePhoto, watchTopicPreferences, subscribePosts, subscribeFollowingFeed, createPost, deletePost, getPost, enrichPostAuthor, watchPostAvailability, getReactionIds, getSavedCommunityPosts, toggleLike, toggleSave,
  subscribeComments, addComment, getNotifications, getNotificationReadIds, getSyncedNotificationReadIds, markNotificationRead, markNotificationsRead,
  getUserSettings, saveUserSettings,
  searchAll, updateUserProfile, removeProfilePhoto,
  normalizeUser, getUserById, getProfileFollowStatus, getWebPostingPolicy, getDailyPostUsage,
  hydratePostLikeState
} from './services/data-service.js?v=112';
import { isPublicProfileActivity, validatePublicProfileDraft } from './services/public-profile-service.js';
import { buildNotificationCenterModel, groupNotificationsByDate } from './services/notification-service.js?v=113';
import { buildAppCheckReadiness } from './services/app-check-readiness-service.js';
import { buildPrivacyRequestMailto } from './services/privacy-request-service.js';
import {
  APPEARANCE_OPTIONS, appearanceLabel, defaultUserSettings, isDevicePalette,
  normalizeUserSettings, readSettingsCache, writeSettingsCache, buildSettingsModel,
  applyNotificationPreferences, applyRuntimeSettings
} from './services/settings-service.js?v=110';
import { createPublicFeedView, seriesNavigationMarkup } from './public-feed-view.js?v=110';
import { brandMark, signalArtwork } from './signal-design.js?v=110';
import { validPublicEntryId, mergePublicFeedPage } from './services/public-feed-model.mjs?v=88';
import { readPublicFeed } from './services/public-feed-service.js?v=90';
import { topics, replyAudiences, ownOption, hasOutsideLink, formatCommunityText } from './services/community-options.mjs?v=87';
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
const DIALOG_FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), details > summary:first-of-type, [tabindex]:not([tabindex="-1"])';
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
    .filter(element => {
      if (element.closest('[hidden], [aria-hidden="true"]') || !element.getClientRects().length) return false;
      const closed = element.closest('details:not([open])');
      return !closed || element === closed.querySelector('summary');
    });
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
  refreshWritingDrafts();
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
let stopMemberActivity = null;
let stopTopicPreferences = null;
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
let savedWithNotes = false;
let savedOldestFirst = false;
let savedRenderVersion = 0;
const likeRequests = new Set();
let likeWriteRevision = 0;
const replyRequests = new Set();
const undoableReplies = new Map();
let adminCapability = false;
let currentAdminReports = [];
let profileRenderVersion = 0;
let profileActivityPosts = [];
let refreshProfilePosts = null;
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
  return `<span class="role-pill ${roleClass(title)}">${uiMarkup(title)}</span> &nbsp; `;
}

function eclipseMark(user) {
  const privateProfile=user && Object.hasOwn(user,'hasPremiumHSVerification');
  const visible=privateProfile ? membership(user).active : user?.eclipseBadge === true;
  return visible
    ? ' <span role="img" aria-label="Eclipse membership" title="Eclipse membership">◐</span>' : '';
}

function verifiedMark(value, role) {
  const active = value === true || value === 1 || ['true', '1', 'yes', 'verified'].includes(String(value || '').trim().toLowerCase());
  if (!active) return '';
  const normalized = normalizeRole(role);
  const lower = normalized.toLowerCase();
  const tone = lower.includes('admin') ? 'admin' : 'member';
  const label = uiMarkup(lower.includes('admin') ? 'Admin verified' : 'Verified member');
  return `<span class="verified-badge verified-${tone}" title="${label}" aria-label="${label}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path class="verified-badge-fill" d="M12 2.3l2.2 1.5 2.7-.2 1.1 2.5 2.4 1.3-.5 2.7 1.5 2.2-1.5 2.2.5 2.7-2.4 1.3-1.1 2.5-2.7-.2L12 21.7l-2.2-1.5-2.7.2L6 17.9l-2.4-1.3.5-2.7L2.6 12l1.5-2.2-.5-2.7L6 5.8l1.1-2.5 2.7.2L12 2.3Z"/><path class="verified-badge-check" d="m8.1 12.2 2.4 2.4 5.4-5.5"/></svg></span>`;
}

function currentRoute() { return routeParts()[0] || 'home'; }

const topicLink = topic => ownOption(topics, topic) ? `<a class="social-secondary" href="#/topic/${topic}">${uiMarkup(topics[topic])}</a>` : '';
const topicsMenu = () => `<details class="social-feature-panel"><summary>${uiMarkup("Topics")}</summary><div class="social-thread-tools">${Object.keys(topics).map(topicLink).join('')}</div></details>`;
let followedTopics = null;
let topicPreferences = null;
let topicPreferencesFailed = false;
let topicPreferenceUpdate = null;
let privateFollowingLists = null;
let selectedFollowingList = '';
const linkError = 'Only Tefsen links can be posted here.';

function topicMuteButton(id, settings = false) {
  const muted = topicPreferences?.muted.includes(id);
  const label = muted ? 'Unmute' : 'Mute';
  return `<button type="button" class="social-secondary" data-mute-topic="${id}" aria-label="${label} ${topics[id]}"
    ${!topicPreferences || topicPreferencesFailed || topicPreferenceUpdate ? 'disabled' : ''}>${settings ? label : label + ' topic'}</button>`;
}

function topicPreferencesMarkup(section) {
  const retry = topicPreferencesFailed ? `<p role="status">Couldn’t load topic preferences.</p><button type="button" class="social-secondary" data-retry-topic-preferences>${uiMarkup("Retry")}</button>` : '';
  if (section === 'muted') return retry || (!topicPreferences ? `<p role="status">Loading topics…</p>` :
    `<div class="social-thread-tools">${Object.entries(topics).map(([id, label]) => `<span>${uiMarkup(label)} ${topicMuteButton(id, true)}</span>`).join('')}</div>`);
  return retry + `<label><input type="checkbox" data-weekly-roundup ${topicPreferences?.weeklyRoundup ? 'checked' : ''}
    ${!topicPreferences || topicPreferencesFailed || topicPreferenceUpdate ? 'disabled' : ''}> ${uiMarkup("Weekly topic roundup")}</label>`;
}

function refreshTopicPreferenceControls() {
  root.querySelectorAll('[data-topic-preference-section]').forEach(region => {
    region.innerHTML = topicPreferencesMarkup(region.dataset.topicPreferenceSection);
  });
  const region = root.querySelector('[data-topic-mute-control]');
  if (region) {
    region.innerHTML = topicMuteButton(region.dataset.topicMuteControl) +
      (topicPreferencesFailed ? `<button type="button" class="social-secondary" data-retry-topic-preferences>Retry topic preferences</button>` : '');
  }
}

function observeTopicPreferences(viewer) {
  stopTopicPreferences?.();
  topicPreferencesFailed = false;
  refreshTopicPreferenceControls();
  stopTopicPreferences = watchTopicPreferences(viewer.uid, next => {
    if (state.user !== viewer) return;
    topicPreferences = next;
    topicPreferencesFailed = false;
    if (currentRoute() === 'home') void renderHome();
    else refreshTopicPreferenceControls();
  }, () => {
    if (state.user !== viewer) return;
    topicPreferencesFailed = true;
    refreshTopicPreferenceControls();
  });
}

async function saveTopicPreference(action, fields) {
  const viewer = state.user;
  if (!viewer || !topicPreferences || topicPreferenceUpdate) return;
  const update = {};
  topicPreferenceUpdate = update;
  refreshTopicPreferenceControls();
  try {
    await socialAction(viewer.uid, action, fields);
  } catch (error) {
    if (state.user === viewer) toast(humanError(error), 'error');
  } finally {
    if (topicPreferenceUpdate === update) {
      topicPreferenceUpdate = null;
      refreshTopicPreferenceControls();
    }
  }
}

function postBodyMarkup(body, spoiler) {
  const text = formatCommunityText(body);
  return spoiler ? `<details><summary>${escapeHTML(spoiler)} · Show post</summary><p>${text}</p></details>` : `<p>${text}</p>`;
}

let topicVisit;
function weeklyPromptMarkup(prompt, topic) {
  if (!prompt) return '';
  return `<section class="social-feature-panel weekly-topic-prompt"><h2>${uiMarkup('Weekly prompt')}</h2>
    ${communityLinkCard(prompt)}
    ${adminCapability ? `<button type="button" class="social-secondary" data-remove-topic-prompt="${topic}">${uiMarkup('Remove prompt')}</button>` : ''}</section>`;
}

async function renderTopic(topic, next = false, retryFollowing = false) {
  if (!ownOption(topics, topic)) { go('home'); return; }
  const viewer = state.user;
  const unanswered = routeParts()[2] === 'unanswered';
  if (topicVisit?.id !== topic || topicVisit?.viewer !== viewer || topicVisit?.unanswered !== unanswered) {
    topicVisit = { id: topic, viewer, unanswered };
  }
  const visit = topicVisit;
  const current = () => visit === topicVisit && viewer === state.user && routeParts()[0] === 'topic' &&
    routeParts()[1] === topic && (routeParts()[2] === 'unanswered') === unanswered;
  const render = () => {
    const entries = visit.page?.entries || [];
    const content = `<div class="social-section-heading topic-heading"><h1>${uiMarkup(topics[topic])}</h1></div>${topicsMenu()}
      <nav class="signal-segment" aria-label="${uiMarkup("Topic posts")}"><a href="#/topic/${topic}" ${!unanswered ? 'aria-current="page"' : ''}>${uiMarkup("Latest")}</a>
        <a href="#/topic/${topic}/unanswered" ${unanswered ? 'aria-current="page"' : ''}>${uiMarkup("Unanswered")}</a></nav>
      ${viewer ? `<button type="button" class="social-secondary" data-follow-topic="${topic}" ${visit.following == null ? 'disabled' : ''}>${visit.following ? 'Unfollow topic' : 'Follow topic'}</button>` : ''}
      ${viewer && state.mode === 'firebase' ? `<span data-topic-mute-control="${topic}">${topicMuteButton(topic)}</span>` : ''}
      ${visit.followError && !visit.busy ? `<p role="status">Couldn’t check whether you follow this topic.</p><button type="button" class="social-secondary" data-retry-topic-follow>Retry follow status</button>` : ''}
      ${weeklyPromptMarkup(visit.prompt, topic)}
      <div class="social-feed-list topic-posts">${entries.map(post => `<article class="panel"><div class="post-body"><strong>${escapeHTML(post.authorName)}</strong>${postBodyMarkup(post.body, post.spoiler)}<a href="#/post/${post.id}">${uiMarkup("Open conversation")}</a></div></article>`).join('')}</div>
      ${visit.error ? `<p role="status">Couldn’t load this topic.</p><button class="social-secondary" data-retry-topic>${uiMarkup("Retry")}</button>` : visit.busy ? `<p role="status">Loading posts…</p>` : !entries.length && !visit.page?.next ? `<p>${unanswered ? "No unanswered posts in this topic." : "No posts in this topic yet."}</p>` : ''}
      ${visit.page?.next && !visit.busy && !visit.error ? `<button class="social-secondary" data-load-topic>${uiMarkup("Load more")}</button>` : ''}`;
    if (viewer) renderShell(content, {right:false});
    else root.innerHTML = `<div class="public-feed"><main id="app-main" class="public-feed-main"><a href="#/home">${uiMarkup("Back to feed")}</a>${content}</main></div>`;
    if (viewer && topicPreferencesFailed) refreshTopicPreferenceControls();
  };
  if (viewer && state.mode === 'firebase' && !unanswered && !visit.promptChecked) {
    visit.promptChecked = true;
    void socialAction(viewer.uid, 'topicPrompt', {topic}).then(({prompt}) => {
      if (current() && prompt) { visit.prompt = prompt; render(); }
    }).catch(() => {});
  }
  if (visit.busy || (visit.page && !next && !visit.error && !retryFollowing)) { render(); return; }
  visit.busy = true;
  visit.error = false;
  render();
  try {
    const [page, followed] = await Promise.all([
      retryFollowing && visit.page ? null : readPublicFeed(null, next ? visit.page?.next : null, null, topic, unanswered),
      viewer && visit.following == null ? socialAction(viewer.uid, 'topicList').then(result => {
        visit.followError = false;
        return result;
      }).catch(() => { visit.followError = true; return null; }) : null
    ]);
    if (page) visit.page = mergePublicFeedPage(next ? visit.page : null, page);
    if (followed) visit.following = followed.topics.includes(topic);
  } catch { visit.error = true; }
  finally { visit.busy = false; if (current()) render(); }
}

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
  try{
    applyRuntimeSettings(readSettingsCache('guest'));
    root.innerHTML=loadingScreen();
    const [env] = await Promise.all([initFirebase(), setInterfaceLanguage().catch(() => {})]);
    if(env.mode==='demo' && window.TEFSEN_FORCE_DEMO_MODE!==true)
      throw new Error('Production Firebase is unavailable.');
    setState({mode:env.mode,initialized:true});
    stopAuth=observeAuth(env.mode,handleAuthChange);
  }catch(error){
    console.error(error);
    appStarted=false;
    root.innerHTML=`<main id="app-main" class="app-error-screen"><div><h1>Tefsen is unavailable</h1><p>Unable to connect to Firebase. Check your internet connection and try again.</p><button class="btn btn-primary" type="button" data-retry-boot>${uiMarkup("Retry")}</button></div></main>`;
  }
}

let feedDrawFrame = 0;
function refreshFeedViews() {
  if (currentRoute() === 'post') {
    activeThreadTools?.refreshFeedPost();
    return;
  }
  if (feedDrawFrame) return;
  const viewer = state.user;
  feedDrawFrame = requestAnimationFrame(() => {
    feedDrawFrame = 0;
    const [route] = routeParts();
    if (viewer !== state.user) return;
    if (route === 'home') void renderHome();
    if (route === 'profile') refreshProfilePosts?.();
  });
}

async function handleAuthChange(user) {
  playSpace.leave();
  const previousUser = state.user;
  if (previousUser && previousUser.uid !== user?.uid) modalRoot.innerHTML = '';
  if (previousUser?.uid !== user?.uid) for (const key of undoableReplies.keys()) cancelQueuedReply(key);
  if (user?.uid || previousUser) {
    try {
      if (user?.uid) localStorage.setItem(offlineOwnerKey, user.uid);
      else localStorage.removeItem(offlineOwnerKey);
    } catch {}
  }
  authStatusKnown = true;
  profileActivityPosts = [];
  refreshProfilePosts = null;
  stopPosts?.();stopPosts=null;
  cancelAnimationFrame(feedDrawFrame);feedDrawFrame=0;
  stopOwnPhoto?.();stopOwnPhoto=null;
  stopMemberActivity?.();stopMemberActivity=null;
  stopTopicPreferences?.();stopTopicPreferences=null;
  topicPreferences = null;
  topicPreferencesFailed = false;
  topicPreferenceUpdate = null;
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
  followedTopics = null;
  topicRevision++;
  topicsUnavailable = topicsLoading = false;
  stopRestrictions?.();
  stopRestrictions = null;
  blocked = state.mode === 'firebase' && user ? null : new Set();
  blocksFailed = false;
  discoveryMode = '';
  suggestedWriters = [];
  privateFollowingLists = null;
  selectedFollowingList = '';
  postSearchFilters = { author: '', days: 0, polls: false };
  activeSearchMode = 'people';
  state.searchQuery = '';
  savedLibrarySource = [];
  savedSearch = '';
  savedWithNotes = false;
  savedOldestFirst = false;
  savedRenderVersion++;
  currentUserSettings=readSettingsCache(user?.uid || 'guest');
  applyRuntimeSettings(currentUserSettings);
  clearTimeout(membershipExpiryTimer);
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
  root.innerHTML=loadingScreen("Opening your Tefsen space…");
  const userId=user.uid;
  try{
    const profile=await getProfile(state.mode,user).catch(()=>normalizeUser({
      uid:user.uid,fullName:user.displayName||user.email||'Tefsen User',email:user.email||''
    },user.uid));
    if(state.user?.uid!==userId)return;
    setState({profile});
    scheduleMembershipExpiry();
    if (state.mode === 'firebase' && user.emailVerified) stopMemberActivity = trackMemberActivity(user);
    stopOwnPhoto = watchOwnProfilePhoto(state.mode, user, photo => {
      if (state.user?.uid !== userId || (state.profile?.photoUrl === photo.photoUrl &&
        Boolean(state.profile?.profilePhotoRemoved) === photo.profilePhotoRemoved)) return;
      setState({ profile: { ...state.profile, ...photo }, posts: state.posts.map(post =>
        postBelongsToUser(post, userId) ? { ...post, authorPhotoUrl: photo.photoUrl } : post) });
      const [route, profileId] = routeParts();
      if (route === 'home') refreshFeedViews();
      if (route === 'profile' && (!profileId || profileId === userId)) renderRoute();
    });
    // Auth + essential profile are sufficient to render. Other account calls
    // are optional and must never leave the app on a perpetual spinner.
    if (['sign-in', 'join'].includes(currentRoute())) {
      history.replaceState(null, '', authReturnPath());
    }
    renderRoute();
    if (state.mode === 'firebase') {
      observeTopicPreferences(user);
      stopRestrictions = watchRestrictions(user, ids => {
        if (state.user !== user) return;
        const target = routeParts()[1];
        const wasBlocked = blocked?.has(target);
        blocksFailed = !ids;
        blocked = ids;
        if (currentRoute() === 'home') void renderHome();
        if (currentRoute() === 'search') void renderSearch(state.searchQuery, {force:true});
        if (currentRoute() === 'profile' && target && (ids?.has(target) || wasBlocked)) renderRoute();
        if (modalRoot.querySelector('[data-writers]')) modalRoot.innerHTML = '';
      });
    }
    stopPosts = subscribePosts(state.mode, posts => {
      if(state.user?.uid!==userId)return;
      feedHasLoaded=true;
      setState({ posts });
      refreshFeedViews();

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
        const atWriteRevision = likeWriteRevision;
        void hydratePostLikeState(state.mode, state.user.uid, visibleIds).then(result => {
          if (run !== likeHydrationRun || state.user?.uid!==userId || atWriteRevision !== likeWriteRevision) return;
          for (const id of visibleIds) {
            if (likeRequests.has(id)) continue;
            if (result.liked.has(id)) reactionState.liked.add(id);
            else reactionState.liked.delete(id);
          }
          const latest = state.posts;
          const updated = latest.map(post => {
            if (!result.counts.has(post.id) || likeRequests.has(post.id)) return post;
            const next = result.counts.get(post.id);
            return Number(post.likeCount || 0) === next ? post : { ...post, likeCount:next };
          });
          if (updated.some((post, index) => post !== latest[index])) setState({ posts:updated });
          refreshFeedViews();
        }).catch(error => console.warn('Like-state reconciliation failed:', error));
      }
    }, error => {
      if(state.user?.uid!==userId)return;
      feedHasLoaded=true;
      console.error(error);
      toast("Couldn’t load posts. Check your connection and try again.", 'error');
      refreshFeedViews();
    });
    stopFollowing = subscribeFollowingFeed(state.mode, userId, feed => {
      if (state.user?.uid !== userId) return;
      const previousPosts = followingFeed?.posts;
      const previousAuthors = followingFeed?.authors;
      followingFeed = feed;
      followingFailed = false;
      if (followerThread && !feed.authors.has(followerThread.author)) followerThread.revoke();
      if (currentRoute() === 'home' && state.activeFeedTab === 'following') renderHome();
      if (currentRoute() === 'profile') {
        const target = routeParts()[1];
        if (target && (previousAuthors?.has(target) !== feed.authors.has(target) ||
            feed.posts.some(p => postBelongsToUser(p,target) && !previousPosts?.includes(p)) ||
            previousPosts?.some(p => postBelongsToUser(p,target) && !feed.posts.includes(p)))) renderRoute();
      }
      if (['saved', 'recent'].includes(currentRoute()) && previousAuthors && [...previousAuthors].some(id => !feed.authors.has(id))) {
        renderRoute();
      }
    }, () => {
      if (state.user?.uid !== userId) return;
      followingFeed = null;
      followingFailed = true;
      followerThread?.revoke();
      if (currentRoute() === 'home' && state.activeFeedTab === 'following') renderHome();
      if (currentRoute() === 'profile' && routeParts()[1]) renderRoute();
      if (['saved', 'recent'].includes(currentRoute())) renderRoute();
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
      if (currentRoute() === 'post') activeThreadTools?.refreshReactions();
      else if (currentRoute()!=='games') renderRoute();
    }).catch(error=>console.warn('Optional account data unavailable',error));
  }catch(error){
    if(state.user?.uid!==userId)return;
    console.error(error);
    root.innerHTML=`<main id="app-main" class="app-error-screen"><div><h1>Unable to open your account</h1><p>Account information could not load.</p><button class="btn btn-primary" type="button" data-retry-profile>${uiMarkup("Try again")}</button></div></main>`;
  }
}

function trackMemberActivity(viewer) {
  let lastAttempt = 0;
  let sending = false;
  const interval = 90_000;
  async function checkIn() {
    if (state.user !== viewer || document.visibilityState !== 'visible' || !navigator.onLine ||
        sending || Date.now() - lastAttempt < interval) return;
    lastAttempt = Date.now();
    sending = true;
    try { await recordMemberActivity(viewer.uid); } catch { /* Activity updates never block the app. */ }
    finally { sending = false; }
  }
  const timer = setInterval(checkIn, interval);
  document.addEventListener('visibilitychange', checkIn);
  window.addEventListener('online', checkIn);
  void checkIn();
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', checkIn);
    window.removeEventListener('online', checkIn);
  };
}

function loadingScreen(text = 'Opening Tefsen…') {
  return `<main id="app-main" class="signal-launch" tabindex="-1">
    ${brandMark()}<p class="launch-status" role="status">${uiMarkup(text)}</p>
    <div class="launch-track" aria-hidden="true"></div>
    <div class="launch-help" role="status">Tefsen is taking longer than usual. Check your connection.<br>
      <a href="" data-reload-app>${uiMarkup("Try again")}</a></div>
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
    <a class="public-brand" href="#/home">${brandMark()}</a>
    <a class="public-sign-in" href="${feed}">${feed === '#/home' ? uiMarkup("Browse feed") : uiMarkup("Back to thread")} ${icon('arrow-right', 16)}</a>
  </header>${languagePickerMarkup()}${isRegister === undefined ? '' : `<div class="signal-segment" role="group" aria-label="${uiMarkup("Account access")}">
    <button type="button" data-auth-switch="login" aria-pressed="${!isRegister}">${uiMarkup("Sign in")}</button>
    <button type="button" data-auth-switch="register" aria-pressed="${isRegister}">${uiMarkup("Create account")}</button>
  </div>`}`;
}

function authHeroMarkup(title, description, glyph) {
  return `<section class="signal-panel signal-auth-hero">${signalArtwork()}
    <div><h1>${escapeHTML(title)}</h1><p>${escapeHTML(description)}</p></div><span class="signal-auth-icon">${icon(glyph, 23)}</span>
  </section>`;
}

function renderAuth(mode = 'login') {
  const isRegister = mode === 'register';
  root.innerHTML = `
    <main id="app-main" class="signal-auth" tabindex="-1">
      ${authMastheadMarkup(isRegister)}
      ${authHeroMarkup(isRegister ? uiText("Create your account") : uiText("Welcome back"),
        isRegister ? "Join the conversation and share your thoughts." : "Sign in with your email or username.", isRegister ? 'user' : 'lock')}
      ${state.mode === 'demo' ? `<div class="demo-banner"><span><b>Preview mode:</b> Firebase is not connected yet.</span><a href="#" data-demo-info>Setup</a></div>` : ''}
      <form class="form-grid signal-auth-form" data-auth-form="${isRegister ? 'register' : 'login'}">
        ${isRegister ? `<div class="field"><label for="fullName">${uiMarkup("Full name")}</label><div class="signal-input">${icon('user', 19)}<input class="input" id="fullName" name="fullName" autocomplete="name" required maxlength="80"></div></div>` : ''}
        <div class="field"><label for="${isRegister ? 'email' : 'identifier'}">${isRegister ? uiMarkup("Email") : uiMarkup("Email or username")}</label><div class="signal-input">${icon('at', 19)}
          ${isRegister
            ? '<input class="input" id="email" name="email" type="email" autocomplete="email" required>'
            : '<input class="input" id="identifier" name="identifier" autocomplete="username" autocapitalize="none" spellcheck="false" required>'}
        </div></div>
        <div class="field"><label for="password">${uiMarkup("Password")}</label><div class="signal-input">${icon('lock', 20)}
          <input class="input" id="password" name="password" type="password" autocomplete="${isRegister ? 'new-password' : 'current-password'}" ${isRegister ? `minlength="${NEW_PASSWORD_MIN_LENGTH}"` : ''} required>
          <button class="public-icon" type="button" data-password-toggle aria-label="${uiMarkup("Show password")}">${icon('eye', 20)}</button>
        </div></div>
        ${!isRegister ? `<button class="signal-auth-forgot" type="button" data-forgot>${uiMarkup("Forgot password?")}</button>` : ''}
        <div class="form-error" data-auth-error></div>
        <button class="signal-primary" type="submit">${isRegister ? uiMarkup("Create account") : uiMarkup("Sign in")}</button>
      </form>
      <button class="signal-outline" type="button" data-google><span class="google-mark" aria-hidden="true"></span> ${uiMarkup("Continue with Google")}</button>
      ${state.mode === 'demo' ? `<button class="signal-outline" type="button" data-demo-login>${icon('eye',18)} Preview the social app</button>` : ''}
    </main>`;
  normalizeRenderedAccessibility(root);
}

function renderEmailConfirmation() {
  root.innerHTML=`<main id="app-main" class="signal-auth" tabindex="-1">
    <header class="signal-auth-header"><span class="public-brand">${brandMark()}</span></header>
    ${authHeroMarkup(uiText("Confirm your email"), "Open the confirmation link in your inbox, then come back here.", 'at')}
    <button type="button" class="signal-primary" data-verify-check>I&#39;ve verified my email</button>
    <button type="button" class="signal-outline" data-verify-resend>${uiMarkup("Resend verification email")}</button>
    <button type="button" class="signal-outline" data-logout>${uiMarkup("Sign out")}</button>
    <p class="form-help">Check Spam if the email doesn’t arrive.</p>
    </main>`;
}

function renderPasswordRecovery() {
  const returnPath = authReturnPath();
  const back = returnPath.startsWith('#/post/') ? '#/sign-in' + returnPath.slice(1) : '#/sign-in';
  root.innerHTML = `<main id="app-main" class="signal-auth" tabindex="-1">
    <header class="signal-auth-header">
      <a class="public-icon" href="${back}" aria-label="${uiMarkup("Back to sign in")}">${icon('arrow-left', 22)}</a>
      <a class="public-brand" href="#/home">${brandMark()}</a>
    </header>
    ${authHeroMarkup(uiText("Account recovery"), "Enter your email or username to request a password reset link.", 'lock')}
    <form class="form-grid signal-auth-form" data-recovery-form>
      <div class="field"><label for="recovery-identifier">${uiMarkup("Email or username")}</label>
        <div class="signal-input">${icon('at', 19)}<input class="input" id="recovery-identifier" name="identifier" value="${escapeHTML(recoveryIdentifier)}" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
      </div>
      <p class="signal-auth-status" role="status" data-recovery-status></p>
      <button class="signal-primary" type="submit">${uiMarkup("Send reset link")}</button>
    </form>
  </main>`;
}

function demoBanner() {
  if (state.mode !== 'demo') return '';
  return `<div class="demo-banner"><span><b>Interface preview mode.</b> Add your Firebase Web config to sync real Tefsen accounts and data.</span><a href="#" data-demo-info>View setup</a></div>`;
}

function alertsNavigationLabel(count) {
  const alerts = uiText("Alerts");
  return count ? uiText("{0}, {1} unread notifications", alerts, count) : alerts;
}

function refreshUnreadBadge(shell) {
  const alerts = shell.querySelector('.social-dock [data-route="notifications"]');
  if (!alerts) return;
  const badge = alerts.querySelector('[data-unread-badge]');
  const count = state.unreadCount;
  badge.hidden = !count;
  badge.textContent = count > 99 ? '99+' : String(count);
  alerts.setAttribute('aria-label', alertsNavigationLabel(count));
}

function renderShell(content, options = {}) {
  const route = currentRoute();
  const shellKey = JSON.stringify([state.user?.uid, location.hash, document.documentElement.lang]);
  const existing = root.querySelector('[data-social-shell]');
  if (existing?.dataset.socialShell === shellKey) {
    const region = existing.querySelector('.content-wrap');
    region.classList.toggle('wide', Boolean(options.wide));
    region.innerHTML = content;
    refreshUnreadBadge(existing);
    normalizeRenderedAccessibility(region);
    return;
  }
  const showProfileActive = (route === 'profile' && (!routeParts()[1] || routeParts()[1] === state.user?.uid));
  const entering = lastRenderedRoute && lastRenderedRoute !== route;
  const resetScroll = ['settings','profile','library','topic','games'].includes(route);
  const targetScroll = resetScroll ? 0 : lastRenderedRoute === route ? window.scrollY : (scrollByRoute.get(route) || 0);
  if(lastRenderedRoute && lastRenderedRoute!==route)scrollByRoute.set(lastRenderedRoute,window.scrollY);
  lastRenderedRoute=route;
  root.innerHTML = `
    <div class="app-shell tefsen-text-social" data-social-shell="${escapeHTML(shellKey)}">
      <header class="topbar social-topbar">
        <button class="topbar-brand social-brand" type="button" data-route="home" aria-label="${uiMarkup("Tefsen home")}">
          ${brandMark()}<span class="eclipse-name">Tefsen</span>
        </button>
        <div class="topbar-actions">
          <button class="icon-button" type="button" data-route="search" aria-keyshortcuts="Control+K Meta+K" title="${uiMarkup("Search people and posts")} (Ctrl/⌘ K)" aria-label="${uiMarkup("Search people and posts")}">${icon('search',20)}<span class="desktop-label">${uiMarkup("Search people and posts")}</span><kbd>${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd></button>
          <button class="icon-button" type="button" data-profile-menu aria-label="${uiMarkup("More options")}" aria-haspopup="menu" aria-expanded="${state.ui.profileMenu ? 'true' : 'false'}">${icon('more',22)}</button>
        </div>
      </header>
      <main id="app-main" class="main-area social-main" tabindex="-1">
        <div class="content-wrap ${options.wide ? 'wide' : ''} ${entering ? 'social-route-enter' : ''}">${content}</div>
      </main>
      <nav class="mobile-bottom social-mobile-nav" aria-label="${uiMarkup("Main navigation")}">
        <div class="social-dock">
          <button class="${route === 'home' ? 'active' : ''}" type="button" data-route="home" aria-label="${uiMarkup("Home")}" ${route === 'home' ? 'aria-current="page"' : ''}>${icon('home',22)}<span>${uiMarkup("Home")}</span></button>
          <button class="${route === 'notifications' ? 'active' : ''}" type="button" data-route="notifications" ${route === 'notifications' ? 'aria-current="page"' : ''}><span class="social-dock-icon">${icon('bell',22)}<small data-unread-badge hidden aria-hidden="true"></small></span><span>${uiMarkup("Alerts")}</span></button>
          ${state.mode === 'firebase' ? `<button type="button" class="${route==='games'?'active':''}" data-route="games" ${route==='games'?'aria-current="page"':''}>
            ${icon('trophy',22)}<span>Games</span></button>` : ''}
          ${[['saved','bookmark','Saved posts'], ...(state.mode === 'firebase' ? [['library/drafts','edit','My Writing']] : [])].map(([path,glyph,label])=>{
            const active=route === path.split('/')[0];
            return `<button type="button" class="desktop-nav ${active ? 'active' : ''}" data-route="${path}" ${active ? 'aria-current="page"' : ''}>${icon(glyph,22)}<span>${uiMarkup(label)}</span></button>`;
          }).join('')}
          <button class="${showProfileActive ? 'active' : ''}" type="button" data-route="profile" aria-label="${uiMarkup("Profile")}" ${showProfileActive ? 'aria-current="page"' : ''}>${icon('user',22)}<span>${uiMarkup("Profile")}</span></button>
          <button type="button" class="desktop-nav ${route === 'settings' ? 'active' : ''}" data-route="settings" ${route === 'settings' ? 'aria-current="page"' : ''}>${icon('settings',22)}<span>${uiMarkup("Settings and privacy")}</span></button>
        </div>
        <button class="social-dock-post" type="button" data-action="compose" aria-label="${uiMarkup("Create post")}">${icon('plus',19)}<span>${uiMarkup("New post")}</span></button>
      </nav>
    </div>
    ${state.ui.profileMenu ? renderProfileDropdown() : ''}`;
  refreshUnreadBadge(root);
  normalizeRenderedAccessibility(root);
  requestAnimationFrame(()=>{if(currentRoute()===route)window.scrollTo(0,targetScroll);});
}
function renderProfileDropdown() {
  const p = state.profile || {};
  const username = String(p.username || '').replace(/^@+/, '');
  return `<div class="profile-menu-backdrop" data-profile-menu-dismiss aria-hidden="true"></div>
    <section class="dropdown profile-dropdown" data-dropdown role="menu" aria-label="${uiMarkup("Account menu")}">
      <div class="dropdown-user" role="presentation">${avatar(p,'sm')}<div><b>${escapeHTML(p.fullName || uiText('Tefsen member'))}</b>${username ? `<small>@${escapeHTML(username)}</small>` : ''}</div></div>
      <button type="button" data-route="profile" role="menuitem" tabindex="-1">${icon('user',17)} <span>${uiMarkup("Your profile")}</span></button>
      ${state.mode === 'firebase' ? `<button type="button" data-route="library/drafts" role="menuitem" tabindex="-1">${icon('edit',17)} <span>${uiMarkup("My Writing")}</span></button>` : ''}
      ${state.mode === 'firebase' ? `<button type="button" data-route="games" role="menuitem" tabindex="-1">${icon('trophy',17)} <span>Games</span></button>` : ''}
      <button type="button" data-route="saved" role="menuitem" tabindex="-1">${icon('bookmark',17)} <span>${uiMarkup("Saved posts")}</span></button>
      <div class="dropdown-separator" role="separator"></div>
      <button type="button" data-open-appearance role="menuitem" tabindex="-1">${icon('palette',17)} <span>${uiMarkup("Appearance")}</span></button>
      <button type="button" data-route="settings" role="menuitem" tabindex="-1">${icon('settings',17)} <span>${uiMarkup("Settings and privacy")}</span></button>
      <button type="button" data-route="subscription" role="menuitem" tabindex="-1">${icon('info',17)} <span>Tefsen Plus &amp; Pro</span></button>
      ${adminCapability ? `<button type="button" data-route="admin" role="menuitem" tabindex="-1">${icon('check',17)} ${uiMarkup("Moderation")}</button>` : ''}
      <div class="dropdown-separator" role="separator"></div>
      <button type="button" class="dropdown-danger" data-logout role="menuitem" tabindex="-1">${icon('logout',17)} ${uiMarkup("Sign out")}</button>
    </section>`;
}
function syncProfileMenu(restoreFocus = false) {
  document.querySelectorAll('.profile-menu-backdrop, .profile-dropdown').forEach(el => el.remove());
  const trigger = document.querySelector('[data-profile-menu]');
  if (!state.ui.profileMenu) {
    trigger?.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('profile-menu-open');
    if (restoreFocus) trigger?.focus({preventScroll:true});
    return;
  }
  root.insertAdjacentHTML('afterend', renderProfileDropdown());
  trigger?.setAttribute('aria-expanded', 'true');
  document.documentElement.classList.add('profile-menu-open');
  document.querySelector('.profile-dropdown [role="menuitem"]')?.focus({preventScroll:true});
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

function feedPreference(ownerId, field, fallback) {
  if (!ownerId) return fallback;
  try { return JSON.parse(localStorage.getItem(`tefsen.feed.${ownerId}.${field}`)) ?? fallback; }
  catch { return fallback; }
}

function saveFeedPreference(ownerId, field, value) {
  if (!ownerId) return false;
  try {
    localStorage.setItem(`tefsen.feed.${ownerId}.${field}`, JSON.stringify(value));
    return true;
  } catch { return false; }
}

let recentViewVersion = 0;
async function renderRecentlyViewed() {
  const ownerId = state.user?.uid;
  const version = ++recentViewVersion;
  const ids = feedPreference(ownerId, 'recent', []).filter(validPublicEntryId).slice(0, 15);
  const heading = `<div class="social-section-heading"><h1>${uiMarkup("Recently viewed")}</h1><button type="button" class="social-secondary" data-route="settings/preferences">Back to preferences</button></div>`;
  if (!ids.length) {
    renderShell(heading + emptyState('history', "No recent posts", "Posts you open in this browser will appear here."), {right:false});
    return;
  }
  renderShell(heading + `<p role="status">Loading recent posts…</p>`, {right:false});
  const results = await Promise.allSettled(ids.map(id => getPost(state.mode, id, { requireServer: true })));
  if (version !== recentViewVersion || state.user?.uid !== ownerId || currentRoute() !== 'recent') return;
  const posts = results.flatMap(result => {
    if (result.status !== 'fulfilled' || !result.value) return [];
    const post = result.value;
    if (post.hidden || (state.mode !== 'demo' && post.status !== 'published')) return [];
    if (post.visibility === 'followers' && !ownsPost(post, ownerId) &&
        (followingFailed || (followingFeed && !followingFeed.authors.has(post.firebaseUid || post.authorId)))) return [];
    return state.mode === 'demo' || ['public', 'followers'].includes(post.visibility) ? [post] : [];
  });
  const failed = results.some(result => result.status === 'rejected' && result.reason?.code !== 'permission-denied');
  renderShell(heading + `<div class="social-thread-tools"><button type="button" class="social-secondary" data-clear-recent>Clear history</button>${failed ? `<button type="button" class="social-secondary" data-retry-recent>Retry loading recent posts</button>` : ''}</div>` +
    (posts.length ? `<div class="social-feed-list">${posts.map(postCard).join('')}</div>` : failed ? '' : emptyState('history', "No recent posts are available")), {right:false});
}

function communityLinkCard(row, label = row.authorName) {
  if (!validPublicEntryId(row?.postId)) return '';
  const suffix = validPublicEntryId(row.replyId) ? `/${encodeURIComponent(row.replyId)}` : '';
  return `<article class="panel"><div class="post-body"><strong>${escapeHTML(label)}</strong><p>${escapeHTML(row.text)}</p><a href="#/post/${encodeURIComponent(row.postId)}${suffix}">${suffix ? uiMarkup("Open reply") : uiMarkup("Open conversation")}</a></div></article>`;
}

function communityDialog(title, contents) {
  return `<div class="modal-backdrop" data-modal-backdrop><section class="modal" role="dialog" aria-modal="true" aria-label="${escapeHTML(title)}"><header class="modal-head"><h2>${escapeHTML(title)}</h2><button type="button" class="close-btn" data-close-modal aria-label="${uiMarkup("Close")}">${icon('close',19)}</button></header><div class="modal-body">${contents}</div></section></div>`;
}

let libraryVisit = 0;
async function renderPostLibrary(kind) {
  const owner = state.user?.uid;
  const version = ++libraryVisit;
  const scheduled = kind === 'scheduled';
  const heading = writingHeading(kind, uiMarkup);
  if (kind === 'drafts') {
    renderShell(heading + '<section data-writing-drafts></section>', {right:false});
    refreshWritingDrafts();
    return;
  }
  const current = () => owner && owner === state.user?.uid && version === libraryVisit && currentRoute() === 'library' && routeParts()[1] === kind;
  renderShell(heading + `<p role="status">Loading posts…</p>`, {right:false});
  try {
    const { posts } = await socialAction(owner, scheduled ? 'scheduledPosts' : 'archivedPosts');
    if (!current()) return;
    const rows = posts.map(row => {
      const label = !scheduled ? 'Restore post' : row.state === 'failed' ? 'Remove failed post' : 'Cancel scheduled post';
      const date = scheduled ? new Date(row.publishAtMillis).toLocaleString() : '';
      const edit = scheduled && row.state === 'queued' && row.revision
        ? `<button type="button" class="social-secondary" data-edit-scheduled-post="${escapeHTML(row.postId)}"
          data-revision="${escapeHTML(row.revision)}" data-publish-at="${escapeHTML(row.publishAtMillis)}"
          data-post-text="${escapeHTML(row.text)}">${uiMarkup("Edit scheduled post")}</button>` : '';
      return `<article class="panel"><div class="post-body"><p>${escapeHTML(row.text)}</p>${date ? `<small>${escapeHTML(date)}</small>` : ''}${row.error ? `<p class="form-error">${escapeHTML(row.error)}</p>` : ''}
        <div class="social-thread-tools">${edit}<button type="button" class="social-secondary" data-library-post="${escapeHTML(row.postId)}" data-library-kind="${kind}">${uiMarkup(label)}</button></div></div></article>`;
    });
    const calendar = scheduled && hasPro(state.profile) && rows.length ? `<div class="member-controls" data-schedule-calendar>
      <label>Scheduled date <input type="date"></label><button type="button">All dates</button><span role="status"></span></div>` : '';
    renderShell(heading + calendar + (rows.length ? `<div class="social-feed-list">${rows.join('')}</div>` : `<p>${uiMarkup("No posts here yet.")}</p>`), {right:false});
    const filter = root.querySelector('[data-schedule-calendar]');
    if (filter) {
      const input = filter.querySelector('input');
      const entries = filter.nextElementSibling.children;
      const dates = posts.map(row => localDay(row.publishAtMillis));
      input.onchange = () => {
        let shown = 0;
        Array.from(entries).forEach((el,i) => {
          el.hidden = Boolean(input.value && dates[i] !== input.value);
          if (!el.hidden) shown++;
        });
        filter.querySelector('[role=status]').textContent = shown ? `${shown} scheduled` : 'No posts on this date.';
      };
      filter.querySelector('button').onclick = () => { input.value = ''; input.onchange(); };
    }
  } catch (error) {
    if (current()) renderShell(heading + `<p role="alert">${escapeHTML(humanError(error))}</p><button class="social-secondary" type="button" data-library-retry="${kind}">${uiMarkup("Retry")}</button>`, {right:false});
  }
}

function openScheduledEditor(button) {
  const { editScheduledPost: postId, revision, publishAt, postText } = button.dataset;
  const date = new Date(Number(publishAt));
  if (!validPublicEntryId(postId) || !Number.isFinite(date.getTime())) return;
  const localTime = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  const policy = getWebPostingPolicy(state.profile || {}, { admin:adminCapability });
  const { maxChars } = postLimits({ subscribed:policy.subscribed, admin:policy.admin });
  modalRoot.innerHTML = communityDialog("Edit scheduled post", `<form class="form-grid" data-schedule-editor="${escapeHTML(postId)}" data-revision="${escapeHTML(revision)}" data-publish-at="${date.getTime()}">
    <label>${uiMarkup("Post text")} <textarea class="textarea" name="content" maxlength="${maxChars}" required>${escapeHTML(postText)}</textarea></label>
    <label>Publish time <input class="input" type="datetime-local" name="publishAt" value="${localTime}" required></label>
    <p class="form-error" role="status" data-schedule-error></p>
    <button type="submit" class="btn btn-primary">${uiMarkup("Save changes")}</button></form>`);
}

async function saveScheduledEditor(form) {
  const viewer = state.user;
  const submit = form.querySelector('button[type="submit"]');
  if (!viewer || submit.disabled) return;
  const fields = new FormData(form);
  const body = fields.get('content').trim();
  const dateField = form.elements.namedItem('publishAt');
  const publishAtMillis = dateField.value === dateField.defaultValue
    ? Number(form.dataset.publishAt) : new Date(dateField.value).getTime();
  const status = form.querySelector('[data-schedule-error]');
  status.textContent = '';
  const issue = !body || !Number.isFinite(publishAtMillis) ? 'Enter post text and a publish time.'
    : hasOutsideLink(body) ? linkError : '';
  if (issue) { status.textContent = issue; return; }
  await withButton(submit, async () => {
    try {
      const result = await socialAction(viewer.uid, 'editScheduledPost', {
        postId:form.dataset.scheduleEditor, revision:form.dataset.revision, body, publishAtMillis
      });
      if (result?.saved !== true) throw new Error('The schedule could not be saved.');
      if (state.user !== viewer) return;
      if (form.isConnected) modalRoot.innerHTML = '';
      if (currentRoute() === 'library' && routeParts()[1] === 'scheduled') await renderPostLibrary('scheduled');
      toast("Scheduled post updated.", 'success');
    } catch (error) {
      if (form.isConnected && state.user === viewer) status.textContent = humanError(error);
    }
  });
}

let sharedCollectionVisit = 0;
async function renderSharedCollection(ownerId, token) {
  const version = ++sharedCollectionVisit;
  const viewer = state.user;
  const current = () => version === sharedCollectionVisit && viewer === state.user && currentRoute() === 'collection' &&
    routeParts()[1] === ownerId && routeParts()[2] === token;
  const display = content => {
    if (viewer) renderShell(content, {right:false});
    else root.innerHTML = `<div class="public-feed"><main id="app-main" class="public-feed-main"><a href="#/home">${uiMarkup("Back to feed")}</a>${content}</main></div>`;
  };
  display(`<h1>${uiMarkup("Shared collection")}</h1><p role="status">Loading posts…</p>`);
  try {
    const result = await readSharedCollection(ownerId, token);
    if (current()) display(`<h1>${escapeHTML(result.name)}</h1>${result.posts.length ? `<div class="social-feed-list">${result.posts.map(row => communityLinkCard(row)).join('')}</div>` : `<p>No public posts in this collection.</p>`}`);
  } catch (error) {
    if (current()) display(`<h1>${uiMarkup("Shared collection")}</h1><p role="alert">${escapeHTML(humanError(error))}</p>`);
  }
}

function sharingCollectionLink(ownerId, token) {
  return `${location.origin}${location.pathname}#/collection/${encodeURIComponent(ownerId)}/${encodeURIComponent(token)}`;
}

async function renderGuestProfileReplies(profileId) {
  const current = () => !state.user && currentRoute() === 'profile' && routeParts()[1] === profileId && routeParts()[2] === 'replies';
  const display = content => { root.innerHTML = `<div class="public-feed"><main id="app-main" class="public-feed-main"><a href="#/home">${uiMarkup("Back to feed")}</a>${content}</main></div>`; };
  display(`<h1>${uiMarkup("Public replies")}</h1><p role="status">${uiMarkup("Loading replies…")}</p>`);
  try {
    const result = await readPublicProfileReplies(profileId);
    if (current()) display(`<h1>${result.profileName ? `Replies by ${escapeHTML(result.profileName)}` : uiMarkup("Public replies")}</h1>${result.replies.map(row => communityLinkCard(row, `Reply to ${row.authorName}`)).join('') || `<p>No public replies available.</p>`}`);
  } catch (error) {
    if (current()) display(`<h1>${uiMarkup("Public replies")}</h1><p role="alert">${escapeHTML(humanError(error))}</p>`);
  }
}

async function openCollectionSharing(folderId, update) {
  const owner = state.user;
  const folder = savedFolders.find(item => item.id === folderId);
  if (!folder || !owner || state.mode !== 'firebase') return;
  modalRoot.innerHTML = communityDialog(uiText("Share collection"), `<p role="status" data-sharing-loading>Loading sharing settings…</p>`);
  const loading = modalRoot.querySelector('[data-sharing-loading]');
  try {
    const result = await socialAction(owner.uid, 'collectionSharing', { folderId, ...(typeof update === 'boolean' ? { enabled:update } : {}) });
    if (!loading.isConnected || state.user !== owner) return;
    const link = result.shareToken && sharingCollectionLink(result.ownerId, result.shareToken);
    modalRoot.innerHTML = communityDialog(`Share ${folder.name}`, `<p>Anyone with the link can view public Tefsen posts in this folder. Bookmark notes stay private.</p>
      <div class="social-thread-tools">${link ? `<button type="button" class="social-secondary" data-copy-collection="${escapeHTML(link)}">Copy link</button>` : ''}
      <button type="button" class="social-secondary" data-set-collection="${escapeHTML(folderId)}" data-collection-enabled="${!link}">${link ? "Stop sharing" : "Enable sharing"}</button></div>`);
  } catch (error) {
    if (loading.isConnected) loading.textContent = humanError(error);
  }
}

let listsModal;
function drawFollowingLists() {
  const context = listsModal;
  if (!context || state.user !== context.viewer) return;
  const { target, error, rows, busy, editing } = context;
  modalRoot.innerHTML = communityDialog("Private following lists", `
    ${error ? `<p role="alert" class="form-error">${escapeHTML(error)}</p>` : ''}
    <form class="form-grid" data-following-list-form>
      <label>${editing ? uiMarkup("Rename list") : "New list name"} <input class="input" name="name" maxlength="40" required value="${escapeHTML(editing?.name)}" ${busy ? 'disabled' : ''}></label>
      <button type="submit" class="social-secondary" ${busy ? 'disabled' : ''}>${editing ? "Save name" : uiMarkup("Create list")}</button>
    </form>
    <div class="social-feed-list">${rows.map(list => {
      const member = target && list.members.includes(target);
      return `<article class="panel"><div class="post-body"><strong>${escapeHTML(list.name)}</strong>
        <div class="social-thread-tools">${target
          ? `<button type="button" class="social-secondary" data-list-member="${escapeHTML(list.id)}" data-list-enable="${!member}" ${busy ? 'disabled' : ''}>${member ? 'Remove from list' : 'Add to list'}</button>`
          : `<button type="button" class="social-secondary" data-list-rename="${escapeHTML(list.id)}" ${busy ? 'disabled' : ''}>Rename</button>
             <button type="button" class="social-secondary" data-list-delete="${escapeHTML(list.id)}" ${busy ? 'disabled' : ''}>Delete</button>`}</div></div></article>`;
    }).join('')}</div>`);
}
async function loadFollowingLists(action, fields = {}) {
  const context = listsModal;
  if (!context || context.busy || state.user !== context.viewer) return;
  context.busy = true;
  context.error = '';
  drawFollowingLists();
  const marker = modalRoot.querySelector('[data-following-list-form]');
  try {
    if (action) await socialAction(context.viewer.uid, action, fields);
    const result = await socialAction(context.viewer.uid, 'followingLists');
    if (state.user !== context.viewer) return;
    context.rows = result.lists;
    privateFollowingLists = result.lists;
    if (!privateFollowingLists.some(list => list.id === selectedFollowingList)) selectedFollowingList = '';
    if (action === 'followingListSave') context.editing = null;
    if (currentRoute() === 'home') void renderHome();
  } catch (error) {
    context.error = humanError(error);
  } finally {
    context.busy = false;
    if (listsModal === context && marker?.isConnected) drawFollowingLists();
  }
}
async function openFollowingLists(target = null) {
  if (!state.user || state.mode !== 'firebase') return;
  listsModal = { viewer: state.user, target, rows: privateFollowingLists || [], busy: false, editing: null, error: '' };
  await loadFollowingLists();
}

const translationLanguages = {
  si:'සිංහල', ta:'தமிழ்', en:'English', es:'Español', fr:'Français', pt:'Português', 'pt-PT':'Português (Portugal)',
  ar:'العربية', bn:'বাংলা', 'zh-CN':'简体中文', 'zh-TW':'繁體中文', de:'Deutsch', hi:'हिन्दी', id:'Bahasa Indonesia',
  it:'Italiano', ja:'日本語', ko:'한국어', ms:'Bahasa Melayu', ru:'Русский', th:'ไทย', tr:'Türkçe', ur:'اردو', vi:'Tiếng Việt'
};

function openTranslation(postId, replyId = '') {
  if (state.mode !== 'firebase' || !state.user) return;
  const setting = preferredPostTranslationLanguage();
  const preferred = Object.hasOwn(translationLanguages, setting) ? setting : 'en';
  modalRoot.innerHTML = communityDialog(uiText("Translate"), `<form class="form-grid" data-translation-form="${escapeHTML(postId)}" data-translation-reply="${escapeHTML(replyId)}">
    <label>${uiMarkup("Translate to")} <select class="select" name="language">${Object.entries(translationLanguages).map(([code, label]) =>
      `<option value="${code}" lang="${code}" ${code === preferred ? 'selected' : ''}>${escapeHTML(label)}</option>`).join('')}</select></label>
    <p data-translation-result role="status"></p><button class="btn btn-primary" type="submit">${uiMarkup("Translate")}</button></form>`);
}

async function handleTranslation(form) {
  const result = form.querySelector('[data-translation-result]');
  const button = form.querySelector('button[type="submit"]');
  await withButton(button, async () => {
    const viewer = state.user;
    result.textContent = uiText("Translating…");
    try {
      const language = new FormData(form).get('language');
      const response = await translateCommunityText(form.dataset.translationForm, form.dataset.translationReply || null, language);
      rememberPostTranslationLanguage(language);
      if (form.isConnected && viewer === state.user) result.textContent = response.text;
    } catch (error) { if (form.isConnected && viewer === state.user) result.textContent = humanError(error); }
  });
}

function postCard(post) {
  const liked = reactionState.liked.has(post.id);
  const saved = reactionState.saved.has(post.id);
  const title = String(post.title || '').trim();
  const body = String(post.content || '').trim();
  const heading = body ? communityPostTitle(title, body) : '';
  const published = timestampToDate(post.createdAt ?? post.createdAtMillis);
  const followersOnly = post.visibility === 'followers';
  const authorRoute = `profile/${encodeURIComponent(post.firebaseUid || post.authorId || '')}`;
  const handle = String(post.authorUsername || '').replace(/^@/, '');
  return `<article class="panel post-card social-post-card" data-post-id="${escapeHTML(post.id)}">
    <header class="post-head">
      <button class="social-avatar-button" type="button" data-route="${authorRoute}">${avatar({fullName:post.authorName,photoUrl:post.authorPhotoUrl})}</button>
      <div class="post-head-main">
        <button class="user-name-link" type="button" data-route="${authorRoute}"><b>${escapeHTML(post.authorName || 'Tefsen User')} ${verifiedMark(post.verified,post.role)}${eclipseMark(post)}</b></button>
        <small class="post-meta">
          ${followersOnly ? `${icon('lock',13)}<span class="post-meta-identity">${uiMarkup("Followers only")}</span><span aria-hidden="true">·</span>`
            : `${post.guestPublic === true ? `<span role="img" aria-label="${uiMarkup("Public post")}">${icon('globe',13)}</span>` : ''}
              ${handle ? `<span class="post-meta-identity">@${escapeHTML(handle)}</span><span aria-hidden="true">·</span>` : ''}`}
          ${published && Number.isFinite(published.getTime())
            ? `<time datetime="${published.toISOString()}">${escapeHTML(published.toLocaleDateString(document.documentElement.lang, { dateStyle:'medium' }))}</time>`
            : `<span>${uiMarkup("Date unavailable")}</span>`}
        </small>
      </div>
      <button class="post-menu" type="button" data-post-menu="${escapeHTML(post.id)}" aria-label="${uiMarkup("Post options")}">${icon('more',20)}</button>
    </header>
    <div class="post-body" data-route="post/${encodeURIComponent(post.id)}" role="link" tabindex="0" aria-label="${uiMarkup("Read post")}">
      ${post.ama === true ? `<small>${uiMarkup("Ask me anything")}</small>` : ''}
      ${post.seriesTitle ? `<small>${uiMarkup("Series · {0}", post.seriesTitle)}</small>` : ''}
      ${post.quotedPostId ? `<small>Quotes a Tefsen post</small>` : ''}
      ${heading && !post.spoiler ? `<h3>${escapeHTML(heading)}</h3>` : ''}
      ${post.spoiler ? `<p>${escapeHTML(post.spoiler)} · Open to reveal</p>` : `<p>${formatCommunityText((body || title).slice(0,620))}${(body || title).length > 620 ? '…' : ''}</p>`}
      ${Array.isArray(post.poll?.options) ? `<small class="social-subtle">Poll · Open post to vote or see results</small>` : ''}
      ${(body || title).length > 620 ? `<span class="social-read-more">${uiMarkup("Read more")}</span>` : ''}
    </div>
    ${topicLink(post.topic)}
    <footer class="post-actions">
      <button class="action-btn like ${liked ? 'active' : ''}" data-like="${escapeHTML(post.id)}" aria-pressed="${liked}" aria-label="${uiMarkup("Like post")}">${icon('heart',21)}<span class="action-count">${formatCount(post.likeCount)}</span></button>
      <button class="action-btn" data-route="post/${encodeURIComponent(post.id)}" aria-label="${uiMarkup("Read replies")}">${icon('comment',20)}<span class="action-count">${formatCount(post.commentCount)}</span>${post.commentCount === 0 && (!post.replyAudience || post.replyAudience === 'everyone') && !ownsPost(post,state.user?.uid) ? `<span class="first-reply">${uiMarkup("Be the first to reply.")}</span>` : ''}</button>
      <button class="action-btn ${saved ? 'active' : ''}" data-save="${escapeHTML(post.id)}" aria-label="${uiMarkup("Save post")}" aria-pressed="${saved}">${icon('bookmark',21)}</button>
    </footer>
  </article>`;
}
function topicDirectory(followed) {
  const order = [...new Set([...followed.filter(id => ownOption(topics,id)), ...Object.keys(topics)])];
  return `<aside class="topic-directory" aria-label="${uiMarkup("Topics")}">
    <div class="topic-landscape">${signalArtwork()}</div>
    <h2>${uiMarkup("Topics")}</h2>
    ${order.map(id=>`<a href="#/topic/${id}"><span aria-hidden="true">#</span>${uiMarkup(topics[id])}${icon(followed.includes(id)?'check':'arrow-right',16)}</a>`).join('')}
  </aside>`;
}

function homeTopicsMarkup(followed, open) {
  const followedIds = new Set(followed.filter(id => ownOption(topics, id)));
  const links = ids => ids.map(id => `<a href="#/topic/${id}" data-home-topic="${id}">${uiMarkup(topics[id])}</a>`).join('');
  return `<details class="home-topics" ${open ? 'open' : ''}>
    <summary><span>${uiMarkup('Topics')}</span><span class="home-topics-chevron" aria-hidden="true"></span></summary>
    <div class="home-topics-panel">
      ${followedIds.size ? `<p>${uiMarkup('Followed topics')}</p><div class="home-topic-links">${links([...followedIds])}</div>` : ''}
      <div class="home-topic-links">${links(Object.keys(topics).filter(id => !followedIds.has(id)))}</div>
    </div>
  </details>`;
}

let stopRestrictions = null;
let blocksFailed = false;
let blocked = new Set();
const playSpace = createPlaySpace({state, shell:renderShell, avatar, profile:getUserById,
  call:memberCall, watch:liveMembers, blocked:()=>blocked, host:root});
let discoveryMode = '';
let suggestedWriters = [];
let topicRevision = 0;
let topicsUnavailable = false;
let topicsLoading = false;

function loadInterests(viewer) {
  const revision = ++topicRevision;
  topicsLoading = true;
  topicsUnavailable = false;
  void socialAction(viewer.uid, 'topicList').then(result => {
    if (state.user === viewer && revision === topicRevision)
      followedTopics = Array.isArray(result.topics) ? result.topics : [];
  }).catch(() => {
    if (revision === topicRevision) topicsUnavailable = true;
  }).finally(() => {
    if (state.user !== viewer || revision !== topicRevision) return;
    topicsLoading = false;
    if (currentRoute() === 'home') void renderHome();
  });
}

function discoveryControls() {
  return `<div class="member-controls discover-controls" role="group" aria-label="Discover posts">
    <button type="button" data-discover="first" aria-pressed="${discoveryMode === 'first'}">Needs a reply</button>
    <button type="button" data-discover="topics" aria-pressed="${discoveryMode === 'topics'}">My topics</button>
    <button type="button" data-discover="people">Find your people</button>
  </div>`;
}

function memberRow(person, detail = '', requests = false) {
  const name = person.name || 'Tefsen member';
  const handle = String(person.username || '').replace(/^@+/,'');
  return `<div class="member-row">
    <button type="button" data-view-member="${escapeHTML(person.profileId || person.uid)}">
      ${avatar({fullName:name,photoUrl:person.photo},'sm')}
      <span><b>${escapeHTML(name)}</b><small>${escapeHTML([handle && '@'+handle,detail].filter(Boolean).join(' · '))}</small></span>
    </button>
    ${requests ? `<div class="member-controls" data-requester="${escapeHTML(person.uid)}">
      <button type="button" data-response="approve">Approve</button>
      <button type="button" data-response="decline">Decline</button></div>` : ''}
  </div>`;
}

async function showWriters(viewer) {
  modalRoot.innerHTML = communityDialog('Find your people', '<div data-writers role="status">Finding writers…</div>');
  const box = modalRoot.querySelector('[data-writers]');
  if (!blocked || followingFailed) {
    box.textContent = 'Your account preferences are unavailable. Refresh and try again.';
    return;
  }
  const candidates = suggestedWriters.filter(w => !followingFeed?.authors.has(w.uid)).slice(0,8);
  const results = await Promise.allSettled(candidates.map(async ({uid, shared}) => {
    const person = await getUserById(state.mode, uid, {fresh:true});
    if (!person || person.isPrivate || !box.isConnected || state.user !== viewer) return;
    const status = await getProfileFollowStatus(viewer.uid,person.uid);
    if (status !== 'none' || blocked?.has(person.uid) || !blocked) return;
    return memberRow({uid:person.uid,name:person.fullName,username:person.username,photo:person.photoUrl},
      [...shared].filter(id => ownOption(topics,id)).map(id => uiText(topics[id])).join(', '));
  }));
  if (!box.isConnected || state.user !== viewer) return;
  const rows = results.map(result => result.value).filter(Boolean).slice(0,5);
  box.innerHTML = rows.length ? '<p>Explore profiles from recent conversations. Shared topics come first.</p>' + rows.join('')
    : results.some(result => result.status === 'rejected') ? 'Couldn’t load suggestions. Try again later.'
    : 'No new suggestions right now. Follow a topic to find more writers.';
}

function openMemberList(viewer, targetUid, kind) {
  const requests = kind === 'requests';
  modalRoot.innerHTML = communityDialog(requests ? 'Follow requests' : uiText(kind === 'followers' ? 'Followers' : 'Following'),
    '<div data-people></div><p role="status"></p><button type="button" class="social-secondary" data-more-people>Show more</button>');
  const list = modalRoot.querySelector('[data-people]');
  const status = list.nextElementSibling;
  const more = status.nextElementSibling;
  let cursor;
  async function nextPage() {
    if (more.disabled || state.user !== viewer) return;
    more.disabled = true;
    status.textContent = 'Loading…';
    try {
      const result = requests ? await pendingRequests(viewer, cursor)
        : await memberCall(viewer,'getAccountFollowList',{targetUid,kind,...(cursor ? {cursor} : {})});
      if (!list.isConnected || state.user !== viewer) return;
      if (result.private) {
        list.replaceChildren();
        status.textContent = 'This list is private.';
        more.hidden = true;
        return;
      }
      list.insertAdjacentHTML('beforeend',result.people.map(p => memberRow(p,'',requests)).join(''));
      cursor = result.next;
      more.hidden = !cursor;
      more.textContent = 'Show more';
      status.textContent = list.children.length || cursor ? '' : requests ? 'No pending requests.' : 'No one here yet.';
    } catch {
      status.textContent = 'Couldn’t load this list. Check your connection.';
      more.textContent = 'Retry';
    } finally { more.disabled = false; }
  }
  more.onclick = nextPage;
  list.onclick = async event => {
    const control = event.target.closest('[data-response]');
    if (!requests || !control || state.user !== viewer) return;
    const row = control.closest('.member-row');
    const buttons = row.querySelectorAll('button');
    buttons.forEach(b => b.disabled = true);
    try {
      const result = await memberCall(viewer,'respondToFollowRequest',{
        requesterUid:control.parentElement.dataset.requester,approve:control.dataset.response === 'approve'
      });
      if (state.user !== viewer || !row.isConnected) return;
      row.remove();
      status.textContent = result.status === 'approved' ? 'Request approved.' :
        result.status === 'declined' ? 'Request declined.' : 'Request already handled.';
    } catch {
      buttons.forEach(b => b.disabled = false);
      status.textContent = 'Couldn’t update this request. Try again.';
    }
  };
  void nextPage();
}

function listVisibility() {
  const publicLists = state.profile?.followListsPublic ?? !(state.profile?.isPrivate || state.profile?.privacyTarget);
  return `<button type="button" class="social-secondary" data-list-visibility aria-pressed="${publicLists}">${publicLists ? 'Make lists private' : 'Show lists to members'}</button>`;
}

function openAnalytics(days = 7) {
  const rows = [...profileActivityPosts,...state.posts,...(followingFeed?.posts || [])].filter(post => ownsPost(post,state.user.uid));
  const {current, previous, top, percent} = creatorReport(rows, days);
  const metrics = {posts:'Posts', likes:'Likes', replies:'Replies', answered:'Posts with replies'};
  modalRoot.innerHTML = communityDialog('Creator analytics', `<div data-pro-tools>
    <div class="member-controls">${[7,30].map(n => `<button type="button" data-period="${n}" aria-pressed="${n === days}">${n} days</button>`).join('')}</div>
    <p>Based on your posts loaded on this device. Compare the last ${days} days with the previous ${days}.</p>
    ${current.posts ? `<strong>${percent}% of posts received a reply</strong><progress max="100" value="${percent}" aria-label="Posts with replies"></progress>` : '<p>No posts in this period.</p>'}
    <table class="member-report"><thead><tr><th>Activity</th><th>Current</th><th>Previous</th></tr></thead><tbody>
    ${Object.entries(metrics).map(([key,label]) => `<tr><th scope="row">${label}</th><td>${current[key]}</td><td>${previous[key]}</td></tr>`).join('')}</tbody></table>
    ${top ? `<p>Most replies</p><button type="button" class="social-secondary" data-top-post="${escapeHTML(top.id)}">${escapeHTML((top.content || top.title || 'View post').slice(0,90))}</button>` : ''}
  </div>`);
}

function mountTemplates(form, uid) {
  const box = form.querySelector('[data-templates]');
  if (!box) return;
  const field = form.elements.content;
  const status = box.querySelector('[role=status]');
  const list = box.querySelector('[data-template-list]');
  const read = () => templates(feedPreference(uid, 'templates', []));
  let items = read();
  function draw() {
    list.innerHTML = items.map((text,i) => `<div class="member-row">
      <button type="button" data-insert="${i}" title="Insert template">${escapeHTML(text)}</button>
      <button type="button" class="social-secondary" data-remove="${i}">Remove</button>
    </div>`).join('');
  }
  draw();
  box.onclick = event => {
    const control = event.target.closest('button');
    if (!control || state.user?.uid !== uid || !hasPro(state.profile)) return;
    const fresh = read();
    if (JSON.stringify(fresh) !== JSON.stringify(items)) {
      items = fresh;
      draw();
      status.textContent = 'Templates changed in another tab. Choose again.';
      return;
    }
    if (control.hasAttribute('data-insert')) {
      const value = appendTemplate(field.value, items[control.dataset.insert], field.maxLength);
      if (value === null) { status.textContent = 'This template would exceed the post limit.'; return; }
      field.value = value;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      box.open = false;
      field.focus();
      return;
    }
    const save = control.hasAttribute('data-save-template');
    const text = field.value.trim();
    if (save && (!text || text.length > 1000 || items.includes(text) || items.length >= 30)) {
      status.textContent = !text ? 'Write some text first.' : text.length > 1000 ? 'Use up to 1,000 characters.' :
        items.includes(text) ? 'Template already saved.' : 'Remove a template before saving another.';
      return;
    }
    const next = save ? [text,...items] : items.filter((_,i) => i !== Number(control.dataset.remove));
    if (!saveFeedPreference(uid,'templates',next)) { status.textContent = 'Browser storage unavailable.'; return; }
    items = next;
    draw();
    status.textContent = save ? 'Template saved.' : 'Template removed.';
  };
}

async function renderHome(switchFeed = false) {
  if (state.mode === 'firebase' && state.user && followedTopics === null && !topicsLoading && !topicsUnavailable)
    loadInterests(state.user);
  const following = state.activeFeedTab === 'following';
  if (following && state.user && state.mode === 'firebase' && privateFollowingLists === null) {
    const viewer = state.user;
    privateFollowingLists = [];
    void socialAction(viewer.uid, 'followingLists').then(({ lists }) => {
      if (state.user !== viewer) return;
      privateFollowingLists = lists;
      if (currentRoute() === 'home') void renderHome();
    }).catch(() => {});
  }
  const filterList = privateFollowingLists?.find(list => list.id === selectedFollowingList);
  const members = filterList ? new Set(filterList.members) : null;
  const publicPosts = getFilteredPosts(state.activeFeedTab === 'trending' ? 'trending' : 'recent');
  const feed = following ? [
    ...new Map([
      ...publicPosts.filter(post => followingFeed?.authors.has(post.firebaseUid || post.authorId)),
      ...(followingFeed?.posts || [])
    ].map(post => [post.id, post])).values()
  ].sort((a, b) => (timestampToDate(b.createdAt)?.getTime() || b.createdAtMillis || 0) -
    (timestampToDate(a.createdAt)?.getTime() || a.createdAtMillis || 0)) : publicPosts;
  const hiddenPosts = new Set(feedPreference(state.user?.uid, 'hidden', []));
  const mutedWords = feedPreference(state.user?.uid, 'words', []).map(word => word.toLowerCase());
  const mutedTopics = new Set(topicPreferences?.muted);
  const visibleFollowedTopics = (followedTopics || []).filter(topic => !mutedTopics.has(topic));
  const topicsControl = root.querySelector('.home-topics');
  const focusedTopic = topicsControl?.contains(document.activeElement)
    ? document.activeElement.dataset.homeTopic || 'summary' : null;
  const focusedFeedTab = document.activeElement?.matches('.social-feed-tabs [data-feed-tab]');
  const activeControl = document.activeElement?.dataset.discover;
  let posts = feed.filter(post => (!blocked || !restricted(post,blocked)) && (!following || !members || members.has(post.firebaseUid || post.authorId)) && !hiddenPosts.has(post.id) && !mutedTopics.has(post.topic) && !mutedWords.some(word =>
    String(post.title || '').toLowerCase().includes(word) || String(post.content || '').toLowerCase().includes(word)));
  const discovery = !following && state.mode === 'firebase';
  if (discovery) {
    const self = [state.user.uid,state.profile?.appUserId,state.profile?.localUserId].filter(Boolean);
    const results = discover(posts,new Set([...self,...(blocked || [])]),new Set(visibleFollowedTopics));
    suggestedWriters = results.writers;
    if (discoveryMode === 'first') posts = blocked ? results.first : [];
    if (discoveryMode === 'topics') posts = posts.filter(post => visibleFollowedTopics.includes(post.topic));
  }
  let cards;
  if (following && followingFailed) {
    cards = `<section class="social-empty" role="status"><h2>Couldn’t load your Following feed</h2><p>Check your connection and reload the page.</p></section>`;
  } else if (posts.length) {
    cards = posts.map(postCard).join('');
  } else if (!feedHasLoaded || (following && (!followingFeed || followingFeed.loading))) {
    cards = `<section class="social-empty" role="status"><h2>Loading posts…</h2></section>`;
  } else if (discovery && discoveryMode) {
    const first = discoveryMode === 'first';
    const message = first ? blocksFailed ? 'Couldn’t load account preferences. Refresh to retry.' : !blocked ? 'Checking your account preferences…' : 'No posts waiting for a first reply'
      : topicsLoading ? 'Loading your topics…' : topicsUnavailable ? 'Couldn’t load your topics'
      : visibleFollowedTopics.length ? 'No recent posts in your topics' : 'Choose a topic to follow';
    cards = `<section class="social-empty"><h2>${message}</h2>
      ${!first && topicsUnavailable ? '<button type="button" class="social-secondary" data-retry-interests>Retry</button>' : ''}
      ${!first && !topicsLoading ? `<div class="member-controls">${Object.keys(topics).filter(id => !mutedTopics.has(id)).map(id =>
        `<a href="#/topic/${id}">${uiMarkup(topics[id])}</a>`).join('')}</div>` : ''}
      <button type="button" class="social-secondary" data-discover="">Show all posts</button></section>`;
  } else if (following) {
    cards = `<section class="social-empty"><div>${icon('user',28)}</div><h2>${followingFeed.authors.size ? uiMarkup("No posts yet") : uiMarkup("Find your people")}</h2><p>Posts from people you follow appear here.</p><button class="social-secondary" type="button" data-feed-tab="recent">${uiMarkup("Explore everyone")}</button></section>`;
  } else {
    cards = `<section class="social-empty"><div>${icon('message',28)}</div><h2>Start a conversation</h2><p>Share a thought, a question, or something you learned.</p><button class="social-secondary" type="button" data-action="compose">${uiMarkup("Write a post")}</button></section>`;
  }
  const content = `${demoBanner()}
    <div class="home-layout">
    <section class="home-stream" aria-label="${uiMarkup('Home')}">
    <div class="home-toolbar">
      <div class="social-feed-tabs" role="group" aria-label="${uiMarkup("Feed selection")}" data-selected-feed="${following ? 'following' : 'recent'}">
        <span class="home-feed-indicator" aria-hidden="true"></span>
        <button type="button" class="${following ? '' : 'active'}" data-feed-tab="recent" aria-pressed="${!following}">${uiMarkup("Latest posts")}</button>
        <button type="button" class="${following ? 'active' : ''}" data-feed-tab="following" aria-pressed="${following}">${uiMarkup("Following")}</button>
      </div>
      ${homeTopicsMarkup(visibleFollowedTopics, topicsControl?.open)}
    </div>
    ${following && state.mode === 'firebase' ? `<div class="social-thread-tools">${privateFollowingLists?.length ? `<label>Show <select class="select" data-following-list-filter><option value="">${uiMarkup("All following")}</option>${privateFollowingLists.map(list => `<option value="${escapeHTML(list.id)}" ${list.id === selectedFollowingList ? 'selected' : ''}>${escapeHTML(list.name)}</option>`).join('')}</select></label>` : ''}<button type="button" class="social-secondary" data-following-lists>${uiMarkup("Manage lists")}</button></div>` : ''}
    ${discovery ? discoveryControls() : ''}
    ${following && followingFeed?.partial ? `<p class="social-subtle" role="status">Some Following posts couldn’t load.</p>` : ''}
    <div class="social-feed-list" aria-live="polite">${cards}</div>
    </section>
    ${topicDirectory(visibleFollowedTopics)}
    </div>`;
  renderShell(content,{right:false});
  if (activeControl) root.querySelector(`[data-discover="${activeControl}"]`)?.focus({preventScroll:true});
  if (focusedTopic) {
    const nextTopics = root.querySelector('.home-topics');
    const next = Array.from(nextTopics?.querySelectorAll('[data-home-topic]') || []).find(link => link.dataset.homeTopic === focusedTopic);
    (next || nextTopics?.querySelector('summary'))?.focus({preventScroll:true});
  }
  if (switchFeed || focusedFeedTab) {
    const tabs = root.querySelector('.social-feed-tabs');
    tabs.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    if (switchFeed && !currentUserSettings.reducedMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const indicator = tabs.querySelector('.home-feed-indicator');
      const offset = getComputedStyle(tabs).direction === 'rtl' ? '-100%' : '100%';
      indicator.animate?.([{transform:`translateX(${following ? '0%' : offset})`},
        {transform:`translateX(${following ? offset : '0%'})`}], {duration:165, easing:'ease-out'});
    }
  }
}
function drawSavedLibraryResults() {
  const list = root.querySelector('[data-saved-results]');
  if (!list) return;
  const posts = savedLibraryPosts(savedLibrarySource, savedFolders, activeSavedFolder, savedSearch, savedOldestFirst, savedWithNotes);
  const count = root.querySelector('[data-saved-count]');
  count.textContent = uiText(posts.length === 1 ? '1 bookmark' : '{0} bookmarks', posts.length);
  root.querySelector('[data-saved-with-notes]')?.setAttribute('aria-pressed', String(savedWithNotes));
  const actions = root.querySelector('[data-folder-actions]');
  if (actions) actions.hidden = !savedFolders.some(folder => folder.id === activeSavedFolder);
  if (posts.length) {
    const downloaded = new Set(offlinePosts(localStorage, state.user?.uid).map(row => row.id));
    const open = new Set(Array.from(list.querySelectorAll('[data-bookmark-options][open]'), row => row.dataset.bookmarkOptions));
    list.innerHTML = posts.map(post => `<div class="saved-library-entry">${postCard(post)}${state.mode === 'firebase' ? `
      ${post._bookmarkNote ? `<div class="saved-private-note">${icon('lock',15)}<div><span class="sr-only">${uiMarkup('Private note')}</span><p>${escapeHTML(post._bookmarkNote)}</p></div></div>` : ''}
      <details data-bookmark-options="${escapeHTML(post.id)}" class="social-options saved-bookmark-options" ${open.has(post.id) ? 'open' : ''}>
        <summary>${uiMarkup('Bookmark options')}</summary>
        <div class="saved-bookmark-tools">
          <button type="button" class="social-secondary" data-bookmark-note="${escapeHTML(post.id)}">${uiMarkup(post._bookmarkNote ? 'Edit private note' : 'Add private note')}</button>
          ${post.guestPublic && post.visibility === 'public' && !post.spoiler ? `<button type="button" class="social-secondary" data-offline-save="${escapeHTML(post.id)}" ${downloaded.has(post.id) ? 'disabled' : ''}>${uiMarkup(downloaded.has(post.id) ? 'Downloaded' : 'Download for offline reading')}</button>` : ''}
          ${folderPickerMarkup(post, savedFolders)}
        </div>
      </details>` : ''}</div>`).join('');
  } else if (savedSearch.trim()) {
    list.innerHTML = emptyState('search', uiText("No matching posts"), "Try another keyword, name, or @username.");
  } else if (savedWithNotes) {
    list.innerHTML = emptyState('bookmark', uiText('No saved posts with notes'), uiText('Add a private note from Bookmark options.')) +
      `<button type="button" class="social-secondary" data-clear-saved-notes>${uiMarkup('Clear notes filter')}</button>`;
  } else if (activeSavedFolder === UNFILED_SAVED_FOLDER) {
    list.innerHTML = emptyState('bookmark', "No unfiled posts", "New bookmarks appear here until you move them to a folder.");
  } else if (activeSavedFolder) {
    list.innerHTML = emptyState('bookmark', "This folder is empty", "Move a saved post into this folder to see it here.");
  } else {
    list.innerHTML = emptyState('bookmark', "No saved posts yet", "Save posts to find them again here.");
  }
  normalizeRenderedAccessibility(list);
}

async function renderSavedCommunity() {
  const viewer = state.user.uid;
  const version = ++savedRenderVersion;
  const isCurrent = () => savedRenderVersion === version && state.user?.uid === viewer && currentRoute() === 'saved';
  const language = document.documentElement.lang;
  const library = () => root.querySelector('[data-saved-library]');
  if (library()?.dataset.savedLibrary !== viewer) {
    renderShell(`<div class="social-section-heading"><h1>${uiMarkup("Saved posts")}</h1></div><section class="social-empty">Loading saved posts…</section>`, {right:false});
  }
  try {
    const foldersRequest = state.mode === 'firebase' ? socialAction(viewer, 'folderList').catch(() => null) : Promise.resolve(null);
    const loaded = await getSavedCommunityPosts(state.mode, viewer, [...state.posts, ...(followingFeed?.posts || [])]);
    if (!isCurrent()) return;
    reactionState.saved=new Set(loaded.savedIds||[]);
    savedLibrarySource = loaded.posts || [];
    if (!library() || library().dataset.libraryLanguage !== language) {
      renderShell(`${demoBanner()}<section class="social-saved" data-saved-library="${escapeHTML(viewer)}" data-library-language="${escapeHTML(language)}">
        <div class="social-section-heading saved-library-heading"><h1>${uiMarkup("Saved posts")}</h1><span class="saved-library-count" data-saved-count role="status"></span></div>${profileActivityNav('profile/'+encodeURIComponent(viewer), true, state.mode==='firebase' && state.profile?.isPrivate !== true, false, true)}
        <div class="social-folder-controls saved-library-filters">
          <label>${uiMarkup("Search your library")} <input class="input" type="search" data-saved-search value="${escapeHTML(savedSearch)}" placeholder="${uiMarkup('Post text, name, or note')}"></label>
          <label>${uiMarkup("Sort by")} <select class="select" data-saved-sort>
            <option value="newest" ${savedOldestFirst ? '' : 'selected'}>${uiMarkup("Newest posts")}</option>
            <option value="oldest" ${savedOldestFirst ? 'selected' : ''}>${uiMarkup("Oldest posts")}</option>
          </select></label>
          ${state.mode === 'firebase' ? `<button class="social-secondary saved-note-filter" type="button" data-saved-with-notes aria-pressed="${savedWithNotes}">${icon('edit',16)}${uiMarkup('With notes')}</button>` : ''}
        </div>
        <div class="social-thread-tools">
          ${state.mode === 'firebase' ? `<button type="button" class="social-secondary" data-shared-folders>${uiMarkup('Shared folders')}</button>` : ''}
          <a class="social-secondary" href="./offline.html">${uiMarkup('Offline reading')}</a>
        </div><div data-saved-folder-controls></div>
        <div class="social-feed-list" data-saved-results></div></section>`, {right:false});
    } else {
      refreshUnreadBadge(root);
    }
    drawSavedLibraryResults();
    const result = await foldersRequest;
    if (!isCurrent()) return;
    if (Array.isArray(result?.folders)) {
      savedFolders = result.folders;
      if (activeSavedFolder !== UNFILED_SAVED_FOLDER && !savedFolders.some(folder => folder.id === activeSavedFolder)) activeSavedFolder = null;
      root.querySelector('[data-saved-folder-controls]').innerHTML = foldersMarkup(savedFolders, activeSavedFolder);
      drawSavedLibraryResults();
    } else if (state.mode === 'firebase') {
      root.querySelector('[data-saved-folder-controls]').innerHTML =
        `<button class="social-secondary" type="button" data-retry-folders>Retry loading folders</button>`;
    }
  } catch(error) {
    console.error(error);
    if (isCurrent()) {
      renderShell(`<section class="social-empty"><h2>Saved posts unavailable</h2><button class="social-secondary" type="button" data-retry-folders>${uiMarkup("Retry")}</button></section>`,{right:false});
    }
  }
}

function openSavedFolderDialog(action) {
  const folder = savedFolders.find(item => item.id === activeSavedFolder);
  if (action !== 'folderCreate' && !folder) return;
  const removing = action === 'folderDelete';
  const title = removing ? 'Delete folder?' : action === 'folderRename' ? 'Rename folder' : 'New folder';
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal">
    <header class="modal-head"><h2>${title}</h2><button class="close-btn" type="button" data-close-modal aria-label="${uiMarkup("Close")}">${icon('close',19)}</button></header>
    <div class="modal-body"><form class="form-grid" data-folder-form="${action}" data-folder-id="${escapeHTML(folder?.id || '')}">
    ${removing ? `<p>Posts in this folder will move to Unfiled and stay saved.</p>` : `<label>${uiMarkup("Folder name")}
      <input class="input" name="name" maxlength="40" required value="${escapeHTML(action === 'folderRename' ? folder.name : '')}"></label>`}
    <p class="form-error" data-folder-error></p><button class="btn ${removing ? 'btn-danger' : 'btn-primary'}" type="submit">${removing ? uiMarkup("Delete folder") : uiMarkup("Save")}</button>
    </form></div></section></div>`;
}

function openSharedFolders() {
  const viewer = state.user;
  if (!viewer || state.mode !== 'firebase') return;
  modalRoot.innerHTML = communityDialog(uiText('Shared folders'), '<div data-shared-panel><p role="status" data-shared-status></p><div data-shared-content></div></div>');
  mountSharedFolders(modalRoot.querySelector('[data-shared-panel]'), async (action, data) => {
    if (viewer !== state.user) throw new Error('Your account changed. Reopen this folder.');
    const result = await socialAction(viewer.uid, action, data);
    if (viewer !== state.user) throw new Error('Your account changed. Reopen this folder.');
    return result;
  }, () => savedLibrarySource);
}

function openBookmarkNote(postId) {
  const post = savedLibrarySource.find(row => row.id === postId);
  if (!post) return;
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal">
    <header class="modal-head"><h2>${uiMarkup('Private note')}</h2><button type="button" class="close-btn" data-close-modal aria-label="${uiMarkup("Close")}">${icon('close',19)}</button></header>
    <form class="form-grid modal-body" data-bookmark-form="${escapeHTML(postId)}">
      <label>${uiMarkup('Your note')} <textarea class="textarea" name="note" maxlength="300">${escapeHTML(post._bookmarkNote || '')}</textarea></label>
      <p class="form-error" role="status"></p><button class="btn btn-primary" type="submit">${uiMarkup('Save')}</button>
    </form></section></div>`;
}

async function saveBookmarkNote(form) {
  const user = state.user;
  if (!user || currentRoute() !== 'saved' || form.dataset.pending) return;
  form.dataset.pending = 'true';
  const postId = form.dataset.bookmarkForm;
  const note = form.elements.namedItem('note').value;
  await withButton(form.querySelector('button[type="submit"]'), async () => {
    try {
      const result = await socialAction(user.uid, 'bookmarkNote', { postId, note });
      if (state.user !== user || currentRoute() !== 'saved') return;
      savedLibrarySource = savedLibrarySource.map(post => post.id === postId ? { ...post, _bookmarkNote: result.note } : post);
      if (form.isConnected) modalRoot.innerHTML = '';
      drawSavedLibraryResults();
    } catch (error) { form.querySelector('.form-error').textContent = humanError(error); }
    finally { delete form.dataset.pending; }
  });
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
  modalRoot.querySelector('[data-thread-reading]')?.close();
  clearTimeout(pollDeadlineTimer);
  activeThreadTools = null;
  followerThread = null;
  stopPostAvailability?.(); stopPostAvailability = null;
  stopComments?.(); stopComments = null;
}

function openThreadReadingDialog(title, content) {
  const dialog = document.createElement('dialog');
  dialog.className = 'thread-reading-dialog';
  dialog.dataset.threadReading = '';
  dialog.setAttribute('aria-labelledby', 'thread-reading-title');
  dialog.innerHTML = `<header class="thread-reading-header"><h2 id="thread-reading-title">${uiMarkup(title)}</h2>
    <form method="dialog"><button type="submit" class="social-secondary">${uiMarkup('Close')}</button></form></header>${content}`;
  dialog.addEventListener('close', () => dialog.remove(), { once:true });
  modalRoot.append(dialog);
  dialog.showModal();
  return dialog;
}

function openQuoteSelection(replyId) {
  const form = root.querySelector('[data-comment-form]');
  if (!form || form.elements.content.readOnly || form.elements.content.disabled) return;
  const postId = form.dataset.commentForm;
  const reply = currentComments.find(row => row.id === replyId);
  const source = replyId ? (isReplyTargetAvailable(reply) ? reply.content : '') :
    root.querySelector('#conversation-post .post-body [data-post-text]')?.textContent;
  if (!source) return;
  const dialog = openThreadReadingDialog('Quote a sentence',
    `<form class="form-grid" data-quote-sentence><label>${uiMarkup("Select text to quote")}<textarea class="textarea" readonly rows="5">${escapeHTML(source)}</textarea></label>
    <button class="social-secondary" type="submit">${uiMarkup("Quote selection")}</button><p role="status"></p></form>`);
  const selection = dialog.querySelector('textarea');
  selection.focus();
  selection.setSelectionRange(0, Math.min(source.match(/^[^.!?]+[.!?]/u)?.[0].length || source.length, 140));
  dialog.querySelector('[data-quote-sentence]').addEventListener('submit', event => {
    event.preventDefault();
    const liveForm = root.querySelector('[data-comment-form]');
    const field = liveForm?.elements.content;
    const target = currentComments.find(row => row.id === replyId);
    if (liveForm?.dataset.commentForm !== postId || !field || field.disabled || field.readOnly ||
        (replyId && (!isReplyTargetAvailable(target) || target.content !== source))) { dialog.close(); return; }
    const excerpt = quoteExcerpt(source, selection.selectionStart, selection.selectionEnd);
    if (!excerpt) { dialog.querySelector('[role="status"]').textContent = uiText('Select some text first.'); return; }
    const draft = quotedDraft(excerpt, field.value);
    if (draft.length > 1000) { dialog.querySelector('[role="status"]').textContent = uiText('Keep your reply to 1,000 characters.'); return; }
    replyTarget = replyId ? {postId, id:replyId} : null;
    showReplyTarget(liveForm, replyId || null, target);
    field.value = draft;
    field.dispatchEvent(new Event('input', {bubbles:true}));
    dialog.close();
    field.focus();
    field.setSelectionRange(draft.length, draft.length);
  });
}

async function openReactionPicker(postId) {
  const viewer = state.user;
  if (!viewer || state.mode !== 'firebase') return;
  modalRoot.innerHTML = communityDialog(uiText('Post reactions'),
    '<div data-reaction-panel><p role="status" data-reaction-status></p><div class="social-thread-tools" data-reaction-choices></div></div>');
  const panel = modalRoot.querySelector('[data-reaction-panel]');
  const status = panel.querySelector('[data-reaction-status]');
  const choices = panel.querySelector('[data-reaction-choices]');
  let selected = null;
  async function update(action, reaction) {
    if (!panel.isConnected || state.user !== viewer || choices.getAttribute('aria-busy') === 'true') return;
    choices.setAttribute('aria-busy', 'true');
    status.textContent = '';
    choices.querySelectorAll('button').forEach(button => { button.disabled = true; });
    try {
      const result = await socialAction(viewer.uid, action, {postId, reaction:reaction ?? null});
      if (!panel.isConnected || state.user !== viewer) return;
      selected = result.selected;
      choices.innerHTML = Object.entries(reactionLabels).map(([key, label]) =>
        `<button type="button" class="social-secondary" data-reaction-choice="${key}" aria-pressed="${selected === key}">${uiMarkup(label)}${result.counts?.[key] ? ' · ' + formatCount(result.counts[key]) : ''}</button>`).join('');
      if (reaction) choices.querySelector(`[data-reaction-choice="${reaction}"]`)?.focus();
    } catch (error) {
      status.textContent = humanError(error);
      if (!choices.childElementCount) choices.innerHTML = `<button type="button" class="social-secondary" data-reaction-retry>${uiMarkup('Retry')}</button>`;
    } finally {
      choices.removeAttribute('aria-busy');
      choices.querySelectorAll('button').forEach(button => { button.disabled = false; });
    }
  }
  choices.addEventListener('click', event => {
    const key = event.target.closest('[data-reaction-choice]')?.dataset.reactionChoice;
    if (key) void update('reactToPost', key === selected ? null : key);
    if (event.target.closest('[data-reaction-retry]')) void update('postReactions');
  });
  await update('postReactions');
}

function replyTargetPreview(id, reply, disabled, animate = false) {
  const name = reply?.authorName || uiText('Tefsen member');
  const excerpt = String(reply?.content || '').slice(0, 120);
  return `<div class="social-reply-context${animate ? ' reply-target-enter' : ''}" data-reply-context ${id ? '' : 'hidden'}>
    ${icon('comment',17)}
    <div class="reply-target-copy" aria-live="polite">
      <strong id="reply-target-label" data-reply-target-label>${id ? (reply ? uiMarkup('Replying to {0}', name) : uiMarkup('Earlier reply unavailable')) : ''}</strong>
      <span data-reply-target-excerpt>${escapeHTML(excerpt)}</span>
    </div>
    <button type="button" class="social-secondary" data-clear-reply-target aria-label="${uiMarkup('Clear reply target')}" ${disabled ? 'disabled' : ''}>${icon('close',18)}</button>
  </div>`;
}

function showReplyTarget(form, id, target) {
  const preview = form.querySelector('[data-reply-context]');
  const next = document.createElement('template');
  next.innerHTML = replyTargetPreview(id, target, false, Boolean(id));
  preview.replaceWith(next.content);
  form.dataset.replyTarget = id || '';
  const field = form.elements.namedItem('content');
  if (id) field.setAttribute('aria-describedby', 'reply-target-label');
  else field.removeAttribute('aria-describedby');
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = submit.dataset.repliesClosed === 'true' || Boolean(id && !target);
}

function isReplyTargetAvailable(reply) {
  return reply && reply.hidden !== true && (reply.visibilityStatus == null || reply.visibilityStatus === 'VISIBLE');
}

async function renderPostDetail(postId, focusReplyId = '') {
  leavePostDetail();
  const version = postDetailVersion;
  const userId = state.user?.uid;
  const isCurrent = () => postDetailVersion === version && state.user?.uid === userId &&
    currentRoute() === 'post' && routeParts()[1] === postId;
  function visibleReplyForm() {
    const form = root.querySelector('[data-comment-form]');
    return form?.dataset.commentForm === postId && form.dataset.commentOwner === userId ? form : null;
  }
  function focusedReply() {
    const form = visibleReplyForm();
    const field = document.activeElement;
    if (!form || field !== form.elements.content) return null;
    return { value: field.value, start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection };
  }
  let replyFocusBeforeLoad;
  let replyFormBeforeLoad;
  let post = state.posts.find(p => p.id === postId);
  const readDirectly = !post;
  if (!post) {
    replyFocusBeforeLoad = focusedReply();
    replyFormBeforeLoad = visibleReplyForm();
    renderShell(`<p class="social-subtle" role="status">${uiMarkup("Loading conversation…")}</p>`);
    post = await getPost(state.mode, postId, { requireServer:true, withAuthor:false }).catch(() => null);
  }
  if (!isCurrent()) return;
  const unavailable = () => {
    if (!isCurrent()) return;
    leavePostDetail();
    currentComments = [];
    renderShell(emptyState('info',uiText("Post unavailable"),"It may have been removed or you may not have permission to view it."));
  };
  if (!post) return unavailable();
  if (post.status === 'archived' || post.hidden) return unavailable();

  const followersOnly = post.visibility === 'followers';
  if (followersOnly) {
    const author = post.firebaseUid || post.authorId;
    if (post.status !== 'published' || post.hidden || (author !== userId &&
      (followingFailed || (followingFeed && !followingFeed.authors.has(author))))) return unavailable();
    if (author !== userId) followerThread = { author, revoke: unavailable };
  }

  const legacyStory = post.postType === 'success_story' || post.postType === 'journey_story';
  if (!followersOnly && legacyStory && (post.status !== 'published' || post.visibility !== 'public') &&
      post.authorId !== userId && !adminCapability) return unavailable();
  if (state.mode === 'firebase' && post.status === 'published' && (followersOnly || post.visibility === 'public')) {
    stopPostAvailability = watchPostAvailability(postId, unavailable, post.visibility);
  }

  if (validPublicEntryId(postId)) {
    const visits = feedPreference(userId, 'recent', []).filter(id => id !== postId);
    saveFeedPreference(userId, 'recent', [postId, ...visits].slice(0, 15));
  }

  currentComments = [];
  let repliesLoading = true;
  let repliesFailed = false;
  const title = String(post.title || '').trim();
  const body = String(post.content || '').trim();
  const heading = body ? communityPostTitle(title, body) : '';
  const own = ownsPost(post, userId);
  const readKey = `seen.${postId}`;
  let readThrough = feedPreference(userId, readKey, null);
  const replyTime = reply => timestampToDate(reply.createdAt)?.getTime() || reply.createdAtMillis || 0;
  const newestReplyTime = () => currentComments.reduce((newest, reply) => Math.max(newest, replyTime(reply)), 0);
  const firstUnread = () => readThrough == null ? null : currentComments.reduce((earliest, reply) =>
    replyTime(reply) > readThrough && reply.authorId !== userId && (!earliest || replyTime(reply) < replyTime(earliest)) ? reply : earliest, null);
  const tools = { thread: null, pinned: null, busy: false, error: '', likes: null, replySort: 'oldest', context: null };
  let highlighted = false;
  let updateReplyFinder;
  let redrawQueued = false;
  function queueMetadataDraw() {
    if (redrawQueued) return;
    redrawQueued = true;
    requestAnimationFrame(() => {
      redrawQueued = false;
      if (isCurrent()) draw();
    });
  }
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
  function focusReply(id, animate = false) {
    const row = document.getElementById(`reply-${id}`);
    if (!row) return false;
    row.focus({ preventScroll: true });
    const reducedMotion = currentUserSettings.reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ block:'center', behavior:animate && !reducedMotion ? 'smooth' : 'instant' });
    return true;
  }
  async function loadTools() {
    if (state.mode !== 'firebase') return;
    await Promise.all([
      socialAction(userId, 'thread', { postId }).then(thread => {
        tools.thread = thread;
        tools.error = '';
      }).catch(error => { tools.error = humanError(error); }).then(queueMetadataDraw),
      own ? socialAction(userId, 'pinGet', { targetUid: userId }).then(pin => {
        tools.pinned = (pin?.postIds || [pin?.postId]).includes(postId);
        queueMetadataDraw();
      }).catch(() => {}) : null,
      socialAction(userId, 'replyLikes', { postId }).then(likes => {
        tools.likes = new Set(likes.replyIds);
        queueMetadataDraw();
      }).catch(() => {})
    ]);
  }
  const draw = () => {
    const replyFocus = focusedReply() || (document.activeElement === document.body ? replyFocusBeforeLoad : null);
    const previousForm = visibleReplyForm() || replyFormBeforeLoad;
    const replyDraft = previousForm?.elements.content.value ?? loadDraft(localStorage, userId, postId);
    const pendingReply = replyRequests.has(`${userId}:${postId}`);
    const waitingForUndo = undoableReplies.has(`${userId}:${postId}`);
    const openThreadOptions = root.querySelector('[data-conversation-options]')?.open;
    const openReplyOptions = new Set(Array.from(root.querySelectorAll('[data-reply-options][open]'),
      menu => menu.dataset.replyOptions));
    const focusedLinkedReply = focusReplyId && document.activeElement?.id === `reply-${focusReplyId}`;
    replyFocusBeforeLoad = null;
    replyFormBeforeLoad = null;
    const liked = reactionState.liked.has(post.id), saved = reactionState.saved.has(post.id);
    const guestVisible = !followersOnly && post.guestPublic === true;
    const audience = tools.thread?.replyAudience || post.replyAudience || 'everyone';
    const pinnedReplyId = tools.thread && 'pinnedReplyId' in tools.thread ? tools.thread.pinnedReplyId : post.pinnedReplyId;
    const author = post.firebaseUid || post.authorId;
    const answered = new Set(currentComments.filter(reply => (reply.firebaseUid || reply.authorId) === author).map(reply => reply.replyToId));
    const unanswered = reply => !reply.replyToId && (reply.firebaseUid || reply.authorId) !== author && !answered.has(reply.id);
    const replies = [...currentComments].sort((a, b) => {
      const pinnedOrder = Number(b.id === pinnedReplyId) - Number(a.id === pinnedReplyId);
      if (pinnedOrder) return pinnedOrder;
      if (tools.replySort === 'likes') return (b.likeCount || 0) - (a.likeCount || 0) || replyTime(a) - replyTime(b);
      if (tools.replySort === 'unanswered') return Number(unanswered(b)) - Number(unanswered(a)) || replyTime(a) - replyTime(b);
      return tools.replySort === 'newest' ? replyTime(b) - replyTime(a) : replyTime(a) - replyTime(b);
    });
    const { quote, link, series = [] } = tools.context || {};
    const otherPosts = series.filter(row => row.postId !== postId);
    const replyOrders = { oldest: 'Oldest', newest: 'Newest', likes: 'Most liked', ...(post.ama ? { unanswered: 'Unanswered questions' } : {}) };
    const targetId = replyTarget?.postId === postId ? replyTarget.id : null;
    const target = targetId ? replyIndex.get(targetId) : null;
    const replyAvailable = isReplyTargetAvailable(target);
    const unreadReply = firstUnread();
    const content = `<section class="social-conversation"><div class="social-conversation-header"><button type="button" class="public-icon" data-back aria-label="${uiMarkup("Back")}">${icon('arrow-left',22)}</button><h1>${uiMarkup("Conversation")}</h1><button type="button" class="public-icon" data-jump-replies aria-label="${uiMarkup("Jump to replies")}">${icon('comment',21)}</button></div>
      <article class="panel detail-card" id="conversation-post" tabindex="-1">
        <header class="post-head">
          <button class="avatar-route-button" type="button" data-route="profile/${encodeURIComponent(author || '')}">${avatar({fullName:post.authorName,photoUrl:post.authorPhotoUrl})}</button>
          <div class="post-head-main">
            <button class="user-name-link" type="button" data-route="profile/${encodeURIComponent(author || '')}"><b>${escapeHTML(post.authorName)} ${verifiedMark(post.verified, post.role)}${eclipseMark(post)}</b></button>
            <small>${followersOnly ? uiMarkup("Followers only") + ' · ' : guestVisible ? uiMarkup("Public post") + ' · ' : ''}${relativeTime(post.createdAt ?? post.createdAtMillis)}</small>
          </div>
          <button class="post-menu" type="button" data-post-menu="${escapeHTML(post.id)}" aria-label="${uiMarkup("Post options")}">${icon('more',20)}</button>
        </header>
        <div class="post-body">${post.ama ? `<small>${uiMarkup("Ask me anything")}</small>` : ''}${post.seriesTitle ? `<small>${uiMarkup("Series · {0}", post.seriesTitle)}</small>` : ''}${heading && !post.spoiler ? `<h2>${escapeHTML(heading)}</h2>` : ''}<div ${post.spoiler ? '' : 'data-post-text'}>${postBodyMarkup(post.spoiler && heading ? `${heading}\n\n${body}` : body || title, post.spoiler)}</div>${topicLink(post.topic)}</div>
        <footer class="post-actions">
          <button class="action-btn like ${liked ? 'active' : ''}" data-like="${escapeHTML(post.id)}" aria-label="${uiMarkup("Like post")}" aria-pressed="${liked}"><span class="action-icon">${icon('heart',19)}</span><span class="action-count">${formatCount(post.likeCount)}</span></button>
          <button class="action-btn" type="button" data-jump-replies aria-label="${uiMarkup("Jump to replies")}">${icon('comment',19)}<span class="action-count">${formatCount(repliesLoading ? post.commentCount : currentComments.length)}</span></button>
          ${followersOnly ? '' : `<button class="action-btn ${saved ? 'active' : ''}" data-save="${escapeHTML(post.id)}" aria-label="${uiMarkup("Save post")}" aria-pressed="${saved}">${icon('bookmark',19)}</button>
          <button class="action-btn" data-share="${escapeHTML(post.id)}" aria-label="${uiMarkup("Share post")}">${icon('share',19)}</button>`}
        </footer>
      </article>
      ${quote ? communityLinkCard(quote, uiText("Quoted post · {0}", quote.authorName)) : tools.context && post.quotedPostId ? `<p>${uiMarkup("Quoted post unavailable.")}</p>` : ''}
      ${link && !post.spoiler && link.postId !== quote?.postId ? communityLinkCard(link, uiText("Tefsen link · {0}", link.authorName)) : ''}
      ${seriesNavigationMarkup(tools.context)}${otherPosts.length ? `<details><summary>${uiMarkup("More from this series")}</summary>${otherPosts.map(row => communityLinkCard(row)).join('')}</details>` : ''}
      <div data-thread-poll></div>
      <details class="social-options" data-conversation-options ${openThreadOptions ? 'open' : ''}><summary>${uiMarkup("Conversation options")}</summary>
      <div class="social-thread-tools">
        ${post.spoiler ? '' : `<button type="button" class="social-secondary" data-reading-view>${uiMarkup('Reading view')}</button>`}
        ${!post.spoiler && audience !== 'closed' ? `<button type="button" class="social-secondary" data-quote-selection>${uiMarkup('Quote a sentence')}</button>` : ''}
        ${state.mode === 'firebase' ? `<button type="button" class="social-secondary" data-post-reactions="${escapeHTML(postId)}">${uiMarkup('More reactions')}</button>` : ''}
        ${adminCapability && guestVisible && audience !== 'closed' && ownOption(topics, post.topic) ?
          `<button type="button" class="social-secondary" data-set-topic-prompt="${escapeHTML(postId)}" data-topic="${post.topic}">${uiMarkup('Set as weekly prompt')}</button>` : ''}
        <button type="button" class="social-secondary" data-find-replies>${uiMarkup('Find replies')}</button>
        ${guestVisible && !post.spoiler && state.mode === 'firebase' ? `<button type="button" class="social-secondary" data-translate-post="${escapeHTML(postId)}">${uiMarkup("Translate post")}</button>` : ''}
      </div>
      ${tools.thread ? `<div class="social-thread-tools">
        <button class="social-secondary" type="button" data-thread-action="mute">${tools.thread.muted ? uiMarkup("Unmute conversation") : uiMarkup("Mute conversation")}</button>
        <button class="social-secondary" type="button" data-thread-action="follow-thread">${tools.thread.following ? uiMarkup("Unfollow conversation") : uiMarkup("Follow conversation")}</button>
        ${own && tools.pinned !== null ? `<button class="social-secondary" type="button" data-thread-action="pin">${tools.pinned ? uiMarkup("Unpin from profile") : uiMarkup("Pin to profile")}</button>` : ''}</div>` : ''}
      ${own && tools.thread ? `<div class="social-thread-tools" role="group" aria-label="${uiMarkup("Who can reply")}">${Object.entries(replyAudiences).map(([id,label]) => `<button type="button" class="social-secondary" data-thread-action="reply-audience" data-audience="${id}" aria-pressed="${audience === id}">${uiMarkup(label)}</button>`).join('')}</div>` : ''}
      ${tools.error ? `<p role="status">${escapeHTML(tools.error)}</p>${!tools.thread ? `<button type="button" class="social-secondary" data-thread-action="retry">Retry conversation tools</button>` : ''}` : ''}
      </details>
      <div class="answers-head" id="conversation-replies" tabindex="-1"><h2>${guestVisible ? uiMarkup("Public replies") : uiMarkup("Replies")}</h2><span class="social-reply-count" aria-label="${uiMarkup("{0} replies", currentComments.length)}">${currentComments.length}</span><button type="button" class="public-icon conversation-return" data-back-to-post aria-label="${uiMarkup('Back to post')}">${icon('arrow-right',19)}</button></div>
      ${unreadReply || replies.length > 1 ? `<div class="social-thread-tools conversation-reply-tools">
      ${unreadReply ? `<button type="button" class="social-secondary" data-jump-unread>${uiMarkup("Jump to unread replies")}</button>` : ''}
      ${replies.length > 1 ? `<label>${uiMarkup("Sort replies")} <select class="select" data-reply-sort>${Object.entries(replyOrders).map(([value,label]) => `<option value="${value}" ${value === tools.replySort ? 'selected' : ''}>${uiMarkup(label)}</option>`).join('')}</select></label>` : ''}
      </div>` : ''}
      <div class="social-reply-list">${replies.length ? replies.map(answer => answerCard(answer, replyIndex.get(answer.replyToId), guestVisible && validPublicEntryId(postId), own && Boolean(tools.thread), answer.id === pinnedReplyId, tools.likes?.has(answer.id), audience === 'closed', guestVisible && !post.spoiler && state.mode === 'firebase', openReplyOptions.has(answer.id))).join('') : repliesLoading ? `<p class="social-subtle" role="status">${uiMarkup("Checking for replies…")}</p>` : repliesFailed ? `<p class="social-subtle">${uiMarkup("Couldn’t load replies.")}</p><button type="button" class="social-secondary" data-retry-replies>${uiMarkup("Try again")}</button>` : emptyState('comment',uiText("No replies yet"),uiText("Be the first to reply."))}</div>
      ${audience === 'closed' ? `<p class="social-subtle">${uiMarkup("Replies are closed.")}</p>` : audience === 'following' ? `<p class="social-subtle">${uiMarkup("The author allows replies from people they follow.")}</p>` : ''}
      <section class="panel answer-form"><form data-comment-form="${escapeHTML(post.id)}" data-comment-owner="${escapeHTML(userId)}" data-guest-public="${guestVisible}" data-reply-target="${escapeHTML(targetId || '')}">
        ${replyTargetPreview(targetId, replyAvailable ? target : null, pendingReply || audience === 'closed')}
        <div class="conversation-reply-input">
          <textarea class="textarea" name="content" aria-label="${uiMarkup("Your reply")}" ${targetId ? 'aria-describedby="reply-target-label"' : ''} placeholder="${uiMarkup(guestVisible ? "Public reply" : "Write a reply")}" required maxlength="1000" ${audience === 'closed' ? 'disabled' : ''} ${pendingReply ? 'readonly' : ''}>${escapeHTML(replyDraft)}</textarea>
          <button class="signal-primary" type="submit" ${audience === 'closed' || pendingReply || (targetId && !replyAvailable) ? 'disabled' : ''} data-replies-closed="${audience === 'closed'}"><span class="sr-only">${uiMarkup("Send")}</span> ${icon('send',19)}</button>
        </div>
        <div class="social-mention-results" data-mention-results aria-label="${uiMarkup("Suggested people")}"></div>
        <div class="social-reply-actions">
          ${guestVisible ? `<small>${uiMarkup("Anyone can read your reply.")}</small>` : ''}
          <small data-reply-send-label aria-live="polite">${waitingForUndo ? uiMarkup('Ready to send…') : pendingReply ? uiMarkup('Sending…') : ''}</small>
          <button type="button" class="social-secondary" data-undo-reply ${waitingForUndo ? '' : 'hidden'}>${uiMarkup('Undo reply')}</button>
        </div>
      </form></section></section>`;
    renderShell(content);
    const currentForm = visibleReplyForm();
    if (currentForm && previousForm?.submissionAttempt) currentForm.submissionAttempt = previousForm.submissionAttempt;
    root.querySelector('[data-retry-replies]')?.addEventListener('click', () => renderPostDetail(postId, focusReplyId));
    renderPoll();
    if (replyFocus && currentForm) {
      const field = currentForm.elements.content;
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
    refreshReactions: queueMetadataDraw,
    refreshFeedPost() {
      if (!isCurrent()) return;
      const next = state.posts.find(row => row.id === postId);
      if (!next) return;
      const contentFields = ['status', 'visibility', 'hidden', 'title', 'content', 'spoiler', 'replyAudience',
        'guestPublic', 'seriesTitle', 'quotedPostId', 'ama'];
      if (contentFields.some(key => next[key] !== post[key])) {
        if (next.hidden || next.visibility !== post.visibility || next.status !== post.status) unavailable();
        else void renderPostDetail(postId, focusReplyId);
        return;
      }
      const authorFields = ['authorName', 'authorPhotoUrl', 'role', 'verified', 'likeCount', 'commentCount'];
      const detailsChanged = authorFields.some(key => next[key] !== post[key]);
      const likeButton = root.querySelector('.detail-card [data-like]');
      const likeChanged = likeButton?.getAttribute('aria-pressed') !== String(reactionState.liked.has(postId));
      if (!detailsChanged && !likeChanged) return;
      post = next;
      queueMetadataDraw();
    },
    readPost() {
      if (!isCurrent() || post.spoiler || modalRoot.querySelector('[data-thread-reading][open]')) return;
      const panel = openThreadReadingDialog('Reading view', `<div class="thread-reading-settings">
        <button type="button" class="social-secondary" aria-pressed="false" data-reading-text-size>${uiMarkup('Larger text')}</button>
      </div><article class="thread-reading-body">
        <strong class="thread-reading-author">${escapeHTML(post.authorName || uiText('Tefsen member'))}</strong>
        ${heading ? `<h3>${escapeHTML(heading)}</h3>` : ''}${postBodyMarkup(body || title)}
      </article>`);
      panel.querySelector('[data-reading-text-size]').addEventListener('click', event => {
        const enlarged = panel.classList.toggle('thread-reading-large');
        event.currentTarget.setAttribute('aria-pressed', String(enlarged));
      });
    },
    findReplies() {
      if (!isCurrent() || modalRoot.querySelector('[data-thread-reading][open]')) return;
      const panel = openThreadReadingDialog('Find replies', `<label class="thread-reply-search">
        <span>${uiMarkup('Search loaded replies')}</span><input type="search" class="input" maxlength="100" autofocus>
      </label><p class="thread-search-status" role="status"></p><div class="thread-search-matches"></div>`);
      const input = panel.querySelector('input');
      const status = panel.querySelector('[role="status"]');
      const results = panel.querySelector('.thread-search-matches');
      const searchable = isReplyTargetAvailable;
      updateReplyFinder = () => {
        if (!panel.open) return;
        const term = input.value.trim().toLowerCase();
        const activeId = results.contains(document.activeElement) && document.activeElement.dataset.readingReply;
        let count = 0;
        results.innerHTML = term ? currentComments.filter(searchable).map(reply => {
          const text = String(reply.content || '');
          const index = text.toLowerCase().indexOf(term);
          if (index < 0) return '';
          count++;
          const start = Math.max(0, index - 35);
          const end = Math.min(text.length, index + term.length + 65);
          const snippet = (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
          return `<button type="button" class="thread-search-result" data-reading-reply="${escapeHTML(reply.id)}">
            <strong>${escapeHTML(reply.authorName || uiText('Tefsen member'))}</strong><span>${escapeHTML(snippet)}</span>
          </button>`;
        }).join('') : '';
        if (activeId) {
          const active = Array.from(results.querySelectorAll('[data-reading-reply]')).find(row => row.dataset.readingReply === activeId);
          (active || input).focus({preventScroll:true});
        }
        status.textContent = term ? uiText(count === 0 ? 'No matching replies.' : count === 1 ? '1 matching reply' : '{0} matching replies', count) : '';
      };
      input.addEventListener('input', updateReplyFinder);
      panel.addEventListener('close', () => { updateReplyFinder = null; }, { once:true });
      results.addEventListener('click', event => {
        const id = event.target.closest('[data-reading-reply]')?.dataset.readingReply;
        if (!isCurrent() || !id || !currentComments.some(row => row.id === id && searchable(row))) return;
        panel.close();
        focusReply(id, true);
      });
    },
    jumpUnread() {
      const reply = firstUnread();
      if (!reply || !isCurrent()) return;
      readThrough = newestReplyTime();
      const previous = feedPreference(userId, readKey, 0);
      saveFeedPreference(userId, readKey, Math.max(previous, readThrough));
      draw();
      focusReply(reply.id);
    },
    sort(order) {
      if (!isCurrent()) return;
      tools.replySort = order;
      draw();
      root.querySelector('[data-reply-sort]')?.focus({ preventScroll: true });
    },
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
          } else if (action === 'follow-thread') {
            const result = await socialAction(userId, 'threadFollow', { postId, enabled: !tools.thread.following });
            tools.thread.following = result.following;
          } else if (action === 'reply-audience' && own) {
            const result = await socialAction(userId, 'replyAudience', { postId, audience: button.dataset.audience });
            tools.thread.replyAudience = result.replyAudience;
          } else if (action === 'pin-reply' && own) {
            const result = await socialAction(userId, 'replyPin', { postId, replyId: button.dataset.pinReply || null });
            tools.thread.pinnedReplyId = result.pinnedReplyId;
          } else if (action === 'like-reply' && tools.likes) {
            const replyId = button.dataset.likeReply;
            const result = await socialAction(userId, 'replyLike', { postId, replyId, enabled: !tools.likes.has(replyId) });
            if (result.liked) tools.likes.add(replyId); else tools.likes.delete(replyId);
            const reply = replyIndex.get(replyId);
            if (reply) reply.likeCount = result.count;
          } else if (action === 'pin' && own) {
            const result = await socialAction(userId, 'pinSet', { postId: tools.pinned ? null : postId, expectedPostId: postId });
            tools.pinned = (result.postIds || [result.postId]).includes(postId);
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
  if (readDirectly) {
    const shown = post;
    void enrichPostAuthor(state.mode, shown).then(authorPost => {
      if (!isCurrent() || post !== shown || authorPost === shown) return;
      post = authorPost;
      queueMetadataDraw();
    });
  }
  if (state.mode === 'firebase' && (post.quotedPostId || post.seriesTitle || /tefsen\.com\//i.test(body))) {
    void socialAction(userId, 'postContext', { postId }).then(result => {
      tools.context = result;
      queueMetadataDraw();
    }).catch(() => {});
  }
  stopComments = subscribeComments(state.mode, postId, comments => {
    if (!isCurrent()) return;
    repliesLoading = false;
    repliesFailed = false;
    currentComments = comments;
    if (readThrough === null) {
      readThrough = newestReplyTime();
      saveFeedPreference(userId, readKey, readThrough);
    }
    replyIndex = new Map(comments.map(reply => [reply.id, reply]));
    draw();
    updateReplyFinder?.();
  }, error => {
    if (!isCurrent()) return;
    if (followersOnly && error.code === 'permission-denied') unavailable();
    else {
      repliesLoading = false;
      repliesFailed = true;
      draw();
      if (currentComments.length) toast(humanError(error), 'error');
    }
  }, { confirmedOnly: followersOnly, linkedReplyId: validPublicEntryId(focusReplyId) ? focusReplyId : null });
}

function answerCard(answer, parent, shareable, canPin, pinned, liked, closed, translatable, optionsOpen) {
  const user = { fullName: answer.authorName || answer.userName || 'Tefsen User', photoUrl: answer.authorPhotoUrl || answer.profileImageUrl || '' };
  const authorId = answer.authorId || answer.userId || answer.uid || '';
  const avatarHtml = authorId ? `<button class="avatar-route-button" type="button" data-route="profile/${encodeURIComponent(authorId)}">${avatar(user,'sm')}</button>` : avatar(user,'sm');
  const nameHtml = authorId ? `<button class="user-name-link" type="button" data-route="profile/${encodeURIComponent(authorId)}"><b>${escapeHTML(user.fullName)} ${verifiedMark(answer.verified || answer.authorVerified, answer.role || answer.authorRole)}${eclipseMark(answer)}</b></button>` : `<b>${escapeHTML(user.fullName)} ${verifiedMark(answer.verified || answer.authorVerified, answer.role || answer.authorRole)}${eclipseMark(answer)}</b>`;
  const context = parent ? `<button type="button" class="social-reply-parent" data-focus-reply="${escapeHTML(parent.id)}">${icon('arrow-left',15)}<span>${uiMarkup('Replying to {0} · {1}', parent.authorName || uiText('Tefsen member'), (parent.content || '').slice(0, 110))}</span></button>`
    : answer.replyToId ? `<small>${uiMarkup("Earlier reply unavailable")}</small>` : '';
  const share = shareable && answer.guestPublic === true && answer.hidden !== true &&
    answer.visibilityStatus === 'VISIBLE' && validPublicEntryId(answer.id)
    ? `<button type="button" class="social-secondary" data-share-reply="${answer.id}">${uiMarkup("Copy reply link")}</button>` : '';
  const translate = translatable && validPublicEntryId(answer.id) && answer.guestPublic === true
    ? `<button type="button" class="social-secondary" data-translate-reply="${answer.id}">${uiMarkup("Translate reply")}</button>` : '';
  const like = liked === undefined ? '' : `<button type="button" class="social-secondary" data-thread-action="like-reply" data-like-reply="${escapeHTML(answer.id)}" aria-pressed="${liked}">${uiMarkup(liked ? "Unlike" : "Like")} · ${formatCount(answer.likeCount || 0)}</button>`;
  const pin = canPin ? `<button type="button" class="social-secondary" data-thread-action="pin-reply" data-pin-reply="${pinned ? '' : escapeHTML(answer.id)}">${uiMarkup(pinned ? "Unpin reply" : "Pin reply")}</button>` : '';
  const quote = closed ? '' : `<button type="button" class="social-secondary" data-quote-selection="${escapeHTML(answer.id)}">${uiMarkup('Quote a sentence')}</button>`;
  return `<article class="panel answer-card" id="reply-${escapeHTML(answer.id)}" tabindex="-1">
    ${pinned ? `<small class="reply-pinned">${uiMarkup("Pinned reply")}</small>` : ''}
    <header class="post-head">${avatarHtml}<div class="post-head-main">${nameHtml}<small>${relativeTime(answer.createdAt ?? answer.createdAtMillis)}</small></div>
      ${share || translate || pin || quote ? `<details class="social-options reply-options" data-reply-options="${escapeHTML(answer.id)}" ${optionsOpen ? 'open' : ''}>
        <summary aria-label="${uiMarkup("Reply options")}">${icon('more',20)}</summary>
        <div class="reply-menu-panel">${share}${translate}${pin}${quote}</div>
      </details>` : ''}
    </header>
    <div class="reply-content">${context}<p>${formatCommunityText(answer.content || answer.text || '')}</p>
      <div class="conversation-reply-actions">${closed ? '' : `<button type="button" class="social-secondary" data-pick-reply="${escapeHTML(answer.id)}">${uiMarkup("Reply")}</button>`}${like}</div>
    </div>
  </article>`;
}

async function refreshNotificationCenterData() {
  const actor = state.user;
  if (!actor?.uid) return buildNotificationCenterModel();
  const [activityNotifications,readIds]=await Promise.all([
    getNotifications(state.mode,actor.uid).catch(()=>[]),
    getSyncedNotificationReadIds(state.mode,actor.uid).catch(()=>getNotificationReadIds(actor.uid))
  ]);
  if (state.user !== actor) return buildNotificationCenterModel();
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
  if(n.type==='mention') return 'at';
  return 'bell';
}

function notification21Item(n, timeFormat) {
  const timestamp = new Date(n.sortTime).getTime();
  const time = n.timeLabel || (timestamp ? timeFormat.format(timestamp) : '');
  const title = n.title || 'Tefsen update';
  return `<button class="notification21-item ${n.read?'read':'unread'} priority-${escapeHTML(n.priority||'info')}" type="button"
    data-notification="${escapeHTML(n.id)}" data-notification-route="${escapeHTML(n.route||'')}">
    <span class="notification21-icon">${icon(notificationIconName(n),18)}</span>
    <span class="notification21-copy">
      ${n.read ? '' : `<span class="sr-only">${uiMarkup("Unread")}</span>`}
      <strong>${escapeHTML(title)}</strong>
      ${n.message && n.message !== title ? `<span class="notification21-message">${escapeHTML(n.message)}</span>` : ''}
      ${time ? `<span class="notification21-meta"><small>${escapeHTML(time)}</small></span>` : ''}
    </span>
  </button>`;
}

function inboxDateMarkup(notifications) {
  const locale = document.documentElement.lang || 'en';
  const timeFormat = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
  return groupNotificationsByDate(notifications, locale).map(({ date, items }) => `<section class="social-inbox-day">
    <h2>${date ? escapeHTML(date) : uiMarkup('Date unavailable')}</h2>
    <div class="social-notification-list">${items.map(item => notification21Item(item, timeFormat)).join('')}</div>
  </section>`).join('');
}

async function renderNotifications() {
  const userId = state.user?.uid;
  const conversations = routeParts()[1] === 'conversations';
  renderShell(`<div class="social-notifications"><h1>${uiMarkup("Alerts")}</h1><p class="social-subtle">Loading alerts…</p></div>`,{right:false});
  try {
    const [model, result] = await Promise.all([refreshNotificationCenterData(),
      conversations && state.mode === 'firebase' ? socialAction(userId, 'followedConversations') : null]);
    if (state.user?.uid !== userId || currentRoute() !== 'notifications' ||
        conversations !== (routeParts()[1] === 'conversations')) return;
    const activity = model.sections?.activity || [];
    renderInbox(activity, conversations ? groupFollowedConversations(result?.posts || [], activity) : null);
  } catch (error) {
    console.error(error);
    if (state.user?.uid === userId && currentRoute() === 'notifications') renderShell(`<section class="social-empty"><h2>Alerts unavailable</h2><button class="social-secondary" type="button" data-inbox-retry>Try again</button></section>`,{right:false});
  }
}

function renderInbox(activity, conversations = null) {
  const unread = activity.filter(item => !item.read);
  const visible = unreadAlertsOnly ? unread : activity;
  const content = `${demoBanner()}<section class="social-notifications"><div class="social-section-heading"><h1>${uiMarkup("Alerts")}</h1>
        <button type="button" class="social-icon-button" data-route="settings/notifications" aria-label="${uiMarkup("Notification preferences")}">${icon('settings',22)}</button></div>
      <div class="social-inbox-summary">
        <p role="status"><span>${icon('bell',18)}</span>${uiMarkup("{0} unread", unread.length)}</p>
        ${unread.length ? `<button type="button" data-notifications-mark-all>${uiMarkup("Mark all read")}</button>` : ''}
      </div>
      <div class="signal-segment social-inbox-filters" ${state.mode === 'firebase' ? 'data-inbox-conversations' : ''} role="group" aria-label="${uiMarkup("Notification filter")}">
        <button type="button" data-inbox-filter="all" aria-pressed="${!conversations && !unreadAlertsOnly}"><span>${uiMarkup("All")}</span><small>${activity.length}</small></button>
        <button type="button" data-inbox-filter="unread" aria-pressed="${!conversations && unreadAlertsOnly}"><span>${uiMarkup("Unread")}</span><small>${unread.length}</small></button>
        ${state.mode === 'firebase' ? `<a href="#/notifications/conversations" ${conversations ? 'aria-current="page"' : ''}>${uiMarkup('Conversations')}</a>` : ''}
      </div>
      ${conversations ? followedConversationsMarkup(conversations) : visible.length ? inboxDateMarkup(visible)
      : `<div class="social-empty social-alert-empty"><div>${icon(unreadAlertsOnly ? 'check' : 'bell',26)}</div><h2>${uiMarkup(unreadAlertsOnly ? "No unread notifications" : "You’re all caught up")}</h2>
        ${unreadAlertsOnly && activity.length ? `<button class="social-secondary" type="button" data-inbox-filter="all">${uiMarkup("See all notifications")}</button>` : `<p>${uiMarkup("Replies and activity from your community will appear here.")}</p>`}</div>`}
    </section>`;
    renderShell(content,{right:false});
}

async function renderWeeklyRoundup(notificationId) {
  const viewer = state.user;
  const heading = `<div class="social-section-heading"><h1>${uiMarkup("Weekly topic roundup")}</h1><a class="social-secondary" href="#/notifications">Back to Alerts</a></div>`;
  const show = content => renderShell(heading + content, {right:false});
  show(`<p role="status">Loading discussions…</p>`);
  const current = () => viewer === state.user && currentRoute() === 'roundup' && routeParts()[1] === notificationId;
  try {
    const { posts } = await socialAction(viewer.uid, 'weeklyRoundupRead', { notificationId });
    if (!current()) return;
    show(posts.length ? `<div class="social-feed-list">${posts.map(row => communityLinkCard(row,
      ownOption(topics,row.topic) ? topics[row.topic] + ' · ' + row.authorName : row.authorName)).join('')}</div>` :
      `<p>No discussions from this roundup are available.</p>`);
  } catch (error) {
    if (current()) show(`<p role="status">${escapeHTML(humanError(error))}</p><button type="button" class="social-secondary" data-retry-roundup>${uiMarkup("Retry")}</button>`);
  }
}
function profileActivityNav(path, own, publicReplies, showReplies, saved = false) {
  const tab = (href, label, active) => `<a href="#/${href}" ${active ? 'aria-current="page"' : ''}>${uiMarkup(label)}</a>`;
  return `<nav class="social-profile-tabs" aria-label="${uiMarkup("Profile activity")}">
    ${tab(path, 'Posts', !saved && !showReplies)}
    ${publicReplies ? tab(path+'/replies', 'Replies', showReplies) : ''}
    ${own ? tab('saved', 'Saved', saved) : ''}
  </nav>`;
}

async function renderProfile(userId = '', activity = '') {
  const currentUserId = state.user.uid;
  const version = ++profileRenderVersion;
  refreshProfilePosts = null;
  profileActivityPosts = [];
  const own = !userId || userId === currentUserId;
  if (!own && blocked?.has(userId)) {
    renderShell('<section class="social-empty"><h2>Profile unavailable</h2></section>', {right:false});
    return;
  }
  let profile = state.profile;
  const visit = location.hash;
  const stillHere = () => version === profileRenderVersion && state.user?.uid === currentUserId && location.hash === visit && currentRoute() === 'profile';
  const followRequest = !own && state.mode === 'firebase'
    ? boundedRead(getProfileFollowStatus(currentUserId, userId)).catch(() => null) : null;
  if (!own) {
    renderShell(`<section class="social-empty" role="status">${uiMarkup("Loading profile…")}</section>`, {right:false});
    profile = await boundedRead(getUserById(state.mode,userId,{ fresh: true })).catch(()=>null);
    if (!stillHere() || routeParts()[1] !== userId) return;
    if (!profile) {
      renderShell(`<section class="social-empty"><h2>${uiMarkup("Profile unavailable")}</h2>
        <button type="button" class="social-secondary" data-reload-member>${uiMarkup("Retry")}</button></section>`, {right:false});
      return;
    }
  }
  let followStatus = null;
  let replyRows = null;
  let featured = [];
  const publicReplies = state.mode === 'firebase' && profile?.isPrivate !== true;
  const showReplies = publicReplies && activity === 'replies';
  const activityUid = profile?.uid || userId || currentUserId;
  const profilePath = `profile/${encodeURIComponent(activityUid)}`;
  const viewer = state.user;
  const targetUid = own ? currentUserId : activityUid;
  const remote = state.mode === 'firebase';
  let counts = {};
  let loadedPosts = null;
  let postsFailed = false;
  const profileReads = remote && !showReplies
    ? boundedRead(readProfilePosts(viewer, userId || profile?.localUserId || targetUid, own)).catch(() => null) : null;
  function listStats() {
    return ['followers','following'].map(kind => {
      const label = kind === 'followers' ? 'Followers' : 'Following';
      const n = counts[kind] ?? profile?.[kind === 'followers' ? 'followerCount' : 'followingCount'];
      const value = Number.isSafeInteger(n) && n >= 0 ? formatCount(n) : '–';
      return `<div data-stat="${kind}"><dt>${remote ? `<button type="button" data-member-list="${kind}" data-target="${escapeHTML(targetUid)}">${uiMarkup(label)}</button>` : uiMarkup(label)}</dt><dd>${value}</dd></div>`;
    }).join('');
  }
  function paint(loading) {
    const followLabel = { none: 'Follow', following: 'Unfollow', requested: 'Cancel follow request' }[followStatus];
    const followPending = followRequests.has(`${currentUserId}:${userId}`);
    const belongs = p => own ? ownsPost(p,currentUserId) : postBelongsToUser(p,targetUid) || postBelongsToUser(p,userId);
    const publicRows = state.posts.filter(p => belongs(p) && isPublicProfileActivity(p));
    const privateRows = followingFeed?.authors.has(targetUid) ? followingFeed.posts.filter(belongs) : [];
    const posts = recentUnique([...(loadedPosts || []),...publicRows,...privateRows])
      .filter(p => !featured.some(post => post.id === p.id));
    if (!showReplies) profileActivityPosts = [...featured,...posts];
    const displayName=profile?.fullName || profile?.displayName || 'Tefsen User';
    const handle=profile?.username ? '@'+String(profile.username).replace(/^@/,'') : '';
    const accountDate = timestampToDate(profile?.accountCreatedAtMillis || profile?.createdAt);
    const joined = accountDate ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(accountDate) : '';
    const bio = String(profile?.bio || '').trim();
    const content = `${demoBanner()}<section class="social-profile">
      <div class="social-section-heading"><h1>${own?uiMarkup("Your profile"):uiMarkup("Profile")}</h1>${own?`<button class="social-icon-button" type="button" data-route="settings" aria-label="${uiMarkup("Settings")}">${icon('settings',22)}</button>`:''}</div>
      <div class="signal-panel social-profile-overview">
        <div class="profile-cover">${signalArtwork()}</div>
        <div class="social-profile-identity">
          <div class="social-profile-top"><div class="social-profile-avatar">${avatar(profile,'lg')}</div>
            <div><h2>${escapeHTML(displayName)}${verifiedMark(profile?.verified,profile?.role)}${eclipseMark(profile)}</h2>
              ${handle ? `<p class="social-handle">${escapeHTML(handle)}</p>` : ''}
              ${joined ? `<p class="social-joined">${uiMarkup("Joined")} ${escapeHTML(joined)}</p>` : ''}
            </div>
          </div>
          <div class="social-profile-actions">
            ${profile?.isPrivate === true ? `<span>${icon('lock', 13)} ${uiMarkup("Private")}</span>` : ''}
            ${followLabel ? `<button class="social-secondary" type="button" data-profile-follow="${escapeHTML(userId)}" data-follow-action="${followStatus === 'none'}" ${followPending ? 'disabled' : ''}>${followPending ? 'Please wait…' : followLabel}</button>` : ''}
            ${followStatus === 'following' ? `<button type="button" class="social-secondary" data-route="games/challenge/${encodeURIComponent(targetUid)}">${icon('trophy',16)} Challenge to chess</button>
              <button type="button" class="social-secondary" data-following-lists="${escapeHTML(userId)}">Manage lists</button>` : ''}
            ${own ? `<button class="social-secondary" type="button" data-edit-profile>${icon('edit',16)} ${uiMarkup("Edit profile")}</button>
                ${hasPro(profile) ? '<button type="button" class="social-secondary" data-period="7">Creator analytics</button>' : ''}`
              : `<button class="social-secondary" type="button" data-profile-activity-jump>View ${showReplies ? "replies" : "posts"}</button>`}
          </div>
        </div>
        ${bio ? `<div class="social-profile-details">
          <p class="social-bio">${escapeHTML(bio)}</p>
        </div>` : ''}
        <dl class="social-profile-stats">
          ${showReplies ? '' : `<div><dt>${uiMarkup('Posts')}</dt><dd>${loading && !posts.length ? '…' : formatCount(posts.length + featured.length)}</dd></div>`}
          ${listStats()}
        </dl>
      </div>
      ${profileActivityNav(profilePath, own, publicReplies, showReplies)}
      <div class="social-feed-list" id="profile-public-activity" aria-busy="${loading}">
        ${postsFailed ? '<p role="status">Some posts couldn’t load. <button type="button" class="social-secondary" data-reload-member>Retry</button></p>' : ''}
        ${loading && showReplies ? `<p role="status">${uiMarkup("Loading replies…")}</p>` : showReplies ? (replyRows === null ? `<p>Couldn’t load public replies.</p><button type="button" class="social-secondary" data-retry-profile-replies>${uiMarkup("Retry")}</button>` : replyRows.map(row => communityLinkCard(row, `Reply to ${row.authorName}`)).join('') || `<p>${uiMarkup("No public replies yet.")}</p>`) :
          `${featured.length ? `<section aria-label="${uiMarkup("Pinned post")}"><p class="social-subtle">${uiMarkup("Pinned post")}</p>${featured.map(postCard).join('')}</section>` : ''}
          ${posts.length ? posts.map(postCard).join('') : loading ? `<p role="status">${uiMarkup("Loading posts…")}</p>` : featured.length || postsFailed ? '' : `<section class="social-empty"><h2>No posts yet.</h2>${own?`<button class="social-secondary" type="button" data-action="compose">Create your first post</button>`:''}</section>`}`}
      </div>
    </section>`;
    renderShell(content,{right:false});
  }
  paint(true);
  if (remote) void memberCall(viewer,'getAccountFollowCounts',{targetUid}).then(data => {
    if (!stillHere() || state.user !== viewer) return;
    counts = data;
    for (const key of ['followers','following']) {
      const field = root.querySelector(`[data-stat="${key}"] dd`);
      if (field && Number.isSafeInteger(data[key])) field.textContent = formatCount(data[key]);
    }
  }).catch(() => {}); // The list stays available independently of the count.
  // Feed, follow and pinned-post reads may finish in any order. Show the feed
  // as soon as it is ready and ignore results after a route or account change.
  let loadingActivity = true;
  const removedDuringLoad = new Set();
  if (followRequest) void followRequest.then(status => {
    if (!stillHere() || !status) return;
    followStatus = status;
    paint(loadingActivity);
  });
  if (!showReplies && profile?.uid && remote) {
    const pinned = async () => {
      const pin = await socialAction(currentUserId, 'pinGet', { targetUid: profile.uid });
      if (!stillHere()) return [];
      const ids = (pin?.postIds || [pin?.postId]).filter(Boolean).slice(0, 3);
      const rows = await Promise.all(ids.map(id => getPost(state.mode, id, { requireServer: true }).catch(() => null)));
      return rows.filter(post => post && !post.hidden && post.status === 'published' && postBelongsToUser(post, profile.uid));
    };
    void boundedRead(pinned()).then(rows => {
      if (!stillHere() || !rows.length) return;
      featured = rows.filter(post => !removedDuringLoad.has(post.id));
      paint(loadingActivity);
    }).catch(() => {});
  }
  if (showReplies) {
    const response = await boundedRead(socialAction(currentUserId, 'profileReplies', { targetUid: activityUid })).catch(() => null);
    replyRows = response?.replies ?? null;
  } else if (profileReads) {
    loadedPosts = await profileReads;
    postsFailed = loadedPosts === null;
  }
  if (!stillHere()) return;
  loadingActivity = false;
  paint(false);
  if (!showReplies) {
    let known = new Set(state.posts.map(p => p.id));
    refreshProfilePosts = () => {
      if (!stillHere()) return;
      const next = new Set(state.posts.map(p => p.id));
      for (const id of known) if (!next.has(id)) removedDuringLoad.add(id);
      const keep = p => !known.has(p.id) || next.has(p.id);
      featured = featured.filter(keep);
      loadedPosts = loadedPosts?.filter(keep);
      known = next;
      paint(false);
    };
  }
}

function followedConversationsMarkup(groups) {
  if (!groups.length) return emptyState('comment', uiText('No followed conversations'),
    uiText('Follow a conversation to find it here.'));
  return `<div class="social-notification-list">${groups.map(group => {
    const route = 'post/' + encodeURIComponent(group.postId);
    const unread = group.oldest;
    return `<button class="notification21-item ${unread ? 'unread' : 'read'}" type="button" ${unread ?
      `data-notification="${escapeHTML(unread.id)}" data-notification-route="${escapeHTML(unread.route)}"` : `data-route="${route}"`}>
      <span class="notification21-icon">${icon('comment',18)}</span><span class="notification21-copy">
      <strong>${escapeHTML(group.authorName)}${group.count ? ' · ' + uiMarkup('{0} unread replies', group.count) : ''}</strong>
      <span class="notification21-message">${escapeHTML(group.text)}</span></span></button>`;
  }).join('')}</div>`;
}

async function handleProfileFollow(button) {
  const actor = state.user;
  const targetUid = button.dataset.profileFollow;
  if (state.mode !== 'firebase' || !actor || !targetUid || actor.uid === targetUid) return;
  const key = `${actor.uid}:${targetUid}`;
  if (followRequests.has(key)) return;
  followRequests.add(key);
  button.disabled = true;
  button.textContent = uiText("Please wait…");
  try {
    const status = await setCommunityFollow(targetUid, button.dataset.followAction === 'true');
    if (state.user === actor && status === 'requested') toast("Follow request sent.", 'success');
  } catch (error) {
    if (state.user === actor) toast(humanError(error), 'error');
  } finally {
    followRequests.delete(key);
    if (state.user === actor && currentRoute() === 'profile' && routeParts()[1] === targetUid) {
      await renderProfile(targetUid, routeParts()[2] || '');
    }
  }
}
let allowanceTimer, membershipExpiryTimer, subscriptionVisit=0;
function scheduleMembershipExpiry(){
  clearTimeout(membershipExpiryTimer);
  const viewer=state.user;
  const member=membership(state.profile);
  if (!viewer || !member.active) return;
  membershipExpiryTimer=setTimeout(()=>{
    if(state.user!==viewer)return;
    if(membership(state.profile).active){scheduleMembershipExpiry();return;}
    modalRoot.querySelector('[data-templates]')?.remove();
    if (modalRoot.querySelector('[data-pro-tools]')) modalRoot.innerHTML = '';
    root.querySelector('[data-period]')?.remove();
    root.querySelector('[data-schedule-calendar] button')?.click();
    root.querySelector('[data-schedule-calendar]')?.remove();
    // Keep unsaved forms and the current selection when a subscription ends.
    const field=modalRoot.querySelector('[data-compose-form] textarea[name="content"]');
    if(field){
      field.maxLength=getWebPostingPolicy(state.profile,{admin:adminCapability}).maxChars;
      field.form.querySelector('[data-compose-count]').textContent=field.value.trim().length+' / '+field.maxLength;
      field.form.querySelector('[data-compose-progress]').max=field.maxLength;
    }
    const label = root.querySelector('[data-current-plan]');
    if (label && !adminCapability) label.textContent = uiText('Free');
  },Math.min(2147483647,member.expiresAt-Date.now()+1));
}

async function renderSubscription() {
  clearTimeout(allowanceTimer);
  const visit=++subscriptionVisit, viewer=state.user;
  if (!viewer) return;
  const current=()=>visit===subscriptionVisit && state.user===viewer && currentRoute()==='subscription';
  const policy=()=>getWebPostingPolicy(state.profile,{admin:adminCapability});
  if(!root.querySelector(".social-subscription"))renderShell('<section class="social-subscription" role="status">Checking membership…</section>',{right:false});
  let usage=null;
  try { usage=await getDailyPostUsage(state.mode,viewer.uid,policy().dailyTextPosts); }
  catch { /* Never infer zero usage from failed or offline reads. */ }
  if (!current()) return;
  // Refresh the plan and the receipt count from the same server snapshot.
  if (usage && state.mode==='firebase' && ['free','plus','pro'].includes(usage.tier)) {
    const profile=normalizeUser({...state.profile,hasPremiumHSVerification:usage.tier!=='free',
      subscriptionTier:usage.tier,subscriptionExpiryTime:usage.expiresAt},viewer.uid);
    setState({profile});
    scheduleMembershipExpiry();
  }
  const plan=policy();
  const limit=usage?.limit ?? plan.dailyTextPosts;
  const summary=usage ? `<span><strong>${usage.used}</strong> Posts in the last 24 hours</span>
    <span><strong>${usage.remaining} / ${limit}</strong> Posts remaining</span>` :
    '<span>Usage unavailable. Refresh when you’re online.</span>';
  const next=usage?.nextSlotMs>0 ? `<p>Another post becomes available in about ${Math.ceil(usage.nextSlotMs/60000)} min.</p>` : '';
  renderShell(`${demoBanner()}<section class="social-subscription">
    <div class="social-section-heading"><h1>Tefsen Plus &amp; Pro</h1></div>
    <div class="signal-panel social-plan"><div class="plan-cover">${signalArtwork()}</div>
      <span class="social-plan-kicker">${uiMarkup("Current plan")}</span><h2>${escapeHTML(plan.name)}</h2>
      <p>Up to ${usage?.maxChars ?? plan.maxChars} characters per post and ${limit} posts in any 24 hours across devices.</p>
      <div class="social-plan-metrics">${summary}</div>${next}
      <div class="plan-benefits">
        <section><h3>Tefsen Plus</h3><p>Write up to 1,000 characters per post, publish 40 posts per 24 hours and display the Eclipse membership badge.</p></section>
      <section><h3>Tefsen Pro</h3><p>Get Plus benefits and feature up to three posts. Explore creator analytics, reusable templates and a scheduling calendar. Exclusive designs are available on Android.</p></section>
      </div>
      <p>The checkmark is reserved for accounts reviewed by Tefsen.</p>
      <div class="plan-controls"><a class="social-plan-action" href="${plan.subscribed?GOOGLE_PLAY_SUBSCRIPTIONS_URL:GOOGLE_PLAY_APP_URL}" target="_blank" rel="noopener noreferrer">${plan.subscribed?"Manage on Google Play":"View Tefsen on Google Play"}</a>
      <button type="button" class="btn btn-secondary" data-sync-subscription>Refresh membership</button></div>
      <small>Google Play shows current prices and subscription terms. Restore purchases in the Android app.</small>
    </div></section>`,{right:false});
  const expires=membership(state.profile).expiresAt-Date.now();
  const wait=Math.min(usage?.refreshAfterMs ?? Infinity,expires>0 ? expires : Infinity);
  if (Number.isFinite(wait)) allowanceTimer=setTimeout(()=>{if(current())renderSubscription();},Math.max(1000,Math.min(wait+100,2147483647)));
}
function settingsToggleMarkup(key, checked, label) {
  return `<button class="settings25-toggle ${checked ? 'active' : ''}" type="button" data-settings-toggle="${key}" aria-label="${escapeHTML(label)}" aria-pressed="${checked}"></button>`;
}

function syncThemeChoices() {
  const theme = currentUserSettings.theme;
  root.querySelectorAll('[data-settings-theme]').forEach(choice => {
    const active = choice.dataset.settingsTheme === theme;
    choice.classList.toggle('active',active);
    choice.setAttribute('aria-checked', String(active));
  });
  const label = root.querySelector('[data-current-theme]');
  if (label) label.textContent = uiText(appearanceLabel(theme));
}

function settingsThemeMarkup(selected = 'system') {
  return `<div class="settings25-theme-options" role="radiogroup" aria-label="${uiMarkup("Appearance")}">
    ${APPEARANCE_OPTIONS.map(([value,label,detail]) => `<button class="settings25-theme-choice ${selected === value ? 'active' : ''}" type="button" data-settings-theme="${value}" role="radio" aria-checked="${selected === value}">
      <span class="appearance-swatch" data-swatch="${value}" aria-hidden="true"></span>
      <span><b>${uiMarkup(label)}</b><small>${uiMarkup(detail)}</small></span>
    </button>`).join('')}
  </div>`;
}

function openAppearance() {
  const selected = currentUserSettings.theme;
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal appearance-dialog">
    <header class="modal-head"><h2>${uiMarkup("Appearance")}</h2><button class="close-btn" data-close-modal>${icon('close', 20)}</button></header>
    <div class="modal-body"><fieldset class="appearance-options"><legend class="sr-only">${uiMarkup("Choose a theme")}</legend>
      ${APPEARANCE_OPTIONS.map(([value, label, detail]) => `<label class="appearance-option">
        <input type="radio" name="appearance" value="${value}" data-appearance-option ${selected === value ? 'checked autofocus' : ''}>
        <span class="appearance-swatch" data-swatch="${value}" aria-hidden="true"></span>
        <span><strong>${uiMarkup(label)}</strong><small>${uiMarkup(detail)}</small></span>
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
  if (status) status.textContent = uiText("Saving…");
  await withButton(submit, async () => {
    try {
      await persistCurrentSettings({
        region:String(fd.get('region') || '').trim(),
        timeZone:String(fd.get('timeZone') || browserTimeZone()).trim()
      });
      if (status) status.textContent = uiText("Saved");
      toast("Preferences saved.", 'success');
    } catch (error) {
      if (status) status.textContent = "Couldn’t save";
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
  const tabLink = (id, label) => `<a href="#/settings/${id}" ${settingsTab === id ? 'aria-current="page"' : ''}>${uiMarkup(label)}</a>`;
  const providerIsPassword = model.identity.provider === 'Email and password';
  const hiddenPostCount = feedPreference(state.user?.uid, 'hidden', []).length;
  const mutedWords = feedPreference(state.user?.uid, 'words', []).join(', ');

  const overview = `
    <section class="settings25-panel" data-settings-panel="overview">
      <article class="settings25-card account-summary">
        <div class="account-identity">
          ${avatar(p,'lg')}
          <div><h2>${escapeHTML(model.identity.name)}</h2>
          ${p.username ? `<p>@${escapeHTML(String(p.username).replace(/^@/,''))}</p>` : ''}</div>
          <button class="btn btn-primary" type="button" title="${uiMarkup('Public profile is edited separately')}" data-edit-profile>${icon('edit',16)} ${uiMarkup("Edit profile")}</button>
        </div>
        <div class="settings25-identity">
          <div class="settings25-fact"><small>${uiMarkup("Primary email")}</small><strong>${model.identity.email ? escapeHTML(model.identity.email) : uiMarkup('No email available')}</strong></div>
          <div class="settings25-fact"><small>${uiMarkup("Sign-in provider")}</small><strong>${uiMarkup(model.identity.provider)}</strong></div>
          <div class="settings25-fact"><small>${uiMarkup("Email status")}</small><strong>${model.identity.emailVerified ? uiMarkup("Verified") : uiMarkup(providerIsPassword ? "Not verified" : "Provider managed")}</strong></div>
        </div>
        <a class="account-link" href="#/profile">${icon('user',19)}${uiMarkup("Public profile")}${icon('arrow-right',18)}</a>
      </article>
      <article class="settings25-card account-links">
        <a class="account-link" href="#/settings/preferences">${icon('palette',20)}<span>${uiMarkup("Appearance & language")}<small data-current-theme>${uiMarkup(appearanceLabel(s.theme))}</small></span>${icon('arrow-right',18)}</a>
        ${state.mode === 'firebase' ? `<a class="account-link" href="#/library/drafts">${icon('edit',20)}<span>${uiMarkup("My Writing")}<small>${uiMarkup("Drafts, scheduled posts and archives")}</small></span>${icon('arrow-right',18)}</a>` : ''}
        <a class="account-link" href="#/subscription">${icon('info',20)}<span>${uiMarkup("Plan & billing")}<small data-current-plan>${escapeHTML(model.plan.label)}</small></span>${icon('arrow-right',18)}</a>
      </article>
    </section>`;

  const preferences = `
    <section class="settings25-panel" data-settings-panel="preferences">
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>${uiMarkup("Appearance & language")}</h2><p>${uiMarkup("Choose a theme or follow your device’s setting.")}</p></div></div>
        ${settingsThemeMarkup(s.theme)}
        <div class="settings25-identity settings25-language-fact">
          <div class="settings25-fact"><small>${uiMarkup("Current appearance")}</small><strong data-current-theme>${uiMarkup(appearanceLabel(s.theme))}</strong></div>
          <div class="settings25-fact">${languagePickerMarkup()}</div>
        </div>
      </article>
      ${state.mode === 'firebase' ? `<article class="settings25-card"><h2>${uiMarkup("Muted topics")}</h2>
        <p>Hide topics from Home and the weekly roundup across devices.</p>
        <div data-topic-preference-section="muted">${topicPreferencesMarkup('muted')}</div></article>` : ''}
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>${uiMarkup("Recently viewed")}</h2><p>Reopen posts you viewed in this browser.</p></div><button type="button" class="btn btn-secondary" data-route="recent">View history</button></div>
      </article>
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>${uiMarkup("Feed preferences")}</h2><p>These settings apply to your feeds in this browser.</p></div></div>
        <form class="settings25-form" data-feed-preferences>
          <div class="field"><label for="feed-muted-words">Muted words and phrases</label><textarea class="textarea" id="feed-muted-words" name="words" maxlength="4100">${escapeHTML(mutedWords)}</textarea><small>Separate up to 50 words or phrases with commas.</small></div>
          <div class="social-thread-tools"><button type="submit" class="btn btn-primary">${uiMarkup("Save")}</button>${hiddenPostCount ? `<button type="button" class="btn btn-secondary" data-restore-hidden>Restore hidden posts (${hiddenPostCount})</button>` : ''}</div>
        </form>
      </article>
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Display</h2><p>Adjust spacing and motion.</p></div></div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>Compact posts</b><p>Show more posts by reducing the space between them.</p></div>${settingsToggleMarkup('compactFeed',s.compactFeed,'Compact posts')}</div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>${uiMarkup("Reduced motion")}</b><p>Limit animations and transitions.</p></div>${settingsToggleMarkup('reducedMotion',s.reducedMotion,'Reduced motion')}</div>
      </article>
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>${uiMarkup("Region & time zone")}</h2><p>Choose your region and time zone.</p></div></div>
        <form class="settings25-form" data-settings-preferences-form>
          <div class="settings25-form-grid">
            <div class="field"><label for="settings-region">${uiMarkup("Country / region")}</label><input id="settings-region" class="input" name="region" maxlength="80" value="${escapeHTML(s.region)}" placeholder="${uiMarkup("Optional")}"><small>Only you can see this.</small></div>
            <div class="field"><label for="settings-timezone">${uiMarkup("Time zone")}</label><input id="settings-timezone" class="input" name="timeZone" maxlength="100" value="${escapeHTML(s.timeZone || browserTimeZone())}"><small>Example: Asia/Colombo, Europe/London, America/New_York.</small></div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Save region settings</button><span class="settings25-saved" data-settings-save-state></span></div>
        </form>
      </article>
    </section>`;

  const notifications = `
    <section class="settings25-panel" data-settings-panel="notifications">
      ${state.mode === 'firebase' ? `<article class="settings25-card"><div data-topic-preference-section="roundup">${topicPreferencesMarkup('roundup')}</div>
        <p>See active discussions from followed topics in Alerts once a week.</p></article>` : ''}
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Alerts</h2><p>Choose which updates appear in Alerts.</p></div><button class="btn btn-secondary" type="button" data-route="notifications">${uiMarkup("Open alerts")}</button></div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>Post activity</b><p>See likes, replies and other activity on your posts.</p></div>${settingsToggleMarkup('notificationCommunityActivity',s.notificationCommunityActivity,'Post activity alerts')}</div>
      </article>
      <article class="settings25-card"><div class="settings25-security-note">You’ll still receive essential account and security messages.</div></article>
    </section>`;

  const privacy = `
    <section class="settings25-panel" data-settings-panel="privacy">
      ${state.mode === 'firebase' ? `<article class="settings25-card">
        <h2>Followers and following</h2>
        <p>Private lists are visible only to you. Counts stay visible to members.</p>
        <div class="member-controls">${listVisibility()}<button type="button" data-member-list="requests">Follow requests</button></div>
      </article>` : ''}
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Who can see your information</h2><p>Review what you share when you post.</p></div></div>
        <div class="settings25-privacy-grid">
          <div class="settings25-privacy-box"><span>Only you</span><ul class="settings25-list">${model.privacy.privateItems.map(item=>`<li>${escapeHTML(item)}</li>`).join('')}</ul></div>
          <div class="settings25-privacy-box"><span>Public</span><ul class="settings25-list">${model.privacy.publicItems.map(item=>`<li>${escapeHTML(item)}</li>`).join('')}</ul></div>
        </div>
      </article>
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>Your data</h2><p>Requests open your email app; nothing is sent automatically.</p></div></div>
        <div class="account-actions">
          <a class="btn btn-secondary" href="../privacy-policy/">${uiMarkup("Privacy policy")}</a>
          <a class="btn btn-secondary" href="${escapeHTML(accessRequestHref)}">Request access to my data</a>
          <a class="btn btn-secondary" href="${escapeHTML(portabilityRequestHref)}">Request portable data</a>
          <a class="btn btn-secondary" href="../delete-account/">Account deletion information</a>
        </div>
      </article>
    </section>`;

  const security = `
    <section class="settings25-panel" data-settings-panel="security">
      <article class="settings25-card">
        <div class="settings25-card-head"><div><h2>${uiMarkup("Sign-in & security")}</h2><p>Review how you sign in to Tefsen.</p></div></div>
        <div class="settings25-identity">
          <div class="settings25-fact"><small>Provider</small><strong>${uiMarkup(model.identity.provider)}</strong></div>
          <div class="settings25-fact"><small>${uiMarkup("Email")}</small><strong>${escapeHTML(model.identity.email || 'Unavailable')}</strong></div>
        </div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>${uiMarkup("Password management")}</b><p>${providerIsPassword ? "Get a password reset link by email." : `Manage your password with ${uiMarkup(model.identity.provider)}.`}</p></div>${providerIsPassword ? `<button class="btn btn-secondary" type="button" data-settings-reset-password>Send reset email</button>` : `<span class="settings25-status good">Provider managed</span>`}</div>
        <div class="settings25-row"><div class="settings25-row-copy"><b>Current session</b><p>Sign out of Tefsen in this browser.</p></div><button class="btn btn-secondary" type="button" data-logout>${uiMarkup("Sign out")}</button></div>
      </article>
      <article class="settings25-card settings25-danger">
        <div class="settings25-card-head"><div><h2>${uiMarkup("Account deletion")}</h2><p>Tefsen Web does not delete the account immediately from this browser. Review the details before emailing a request to support.</p></div></div>
        <div class="settings25-security-note"><b>Google Play subscriptions are separate.</b> Deleting your Tefsen account does not automatically cancel a Google Play subscription. Cancel it in Google Play if you no longer want renewal charges.</div>
        <div class="account-actions">
          <a class="btn btn-secondary" href="../delete-account/">Review deletion details</a>
          <a class="btn btn-danger" href="${escapeHTML(deletionRequestHref)}">Request account deletion</a>
        </div>
      </article>
    </section>`;

  const content = `${demoBanner()}<div class="settings25-page">
    <div class="social-section-heading"><h1>${uiMarkup("Settings and privacy")}</h1></div>
    <nav class="settings25-nav" aria-label="${uiMarkup("Settings sections")}">${tabLink('overview','Overview')}${tabLink('preferences','Preferences')}${tabLink('notifications','Alerts')}${tabLink('privacy','Privacy')}${tabLink('security','Security')}</nav>
    ${{overview,preferences,notifications,privacy,security}[settingsTab]}
  </div>`;
  renderShell(content,{wide:true,right:false});
}

function adminReportCard(report) {
  const active=['open','in_review'].includes(report.status);
  const sourceLabel=report.source==='support_requests'?'Support request':'Post report';
  const created=report.createdAt ? relativeTime(report.createdAt) : '';
  return `<article class="admin-row moderation27-row">
    <div>
      <div class="moderation27-meta">
        <span class="admin-status ${report.status==='open'?'pending':report.status==='in_review'?'stale':'fresh'}">${escapeHTML(report.status.replace('_',' '))}</span>
        <span class="report-chip">${escapeHTML(sourceLabel)}</span>
        <span class="report-chip">${escapeHTML(report.reason)}</span>
        ${created?`<small>${escapeHTML(created)}</small>`:''}
      </div>
      <h3>${escapeHTML(report.targetTitle||'Reported post')}</h3>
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
    renderShell(`<section class="social-empty"><h2>Admin access required</h2>
      <p>Only authorized moderators can open this page.</p>
      <a class="social-secondary" href="#/home">${uiMarkup("Back to feed")}</a></section>`, {right:false});
    return;
  }

  renderShell(`<header class="page-head"><div><h1>${uiMarkup("Admin review")}</h1><p>Loading community reports…</p></div></header><div class="loading-card"></div>`, { wide:true, right:false });
  try {
    const reports = await listAdminReports(state.mode, state.user, state.profile);
    if (state.user?.uid !== userId || currentRoute() !== 'admin' || routeParts()[1] === 'activity') return;
    currentAdminReports = reports;
    const moderationModel=buildModerationQueue(reports);
    const reportsPanel=`<div class="moderation27-panel">
      <section class="moderation27-note">${icon('info',16)}<span>Reports are private. Review each post in context before taking action.</span></section>
      <section class="admin-list">${moderationModel.active.length?moderationModel.active.map(adminReportCard).join(''):`<div class="panel moderation27-note">No reports awaiting review.</div>`}</section>
      ${moderationModel.resolved.length?`<section class="moderation27-history"><header><span class="section-kicker">RECENT OUTCOMES</span><h2>${uiMarkup("Reviewed reports")}</h2></header><div class="admin-list">${moderationModel.resolved.slice(0,30).map(adminReportCard).join('')}</div></section>`:''}
    </div>`;

    const appCheckReadiness=buildAppCheckReadiness({
      mode:state.mode,
      siteKey:window.TEFSEN_APPCHECK_SITE_KEY,
      initialized:Boolean(appCheck)
    });
    const hero = `<section class="admin-hero moderation27-hero"><div><span class="section-kicker">TRUST &amp; SAFETY</span><h1>Community moderation</h1><p>Review reports, inspect posts, and record moderation outcomes.</p></div><div class="admin-stats"><div class="admin-stat"><small>${uiMarkup("Active reports")}</small><strong>${moderationModel.active.length}</strong></div><div class="admin-stat"><small>${uiMarkup("Reviewed reports")}</small><strong>${moderationModel.resolved.length}</strong></div></div></section>`;
    const content = `${demoBanner()}<div class="admin-shell">
      ${state.mode === 'firebase' && appCheckReadiness.state==='missing-key' ? `<div class="community-banner"><b>Launch blocker:</b> Web App Check site key is missing. Configure the reCAPTCHA v3 App Check key, validate real traffic, then enable enforcement service-by-service in Firebase Console.</div>` : ''}
      ${state.mode === 'firebase' && appCheckReadiness.state==='initialization-failed' ? `<div class="community-banner"><b>Launch blocker:</b> An App Check key is configured, but App Check did not initialize in this session. Fix initialization before considering enforcement.</div>` : ''}
      ${state.mode === 'firebase' && appCheckReadiness.state==='client-ready' ? `<div class="community-banner"><b>App Check client initialized.</b> This does not prove enforcement is enabled. Verify valid traffic first, then confirm enforcement separately for Firestore, Storage and other protected Firebase services in Firebase Console.</div>` : ''}
      ${hero}
      ${state.mode === 'firebase' ? `<p><a class="btn btn-secondary" href="#/admin/activity">${uiMarkup("Member activity")}</a></p>` : ''}
      ${reportsPanel}
    </div>`;
    renderShell(content,{wide:true,right:false});
  } catch (error) {
    console.error(error);
    if (state.user?.uid === userId && currentRoute() === 'admin' && routeParts()[1] !== 'activity') {
      renderShell(emptyState('info',"Admin tools unavailable",humanError(error)) +
        (state.mode === 'firebase' ? `<p><a class="btn btn-secondary" href="#/admin/activity">${uiMarkup("Member activity")}</a></p>` : ''), {wide:true});
    }
  }
}

let adminActivityVisit;
let adminActivityRefresh;
async function renderAdminActivity(filter, { append = false, refresh = false } = {}) {
  const viewer = state.user;
  if (!adminCapability || state.mode !== 'firebase') { await renderAdmin(); return; }
  if (adminActivityVisit?.viewer !== viewer || adminActivityVisit?.filter !== filter) {
    adminActivityVisit = { viewer, filter, members: [], next: null, busy: false, loaded: false, error: '', extended: false };
  }
  const visit = adminActivityVisit;
  const current = () => state.user === viewer && adminActivityVisit === visit && adminCapability &&
    routeParts()[0] === 'admin' && routeParts()[1] === 'activity' &&
    (routeParts()[2] === 'active' ? 'active' : 'online') === filter;
  function draw() {
    const members = visit.members.map(member => `<article class="panel admin-row"><div class="admin-row-main">
      <h3>${escapeHTML(member.displayName)}</h3>
      <p>${member.username ? `@${escapeHTML(member.username)} · ` : ''}${member.online ? 'Online now' : 'Active in the last 7 days'}</p>
      <small>${uiMarkup("Last active")} ${escapeHTML(relativeTime(member.lastSeenAtMillis))}</small></div></article>`).join('');
    renderShell(`<div class="admin-shell">
      <header class="page-head"><div><h1>${uiMarkup("Member activity")}</h1><p>Online means the app was open in the last 3 minutes.</p></div>
        <a class="btn btn-secondary" href="#/admin">Back to moderation</a></header>
      <nav class="signal-segment" aria-label="Member activity filter">
        <a href="#/admin/activity" ${filter === 'online' ? 'aria-current="page"' : ''}>${uiMarkup("Online now")}</a>
        <a href="#/admin/activity/active" ${filter === 'active' ? 'aria-current="page"' : ''}>Active accounts · 7 days</a>
      </nav>
      <div class="social-thread-tools"><button type="button" class="social-secondary" data-admin-activity-refresh ${visit.busy ? 'disabled' : ''}>${uiMarkup("Refresh")}</button></div>
      ${visit.error ? `<p role="status">${escapeHTML(visit.error)}</p>` : ''}
      <section class="admin-list">${members}</section>
      ${visit.busy && !members ? `<p role="status">Loading member activity…</p>` :
        !members && !visit.error && !visit.next ? `<p>No members in this time window.</p>` : ''}
      ${visit.next ? `<button type="button" class="social-secondary" data-admin-activity-more ${visit.busy ? 'disabled' : ''}>Load more</button>` : ''}
      </div>`, {wide:true,right:false});
  }
  if (visit.busy || (visit.loaded && !append && !refresh)) { draw(); return; }
  visit.busy = true;
  visit.error = '';
  draw();
  try {
    const { members, next } = await listAdminMemberActivity(filter, append ? visit.next : null);
    visit.members = append ? [...new Map([...visit.members, ...members].map(row => [row.uid, row])).values()] : members;
    visit.next = next;
    visit.extended = append;
  } catch (error) { visit.error = humanError(error); }
  finally {
    visit.busy = false;
    visit.loaded = true;
    if (current()) {
      draw();
      clearTimeout(adminActivityRefresh);
      if (!visit.extended) {
        function refreshWhenVisible() {
          if (!current()) return;
          if (document.visibilityState === 'visible') void renderAdminActivity(filter, { refresh:true });
          else adminActivityRefresh = setTimeout(refreshWhenVisible, 30_000);
        }
        adminActivityRefresh = setTimeout(refreshWhenVisible, 30_000);
      }
    }
  }
}

let postSearchFilters = { author: '', days: 0, polls: false };
let currentSearchKey = '';

function searchHistory() {
  return recentSearchEntries(feedPreference(state.user?.uid, 'recentSearches', []));
}

function recentSearchMarkup() {
  const entries = searchHistory();
  if (!entries.length) return '';
  return `<section class="social-recent-searches" aria-labelledby="social-recent-search-heading">
    <header><h2 id="social-recent-search-heading">${uiMarkup("Recent searches")}</h2>
      <button class="social-secondary" type="button" data-clear-search-history>${uiMarkup("Clear search history")}</button></header>
    <ul>${entries.map(({query, mode}, index) => `<li><button type="button" data-recent-search="${index}">
      ${icon(mode === 'people' ? 'user' : 'search', 17)}
      <span>${escapeHTML(query)}</span><small>${uiMarkup(mode === 'people' ? "People" : "Posts")}</small>${icon('arrow-right', 16)}
    </button></li>`).join('')}</ul>
  </section>`;
}

function readSearchPins() {
  return pinnedSearches(feedPreference(state.user?.uid, 'pinnedSearches', []));
}

function searchPinMarkup(query) {
  const pins = readSearchPins();
  if (query) {
    const current = pinnedSearches([{query, mode:activeSearchMode, filters:postSearchFilters}])[0];
    if (!current) return '';
    const pinned = pins.some(item => searchPinKey(item) === searchPinKey(current));
    return `<button type="button" class="social-secondary" data-toggle-search-pin aria-pressed="${pinned}">
      ${uiMarkup(pinned ? 'Unpin search' : 'Pin search')}</button>`;
  }
  if (!pins.length) return '';
  return `<section class="social-recent-searches" aria-labelledby="search-pins-heading">
    <header><h2 id="search-pins-heading">${uiMarkup('Pinned searches')}</h2></header>
    <ul>${pins.map(({query, mode, filters}, index) => {
      const subtitle = [uiText(mode === 'people' ? 'People' : 'Posts'), filters.days ? uiText(filters.days === 7 ? 'Last 7 days' : 'Last 30 days') : '',
        filters.author, filters.polls ? uiText('Polls only') : ''].filter(Boolean).join(' · ');
      return `<li class="search-pin-row"><button type="button" data-run-search-pin="${index}">${icon('search',17)}
        <span><strong>${escapeHTML(query)}</strong><small>${escapeHTML(subtitle)}</small></span>${icon('arrow-right',16)}</button>
        <button type="button" data-remove-search-pin="${index}" aria-label="${uiMarkup('Unpin search')}">${icon('close',17)}</button></li>`;
    }).join('')}</ul></section>`;
}

function refreshSearchPins() {
  const panel = root.querySelector('[data-search-pins]');
  if (panel) panel.innerHTML = searchPinMarkup(state.searchQuery);
}

function submitSearch(input, mode = activeSearchMode, remember = true) {
  const term = String(input || '').trim().slice(0, 120);
  activeSearchMode = chooseSearchMode(term, mode);
  if (term && remember) saveFeedPreference(state.user?.uid, 'recentSearches', updatedRecentSearches(searchHistory(), term, activeSearchMode));
  const path = term ? `search/${encodeURIComponent(term)}` : 'search';
  if (location.hash === `#/${path}`) void renderSearch(term, {force:remember});
  else go(path);
}

async function renderSearch(term = '', {force = false} = {}) {
  const query = String(term || '').trim().slice(0, 120);
  state.searchQuery = query;
  activeSearchMode = chooseSearchMode(query, activeSearchMode);
  const viewer = state.user;
  const mode = activeSearchMode;
  const postMode = mode === 'posts';
  const filters = postSearchFilters;
  const hasFilters = postMode && Boolean(filters.author || filters.days || filters.polls);
  const hash = location.hash;
  const searchKey = JSON.stringify([viewer?.uid, hash, query, mode, document.documentElement.lang, postMode ? filters : null]);
  const searchHint = postMode ? "Find public posts by keyword." : "Find members by name or @username.";
  const hasSearch = Boolean(query || hasFilters);
  let results = currentSearchKey === searchKey ? root.querySelector('[data-search-results]') : null;
  if (results) {
    refreshUnreadBadge(root);
    if (!force && (!hasSearch || results.getAttribute('aria-busy') === 'true')) return;
  } else {
    const focusedField = document.activeElement.matches('[data-global-search-form] input');
    const focusedCategory = document.activeElement.matches('[data-search-mode]');
    renderShell(`${demoBanner()}<section class="social-search"><div class="social-section-heading"><h1>${uiMarkup("Search")}</h1></div>
    <form class="social-search-form" data-global-search-form><input class="input" type="search" name="q" value="${escapeHTML(query)}" maxlength="120" placeholder="${uiMarkup(postMode ? "Search posts" : "Name or @username")}" aria-label="${uiMarkup("Search public posts and people")}" autocomplete="off"><button class="social-secondary" type="submit">${uiMarkup("Search")}</button></form>
    <div class="social-search-tabs" role="group" aria-label="${uiMarkup("Search category")}">
      <button type="button" data-search-mode="people" class="${!postMode?'active':''}" aria-pressed="${!postMode}">${uiMarkup("People")}</button>
      <button type="button" data-search-mode="posts" class="${postMode?'active':''}" aria-pressed="${postMode}">${uiMarkup("Posts")}</button>
    </div>${postMode ? `<details class="social-feature-panel" ${hasFilters ? 'open' : ''}><summary>Post filters</summary><form class="form-grid" data-post-filters>
      <label>Author <input class="input" name="author" maxlength="80" value="${escapeHTML(filters.author)}" placeholder="${uiMarkup("Name or @username")}"></label>
      <label>Date <select class="select" name="days">${[[0,'Any time'],[7,'Last 7 days'],[30,'Last 30 days']].map(([value,label]) => `<option value="${value}" ${filters.days === value ? 'selected' : ''}>${uiMarkup(label)}</option>`).join('')}</select></label>
      <label><input type="checkbox" name="polls" ${filters.polls ? 'checked' : ''}> ${uiMarkup("Polls only")}</label>
      <button type="submit" class="social-secondary">Apply filters</button></form></details>` : ''}
    <div data-search-pins>${searchPinMarkup(query)}</div>
    <div data-search-results>${hasSearch ? `<p class="social-subtle" role="status">${uiMarkup("Searching…")}</p>` : `<p class="social-subtle">${uiMarkup(searchHint)}</p>${recentSearchMarkup()}`}</div>
    </section>`,{right:false});
    if (focusedField) root.querySelector('[data-global-search-form] input')?.focus({preventScroll:true});
    if (focusedCategory) root.querySelector('[data-search-mode][aria-pressed="true"]')?.focus({preventScroll:true});
    results = root.querySelector('[data-search-results]');
    currentSearchKey = searchKey;
  }
  if (!hasSearch) return;
  const generation = ++activeSearchGeneration;
  results.setAttribute('aria-busy', 'true');
  const current = () => generation === activeSearchGeneration && viewer === state.user && location.hash === hash && results.isConnected;
  try {
    if (!blocked) {
      results.innerHTML = blocksFailed
        ? `<p role="alert">Couldn’t load account preferences.</p><button type="button" class="social-secondary" data-reload-app>${uiMarkup("Retry")}</button>`
        : `<p role="status">Checking your account preferences…</p><button type="button" class="social-secondary" data-reload-app>${uiMarkup("Retry")}</button>`;
      return;
    }
    if (force) results.innerHTML = `<p class="social-subtle" role="status">${uiMarkup("Searching…")}</p>`;
    const loaded = query ? await boundedRead(searchAll(state.mode, query.replace(/^@/, ''), mode)) : {};
    if (!current()) return;
    const people = postMode ? [] : rankPeople(loaded.users || [], query, blocked).slice(0, 50);
    const candidates = postMode ? mergeSearchPublicPosts(state.posts, loaded.posts).filter(post => !restricted(post,blocked)) : [];
    const cutoff = Date.now() - filters.days * 86_400_000;
    const author = filters.author.toLowerCase().replace(/^@/, '');
    const posts = (query ? filterPosts(candidates, query) : candidates).filter(post => {
      const time = timestampToDate(post.createdAt)?.getTime() || post.createdAtMillis || 0;
      return (!author || [post.authorName, post.authorUsername].some(value => String(value || '').toLowerCase().includes(author))) &&
        (!filters.days || time >= cutoff) && (!filters.polls || Array.isArray(post.poll?.options));
    }).slice(0,50);
    const result=!postMode
      ? (people.length? `<div class="social-people">${people.map(p=>`<button class="social-person-row" data-route="profile/${encodeURIComponent(p.uid||p.id||'')}" type="button">${avatar(p,'sm')}<span><strong>${escapeHTML(p.fullName||p.displayName||'Tefsen member')}</strong><small>${escapeHTML(p.username?'@'+p.username:'Public profile')}</small></span>${icon('chevron-right',19)}</button>`).join('')}</div>` : `<div class="social-empty"><h2>No matching people in this search window</h2><p>Try a different name or username.</p></div>`)
      : (posts.length? `<div class="social-feed-list">${posts.map(postCard).join('')}</div>` : `<div class="social-empty"><h2>No matching public posts</h2><p>Try a different keyword.</p></div>`);
    results.innerHTML = `<p class="social-subtle">Showing a limited set of public results.</p>${result}`;
  } catch {
    if (!current()) return;
    results.innerHTML = `<p class="social-subtle" role="alert">Search could not load. Try again.</p><button class="social-secondary" type="button" data-search-retry>${uiMarkup("Retry")}</button>`;
  } finally {
    if (current()) results.removeAttribute('aria-busy');
  }
}
const RETIRED_ROUTES = new Set([
  'passport', 'opportunities', 'opportunity', 'journeys', 'journey',
  'explore', 'subject', 'university', 'intake'
]);

function renderRoute() {
  clearTimeout(allowanceTimer);
  subscriptionVisit++;
  if (!authStatusKnown) return;
  let [route, param, param2, ...extra] = routeParts();
  if (route !== 'admin' || param !== 'activity') {
    clearTimeout(adminActivityRefresh);
    adminActivityVisit = null;
  }
  if (RETIRED_ROUTES.has(route)) {
    history.replaceState(history.state, '', '#/home');
    route = 'home';
  }
  if (route!=='games') playSpace.leave();
  if (route !== 'topic') topicVisit = null;
  if (!state.user) {
    if (route === 'topic') { guestFeed.leave(); void renderTopic(param); return; }
    if (route === 'collection') { guestFeed.leave(); void renderSharedCollection(param, param2); return; }
    if (route === 'profile' && param && param2 === 'replies') { guestFeed.leave(); void renderGuestProfileReplies(param); return; }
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
  if (route !== 'profile') {
    profileRenderVersion++;
    profileActivityPosts = [];
    refreshProfilePosts = null;
  }
  switch (route || 'home') {
    case 'home': renderHome(); break;
    case 'topic': void renderTopic(param); break;
    case 'saved': renderSavedCommunity(); break;
    case 'recent': void renderRecentlyViewed(); break;
    case 'collection': void renderSharedCollection(param, param2); break;
    case 'library': if (writingPages.has(param)) void renderPostLibrary(param); else go('library/drafts'); break;
    case 'notifications': renderNotifications(); break;
    case 'roundup': if (/^weekly_roundup_\d{4}-\d{2}-\d{2}$/.test(param || '')) void renderWeeklyRoundup(param); else go('notifications'); break;
    case 'games': playSpace.open(route,param,param2); break;
    case 'messages': go('home'); break;
    case 'leaderboard': go('home'); break;
    case 'profile': renderProfile(param || '', param2 || ''); break;
    case 'settings': {
      const allowedSettingsTabs = new Set(['overview','preferences','notifications','privacy','security']);
      settingsTab = allowedSettingsTabs.has(param) ? param : 'overview';
      renderSettings();
      break;
    }
    case 'admin': if (param === 'activity') void renderAdminActivity(param2 === 'active' ? 'active' : 'online'); else void renderAdmin(); break;
    case 'subscription': renderSubscription(); break;
    case 'post': renderPostDetail(param || '', param2 || ''); break;
    case 'search': renderSearch(param || new URLSearchParams(location.hash.split('?')[1] || '').get('q') || ''); break;
    default: renderHome();
  }
}


function readComposerOptions(form) {
  const fields = ['topic', 'replyAudience', 'spoiler', 'seriesTitle', 'quotedPostId', 'scheduleTime'];
  return { ...Object.fromEntries(fields.map(field => [field, form.elements.namedItem(field)?.value || ''])),
    ama: Boolean(form.elements.namedItem('ama')?.checked), hideLinkPreview: Boolean(form.elements.namedItem('hideLinkPreview')?.checked) };
}

function composerDraftCopies(ownerId) { return feedPreference(ownerId, 'draftCopies', []); }

function updateComposerDraftList(form, ownerId) {
  const copies = composerDraftCopies(ownerId);
  form.querySelector('[data-draft-summary]').textContent = copies.length ? uiText('Drafts ({0})', copies.length) : uiText("Drafts");
  form.querySelector('[data-draft-copies]').innerHTML = draftRows(copies);
}

function refreshWritingDrafts() {
  const uid = state.user?.uid;
  const panel = root.querySelector('[data-writing-drafts]');
  if (!panel || !uid || currentRoute() !== 'library' || routeParts()[1] !== 'drafts') return;
  const active = loadDraft(localStorage, uid);
  const started = hasWritingDraft({text:active, poll:storedPollDraft(localStorage, uid), options:feedPreference(uid,'draftOptions',{})});
  panel.innerHTML = `<article class="panel"><div class="post-body">
    <button class="social-secondary" type="button" data-action="compose">${uiMarkup(started ? 'Continue writing' : 'Write a post')}</button>
    <p>${escapeHTML(active.slice(0,160))}</p></div></article>
    <h2>${uiMarkup("Saved on this device")}</h2>${draftRows(composerDraftCopies(uid))}`;
}

function draftRows(copies) {
  return copies.length ? copies.map(({ id, copy }) =>
    `<div class="social-thread-tools"><button type="button" class="social-secondary" data-load-draft-copy="${escapeHTML(id)}">${escapeHTML(copy.text.trim().slice(0, 100) || uiText("Post options"))}</button><button type="button" class="social-secondary" data-delete-draft-copy="${escapeHTML(id)}">${uiMarkup("Delete")}</button></div>`).join('') :
    `<p>${uiMarkup("Use Save copy to keep a draft in this browser.")}</p>`;
}

function saveComposerDraftCopy(ownerId, copy) {
  if (!hasWritingDraft(copy)) return true;
  const copies = composerDraftCopies(ownerId);
  if (copies.some(saved => JSON.stringify(saved.copy) === JSON.stringify(copy))) return true;
  if (copies.length >= 20) return false;
  return saveFeedPreference(ownerId, 'draftCopies', [{ id: crypto.randomUUID(), copy }, ...copies]);
}

function startQuote(postId) {
  const uid = state.user?.uid;
  if (!uid || !validPublicEntryId(postId) || state.mode !== 'firebase') return;
  const saved = { text:loadDraft(localStorage, uid), poll:storedPollDraft(localStorage, uid), options:feedPreference(uid, 'draftOptions', {}) };
  if (saved.options.quotedPostId === postId) { openComposer(); return; }
  if (!saveComposerDraftCopy(uid, saved)) { toast("Clear a saved copy before quoting this post.", 'error'); return; }
  clearDraft(localStorage, uid);
  storedPollDraft(localStorage, uid, null);
  const options = { quotedPostId:postId };
  saveFeedPreference(uid, 'draftOptions', options);
  openComposer({ text:'', poll:null, options });
}

function openComposer(loadedCopy = null) {
  if(!state.user?.uid) return;
  const uid = state.user.uid;
  const policy=getWebPostingPolicy(state.profile||{},{admin:adminCapability});
  const limits=postLimits({subscribed:policy.subscribed,admin:policy.admin});
  const draft = loadedCopy?.text ?? loadDraft(localStorage, uid);
  const pollDraft = state.mode === 'firebase' ? loadedCopy ? loadedCopy.poll : storedPollDraft(localStorage, uid) : null;
  const options = loadedCopy?.options || feedPreference(uid, 'draftOptions', {});
  modalRoot.innerHTML=`<div class="modal-backdrop social-compose-backdrop" data-modal-backdrop><section class="modal social-compose-modal" role="dialog" aria-modal="true" aria-labelledby="compose-title">
    <form data-compose-form>
      <header class="modal-head">
        <button class="close-btn" type="button" data-close-modal aria-label="${uiMarkup("Back")}">${icon('arrow-left',22)}</button>
        <h2 id="compose-title" tabindex="-1" autofocus>${uiMarkup("New post")}</h2>
        <button class="btn btn-primary" type="submit" ${draft.trim()?'':'disabled'}>${uiMarkup("Post")}</button>
      </header>
      <div class="modal-body">
        <div class="form-error" data-compose-error role="status"></div>
        <div class="signal-panel social-compose-audience" data-compose-audience>
          ${signalArtwork()}${avatar(state.profile,'sm')}
          <span><strong>${escapeHTML(state.profile?.fullName || 'Posting profile')}</strong>${state.profile?.username ? `<small>@${escapeHTML(state.profile.username.replace(/^@+/, ''))}</small>` : ''}</span>
          <span class="social-compose-public" role="img" aria-label="${uiMarkup("Public feed")}">${icon('globe',19)}</span>
        </div>
        <div class="signal-segment" role="group" aria-label="${uiMarkup("Post editor view")}">
          <button type="button" data-compose-tab="write" aria-pressed="true">${uiMarkup("Write")}</button>
          <button type="button" data-compose-tab="preview" aria-pressed="false">${uiMarkup("Preview")}</button>
        </div>
        <div class="social-compose-writing" data-compose-writing>
          <div class="social-compose-field">
            <label for="social-compose-text">${uiMarkup("Your post")}</label>
            <textarea class="textarea social-compose-text" id="social-compose-text" name="content" rows="6" maxlength="${limits.maxChars}" required placeholder="${uiMarkup("An idea, a lesson, or news worth sharing…")}">${escapeHTML(draft)}</textarea>
            <div class="social-mention-results" data-mention-results aria-label="${uiMarkup("Suggested people")}"></div>
          </div>
          <div class="social-compose-meta"><span data-compose-draft-status>${uiMarkup(draft.trim() ? "Draft saved on this device" : "Character limit")}</span><span data-compose-count>${draft.trim().length} / ${limits.maxChars}</span></div>
          <progress class="social-compose-progress" aria-label="${uiMarkup("Draft length")}" data-compose-progress value="${draft.trim().length}" max="${limits.maxChars}"></progress>
          ${options.quotedPostId ? `<div data-quote-draft>${uiMarkup("Quoting a Tefsen post")} <button type="button" class="social-secondary" data-remove-quote>${uiMarkup("Remove quote")}</button></div>` : ''}
          <div class="social-compose-tools">
            <details class="social-options" data-post-options>
              <summary>${uiMarkup("Post options")}</summary>
              <div class="form-grid social-compose-options">
                <label>${uiMarkup("Topic")} <select class="select" name="topic"><option value="">${uiMarkup("No topic")}</option>${Object.entries(topics).map(([id,label]) => `<option value="${id}" ${options.topic === id ? 'selected' : ''}>${uiMarkup(label)}</option>`).join('')}</select></label>
                <label>${uiMarkup("Who can reply")} <select class="select" name="replyAudience">${Object.entries(replyAudiences).map(([id,label]) => `<option value="${id}" ${options.replyAudience === id ? 'selected' : ''}>${uiMarkup(label)}</option>`).join('')}</select></label>
                ${state.mode === 'firebase' ? `<label>${uiMarkup("Schedule post")} <input class="input" type="datetime-local" name="scheduleTime" value="${escapeHTML(options.scheduleTime)}"><small>${uiMarkup("Use your local date and time.")}</small></label>` : ''}
                ${state.mode === 'firebase' ? pollEditorMarkup(pollDraft) : ''}
                <details class="social-options social-compose-extra" ${options.spoiler || options.seriesTitle || options.ama || options.hideLinkPreview ? 'open' : ''}>
                  <summary>${uiMarkup("More options")}</summary>
                  <div class="form-grid">
                    <small>${uiMarkup("Use **bold**, > quote, or - list.")}</small>
                    <label>${uiMarkup("Spoiler label")} <input class="input" name="spoiler" maxlength="60" value="${escapeHTML(options.spoiler)}" placeholder="Optional, e.g. Match result"></label>
                    <label>${uiMarkup("Series name")} <input class="input" name="seriesTitle" maxlength="60" value="${escapeHTML(options.seriesTitle)}" placeholder="${uiMarkup("Optional")}"></label>
                    <label><input type="checkbox" name="ama" ${options.ama ? 'checked' : ''}> ${uiMarkup("Ask me anything")}</label>
                    ${state.mode === 'firebase' ? `<label><input type="checkbox" name="hideLinkPreview" ${options.hideLinkPreview ? 'checked' : ''}> ${uiMarkup("Hide Tefsen link preview")}</label>` : ''}
                  </div>
                </details>
                <input type="hidden" name="quotedPostId" value="${escapeHTML(options.quotedPostId)}">
              </div>
            </details>
            ${hasPro(state.profile) ? `<details class="social-options" data-templates>
              <summary>Templates</summary><p>Save up to 30 text templates for this account on this browser.</p>
              <button class="social-secondary" type="button" data-save-template>Save current text</button>
              <span role="status"></span><div data-template-list></div></details>` : ''}
            <details class="social-options social-compose-library" data-draft-library>
              <summary data-draft-summary>${uiMarkup("Drafts")}</summary>
              <div class="social-compose-library-panel">
                <div class="social-compose-draft" data-compose-draft-controls ${draft.trim() ? '' : 'hidden'}>
                  <button type="button" data-save-draft-copy>${uiMarkup("Save copy")}</button>
                  <button type="button" data-compose-clear>${uiMarkup("Clear draft")}</button>
                </div>
                <div data-draft-copies></div>
              </div>
            </details>
          </div>
          <div class="social-compose-rule">
            ${icon('info',19)}
            <div><strong>${uiMarkup("Before you post")}</strong><p>${uiMarkup("Only Tefsen links can be posted here. Posts flagged for review stay private.")}</p></div>
          </div>
        </div>
        <section class="social-compose-preview" data-compose-preview hidden>
          <h3 tabindex="-1">${uiMarkup("Post preview")}</h3>
          <div class="social-compose-author">
            ${avatar(state.profile,'sm')}
            <span><b>${escapeHTML(state.profile?.fullName || 'Tefsen member')}</b><small>${icon('globe',13)} ${uiMarkup("Public feed")}</small></span>
          </div>
          <p data-compose-preview-text></p>
          <ul data-compose-preview-poll hidden></ul>
          <small data-compose-confirm-note hidden>${uiMarkup("Anyone can read your post, display name, and username. Flagged posts stay private during review.")}</small>
        </section>
      </div>
    </form>
  </section></div>`;
  updateComposerDraftList(modalRoot.querySelector('[data-compose-form]'), uid);
  mountTemplates(modalRoot.querySelector('[data-compose-form]'), uid);
}
function openReportModal(postId) {
  const options=REPORT_REASONS.map(reason=>`<option value="${escapeHTML(reason)}">${escapeHTML(reason)}</option>`).join('');
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal" role="dialog" aria-modal="true"><header class="modal-head"><h2>${uiMarkup("Report content")}</h2><button class="close-btn" data-close-modal>${icon('close',19)}</button></header><div class="modal-body"><form class="form-grid" data-report-form="${escapeHTML(postId)}"><div class="community-banner"><b>Reports are private.</b> They go to authorized Tefsen moderation review and are not shown to the post author or Community.</div><div class="field"><label>${uiMarkup("Reason")}</label><select class="select" name="reason" required><option value="">${uiMarkup("Choose a reason")}</option>${options}</select></div><div class="field"><label>${uiMarkup("Details (optional)")}</label><textarea class="textarea" name="details" maxlength="1000" placeholder="Add only information needed to explain the concern."></textarea></div><button class="btn btn-danger" type="submit">${uiMarkup("Submit private report")}</button></form></div></section></div>`;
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
  const hidden = feedPreference(userId, 'hidden', []).includes(postId);
  const hide = userId && !ownsPost(post, userId) ? `<button type="button" class="btn btn-secondary" data-hide-post="${escapeHTML(postId)}" data-hidden="${hidden}">${hidden ? 'Show in feed' : 'Hide from feed'}</button>` : '';
  const share = post.visibility === 'followers' ? '' : `<button class="btn btn-secondary" data-share="${escapeHTML(postId)}">${icon('share',17)} Copy share link</button>`;
  const quote = state.mode === 'firebase' && post.visibility === 'public' && post.guestPublic === true
    ? `<button type="button" class="btn btn-secondary" data-quote-post="${escapeHTML(postId)}">Quote post</button>` : '';
  const archive = state.mode === 'firebase' && ownsPost(post, userId)
    ? `<button type="button" class="btn btn-secondary" data-archive-post="${escapeHTML(postId)}">Archive post</button>` : '';
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal" style="max-width:420px"><header class="modal-head"><h2>${uiMarkup("Post options")}</h2><button class="close-btn" data-close-modal>${icon('close',19)}</button></header><div class="modal-body" style="display:grid;gap:10px">${share}${quote}${archive}${hide}${ownPost ? `<button class="btn btn-danger" data-delete-post="${escapeHTML(postId)}">Delete post</button>` : `<button class="btn btn-danger" data-report="${escapeHTML(postId)}">Report content</button>`}</div></section></div>`;
}

function openDeletePostModal(postId) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal" style="max-width:440px" role="dialog" aria-modal="true"><header class="modal-head"><h2>${uiMarkup("Delete post?")}</h2><button class="close-btn" data-close-modal>${icon('close',19)}</button></header><div class="modal-body"><p style="margin:0 0 18px;color:var(--muted);line-height:1.6">This will permanently remove your post. This action cannot be undone.</p><div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap"><button class="btn btn-ghost" type="button" data-close-modal>${uiMarkup("Cancel")}</button><button class="btn btn-danger" type="button" data-confirm-delete-post="${escapeHTML(postId)}">${uiMarkup("Delete post")}</button></div></div></section></div>`;
}

function openEditProfile() {
  const p = state.profile || {};
  const hasPhoto = Boolean(avatarPhoto(p));
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>
    <section class="modal v4-profile-modal profile13-editor-modal" role="dialog" aria-modal="true" aria-labelledby="edit-profile-title">
      <header class="modal-head"><div><h2 id="edit-profile-title">${uiMarkup("Edit profile")}</h2></div><button class="close-btn" data-close-modal aria-label="${uiMarkup("Close")}">${icon('close',19)}</button></header>
      <div class="modal-body">
        <form class="form-grid profile13-editor-form" data-profile-form data-profile-modal>
          <section class="v4-photo-editor profile13-photo-editor">
            <div class="v4-photo-preview" data-profile-photo-preview>${avatar(p,'lg')}</div>
            <div class="v4-photo-editor-copy">
              <b>${uiMarkup("Profile photo")}</b>
              <p>Choose a JPG, PNG or WebP up to 5 MB. Drag and zoom to frame your photo.</p>
              <input class="sr-only" type="file" name="profileImage" accept="image/jpeg,image/png,image/webp" data-profile-photo-input>
              <div class="v4-photo-editor-actions">
                <button class="btn btn-secondary" type="button" data-profile-photo-choose>${hasPhoto ? uiMarkup("Choose a new photo") : uiMarkup("Choose photo")}</button>
                ${hasPhoto ? `<button class="btn btn-ghost v4-remove-photo" type="button" data-profile-photo-remove>Remove current photo</button>` : ''}
              </div>
              <small class="profile13-photo-state" data-profile-photo-state>${hasPhoto ? uiMarkup("Current public photo") : uiMarkup("No public photo yet")}</small>
            </div>
          </section>

          <section class="profile13-public-fields">
            <div class="profile13-editor-note">${icon('info',16)}<p><b>Public profile</b> · Your name, photo, username and bio are visible to others.</p></div>

            <div class="field">
              <label>${uiMarkup("Public name")}</label>
              <input class="input" name="fullName" value="${escapeHTML(p.fullName || '')}" required maxlength="80" autocomplete="name">
              <small>The name shown on posts and your profile.</small>
              <span class="field-error" data-profile-error="fullName" hidden></span>
            </div>

            <div class="field">
              <label>${uiMarkup("Username")} <small>${uiMarkup("Optional")}</small></label>
              <div class="profile13-username-input"><span>@</span><input class="input" name="username" value="${escapeHTML(p.username || '')}" maxlength="40" autocomplete="off" placeholder="yourname"></div>
              <small>Letters, numbers, dots, underscores and hyphens only.</small>
              <span class="field-error" data-profile-error="username" hidden></span>
            </div>

            <div class="field">
              <div class="profile13-field-label"><label>${uiMarkup("Bio")} <small>${uiMarkup("Optional")}</small></label><small><span data-profile-bio-count>${String(p.bio || '').length}</span>/500</small></div>
              <textarea class="textarea" name="bio" maxlength="500" placeholder="Tell people a little about yourself.">${escapeHTML(p.bio || '')}</textarea>
              <span class="field-error" data-profile-error="bio" hidden></span>
            </div>

            <div class="profile13-editor-summary" data-profile-summary hidden></div>
          </section>

          <div class="v4-profile-modal-footer">
            <button class="btn btn-ghost" type="button" data-close-modal>${uiMarkup("Cancel")}</button>
            <button class="btn btn-primary" type="submit">${uiMarkup("Save public profile")}</button>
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
      <header class="modal-head"><h2>Remove profile photo?</h2><button class="close-btn" data-close-modal aria-label="${uiMarkup("Close")}">${icon('close',19)}</button></header>
      <div class="modal-body">
        <div class="v4-remove-photo-preview">${avatar(p,'lg')}</div>
        <p>Your current profile photo will be removed from Tefsen Storage and your public profile will return to initials.</p>
        <div class="v4-profile-modal-footer"><button class="btn btn-ghost" type="button" data-close-modal>Keep photo</button><button class="btn btn-danger" type="button" data-confirm-remove-profile-photo>${uiMarkup("Remove photo")}</button></div>
      </div>
    </section>
  </div>`;
}

function openDemoInfo() {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-modal-backdrop><section class="modal"><header class="modal-head"><h2>Connect the real Tefsen Firebase project</h2><button class="close-btn" data-close-modal>${icon('close',19)}</button></header><div class="modal-body"><p style="color:var(--muted)">This package is fully interactive in preview mode. To use the same real accounts and data as your Android app:</p><ol style="line-height:1.9;color:#cbd9e5"><li>Firebase Console → Project settings → General.</li><li>Add/select the Web app.</li><li>Copy its <code>firebaseConfig</code> values.</li><li>${uiMarkup("Edit")} <code>app/js/config/firebase-config.js</code>.</li><li>Confirm collection names in <code>app/js/config/schema.js</code>.</li><li>${uiMarkup("Add")} <code>tefsen.com</code> to Firebase Authentication authorized domains.</li></ol><p style="color:#ffda91"><b>Never</b> paste a service-account private key into GitHub.</p><button class="btn btn-primary" data-close-modal>${uiMarkup("Got it")}</button></div></section></div>`;
}

async function handleClick(event) {
  const action = event.target.closest('[data-discover],[data-retry-interests],[data-view-member],[data-member-list],[data-list-visibility],[data-period],[data-top-post]');
  if (action && state.user) {
    const viewer = state.user;
    const d = action.dataset;
    if ('discover' in d) {
      if (d.discover === 'people') return showWriters(viewer);
      discoveryMode = d.discover === discoveryMode ? '' : d.discover;
      return renderHome();
    }
    if ('retryInterests' in d) { loadInterests(viewer); return renderHome(); }
    if (d.memberList) return openMemberList(viewer,d.target || viewer.uid,d.memberList);
    if (d.viewMember || d.topPost) {
      modalRoot.innerHTML = '';
      go(d.viewMember ? 'profile/'+encodeURIComponent(d.viewMember) : 'post/'+encodeURIComponent(d.topPost));
      return;
    }
    if (d.period && hasPro(state.profile)) return openAnalytics(Number(d.period));
    if ('listVisibility' in d) {
      action.disabled = true;
      try {
        const {visible} = await memberCall(viewer,'setFollowListsVisibility',{visible:action.getAttribute('aria-pressed') !== 'true'});
        if (state.user !== viewer) return;
        state.profile = {...state.profile,followListsPublic:visible};
        const current = root.querySelector('[data-list-visibility]');
        if (current) current.outerHTML = listVisibility();
        toast(visible ? 'Members can see your lists.' : 'Only you can see your lists.', 'success');
      } catch (error) {
        if (state.user === viewer) toast(humanError(error),'error');
      } finally { action.disabled = false; }
    }
    return;
  }
  const savedNotes = event.target.closest('[data-saved-with-notes], [data-clear-saved-notes]');
  if (savedNotes && currentRoute() === 'saved') {
    savedWithNotes = savedNotes.hasAttribute('data-saved-with-notes') && !savedWithNotes;
    drawSavedLibraryResults();
    if (savedNotes.hasAttribute('data-clear-saved-notes')) root.querySelector('[data-saved-with-notes]')?.focus();
    return;
  }
  const topicSummary = event.target.closest('.home-topics > summary');
  if (topicSummary) {
    const details = topicSummary.parentElement;
    details.classList.toggle('home-topics-opening', !details.open);
    return;
  }
  if (event.target.closest('[data-reading-view]')) { activeThreadTools?.readPost(); return; }
  if (event.target.closest('[data-find-replies]')) { activeThreadTools?.findReplies(); return; }
  const activity = event.target.closest('[data-admin-activity-refresh], [data-admin-activity-more]');
  if (activity && adminActivityVisit) {
    await renderAdminActivity(adminActivityVisit.filter, { append:activity.hasAttribute('data-admin-activity-more'), refresh:true });
    return;
  }
  if (event.target.closest('[data-retry-roundup]')) { void renderWeeklyRoundup(routeParts()[1]); return; }
  if (event.target.closest('[data-retry-topic-preferences]') && state.user) { observeTopicPreferences(state.user); return; }
  const muteTopic = event.target.closest('[data-mute-topic]');
  if (muteTopic && topicPreferences) {
    const topic = muteTopic.dataset.muteTopic;
    await saveTopicPreference('topicMute', { topic, enabled: !topicPreferences.muted.includes(topic) });
    return;
  }
  const command = event.target.closest('[data-share-collection], [data-copy-collection], [data-set-collection], [data-following-lists], [data-list-member], [data-list-rename], [data-list-delete], [data-library-post], [data-library-retry], [data-edit-scheduled-post], [data-archive-post], [data-quote-post], [data-remove-quote], [data-translate-post], [data-translate-reply], [data-retry-profile-replies]');
  if (command) {
    const data = command.dataset;
    if ('shareCollection' in data) { if (activeSavedFolder) await openCollectionSharing(activeSavedFolder); }
    else if (data.setCollection) await openCollectionSharing(data.setCollection, data.collectionEnabled === 'true');
    else if (data.copyCollection) await copyText(data.copyCollection);
    else if ('followingLists' in data) await openFollowingLists(data.followingLists || null);
    else if (data.listMember && listsModal?.target) await loadFollowingLists('followingListMember', {
      listId: data.listMember, targetUid: listsModal.target, enabled: data.listEnable === 'true'
    });
    else if (data.listRename && listsModal) {
      listsModal.editing = listsModal.rows.find(row => row.id === data.listRename);
      drawFollowingLists(); modalRoot.querySelector('[data-following-list-form] input')?.focus();
    }
    else if (data.listDelete) await loadFollowingLists('followingListDelete', { listId: data.listDelete });
    else if (data.libraryRetry) await renderPostLibrary(data.libraryRetry);
    else if (data.editScheduledPost && state.user) openScheduledEditor(command);
    else if (data.libraryPost && state.user) await withButton(command, async () => {
      const viewer = state.user;
      const kind = data.libraryKind;
      const scheduled = kind === 'scheduled';
      try {
        await socialAction(viewer.uid, scheduled ? 'cancelScheduledPost' : 'archivePost', { postId:data.libraryPost, ...(scheduled ? {} : { enabled:false }) });
        if (viewer === state.user && currentRoute() === 'library' && routeParts()[1] === kind) await renderPostLibrary(kind);
      } catch (error) { if (viewer === state.user) toast(humanError(error), 'error'); }
    });
    else if (data.archivePost && state.user) await withButton(command, async () => {
      const viewer = state.user;
      try {
        await socialAction(viewer.uid, 'archivePost', { postId:data.archivePost, enabled:true });
        if (viewer !== state.user) return;
        setState({ posts:state.posts.filter(post => post.id !== data.archivePost) });
        modalRoot.innerHTML = '';
        toast(uiText("Post archived."));
        if (currentRoute() === 'post') go('library/archive'); else renderRoute();
      } catch (error) { if (viewer === state.user) toast(humanError(error), 'error'); }
    });
    else if (data.quotePost) startQuote(data.quotePost);
    else if ('removeQuote' in data && command.form && state.user && !command.form.dataset.submitting) {
      command.form.elements.namedItem('quotedPostId').value = '';
      saveFeedPreference(state.user.uid, 'draftOptions', readComposerOptions(command.form));
      command.closest('[data-quote-draft]')?.remove();
    }
    else if (data.translatePost) openTranslation(data.translatePost);
    else if (data.translateReply) openTranslation(routeParts()[1], data.translateReply);
    else if ('retryProfileReplies' in data) renderRoute();
    return;
  }
  if (event.target.closest('[data-retry-topic-follow]') && topicVisit) { await renderTopic(topicVisit.id, false, true); return; }
  const topicControl = event.target.closest('[data-follow-topic], [data-load-topic], [data-retry-topic]');
  if (topicControl && topicVisit) {
    const visit = topicVisit;
    if (!topicControl.matches('[data-follow-topic]')) { await renderTopic(visit.id, Boolean(visit.page?.next)); return; }
    if (!state.user || visit.following == null) return;
    topicControl.disabled = true;
    try {
      const result = await socialAction(state.user.uid, 'topicFollow', { topic: visit.id, enabled: !visit.following });
      visit.following = result.following;
      if (state.user === visit.viewer) {
        topicRevision++;
        topicsLoading = false;
        if (!followedTopics) loadInterests(visit.viewer);
        const ids = new Set(followedTopics || []);
        if (result.following) ids.add(visit.id); else ids.delete(visit.id);
        followedTopics = [...ids];
      }
      if (visit === topicVisit && currentRoute() === 'topic') await renderTopic(visit.id);
    } catch (error) { toast(humanError(error), 'error'); }
    finally { topicControl.disabled = false; }
    return;
  }
  const mention = event.target.closest('[data-select-mention]');
  if (mention) { insertMention(mention); return; }
  const noteQuote = event.target.closest('[data-quote-selection]');
  if (noteQuote) { openQuoteSelection(noteQuote.dataset.quoteSelection); return; }
  const reactionMenu = event.target.closest('[data-post-reactions]');
  if (reactionMenu) { void openReactionPicker(reactionMenu.dataset.postReactions); return; }
  const promptButton = event.target.closest('[data-set-topic-prompt], [data-remove-topic-prompt]');
  if (promptButton) {
    const viewer = state.user;
    if (!viewer || !adminCapability || promptButton.disabled) return;
    const {setTopicPrompt, removeTopicPrompt, topic} = promptButton.dataset;
    promptButton.disabled = true;
    try {
      const {prompt} = await socialAction(viewer.uid, 'topicPromptSet', {topic:topic || removeTopicPrompt, postId:setTopicPrompt || null});
      if (viewer !== state.user) return;
      toast(uiText(prompt ? 'Weekly prompt set.' : 'Weekly prompt removed.'));
      if (removeTopicPrompt && currentRoute() === 'topic') {
        topicVisit = null;
        void renderTopic(removeTopicPrompt);
      }
    } catch (error) { toast(humanError(error), 'error'); }
    finally { promptButton.disabled = false; }
    return;
  }
  if (event.target.closest('[data-undo-reply]')) {
    const form = root.querySelector('[data-comment-form]');
    if (form) cancelQueuedReply(`${form.dataset.commentOwner}:${form.dataset.commentForm}`, true);
    return;
  }
  const tool = event.target.closest('[data-thread-action], [data-poll-vote]');
  if (tool) { await activeThreadTools?.update(tool, tool.dataset.threadAction || 'vote'); return; }
  const parent = event.target.closest('[data-focus-reply]');
  if (parent) { activeThreadTools?.focusReply(parent.dataset.focusReply); return; }
  const reply = event.target.closest('[data-pick-reply], [data-clear-reply-target]');
  if (reply) {
    const form = root.querySelector('[data-comment-form]');
    if (!form || !state.user || replyRequests.has(`${state.user.uid}:${form.dataset.commentForm}`)) return;
    const target = currentComments.find(row => row.id === reply.dataset.pickReply);
    if (reply.dataset.pickReply && !isReplyTargetAvailable(target)) return;
    replyTarget = target ? { postId: form.dataset.commentForm, id: target.id } : null;
    showReplyTarget(form, target?.id, target);
    form.elements.namedItem('content').focus();
    return;
  }
  const folder = event.target.closest('[data-folder-manage]');
  if (folder) { openSavedFolderDialog(folder.dataset.folderManage); return; }
  if (event.target.closest('[data-shared-folders]')) { openSharedFolders(); return; }
  const offline = event.target.closest('[data-offline-save]');
  if (offline) {
    const post = savedLibrarySource.find(item => item.id === offline.dataset.offlineSave);
    if (saveOfflinePost(localStorage, state.user?.uid, post)) drawSavedLibraryResults();
    else toast(uiText('Couldn’t download this post.'), 'error');
    return;
  }
  const bookmarkNote = event.target.closest('[data-bookmark-note]');
  if (bookmarkNote) { openBookmarkNote(bookmarkNote.dataset.bookmarkNote); return; }
  if (event.target.closest('[data-retry-folders]')) { await renderSavedCommunity(); return; }
  if (event.target.closest('[data-open-appearance]')) {
    if (state.ui.profileMenu) { state.ui.profileMenu = false; syncProfileMenu(true); }
    openAppearance();
    return;
  }
  const themeChoice = event.target.closest('[data-settings-theme]');
  if (themeChoice) {
    const theme = themeChoice.dataset.settingsTheme;
    if (!APPEARANCE_OPTIONS.some(([value]) => value === theme)) return;
    const choices = themeChoice.closest('.settings25-theme-options');
    if (choices.getAttribute('aria-busy') === 'true') return;
    choices.setAttribute('aria-busy','true');
    try {
      const saved = await persistCurrentSettings({ theme });
      toast(saved.__localOnly
        ? `${appearanceLabel(theme)} is active on this device.`
        : `${appearanceLabel(theme)} appearance saved.`, 'success');
      syncThemeChoices();
    } catch (error) {
      toast(humanError(error), 'error');
    } finally {
      choices.removeAttribute('aria-busy');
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
      toast("Setting saved.", 'success');
      const enabled = Boolean(currentUserSettings[key]);
      settingsToggle.classList.toggle('active',enabled);
      settingsToggle.setAttribute('aria-pressed', String(enabled));
      settingsToggle.disabled = false;
    } catch (error) {
      settingsToggle.disabled = false;
      toast(humanError(error), 'error');
    }
    return;
  }
  if (event.target.closest('[data-settings-reset-password]')) {
    const email = state.user?.email || state.profile?.email || '';
    if (!email) { toast("No account email is available for password reset.", 'error'); return; }
    try {
      await resetPassword(state.mode, email);
      toast("Password reset email sent.", 'success');
    } catch (error) {
      toast(humanError(error), 'error');
    }
    return;
  }
  const routeEl = event.target.closest('[data-route]');
  const syncSubscription = event.target.closest('[data-sync-subscription]');
  if (syncSubscription) {
    if(!state.user || syncSubscription.disabled)return;
    syncSubscription.disabled=true;
    try {
      await renderSubscription();
    } catch (error) { toast(humanError(error), "error"); } finally { syncSubscription.disabled=false; }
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
  // Fetch a fresh runtime config and module graph if either failed during startup.
  if(event.target.closest('[data-retry-boot]')){location.reload();return;}
  if (event.target.closest('[data-reload-member]')) { renderRoute(); return; }
  if(event.target.closest('[data-retry-profile]')){if(state.user)await handleAuthChange(state.user);return;}
  const confirmation=event.target.closest('[data-verify-check]');
  if(confirmation) {
    await withButton(confirmation,async()=>{
      try {
        const verified=await refreshConfirmationStatus(state.mode);
        if(verified)await handleAuthChange(auth.currentUser);
        else toast("Your email is not verified yet. Check the link in your inbox.",'error');
      }catch(error){toast(humanError(error),'error');}
    });
    return;
  }
  const resend=event.target.closest('[data-verify-resend]');
  if(resend) {
    await withButton(resend,async()=>{
      try{await sendConfirmationEmail(state.mode);toast("Verification email requested. Check your inbox.",'success');}
      catch(error){toast(humanError(error),'error');}
    });
    return;
  }
  if (event.target.closest('[data-action="compose"]')) { openComposer(); return; }
  const draftAction = event.target.closest('[data-save-draft-copy], [data-load-draft-copy], [data-delete-draft-copy]');
  if (draftAction && state.user?.uid && (draftAction.form || draftAction.closest('[data-writing-drafts]'))) {
    const form = draftAction.form;
    if (form?.dataset.submitting) return;
    const uid = state.user.uid;
    const copies = composerDraftCopies(uid);
    const active = form
      ? { text: form.elements.namedItem('content').value, poll: readPollEditor(form), options: readComposerOptions(form) }
      : { text:loadDraft(localStorage, uid), poll:storedPollDraft(localStorage, uid), options:feedPreference(uid,'draftOptions',{}) };
    if (draftAction.dataset.deleteDraftCopy) {
      if (!window.confirm(uiText('Delete saved draft?'))) return;
      if (!saveFeedPreference(uid, 'draftCopies', copies.filter(item => item.id !== draftAction.dataset.deleteDraftCopy))) {
        toast("Couldn’t delete that draft.", 'error'); return;
      }
      if (!form) { refreshWritingDrafts(); return; }
      updateComposerDraftList(form, uid);
      form.querySelector('[data-draft-summary]').focus();
    } else {
      if (!form && !copies.some(item => item.id === draftAction.dataset.loadDraftCopy)) { refreshWritingDrafts(); return; }
      if (!saveComposerDraftCopy(uid, active)) { toast("Couldn’t save this draft. Your browser can keep up to 20 copies.", 'error'); return; }
      const saved = copies.find(item => item.id === draftAction.dataset.loadDraftCopy)?.copy;
      if (saved) {
        saveDraft(localStorage, uid, saved.text);
        storedPollDraft(localStorage, uid, saved.poll);
        saveFeedPreference(uid, 'draftOptions', saved.options);
        openComposer(saved);
      } else {
        updateComposerDraftList(form, uid);
        toast(uiText("Draft copy saved."));
      }
    }
    return;
  }
  const composeTab = event.target.closest('[data-compose-tab]');
  if (composeTab) {
    if (composeTab.form.dataset.submitting || composeTab.getAttribute('aria-pressed') === 'true') return;
    showComposePreview(composeTab.form, composeTab.dataset.composeTab);
    return;
  }
  if (event.target.closest('[data-compose-clear]')) {
    const form = modalRoot.querySelector('[data-compose-form]');
    if (!form || form.dataset.submitting) return;
    if (state.user?.uid) {
      clearDraft(localStorage,state.user.uid);
      storedPollDraft(localStorage, state.user.uid, null);
      saveFeedPreference(state.user.uid, 'draftOptions', {});
    }
    form.elements.namedItem('topic').value = '';
    form.elements.namedItem('replyAudience').value = 'everyone';
    form.elements.namedItem('spoiler').value = '';
    form.elements.namedItem('seriesTitle').value = '';
    form.elements.namedItem('ama').checked = false;
    const preview = form.elements.namedItem('hideLinkPreview');
    if (preview) preview.checked = false;
    form.elements.namedItem('quotedPostId').value = '';
    const schedule = form.elements.namedItem('scheduleTime');
    if (schedule) schedule.value = '';
    form.querySelector('[data-quote-draft]')?.remove();
    const toggle = form?.elements.namedItem('addPoll');
    if (toggle) {
      toggle.checked = false;
      form.querySelector('[data-poll-fields]').hidden = true;
      for (const field of form.querySelectorAll('[data-poll-option]')) field.value = '';
    }
    form.querySelector('[data-draft-library]').open = false;
    form.querySelector('[data-compose-error]').textContent = '';
    const textarea = form.elements.namedItem('content');
    textarea.value = '';
    textarea.dispatchEvent(new Event('input', { bubbles:true }));
    textarea.focus();
    return;
  }
  if (event.target.closest('[data-close-modal]')) { modalRoot.querySelector('[data-profile-form]')?.__avatarCrop?.dispose?.(); modalRoot.innerHTML=''; return; }
  if (event.target.matches('[data-modal-backdrop]')) { modalRoot.querySelector('[data-profile-form]')?.__avatarCrop?.dispose?.(); modalRoot.innerHTML=''; return; }
  const searchModeButton=event.target.closest('[data-search-mode]');
  if (searchModeButton) {
    submitSearch(root.querySelector('[data-global-search-form] input')?.value, searchModeButton.dataset.searchMode, false);
    return;
  }
  const searchPin = event.target.closest('[data-toggle-search-pin], [data-run-search-pin], [data-remove-search-pin]');
  if (searchPin) {
    const pins = readSearchPins();
    if (searchPin.hasAttribute('data-run-search-pin')) {
      const pin = pins[Number(searchPin.dataset.runSearchPin)];
      if (pin) { postSearchFilters = pin.filters; submitSearch(pin.query, pin.mode); }
      return;
    }
    if (searchPin.hasAttribute('data-remove-search-pin')) pins.splice(Number(searchPin.dataset.removeSearchPin), 1);
    else {
      const pin = pinnedSearches([{query:state.searchQuery, mode:activeSearchMode, filters:postSearchFilters}])[0];
      if (!pin) return;
      const index = pins.findIndex(item => searchPinKey(item) === searchPinKey(pin));
      if (index >= 0) pins.splice(index, 1);
      else if (pins.length < 8) pins.unshift(pin);
      else { toast(uiText('You can pin up to eight searches.'), 'error'); return; }
    }
    if (!saveFeedPreference(state.user?.uid, 'pinnedSearches', pins)) { toast(uiText('Couldn’t save your search pins.'), 'error'); return; }
    refreshSearchPins();
    (root.querySelector('[data-toggle-search-pin], [data-run-search-pin]') ||
      root.querySelector('[data-global-search-form] input'))?.focus();
    return;
  }
  const recentSearch = event.target.closest('[data-recent-search]');
  if (recentSearch) {
    const entry = searchHistory()[Number(recentSearch.dataset.recentSearch)];
    if (entry) submitSearch(entry.query, entry.mode);
    return;
  }
  if (event.target.closest('[data-clear-search-history]')) {
    if (saveFeedPreference(state.user?.uid, 'recentSearches', [])) {
      root.querySelector('[data-global-search-form] input')?.focus();
      root.querySelector('.social-recent-searches')?.remove();
    }
    return;
  }
  if (event.target.closest('[data-search-retry]')) { void renderSearch(state.searchQuery, {force:true}); return; }
  const tab = event.target.closest('[data-feed-tab]');
  if (tab) { if(state.activeFeedTab!==tab.dataset.feedTab){state.activeFeedTab=tab.dataset.feedTab;renderHome(true);} return; }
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
  const hidePost = event.target.closest('[data-hide-post]');
  if (hidePost) {
    const owner = state.user?.uid;
    const id = hidePost.dataset.hidePost;
    const hidden = new Set(feedPreference(owner, 'hidden', []));
    const restoring = hidden.delete(id);
    if (!restoring) hidden.add(id);
    if (!saveFeedPreference(owner, 'hidden', [...hidden])) { toast("Couldn’t save your feed preference.", 'error'); return; }
    modalRoot.innerHTML = '';
    if (currentRoute() === 'home') void renderHome();
    toast(restoring ? "Post restored to your feed." : "Post hidden from your feed.");
    return;
  }
  if (event.target.closest('[data-restore-hidden]')) {
    if (!saveFeedPreference(state.user?.uid, 'hidden', [])) { toast("Couldn’t restore hidden posts.", 'error'); return; }
    event.target.closest('[data-restore-hidden]').remove();
    toast("Hidden posts restored.");
    return;
  }
  if (event.target.closest('[data-clear-recent]')) {
    if (!saveFeedPreference(state.user?.uid, 'recent', [])) { toast("Couldn’t clear your history.", 'error'); return; }
    void renderRecentlyViewed();
    return;
  }
  if (event.target.closest('[data-retry-recent]')) { void renderRecentlyViewed(); return; }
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
    if (routeParts()[1] === 'conversations') {
      unreadAlertsOnly = filter === 'unread';
      go('notifications');
      return;
    }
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
  if (event.target.closest('[data-profile-menu-dismiss]')) { state.ui.profileMenu = false; syncProfileMenu(true); return; }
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
  if (event.target.closest('[data-jump-unread]')) { activeThreadTools?.jumpUnread(); return; }
  const jump = event.target.closest('[data-jump-replies], [data-back-to-post]');
  if (jump) {
    const destination = document.getElementById(jump.hasAttribute('data-back-to-post') ? 'conversation-post' : 'conversation-replies');
    destination?.focus({preventScroll:true});
    const reducedMotion = currentUserSettings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
    destination?.scrollIntoView({ block:'start', behavior:reducedMotion ? 'instant' : 'smooth' });
    return;
  }
  if (event.target.closest('[data-edit-profile]')) { openEditProfile(); return; }

}

async function handleSubmit(event) {
  const form = event.target;
  if (form.matches('[data-schedule-editor]')) { event.preventDefault(); await saveScheduledEditor(form); return; }
  if (form.matches('[data-translation-form]')) { event.preventDefault(); await handleTranslation(form); return; }
  if (form.matches('[data-following-list-form]')) {
    event.preventDefault();
    if (listsModal) await loadFollowingLists('followingListSave', { name:new FormData(form).get('name'), listId:listsModal.editing?.id || null });
    return;
  }
  if (form.matches('[data-feed-preferences]')) {
    event.preventDefault();
    const value = String(new FormData(form).get('words') || '');
    const words = [...new Set(value.split(/[,\n]/).map(word => word.trim().slice(0, 80)).filter(Boolean))].slice(0, 50);
    if (!saveFeedPreference(state.user?.uid, 'words', words)) { toast("Couldn’t save muted words.", 'error'); return; }
    form.elements.words.value = words.join(', ');
    toast("Muted words saved.");
    return;
  }
  if (form.matches('[data-folder-form]')) { event.preventDefault(); await handleSavedFolderForm(form); return; }
  if (form.matches('[data-bookmark-form]')) { event.preventDefault(); await saveBookmarkNote(form); return; }
  if (form.matches('[data-auth-form]')) { event.preventDefault(); await handleAuthForm(form); return; }
  if (form.matches('[data-recovery-form]')) { event.preventDefault(); await handleForgot(form); return; }
  if (form.matches('[data-global-search-form]')) { event.preventDefault(); submitSearch(new FormData(form).get('q')); return; }
  if (form.matches('[data-post-filters]')) {
    event.preventDefault();
    const values = new FormData(form);
    const days = Number(values.get('days'));
    postSearchFilters = { author: String(values.get('author') || '').trim().slice(0,80), days: [7,30].includes(days) ? days : 0, polls: values.has('polls') };
    await renderSearch(state.searchQuery);
    return;
  }
  if (form.matches('[data-compose-form]')) { event.preventDefault(); await handleCompose(form); return; }
  if (form.matches('[data-comment-form]')) { event.preventDefault(); queueComment(form); return; }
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
          catch(e){toast("Account created. Use Resend verification email if the first email did not arrive.",'error');}
        }
      }
      else await signIn(state.mode, fd.get('identifier').trim(), fd.get('password'));
    } catch (error) { errorEl.textContent = humanError(error); }
  });
}

async function handleForgot(form) {
  const status = form.querySelector('[data-recovery-status]');
  const identifier = String(new FormData(form).get('identifier') || '').trim();
  if (!identifier) { status.textContent = "Enter your email or username."; return; }
  await withButton(form.querySelector('button[type="submit"]'), async () => {
    status.textContent = '';
    status.classList.remove('form-error');
    try {
      await resetPassword(state.mode, identifier);
      status.textContent = state.mode === 'demo'
        ? "Password recovery is ready when Firebase is connected."
        : "If an account matches, check its email for a reset link.";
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
  const optionSnapshot = readComposerOptions(form);
  const options = {};
  for (const field of ['topic', 'replyAudience', 'spoiler', 'seriesTitle', 'quotedPostId']) {
    const value = optionSnapshot[field].trim();
    if (value && (field !== 'replyAudience' || value !== 'everyone')) options[field] = value;
  }
  if (optionSnapshot.ama) options.ama = true;
  if (optionSnapshot.hideLinkPreview) options.hideLinkPreview = true;
  if (optionSnapshot.scheduleTime) options.publishAtMillis = new Date(optionSnapshot.scheduleTime).getTime();
  errorEl.textContent='';
  if(!validation.valid){ errorEl.textContent=validation.message; return; }
  if ([validation.content, options.spoiler || '', options.seriesTitle || '', ...(poll?.options || [])].some(hasOutsideLink)) {
    errorEl.textContent = linkError; showComposePreview(form, 'write'); return;
  }
  const pollError = validatePollDraft(poll);
  if (pollError) {
    errorEl.textContent = uiText(pollError);
    showComposePreview(form, 'write');
    form.querySelector('[data-post-options]').open = true;
    return;
  }
  if (optionSnapshot.scheduleTime && (!Number.isFinite(options.publishAtMillis) || options.publishAtMillis < Date.now() + 60_000 || options.publishAtMillis > Date.now() + 30 * 86_400_000)) {
    errorEl.textContent = "Schedule posts between one minute and 30 days ahead.";
    showComposePreview(form, 'write'); return;
  }
  if (form.dataset.confirming !== 'true') {
    showComposePreview(form, 'confirm');
    return;
  }
  const { user, mode, profile } = state;
  const variant = Object.keys(options).length ? JSON.stringify({ poll, options }) : poll ? JSON.stringify(poll) : '';
  const postId = draftSubmissionId(localStorage, user.uid, validation.content, undefined, form.submissionAttempt, variant);
  form.submissionAttempt = { text: validation.content, id: postId, variant };
  form.dataset.submitting='true';
  await withButton(submit, async()=>{
    try {
      const post = mode === 'demo'
        ? { ...await createPost(mode, user, profile, { title: validation.content.slice(0, 100), content: validation.content }, { admin: adminCapability }), ...options }
        : await publishCommunityPost(user.uid, postId, validation.content, poll, options);
      const result = mode === 'demo' ? 'approved' : post?.moderationStatus;
      if (!['approved', 'pending', 'scheduled'].includes(result)) throw new Error('The post could not be submitted. Your draft is still available.');
      finishDraftSubmission(localStorage, user.uid, postId);
      if (JSON.stringify(feedPreference(user.uid, 'draftOptions', {})) === JSON.stringify(optionSnapshot) &&
          !loadDraft(localStorage, user.uid)) saveFeedPreference(user.uid, 'draftOptions', {});
      if (pollEditor && JSON.stringify(storedPollDraft(localStorage, user.uid)) === JSON.stringify(pollEditor)) {
        storedPollDraft(localStorage, user.uid, null);
      }
      if (state.user?.uid !== user.uid) return;
      if (mode === 'demo') state.posts = [post, ...state.posts];
      if (form.isConnected) modalRoot.innerHTML = '';
      const messages = { pending:'Submitted for review. It stays private while under review.', approved:'Post published.', scheduled:'Post scheduled.' };
      toast(uiText(messages[result]), 'success');
      if (result === 'scheduled') { go('library/scheduled'); return; }
      if (currentRoute() === 'home') renderRoute();
      else go('home');
    } catch(error) {
      errorEl.textContent=humanError(error);
    } finally { delete form.dataset.submitting; }
  }, 'Posting…');
}

function showComposePreview(form, mode) {
  const showingPreview = mode !== 'write';
  const confirming = mode === 'confirm';
  form.dataset.confirming = String(confirming);
  const field = form.elements.namedItem('content');
  form.querySelector('[data-compose-writing]').hidden = showingPreview;
  form.querySelector('[data-compose-audience]').hidden = showingPreview;
  if (showingPreview) form.querySelector('[data-draft-library]').open = false;
  form.querySelector('[data-compose-tab="write"]').setAttribute('aria-pressed', String(!showingPreview));
  form.querySelector('[data-compose-tab="preview"]').setAttribute('aria-pressed', String(showingPreview));
  const preview = form.querySelector('[data-compose-preview]');
  const heading = preview.querySelector('h3');
  preview.hidden = !showingPreview;
  const schedule = form.elements.namedItem('scheduleTime')?.value;
  heading.textContent = confirming ? (schedule ? uiText("Schedule this post?") : uiText("Publish to the public feed?")) : uiText("Post preview");
  preview.querySelector('[data-compose-preview-text]').innerHTML = formatCommunityText(field.value.trim() || uiText('Write something to see your post here.'));
  const poll = readPollDraft(form);
  const pollPreview = preview.querySelector('[data-compose-preview-poll]');
  pollPreview.hidden = !poll;
  pollPreview.innerHTML = poll ? poll.options.map(option => `<li>${escapeHTML(option)}</li>`).join('') : '';
  preview.querySelector('[data-compose-confirm-note]').hidden = !confirming;
  form.querySelector('button[type="submit"]').textContent = confirming ? (schedule ? uiText("Schedule post") : uiText("Publish post")) : uiText("Post");
  (showingPreview ? heading : field).focus();
}
function syncLikeButtons(postId, active, count, pending = false) {
  document.querySelectorAll('[data-like]').forEach((button) => {
    if (button.dataset.like !== postId) return;
    button.classList.toggle('active', active);
    button.classList.toggle('is-pending', pending);
    button.setAttribute('aria-pressed', String(active));
    button.disabled = pending;
    const label = button.querySelector('.action-count');
    if (label) label.textContent = formatCount(count);
  });
}

async function handleLike(postId) {
  if (!postId || likeRequests.has(postId)) return;

  const viewer = state.user;
  if (!viewer) return;
  const post = state.posts.find(item => item.id === postId) || followingFeed?.posts.find(item => item.id === postId)
    || profileActivityPosts.find(item => item.id === postId) || savedLibrarySource.find(item => item.id === postId);
  const wasLiked = reactionState.liked.has(postId);
  const optimisticLiked = !wasLiked;
  const previousCount = Math.max(0, Number(post?.likeCount || 0));
  const optimisticCount = Math.max(0, previousCount + (optimisticLiked ? 1 : -1));

  // Optimistic UI: update immediately so the interaction feels native,
  // then reconcile with Firebase in the background.
  optimisticLiked ? reactionState.liked.add(postId) : reactionState.liked.delete(postId);
  if (post) post.likeCount = optimisticCount;
  likeRequests.add(postId);
  likeWriteRevision++;
  syncLikeButtons(postId, optimisticLiked, optimisticCount, true);

  try {
    const serverLiked = await toggleLike(state.mode, viewer.uid, postId);
    if (viewer !== state.user) return;
    const finalCount = Math.max(0, optimisticCount + (serverLiked === optimisticLiked ? 0 : (serverLiked ? 1 : -1)));
    serverLiked ? reactionState.liked.add(postId) : reactionState.liked.delete(postId);
    if (post) post.likeCount = finalCount;
    syncLikeButtons(postId, serverLiked, finalCount, false);

    // The Liked tab needs an immediate list refresh when an item is removed.
    if (state.activeFeedTab === 'liked') renderRoute();
  } catch (error) {
    if (viewer !== state.user) return;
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
  try { const active=await toggleSave(state.mode,state.user.uid,postId); active?reactionState.saved.add(postId):reactionState.saved.delete(postId); toast(active?uiText("Saved for later"):"Removed from saved",'success'); renderRoute(); }
  catch(e){ toast(humanError(e),'error'); }
}


async function handleDeletePost(postId, button) {
  const userId = state.user?.uid;
  const post = state.posts.find(item => item.id === postId) || await getPost(state.mode, postId).catch(() => null);
  if (!userId || state.user?.uid !== userId) return;
  if (!canDeletePost(post)) {
    modalRoot.innerHTML = '';
    toast("You can delete only your own posts.", 'error');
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
      toast("Post deleted successfully.", 'success');
      const [route, param] = routeParts();
      if (route === 'post' && param === postId) go('profile');
      else if (route === 'search') void renderSearch(state.searchQuery, {force:true});
      else renderRoute();
    } catch (error) {
      toast(humanError(error), 'error');
    }
  });
}
function paintReplySendState(replyForm, pending) {
  if (!replyForm) return;
  const submit = replyForm.querySelector('button[type="submit"]');
  const target = replyForm.dataset.replyTarget;
  const closed = submit.dataset.repliesClosed === 'true';
  const undo = undoableReplies.has(`${replyForm.dataset.commentOwner}:${replyForm.dataset.commentForm}`);
  replyForm.querySelector('[data-undo-reply]').hidden = !undo;
  replyForm.elements.content.readOnly = pending;
  replyForm.querySelector('[data-clear-reply-target]').disabled = pending || closed;
  submit.disabled = pending || closed || Boolean(target && !currentComments.some(row => row.id === target && isReplyTargetAvailable(row)));
  replyForm.querySelector('[data-reply-send-label]').textContent = undo ? uiText('Ready to send…') : pending ? uiText('Sending…') : '';
}

function cancelQueuedReply(key, focus = false) {
  const pending = undoableReplies.get(key);
  if (!pending) return;
  clearTimeout(pending.timer);
  undoableReplies.delete(key);
  replyRequests.delete(key);
  const form = root.querySelector('[data-comment-form]');
  if (form?.dataset.commentForm === pending.postId && form.dataset.commentOwner === pending.owner) {
    paintReplySendState(form, false);
    if (focus) form.elements.content.focus();
  }
}

function queueComment(form) {
  const {user} = state;
  const postId = form.dataset.commentForm;
  const key = `${user?.uid}:${postId}`;
  const text = form.elements.content.value.trim();
  if (!user || !text || form.querySelector('[data-replies-closed]').disabled || replyRequests.has(key)) return;
  if (hasOutsideLink(text) || text.length > 1000) { void handleComment(form); return; }
  saveDraft(localStorage, user.uid, form.elements.content.value, postId);
  const draft = {text, replyToId:form.dataset.replyTarget || null, guestPublic:form.dataset.guestPublic === 'true'};
  const marker = {postId, owner:user.uid, timer:setTimeout(() => {
    const live = root.querySelector('[data-comment-form]');
    const sameForm = live?.dataset.commentForm === postId && live.dataset.commentOwner === user.uid;
    cancelQueuedReply(key);
    if (state.user === user) void handleComment(sameForm ? live : form, draft);
  }, undoReplyMillis)};
  undoableReplies.set(key, marker);
  replyRequests.add(key);
  paintReplySendState(form, true);
  form.querySelector('[data-undo-reply]').focus();
}

async function handleComment(form, queuedDraft = null) {
  const { user, mode, profile } = state;
  const postId = form.dataset.commentForm;
  const field = form.elements.namedItem('content');
  const text = queuedDraft?.text ?? field.value.trim();
  if (!user || !text) return;
  if (hasOutsideLink(text)) { toast(linkError, 'error'); return; }
  if (text.length > 1000) { toast("Keep your reply to 1,000 characters.", 'error'); return; }
  const key = `${user.uid}:${postId}`;
  if (replyRequests.has(key)) return;
  const replyToId = queuedDraft ? queuedDraft.replyToId : form.dataset.replyTarget || null;
  if (!queuedDraft && replyToId && !currentComments.some(row => row.id === replyToId && isReplyTargetAvailable(row))) return;
  replyRequests.add(key);
  const commentId = draftSubmissionId(localStorage, user.uid, text, postId, form.submissionAttempt, replyToId || '');
  form.submissionAttempt = { text, id: commentId, variant: replyToId || '' };
  paintReplySendState(form, true);
  try {
    const result = await addComment(mode, user, profile, postId, text, {commentId, replyToId,
      guestPublic:queuedDraft?.guestPublic ?? form.dataset.guestPublic === 'true'});
    if (result?.status !== 'published') throw new Error('Your reply wasn’t published. You can edit your draft and try again.');
    finishDraftSubmission(localStorage, user.uid, commentId, postId);
    if (state.user?.uid !== user.uid) return;
    if (replyTarget?.postId === postId && replyTarget.id === replyToId) replyTarget = null;
    if (currentRoute() === 'post' && routeParts()[1] === postId) {
      const currentField = root.querySelector('[data-comment-form] textarea[name="content"]');
      if (currentField?.value.trim() === text) currentField.value = '';
      const currentForm = currentField?.form;
      if (currentForm?.submissionAttempt?.id === commentId) delete currentForm.submissionAttempt;
      if (currentForm?.dataset.replyTarget === (replyToId || '')) {
        showReplyTarget(currentForm, null, null);
      }
      if (mode === 'demo') renderPostDetail(postId, result.id);
    }
    toast(uiText("Reply published."), 'success');
  } catch (error) {
    if (state.user?.uid === user.uid) {
      const message = error.code === 'functions/deadline-exceeded'
        ? 'Couldn’t confirm your reply. Your draft is saved. Check your connection and retry.'
        : humanError(error);
      toast(uiText(message), 'error');
    }
  } finally {
    replyRequests.delete(key);
    const currentForm = root.querySelector('[data-comment-form]');
    if (currentForm?.dataset.commentForm === postId && currentForm.dataset.commentOwner === user.uid) {
      paintReplySendState(currentForm, false);
    }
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
    toast("Check the highlighted public profile field before saving.", 'error');
    return;
  }

  const submit = form.querySelector('button[type="submit"]');
  const selectedPhoto = fd.get('profileImage');
  const userId = state.user.uid;
  if(form.dataset.photoCropBusy==='true'){
    toast("Wait for the photo preview to finish loading.",'error');return;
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
      toast(selectedPhoto instanceof File && selectedPhoto.size ? "Public profile and photo updated." : "Public profile updated.", 'success');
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
      toast("Profile photo removed.", 'success');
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
  if(!report){toast("Moderation report not found.",'error');return;}
  await withButton(button,async()=>{
    try{
      await reviewReport(state.mode,state.user,state.profile,report,action);
      toast(action==='hide_post'?"Reported post hidden and action audited.":action==='dismiss'?"Report dismissed and audited.":"Report resolved and audited.",'success');
      await renderAdmin();
    }catch(error){toast(humanError(error),'error');}
  });
}

async function handleReport(form) {
  const fd=new FormData(form); try { await submitPostReport(state.mode,state.user.uid,form.dataset.reportForm,String(fd.get('reason')||''),String(fd.get('details')||'')); modalRoot.innerHTML=''; toast("Private report submitted for moderation review.",'success'); } catch(e){toast(humanError(e),'error');}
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
  const actor = state.user;
  const unread = state.notifications.filter(row => !row.read);
  if (!actor || !unread.length) return;
  try {
    await withButton(button, async () => {
      await markNotificationsRead(state.mode, actor.uid, unread);
      if (state.user !== actor) return;
      const readIds = new Set(unread.map(row => row.id));
      const notifications = state.notifications.map(row => readIds.has(row.id) ? { ...row, read: true } : row);
      setState({notifications, unreadCount: notifications.filter(row => !row.read).length});
      if (currentRoute() !== 'notifications') {
        const shell = root.querySelector('[data-social-shell]');
        if (shell) refreshUnreadBadge(shell);
        return;
      }
      if (routeParts()[1] === 'conversations') await renderNotifications();
      else {
        renderInbox(notifications.filter(row => row.category === 'activity'));
        root.querySelector('.social-inbox-filters [aria-pressed="true"]')?.focus({ preventScroll: true });
      }
    });
  } catch (error) {
    if (state.user === actor) toast(humanError(error), 'error');
  }
}
async function withButton(button, task, label = 'Please wait…') {
  if (!button) return task();
  const old=button.innerHTML; button.disabled=true; button.textContent=uiText(label);
  try { return await task(); } finally { button.disabled=false; button.innerHTML=old; }
}

function handleInput(event) {
  const field = event.target;
  if (field.matches('[data-interface-language]')) {
    void setInterfaceLanguage(field.value).then(changed => {
      if (!changed) return;
      guestFeed.leave();
      renderRoute();
      root.querySelector('[data-interface-language]')?.focus({preventScroll:true});
    }).catch(() => {
      field.value = field.querySelector('option[selected]')?.value || 'system';
      toast(uiText('Couldn’t load this language.'), 'error');
    });
    return;
  }
  if (field.matches('[data-weekly-roundup]')) { void saveTopicPreference('weeklyRoundupSet', { enabled:field.checked }); return; }
  if (field.matches('[data-following-list-filter]')) {
    selectedFollowingList = field.value;
    void renderHome();
    root.querySelector('[data-following-list-filter]')?.focus({ preventScroll:true });
    return;
  }
  if (field.matches('[data-reply-sort]')) { activeThreadTools?.sort(field.value); return; }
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
    if(stateEl)stateEl.textContent="Preparing the crop preview…";
    void mountAvatarCropper(file,preview).then(editor=>{
      if(form.dataset.photoCropChange!==String(changeId) || !form.isConnected){
        editor.dispose();return;
      }
      form.__avatarCrop=editor;
      delete form.dataset.photoCropBusy;
      if(stateEl)stateEl.textContent="Drag or use arrow keys to position. Save the profile to upload.";
    }).catch(error=>{
      delete form.dataset.photoCropBusy;
      if(stateEl)stateEl.textContent="Photo crop could not be prepared. Select another image.";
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
    if (currentRoute() === 'settings') syncThemeChoices();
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
  if (event.target.closest('[data-post-options]') && event.target.form && state.user?.uid && !event.target.form.dataset.submitting) {
    saveFeedPreference(state.user.uid, 'draftOptions', readComposerOptions(event.target.form));
  }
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
    const saved = state.user?.uid && saveDraft(localStorage,state.user.uid,field.value);
    if (state.mode === 'firebase') queueMentionSuggestions(field, state.user?.uid);
    const length = field.value.trim().length;
    field.maxLength=getWebPostingPolicy(state.profile,{admin:adminCapability}).maxChars;
    field.form.querySelector('[data-compose-progress]').max=field.maxLength;
    field.form.querySelector('[data-compose-count]').textContent = `${length} / ${field.maxLength}`;
    field.form.querySelector('[data-compose-progress]').value = length;
    field.form.querySelector('[data-compose-draft-status]').textContent = length
      ? (saved ? uiText("Draft saved on this device") : '')
      : uiText("Character limit");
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
  if (!state.ui.profileMenu) return;
  if (['Escape','Tab'].includes(event.key)) {
    state.ui.profileMenu = false;
    syncProfileMenu(true);
    if (event.key === 'Escape') event.preventDefault();
    return;
  }
  if (['ArrowUp','ArrowDown','Home','End'].includes(event.key) && event.target.closest('.profile-dropdown')) {
    const menuItems = Array.from(document.querySelectorAll('.profile-dropdown [role="menuitem"]'));
    const current = menuItems.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? menuItems.length - 1
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + menuItems.length) % menuItems.length;
    event.preventDefault();
    menuItems[next]?.focus();
  }
});

if ('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).catch(()=>{}));

boot();
