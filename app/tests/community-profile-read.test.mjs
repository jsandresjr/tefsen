import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('member lookup and search use the community directory without reading private accounts', async () => {
  const data = await readFile(new URL('../js/services/data-service.js', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../js/config/schema.js', import.meta.url), 'utf8');
  const lookup = data.slice(data.indexOf('export async function getUserById'), data.indexOf('export async function getProfile'));
  const search = data.slice(data.indexOf('export async function searchAll'), data.indexOf('export async function updateUserProfile'));
  assert.match(schema, /publicProfiles: 'community_profiles'/);
  assert.match(lookup, /read\(publicProfileDocument\(userId\)\)/);
  assert.match(lookup, /auth\.currentUser !== reader/);
  assert.match(search, /collection\(db, C\.publicProfiles\)/);
  assert.doesNotMatch(lookup + search, /C\.users|readAndroidProfile|firestore\.googleapis\.com/);
});
