import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-functions.js';
import { appCheck, firebaseApp } from '../firebase-client.js';

async function writeCommunity(callableName, payload, timeout = 30_000) {
  const callable = httpsCallable(getFunctions(firebaseApp, 'us-central1'), callableName, { timeout });
  try {
    return (await callable(payload)).data;
  } catch (error) {
    if (error.code === 'functions/unauthenticated' && !appCheck) {
      throw new Error('This action is temporarily unavailable on the web. Try again or use the Android app.', { cause: error });
    }
    throw error;
  }
}

export function publishCommunityPost(actorUid, postId, body, poll = null, options = {}) {
  return writeCommunity('submitModeratedPost', {
    actorUid, postId, body, title: body.slice(0, 100).trim(), userConfirmed: true, guestPublic: true,
    ...(poll ? { poll } : {}),
    ...options
  });
}

export function publishCommunityReply(actorUid, postId, commentId, body, guestPublic, replyToId = null) {
  return writeCommunity('submitModeratedComment', { actorUid, postId, commentId, body, guestPublic, replyToId }, 15_000);
}

export function socialAction(actorUid, action, fields = {}) {
  return writeCommunity('socialFeatures', { ...fields, actorUid, action });
}

export function readSharedCollection(ownerId, token) {
  return writeCommunity('readSharedCollection', { ownerId, token });
}

export function readPublicProfileReplies(targetUid) {
  return writeCommunity('readPublicProfileReplies', { targetUid });
}

export function translateCommunityText(postId, replyId, language) {
  return writeCommunity('translateCommunityText', { postId, replyId, language });
}

export function recordMemberActivity(actorUid) {
  return writeCommunity('recordMemberActivity', { actorUid });
}

export function listAdminMemberActivity(filter, cursor) {
  return writeCommunity('listAdminMemberActivity', { filter, cursor });
}

export async function setCommunityFollow(targetUid, follow) {
  const result = await writeCommunity('setAccountFollow', { targetUid, follow });
  if (!['none', 'following', 'requested'].includes(result?.status)) {
    throw new Error('The follow change could not be confirmed. Try again.');
  }
  return result.status;
}

export async function removeCommunityPost(postId, admin = false) {
  const result = await writeCommunity(admin ? 'adminDeletePost' : 'deleteOwnPost', { postId });
  if (result?.success !== true) throw new Error('Deletion could not be confirmed. Try again.');
}

export function fetchPostingAllowance(actorUid) {
  return writeCommunity('getPostingAllowance', {actorUid}, 12000);
}
