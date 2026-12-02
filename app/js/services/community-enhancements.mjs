export const reactionLabels = {helpful: 'Helpful', relate: 'I relate', thanks: 'Thanks'};
export const undoReplyMillis = 5000;
export const offlineOwnerKey = 'tefsen.offline.reader';
const offlineLifetime = 7 * 86_400_000;
const validId = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);

export function pinnedSearches(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 8).flatMap(entry => {
    const query = typeof entry?.query === 'string' ? entry.query.trim().slice(0, 120) : '';
    if (!query || !['people', 'posts'].includes(entry.mode)) return [];
    const filters = entry.mode === 'posts' ? entry.filters : null;
    return [{query, mode:entry.mode, filters:{
      author: typeof filters?.author === 'string' ? filters.author.trim().slice(0, 80) : '',
      days: [7, 30].includes(filters?.days) ? filters.days : 0,
      polls: filters?.polls === true
    }}];
  });
}

export function searchPinKey(entry) {
  return JSON.stringify([entry.query.toLowerCase().replace(/\s+/g, ' '), entry.mode,
    entry.filters.author.toLowerCase(), entry.filters.days, entry.filters.polls]);
}

export function quoteExcerpt(text, start, end) {
  return text.slice(start, end).trim().replace(/\s+/g, ' ').slice(0, 140);
}

export function quotedDraft(excerpt, draft) {
  return `“${excerpt}”\n\n${draft}`;
}

export function groupFollowedConversations(posts, activity) {
  const groups = new Map(posts.filter(row => validId(row?.postId)).map(row =>
    [row.postId, {...row, count:0, oldest:null, latest:0}]));
  for (const item of activity) {
    if (item.read || !['reply', 'mention'].includes(item.type)) continue;
    const [, id, replyId] = /^post\/([\w-]{1,128})(?:\/([\w-]{1,128}))?$/.exec(item.route) || [];
    const group = groups.get(id);
    if (!group) continue;
    group.count++;
    group.latest = Math.max(group.latest, item.sortTime || 0);
    if (!group.oldest || item.sortTime < group.oldest.sortTime) group.oldest = {...item, replyId};
  }
  return [...groups.values()].sort((a,b) => Boolean(b.count) - Boolean(a.count) ||
    b.latest - a.latest);
}

const offlineKey = uid => 'tefsen.offline.posts.' + uid;

export function offlinePosts(storage, uid, now = Date.now()) {
  if (!uid) return [];
  try {
    const value = JSON.parse(storage.getItem(offlineKey(uid)) || '[]');
    if (!Array.isArray(value)) return [];
    return value.slice(0, 20).filter(row => validId(row?.id) && typeof row.body === 'string' &&
      typeof row.author === 'string' && Number.isFinite(row.until) && row.until > now);
  } catch { return []; }
}

export function saveOfflinePost(storage, uid, post, now = Date.now()) {
  if (!uid || !validId(post?.id) || post.visibility !== 'public' || post.status !== 'published' ||
      post.guestPublic !== true || post.spoiler || post.hidden || (post.visibilityStatus && post.visibilityStatus !== 'VISIBLE')) return false;
  const row = {id:post.id, author:String(post.authorName || 'Tefsen member').slice(0,80),
    body:String(post.content || post.title || '').slice(0,1000), until:now + offlineLifetime};
  try {
    storage.setItem(offlineKey(uid), JSON.stringify([row, ...offlinePosts(storage, uid, now).filter(item => item.id !== row.id)].slice(0,20)));
    storage.setItem(offlineOwnerKey, uid);
    return true;
  } catch { return false; }
}

export function removeOfflinePost(storage, uid, postId) {
  storage.setItem(offlineKey(uid), JSON.stringify(offlinePosts(storage, uid).filter(item => item.id !== postId)));
}
