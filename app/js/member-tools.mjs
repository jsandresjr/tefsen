import { membership } from './services/membership.mjs';

export const hasPro = (profile, now) => membership(profile, now).active && profile.subscriptionTier === 'pro';
export const authorOf = post => post.firebaseUid || post.authorId || post.userId;
export const isVisible = post => !post.hidden && (!post.visibilityStatus || post.visibilityStatus === 'VISIBLE')
  && (!post.status || post.status === 'published');
export const restricted = (post, ids) => [post.firebaseUid, post.authorId, post.userId].some(id => id && ids.has(id));
const count = n => Math.max(0, Math.trunc(Number(n) || 0));
const replies = post => count(post.answerCount ?? post.commentCount);
export const postTime = p => Number(p.createdAtMillis) || p.createdAt?.toMillis?.() ||
  (p.createdAt?.seconds * 1000) || +new Date(p.createdAt) || 0;
export function recentUnique(posts) {
  return [...new Map(posts.map(p => [p.id, p])).values()].filter(isVisible)
    .sort((a,b) => postTime(b) - postTime(a) || String(a.id).localeCompare(String(b.id)));
}

export function discover(posts, excluded, interests) {
  const authors = new Map();
  const open = [];
  for (const post of recentUnique(posts)) {
    const uid = authorOf(post);
    if (!uid || restricted(post, excluded) || (post.visibility || 'public') !== 'public') continue;
    const author = authors.get(uid) || {uid, shared:new Set(), latest:0, match:0, count:0};
    authors.set(uid, author);
    author.count++;
    author.latest = Math.max(author.latest, postTime(post));
    if (interests.has(post.topic)) {
      author.shared.add(post.topic);
      author.match = Math.max(author.match, postTime(post));
    }
    if (!replies(post) && !post.solvedStatus && !post.acceptedAnswerId &&
        (!post.replyAudience || post.replyAudience === 'everyone')) open.push(post);
  }
  const single = post => Number(authors.get(authorOf(post)).count === 1);
  open.sort((a,b) => single(b) - single(a) || Number(interests.has(b.topic)) - Number(interests.has(a.topic)));
  const seen = new Set();
  const first = open.filter(post => {
    const uid = authorOf(post);
    if (seen.has(uid)) return false;
    seen.add(uid);
    return true;
  });
  const writers = [...authors.values()].sort((a,b) => b.shared.size - a.shared.size ||
    (b.match || b.latest) - (a.match || a.latest) || a.uid.localeCompare(b.uid));
  return { first, writers };
}

export function creatorReport(posts, days, now = Date.now()) {
  const span = days * 86400000;
  const totals = () => ({posts:0, likes:0, replies:0, answered:0});
  const current = totals(), previous = totals();
  let top = null;
  for (const post of recentUnique(posts)) {
    const at = postTime(post);
    if (at > now || at < now - 2 * span) continue;
    const row = at >= now - span ? current : previous;
    row.posts++;
    row.likes += count(post.likeCount);
    row.replies += replies(post);
    if (!replies(post)) continue;
    row.answered++;
    if (row === current && (!top || replies(post) > replies(top) ||
        (replies(post) === replies(top) && count(post.likeCount) > count(top.likeCount)))) top = post;
  }
  return {current, previous, top, percent:Math.round(100 * current.answered / (current.posts || 1))};
}

export function templates(items) {
  return [...new Set((Array.isArray(items) ? items : []).filter(s => typeof s === 'string')
    .map(s => s.trim()).filter(s => s && s.length <= 1000))].slice(0,30);
}

export function appendTemplate(draft, text, maxLength) {
  const value = draft + (draft && !draft.endsWith('\n') ? '\n' : '') + text;
  return value.length <= maxLength ? value : null;
}

export function localDay(millis) {
  const date = new Date(Number(millis));
  if (!Number.isFinite(date.getTime())) return '';
  return [date.getFullYear(), date.getMonth()+1, date.getDate()].map(n => String(n).padStart(2,'0')).join('-');
}
