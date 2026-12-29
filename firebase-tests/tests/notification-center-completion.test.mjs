import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../../app/js/app.js', import.meta.url), 'utf8');
const data = await readFile(new URL('../../app/js/services/data-service.js', import.meta.url), 'utf8');
const rules = await readFile(new URL('../firestore.web-v1.test.rules', import.meta.url), 'utf8');
const sw = await readFile(new URL('../../app/sw.js', import.meta.url), 'utf8');

test('startup and refresh merge account-synced notification read IDs', () => {
  assert.match(app, /const userId=user\.uid;[\s\S]*getSyncedNotificationReadIds\(state\.mode,userId\)/);
  const refresh=app.slice(app.indexOf('async function refreshNotificationCenterData'),app.indexOf('function notificationIconName'));
  assert.match(refresh,/getSyncedNotificationReadIds\(state\.mode,actor\.uid\)/);
  assert.match(refresh,/if \(state\.user !== actor\) return buildNotificationCenterModel\(\);/);
  assert.ok((app.match(/buildNotificationCenterModel\(\{\s*activityNotifications,\s*readIds\s*\}\)/g)||[]).length >= 2);
});

test('canonical and legacy notification queries are both loaded and merged', () => {
  assert.match(data, /notificationQueryByField\(userId, 'userId'\)/);
  assert.match(data, /notificationQueryByField\(userId, 'recipientId'\)/);
  assert.match(data, /mergeActivityNotificationRecords\(canonical, legacy\)/);
  assert.doesNotMatch(data, /if \(canonical\.length\) return canonical/);
});

test('activity acknowledgement no longer performs a read-before-write', () => {
  const start = data.indexOf('async function markActivityNotificationRead');
  const end = data.indexOf('export async function markNotificationsRead', start);
  assert.ok(start >= 0 && end > start);
  const block = data.slice(start, end);
  assert.match(block, /updateDoc\(/);
  assert.doesNotMatch(block, /getDoc\(/);
  assert.doesNotMatch(block, /setDoc\(/);
});

test('mark all uses the bulk acknowledgement path', () => {
  assert.match(app, /markNotificationsRead\(state\.mode, actor\.uid, unread\)/);
  assert.match(app, /data-notifications-mark-all/);
});

test('Notifications can deep-link to alert preferences', () => {
  assert.match(app, /data-route="settings\/notifications"/);
  assert.match(app, /allowedSettingsTabs/);
});

test('notification Firestore rules enforce recipient-only reads and safe acknowledgement', () => {
  assert.match(rules, /match \/notifications\/\{notificationId\}/);
  assert.match(rules, /notificationOwner/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly/);
  assert.match(rules, /match \/users\/\{uid\}\/notificationState\/\{stateId\}/);
});

test('notification-state service stays cached after later cache-version bumps', () => {
  assert.match(sw, /notification-state-service\.js/);
});
