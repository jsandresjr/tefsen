import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../../app/js/app.js', import.meta.url), 'utf8');
const data = await readFile(new URL('../../app/js/services/data-service.js', import.meta.url), 'utf8');

test('public search no longer calls a first-100 corpus global', () => {
  const start=data.indexOf('export async function searchAll');
  const end=data.indexOf('export async function updateUserProfile',start);
  assert.ok(start>=0 && end>start);
  const block=data.slice(start,end);
  assert.match(data,/SEARCH_USER_SCAN_LIMIT = 250/);
  assert.match(data,/SEARCH_POST_SCAN_LIMIT = 300/);
  assert.match(block,/limit\(SEARCH_USER_SCAN_LIMIT \+ 1\)/);
  assert.match(block,/limit\(SEARCH_POST_SCAN_LIMIT \+ 1\)/);
  assert.doesNotMatch(block,/limit\(100\)/);
  assert.doesNotMatch(block,/\.slice\(0, 20\)/);
  assert.doesNotMatch(block,/\.slice\(0, 30\)/);
});

test('search combines feed content and bounded search results', () => {
  assert.match(app, /mergeSearchPublicPosts\(state\.posts,\s*loaded\.posts\)/);
  assert.match(app, /data-search-mode="people"/);
  assert.match(app, /data-search-mode="posts"/);
  assert.match(app, /limited set of public results/i);
});
