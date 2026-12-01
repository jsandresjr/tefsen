import { ownOption, topics } from './community-options.mjs?v=87';

export function validPublicEntryId(id) {
  return typeof id === 'string' && /^[\w-]{1,128}$/.test(id) && !/^__.*__$/.test(id);
}

function validPosition(value) {
  return validPublicEntryId(value?.id) && Number.isSafeInteger(value.createdAtMillis) &&
    value.createdAtMillis >= 0 && value.createdAtMillis <= 253402300799999;
}

function decodeEntry(value) {
  if (!validPosition(value) || typeof value.body !== 'string' || !value.body.trim()) {
    throw new Error('Invalid public entry.');
  }
  const { id, createdAtMillis, body } = value;
  return {
    id, createdAtMillis, body,
    authorName: typeof value.authorName === 'string' ? value.authorName : 'Tefsen member',
    authorUsername: typeof value.authorUsername === 'string' ? value.authorUsername : '',
    title: typeof value.title === 'string' ? value.title : '',
    ...(ownOption(topics, value.topic) ? { topic: value.topic } : {}),
    ...(typeof value.spoiler === 'string' && value.spoiler ? { spoiler: value.spoiler.slice(0, 60) } : {}),
    ...(value.ama === true ? { ama: true } : {}),
    ...(value.hasQuote === true ? { hasQuote: true } : {}),
    ...(typeof value.seriesTitle === 'string' && value.seriesTitle ? { seriesTitle:value.seriesTitle.slice(0, 60) } : {})
  };
}

export function decodePublicFeedPage(value, postId = null, replyId = null) {
  if (!Array.isArray(value?.entries) || (value.next != null && !validPosition(value.next))) {
    throw new Error('Invalid public feed page.');
  }
  const post = postId === null ? null : decodeEntry(value.post);
  if (post && post.id !== postId) throw new Error('Invalid public thread.');
  const entries = value.entries.map(decodeEntry);
  const targetReply = replyId === null ? null : value.targetReply ? decodeEntry(value.targetReply)
    : Object.hasOwn(value, 'targetReply') ? null : entries.find(entry => entry.id === replyId) || null;
  if (targetReply && targetReply.id !== replyId) throw new Error('Invalid linked reply.');
  return {
    entries,
    post,
    targetReply,
    next: value.next == null ? null : { id: value.next.id, createdAtMillis: value.next.createdAtMillis },
    ...(value.context && typeof value.context === 'object' ? { context:value.context } : {})
  };
}

export function mergePublicFeedPage(previous, next) {
  const knownIds = new Set();
  const entries = [...(previous?.entries || []), ...next.entries].filter(entry => {
    if (knownIds.has(entry.id)) return false;
    knownIds.add(entry.id);
    return true;
  });
  const context = next.context || previous?.context;
  return { ...next, entries, ...(context ? { context } : {}) };
}
