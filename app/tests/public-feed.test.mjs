import assert from 'node:assert/strict';
import test from 'node:test';
import { decodePublicFeedPage, mergePublicFeedPage } from '../js/services/public-feed-model.mjs';
import { applyRuntimeSettings, isDevicePalette, normalizeUserSettings } from '../js/services/settings-service.js';

const post = (id, createdAtMillis) => ({
  id, createdAtMillis, body: 'A public thought', authorName: 'Tefsen member',
  authorUsername: 'member', title: '', email: 'private@example.test'
});

test('the guest view projects only public fields and requires a matching thread', () => {
  const decoded = decodePublicFeedPage({ post: post('p1', 3), entries: [post('r1', 2)], next: null }, 'p1');
  assert.equal(decoded.post.id, 'p1');
  assert.equal(decoded.entries[0].body, 'A public thought');
  assert.equal('email' in decoded.post, false);
  assert.throws(() => decodePublicFeedPage({ post: post('different', 3), entries: [] }, 'p1'), /Invalid public thread/);
  assert.throws(() => decodePublicFeedPage({ entries: [], next: { id: '__bad__', createdAtMillis: 1 } }), /Invalid public feed page/);
});

test('pagination keeps order, deduplicates entries and accepts an empty page with a cursor', () => {
  const first = decodePublicFeedPage({ entries: [post('p2', 2), post('p1', 1)], next: { id: 'p1', createdAtMillis: 1 } });
  const second = decodePublicFeedPage({ entries: [post('p1', 1), post('p0', 0)], next: null });
  assert.deepEqual(mergePublicFeedPage(first, second).entries.map(entry => entry.id), ['p2', 'p1', 'p0']);
  assert.deepEqual(decodePublicFeedPage({ entries: [], next: first.next }).next, first.next);
  assert.equal(mergePublicFeedPage(first, second).next, null);
});

test('the linked reply is projected separately and must match the requested reply', () => {
  const data = { post: post('post-a', 5), entries: [post('recent-reply', 4)], targetReply: post('old-reply', 2), next: null };
  const page = decodePublicFeedPage(data, 'post-a', 'old-reply');
  assert.equal(page.targetReply.id, 'old-reply');
  assert.equal('email' in page.targetReply, false);
  assert.deepEqual(page.entries.map(entry => entry.id), ['recent-reply']);
  assert.equal(decodePublicFeedPage(data, 'post-a').targetReply, null);
  assert.throws(() => decodePublicFeedPage(data, 'post-a', 'other-reply'), /Invalid linked reply/);
});

test('Android presets preserve the light or dark contract used by existing Web components', () => {
  const root = { dataset: {}, style: {}, classList: { toggle() {} } };
  assert.equal(normalizeUserSettings({ theme: 'unknown' }).theme, 'system');
  for (const theme of ['midnight', 'ember', 'lagoon', 'graphite']) {
    assert.equal(isDevicePalette(theme), true);
    applyRuntimeSettings({ theme }, root);
    assert.equal(root.dataset.palette, theme);
    assert.equal(root.dataset.appearance, 'dark');
  }
  applyRuntimeSettings({ theme: 'light' }, root);
  assert.equal(root.dataset.palette, 'light');
  assert.equal(root.style.colorScheme, 'light');
});
