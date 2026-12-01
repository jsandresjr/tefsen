function clean(value,max=500){
  return String(value||'').trim().replace(/\s+/g,' ').slice(0,max);
}

function dateTimeMillis(value){
  if(!value) return 0;
  if(typeof value?.toDate==='function') return value.toDate().getTime();
  if(typeof value?.seconds==='number') return value.seconds*1000;
  if(typeof value==='number') return value;
  const parsed=new Date(value).getTime();
  return Number.isFinite(parsed)?parsed:0;
}

function priorityWeight(priority){
  return ({critical:4,soon:3,normal:2,info:1})[priority]||1;
}

function routeFromActivity(raw={}){
  const postId=clean(raw.postId||raw.questionId||raw.parentPostId,160);
  if (postId) {
    const replyId = clean(raw.replyId || raw.answerId, 128);
    return `post/${encodeURIComponent(postId)}${/^[\w-]{1,128}$/.test(replyId) ? '/' + encodeURIComponent(replyId) : ''}`;
  }
  const actorId=clean(raw.actorId||raw.fromUserId,160);
  return actorId ? `profile/${encodeURIComponent(actorId)}` : '';
}

export function normalizeActivityNotification(raw={},readIds=new Set()){
  const id=clean(raw.id,180);
  if(!id || (raw.opportunityId && !(raw.postId || raw.questionId || raw.parentPostId))) return null;
  const type=clean(raw.type||raw.notificationType||'update',80).toLowerCase();
  const actorName=clean(raw.actorName||raw.fromUserName||raw.senderName,80);
  const rawText=clean(raw.text||raw.message||raw.body,500);
  const isReply=['answer','comment','reply'].some(value=>type.includes(value));
  const isLike=type.includes('like');
  const isMention=type === 'mention';
  const isPoll=type === 'poll_closed';
  const isRoundup=type === 'weekly_roundup' && /^weekly_roundup_\d{4}-\d{2}-\d{2}$/.test(id) && raw.accountInbox === true;

  const title=clean(
    raw.title ||
    (isReply ? 'New reply on your Community post' :
      isLike ? 'New reaction on your Community post' :
      actorName ? `Update from ${actorName}` : 'Tefsen update'),
    180
  );

  return {
    id:`activity:${id}`,
    source:'activity',
    type:isRoundup?'weekly_roundup':isMention?'mention':isReply?'reply':isLike?'like':'activity',
    category:'activity',
    priority:isReply?'normal':'info',
    title,
    message:rawText || (isReply ? 'Someone added a public reply.' : isLike ? 'Someone liked your public post.' : 'You have a new update.'),
    route:isRoundup?`roundup/${id}`:routeFromActivity(raw),
    actionLabel:isRoundup?'Open weekly roundup':isPoll?'View poll results':isReply?'Open post':'View update',
    read:Boolean(raw.read||raw.isRead||readIds.has(`activity:${id}`)),
    accountInbox: raw.accountInbox === true,
    createdAt:raw.createdAt||raw.timestamp||raw.updatedAt||null,
    timeLabel:'',
    dueDays:null,
    sortTime:dateTimeMillis(raw.createdAt||raw.timestamp||raw.updatedAt),
    actorName
  };
}

export function buildNotificationCenterModel({ activityNotifications = [], readIds = new Set() } = {}) {
  const seen = new Set();
  const safeReadIds = readIds instanceof Set ? readIds : new Set(readIds || []);
  const items = activityNotifications.flatMap(raw => {
    const notification = normalizeActivityNotification(raw, safeReadIds);
    if (!notification || seen.has(notification.id)) return [];
    seen.add(notification.id);
    return [notification];
  }).sort((a, b) =>
    Number(a.read) - Number(b.read) ||
    priorityWeight(b.priority) - priorityWeight(a.priority) ||
    b.sortTime - a.sortTime ||
    a.title.localeCompare(b.title)
  );
  const unreadCount = items.filter(item => !item.read).length;
  return {
    items,
    unreadCount,
    counts: { all: items.length, unread: unreadCount, activity: items.length },
    sections: { activity: items },
    empty: items.length === 0
  };
}
