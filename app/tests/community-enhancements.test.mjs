import test from 'node:test';
import assert from 'node:assert/strict';
import {groupFollowedConversations, offlinePosts, pinnedSearches, quoteExcerpt,
  quotedDraft, removeOfflinePost, saveOfflinePost, searchPinKey} from '../js/services/community-enhancements.mjs';

test('search pins preserve post filters and discarded fields never affect a People pin', () => {
  const filters = {author:'Maya', days:7, polls:true};
  const [post, people] = pinnedSearches([
    {query:'  street photography  ', mode:'posts', filters},
    {query:'Maya', mode:'people', filters},
    {query:'ignored', mode:'invalid'}
  ]);
  assert.deepEqual(post, {query:'street photography', mode:'posts', filters});
  assert.deepEqual(people.filters, {author:'', days:0, polls:false});
  assert.equal(searchPinKey(post), searchPinKey({...post, query:'STREET  PHOTOGRAPHY'}));
});

test('conversation groups count only unread replies and open the oldest unread reply', () => {
  const posts = [{postId:'one'}, {postId:'two'}];
  const activity = [
    {type:'reply', route:'post/one/later', sortTime:40},
    {type:'mention', route:'post/one/first', sortTime:20},
    {type:'reply', route:'post/one/read', sortTime:10, read:true},
    {type:'like', route:'post/two', sortTime:60},
    {type:'reply', route:'post/not-followed/first', sortTime:10}
  ];
  const [first, second] = groupFollowedConversations(posts, activity);
  assert.equal(first.postId, 'one');
  assert.equal(first.count, 2);
  assert.equal(first.oldest.replyId, 'first');
  assert.equal(second.count, 0);
});

test('offline downloads include only readable public text, are scoped to each account, and expire', () => {
  const values = new Map();
  const storage = {getItem:key => values.get(key), setItem:(key, value) => values.set(key, value)};
  const post = {id:'one', visibility:'public', status:'published', guestPublic:true, content:'Coffee', _bookmarkNote:'private'};
  assert.equal(saveOfflinePost(storage, 'reader', {...post, visibility:'followers'}), false);
  assert.equal(saveOfflinePost(storage, 'reader', {...post, spoiler:'spoiler'}), false);
  const now = Date.now();
  assert.equal(saveOfflinePost(storage, 'reader', post, now), true);
  assert.equal(offlinePosts(storage, 'other', now).length, 0);
  assert.equal(offlinePosts(storage, 'reader', now)[0].body, 'Coffee');
  assert.equal(offlinePosts(storage, 'reader', now)[0]._bookmarkNote, undefined);
  assert.equal(offlinePosts(storage, 'reader', now + 7 * 86_400_000).length, 0);
  removeOfflinePost(storage, 'reader', post.id);
  assert.deepEqual(offlinePosts(storage, 'reader'), []);
});

test('quotation uses only the selected text and keeps what was already in the draft', () => {
  const source = 'One sentence.  Another.';
  assert.equal(quotedDraft(quoteExcerpt(source, 0, 13), 'My reply'), '“One sentence.”\n\nMy reply');
});
