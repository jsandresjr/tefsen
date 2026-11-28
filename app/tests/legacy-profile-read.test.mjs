import test from 'node:test';
import assert from 'node:assert/strict';
import { readAndroidProfile } from '../js/services/legacy-profile-read.mjs';

test('signed-in Android profile lookup requests display fields and discards account-only fields', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'https://firestore.googleapis.com');
    assert.equal(url.pathname, '/v1/projects/test/databases/(default)/documents/users/test-user');
    const fields = url.searchParams.getAll('mask.fieldPaths');
    assert.ok(fields.includes('profileImageUrl'));
    assert.ok(fields.includes('profilePhotoRemoved'));
    assert.ok(!fields.includes('email'));
    assert.ok(!fields.includes('subscriptionActive'));
    assert.equal(options.headers.Authorization, 'Bearer test-id');
    assert.equal(options.headers['X-Firebase-AppCheck'], 'test-app-check');
    assert.equal(options.cache, 'no-store');
    return Response.json({ fields: {
      fullName: { stringValue: 'Test Student' },
      profileImageUrl: { stringValue: 'https://example.test/avatar.jpg' },
      profilePhotoRemoved: { booleanValue: false },
      email: { stringValue: 'account@example.test' }
    } });
  });

  assert.deepEqual(await readAndroidProfile('test', 'test-user', 'test-id', 'test-app-check'), {
    fullName: 'Test Student', profileImageUrl: 'https://example.test/avatar.jpg', profilePhotoRemoved: false
  });
});
