import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-functions.js';
import { appCheck, firebaseApp } from '../firebase-client.js';
import { decodePublicFeedPage } from './public-feed-model.mjs?v=88';

export async function readPublicFeed(postId, cursor, replyId = null, topic = null, unanswered = false) {
  const callable = httpsCallable(getFunctions(firebaseApp, 'us-central1'), 'readPublicFeed', { timeout: 18000 });
  try {
    const result = await callable({
      ...(postId === null ? {} : { postId }),
      ...(cursor ? { cursor } : {}),
      ...(replyId ? { replyId } : {}),
      ...(topic ? { topic } : {}),
      ...(unanswered ? { unanswered:true } : {})
    });
    return decodePublicFeedPage(result.data, postId, replyId);
  } catch (error) {
    if (error.code === 'functions/unauthenticated' && !appCheck) {
      throw Object.assign(new Error('Web App Check is unavailable.', { cause: error }), { code: 'public-feed/app-check' });
    }
    throw error;
  }
}
