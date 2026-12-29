import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildNotificationCenterModel,
  groupNotificationsByDate,
  normalizeActivityNotification
} from '../../app/js/services/notification-service.js';

test('activity notification is normalized to a safe known route',()=>{
  const item=normalizeActivityNotification({
    id:'n1',
    type:'answer',
    actorName:'Student Two',
    message:'replied to your question',
    postId:'post-123',
    createdAt:'2027-01-10T09:00:00Z',
    arbitraryRoute:'https://evil.example'
  });
  assert.equal(item.route,'post/post-123');
  assert.equal(item.type,'reply');
  assert.equal('arbitraryRoute' in item,false);
});

test('activity stays deduplicated and acknowledged across inbox refreshes', () => {
  const reply = { id: 'reply', type: 'comment', postId: 'post-123' };
  const like = { id: 'like', type: 'like', postId: 'post-456' };
  const model = buildNotificationCenterModel({
    activityNotifications: [reply, reply, like],
    readIds: new Set(['activity:reply'])
  });
  assert.deepEqual(model.items.map(item => item.id), ['activity:like', 'activity:reply']);
  assert.equal(model.unreadCount, 1);
  assert.equal(model.items[1].read, true);
});

test('inbox dates use the reader’s calendar and keep undated alerts last', () => {
  const { items } = buildNotificationCenterModel({ activityNotifications: [
    { id: 'unknown', type: 'reply', createdAt: 'invalid' },
    { id: 'evening', type: 'reply', createdAt: '2026-12-07T02:00:00Z' },
    { id: 'morning', type: 'reply', createdAtMillis: Date.parse('2026-12-06T18:00:00Z') },
    { id: 'next-day', createdAt: '2026-12-07T12:00:00Z', read: true },
  ] });
  const groups = groupNotificationsByDate(items, 'en-US', 'America/New_York');
  assert.deepEqual(groups.map(({ date, items }) => [date, items.map(item => item.id)]), [
    ['Dec 7, 2026', ['activity:next-day']],
    ['Dec 6, 2026', ['activity:evening', 'activity:morning']],
    [null, ['activity:unknown']],
  ]);
});

test('mentions open a safe reply target in a post', () => {
  const raw = { id: 'notice', type: 'MENTION', questionId: 'post-123', replyId: 'reply_1', accountInbox: true };
  const alert = normalizeActivityNotification(raw);
  assert.equal(alert.route, 'post/post-123/reply_1');
  assert.equal(alert.type, 'mention');
  assert.equal(alert.accountInbox, true);
  assert.equal(normalizeActivityNotification({ ...raw, replyId: '../../profile' }).route, 'post/post-123');
});
test('retired opportunity alerts leave the social inbox', () => {
  const model = buildNotificationCenterModel({
    activityNotifications: [
      { id: 'deadline', opportunityId: 'listing' },
      { id: 'reply', type: 'comment', postId: 'post-123', opportunityId: 'listing' }
    ]
  });
  assert.deepEqual(model.items.map(item => item.route), ['post/post-123']);
  assert.equal(model.unreadCount, 1);
});

test('weekly roundups open only from a matching private inbox notification', () => {
  const id = 'weekly_roundup_2026-12-07';
  const notification = { id, type:'WEEKLY_ROUNDUP', title:'Weekly topic roundup' };
  const privateItem = buildNotificationCenterModel({ activityNotifications:[{ ...notification, accountInbox:true }] }).items[0];
  assert.equal(privateItem.route, `roundup/${id}`);
  assert.equal(privateItem.type, 'weekly_roundup');
  const publicItem = buildNotificationCenterModel({ activityNotifications:[notification] }).items[0];
  assert.equal(publicItem.route, '');
});
