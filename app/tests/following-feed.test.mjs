import test from 'node:test';
import assert from 'node:assert/strict';
import { watchFollowingPosts } from '../js/services/following-feed.mjs';

function setup() {
  const views = [];
  const watches = [];
  const errors = [];
  let authors, failAuthors, stopped = false;
  const stop = watchFollowingPosts((next, fail) => {
    authors = next;
    failAuthors = fail;
    return () => { stopped = true; };
  }, (author, next, fail) => {
    const watch = { author, next, fail, stopped: false };
    watches.push(watch);
    return () => { watch.stopped = true; };
  }, view => views.push(view), error => errors.push(error));
  return {
    watches, errors, stop, stopped: () => stopped, failAuthors,
    follow: (...uids) => authors(new Set(uids)),
    latest: () => views.at(-1)
  };
}

test('removing approval drops posts immediately and ignores stale callbacks after re-follow', () => {
  const feed = setup();
  feed.follow('author');
  assert.equal(feed.latest().loading, true);
  const first = feed.watches[0];
  first.next([{ id: 'private-post' }]);
  assert.deepEqual(feed.latest().posts, [{ id: 'private-post' }]);

  feed.follow();
  assert.equal(first.stopped, true);
  assert.deepEqual(feed.latest().posts, []);
  feed.follow('author');
  first.next([{ id: 'stale-post' }]);
  assert.deepEqual(feed.latest().posts, []);
  feed.watches[1].next([{ id: 'confirmed-post' }]);
  assert.deepEqual(feed.latest().posts, [{ id: 'confirmed-post' }]);

  feed.stop();
  assert.equal(feed.stopped(), true);
  assert.equal(feed.watches[1].stopped, true);
  feed.watches[1].next([{ id: 'after-sign-out' }]);
  assert.deepEqual(feed.latest().posts, [{ id: 'confirmed-post' }]);
});

test('a denied author drops out while other approved posts remain', () => {
  const feed = setup();
  feed.follow('first', 'second');
  feed.watches[0].next([{ id: 'first-post' }]);
  feed.watches[1].next([{ id: 'second-post' }]);
  feed.watches[0].fail(new Error('permission-denied'));
  assert.deepEqual(feed.latest().posts, [{ id: 'second-post' }]);
  assert.equal(feed.latest().partial, true);
  assert.equal(feed.latest().loading, false);
  const error = new Error('following list unavailable');
  feed.failAuthors(error);
  assert.deepEqual(feed.errors, [error]);
  assert.ok(feed.watches.every(watch => watch.stopped));
  feed.follow('first');
  assert.equal(feed.watches.length, 2);
  feed.stop();
});
