import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const data = await readFile(new URL('../../app/js/services/data-service.js', import.meta.url), 'utf8');
const schema = await readFile(new URL('../../app/js/config/schema.js', import.meta.url), 'utf8');
const record = await readFile(new URL('../../app/js/services/public-profile-record-service.js', import.meta.url), 'utf8');
const fixture = await readFile(new URL('../firestore.web-v1.test.rules', import.meta.url), 'utf8');
const sw = await readFile(new URL('../../app/sw.js', import.meta.url), 'utf8');

function block(startNeedle,endNeedle){
  const start=data.indexOf(startNeedle);
  const end=data.indexOf(endNeedle,start);
  assert.ok(start>=0 && end>start, `Missing block: ${startNeedle}`);
  return data.slice(start,end);
}

test('signed-in profile lookup uses only the server-owned community directory', () => {
  const source=block('export async function getUserById','export async function getProfile');
  assert.match(source,/if \(!reader\) return null/);
  assert.match(source,/publicProfileDocument\(userId\)/);
  assert.doesNotMatch(source,/C\.users|readAndroidProfile\(/);
});

test('people search reads the community profile collection', () => {
  const source=block('export async function searchAll','export async function updateUserProfile');
  assert.match(source,/collection\(db, C\.publicProfiles\)/);
  assert.doesNotMatch(source,/collection\(db, C\.users\)/);
});

test('signed-in owner profile remains the only users document read path for account profile', () => {
  const source=block('export async function getProfile','export function subscribePosts');
  assert.match(source,/doc\(db, C\.users, user\.uid\)/);
  assert.doesNotMatch(source,/syncOwnPublicProfile/);
});

test('profile details save independently from the trusted photo upload', () => {
  const source=block('export async function updateUserProfile','export async function removeProfilePhoto');
  assert.match(source,/updateDoc\(userRef, \{ \.\.\.details, updatedAt: serverTimestamp\(\) \}\)/);
  assert.doesNotMatch(source,/details\.(profileImageUrl|photoURL|profilePhotoRemoved)\s*=/);
  assert.match(source,/await updateProfilePhoto\('upload', imageBase64\)/);
  assert.doesNotMatch(source,/syncOwnPublicProfile\(/);
});

test('email is no longer used to infer public username', () => {
  const start=data.indexOf('export function normalizeUser');
  const end=data.indexOf('function cleanPublicText',start);
  const source=data.slice(start,end);
  assert.doesNotMatch(source,/split\('@'\)/);
  assert.match(source,/username: raw\.username \|\| raw\.handle \|\| ''/);
});

test('public profile record model cannot carry account-only fields', () => {
  assert.match(record,/publicProfileContainsPrivateFields/);
  assert.doesNotMatch(record,/subscriptionActive:/);
  assert.doesNotMatch(record,/email:/);
});

test('schema maps a dedicated public profile collection', () => {
  assert.match(schema,/publicProfiles: 'community_profiles'/);
});

test('web rules restrict account reads and deny unmatched collections', () => {
  assert.match(fixture,/match \/users\/\{uid\} \{[\s\S]*?allow read: if isOwner\(uid\) \|\| isAdmin\(\);/);
  assert.match(fixture,/match \/\{document=\*\*\} \{\s+allow read, write: if false;/);
});

// The production rules are in the Android checkout, outside the standalone Pages repository.
const rules = await readFile(new URL('../../../firestore.rules', import.meta.url), 'utf8').catch(error => {
  if (error.code === 'ENOENT') return null;
  throw error;
});
if (rules !== null) test('live rules source makes account records private and rejects client community profile writes', () => {
  assert.match(rules,/match \/users\/\{userId\} \{[\s\S]+?allow get: if isAdmin\(\) \|\| ownsUserDoc\(userId\)/);
  assert.match(rules,/match \/community_profiles\/\{userId\} \{\s+allow get: if signedIn\(\);\s+allow list: if signedIn\(\) && request\.query\.limit <= 300;\s+allow write: if false;/);
});

test('PWA caches the new member directory and drops the previous profile reader', () => {
  assert.match(sw,/data-service\.js\?v=\d+/);
  assert.doesNotMatch(sw,/legacy-profile-read\.mjs/);
});
