import test from 'node:test';
import assert from 'node:assert/strict';
import {
  postLimits,validateTextPost,draftStorageKey,saveDraft,loadDraft,clearDraft,draftSubmissionId,finishDraftSubmission,
  normalizeSearch,chooseSearchMode,recentSearchEntries,updatedRecentSearches,boundedRead,rankPeople,filterPosts,communityPostTitle,savedLibraryPosts,UNFILED_SAVED_FOLDER
} from '../js/services/text-first-workflow.mjs';
import {avatarCropRect} from '../js/services/avatar-crop-math.mjs';
import {validatePhotoSource,MAX_PROFILE_SOURCE_BYTES} from '../js/services/profile-photo-policy.mjs';

function fakeStorage(){
  const map=new Map();
  return {setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)??null,removeItem:k=>map.delete(k)};
}
test('recent searches keep six usable terms and remember each search category', () => {
  assert.deepEqual(recentSearchEntries({query:'invalid'}), []);
  const entries = recentSearchEntries([null, {query:'@', mode:'posts'}, {query:'Sofia  Lee', mode:'people'},
    {query:'sofia lee', mode:'posts'}, {query:'invalid mode', mode:'invalid'}]);
  const updated = updatedRecentSearches(entries, '  SOFIA Lee ', 'people');
  assert.deepEqual(updated, [{query:'SOFIA Lee', mode:'people'}, {query:'sofia lee', mode:'posts'}]);
  assert.deepEqual(updatedRecentSearches(updated, '@', 'people'), updated);
  assert.deepEqual(updatedRecentSearches(updated, '@sofia', 'posts')[0], {query:'@sofia', mode:'people'});
  const filled = Array.from({length:8}, (_, index) => ({query:`topic ${index}`, mode:'posts'}));
  assert.deepEqual(updatedRecentSearches(filled, 'new topic', 'posts').map(row => row.query),
    ['new topic', 'topic 0', 'topic 1', 'topic 2', 'topic 3', 'topic 4']);
});
test('free/paid/admin limits and text guards',()=>{
  assert.deepEqual(postLimits({subscribed:false}),{maxChars:300,dailyPosts:20});
  assert.deepEqual(postLimits({subscribed:true}),{maxChars:1000,dailyPosts:40});
  assert.equal(postLimits({admin:true}).dailyPosts,40);
  assert.equal(validateTextPost(' ',postLimits()).valid,false);
  assert.equal(validateTextPost('A'.repeat(300),postLimits()).valid,true);
  assert.equal(validateTextPost('A'.repeat(301),postLimits()).valid,false);
  assert.equal(validateTextPost('A'.repeat(1000),postLimits({subscribed:true})).valid,true);
  assert.equal(validateTextPost('A'.repeat(1001),postLimits({subscribed:true})).valid,false);
});
test('native and older web generated titles do not duplicate the post body',()=>{
  const body = 'Something worth sharing. '.repeat(14).trim();
  assert.equal(communityPostTitle(body.slice(0, 300).trimEnd(), body), '');
  assert.equal(communityPostTitle(body.slice(0, 100).trimEnd(), body), '');
  assert.equal(communityPostTitle('Something worth sharing.', body), 'Something worth sharing.');
});
test('saved search combines folder filters, author handles and post dates', () => {
  const folders = [{ id: 'ideas', name: 'Ideas' }];
  const posts = [
    { id: 'filed', _folderId: 'ideas', authorUsername: 'maya', createdAtMillis: 100 },
    { id: 'loose', content: 'Weekend plans', authorUsername: 'maya', createdAtMillis: 300 },
    { id: 'old-folder', _folderId: 'deleted', title: 'Weekend ideas', createdAt: new Date(200) },
  ];
  assert.deepEqual(savedLibraryPosts(posts, folders, UNFILED_SAVED_FOLDER, '  weekend ', true).map(post => post.id), ['old-folder', 'loose']);
  assert.deepEqual(savedLibraryPosts(posts, folders, 'ideas', '@Maya', false).map(post => post.id), ['filed']);
  assert.deepEqual(savedLibraryPosts(posts, folders, null, '', false).map(post => post.id), ['loose', 'old-folder', 'filed']);
});
test('the saved notes filter combines with folder and text search', () => {
  const folders = [{id:'ideas', name:'Ideas'}];
  const posts = [
    {id:'noted', _folderId:'ideas', _bookmarkNote:'Try on the weekend'},
    {id:'blank', _folderId:'ideas', _bookmarkNote:'  ', content:'Weekend'},
    {id:'elsewhere', _bookmarkNote:'Weekend reading'}
  ];
  assert.deepEqual(savedLibraryPosts(posts, folders, 'ideas', 'weekend', false, true).map(post => post.id), ['noted']);
  assert.deepEqual(savedLibraryPosts(posts, folders, 'ideas', 'weekend', false).map(post => post.id), ['blank', 'noted']);
});
test('drafts remain private to their owning account and clear explicitly',()=>{
  const storage=fakeStorage();
  assert.notEqual(draftStorageKey('user-a'),draftStorageKey('user-b'));
  assert.equal(saveDraft(storage,'user-a','unfinished thought'),true);
  assert.equal(loadDraft(storage,'user-a'),'unfinished thought');
  assert.equal(loadDraft(storage,'user-b'),'');
  clearDraft(storage,'user-a');
  assert.equal(loadDraft(storage,'user-a'),'');
});
test('moderated draft retries reuse an ID and completing an older attempt preserves a new draft', () => {
  const storage = fakeStorage();
  const first = draftSubmissionId(storage, 'user', 'hello');
  assert.equal(draftSubmissionId(storage, 'user', 'hello'), first);
  assert.notEqual(draftSubmissionId(storage, 'another', 'hello'), first);
  assert.notEqual(draftSubmissionId(storage, 'user', 'hello', 'thread-one'), first);
  assert.equal(loadDraft(storage, 'user', 'thread-one'), 'hello');
  saveDraft(storage, 'user', 'changed');
  const second = draftSubmissionId(storage, 'user', 'changed');
  assert.notEqual(second, first);
  finishDraftSubmission(storage, 'user', first);
  assert.equal(loadDraft(storage, 'user'), 'changed');
  finishDraftSubmission(storage, 'user', second);
  assert.equal(loadDraft(storage, 'user'), '');
});
test('changed poll choices and reply targets use different submission attempts', () => {
  const storage = fakeStorage();
  const poll = draftSubmissionId(storage, 'user', 'Choose one', undefined, null, 'poll-one');
  const revised = draftSubmissionId(storage, 'user', 'Choose one', undefined, { id: poll, text: 'Choose one', variant: 'poll-one' }, 'poll-two');
  assert.notEqual(revised, poll);
  assert.equal(draftSubmissionId(storage, 'user', 'Choose one', undefined, null, 'poll-two'), revised);
  const reply = draftSubmissionId(storage, 'user', 'Agreed', 'post', null, 'first-reply');
  assert.notEqual(draftSubmissionId(storage, 'user', 'Agreed', 'post', null, 'other-reply'), reply);
});
test('people mode, @ normalization and exact/prefix ranking',()=>{
  const people=[
    {uid:'b',username:'alicefan',fullName:'Alice Fan'},
    {uid:'c',username:'other',fullName:'Alice'},
    {uid:'a',username:'alice',fullName:'Person'}
  ];
  assert.equal(normalizeSearch(' @ALICE '),'alice');
  assert.equal(chooseSearchMode(' @alice','posts'),'people');
  assert.equal(chooseSearchMode('lesson','posts'),'posts');
  assert.deepEqual(rankPeople(people,'@alice').map(x=>x.uid),['a','c','b']);
  assert.equal(rankPeople([{username:'other',fullName:'Sri Lanka Student'}],'sri lanka').length,1);
});
test('post search excludes unrelated text',()=>{
  assert.deepEqual(filterPosts([{id:'one',content:'A study tip'},{id:'two',content:'A movie'}],'study').map(x=>x.id),['one']);
});
test('photo source supports exactly 5 MiB but refuses oversize and unknown',()=>{
  assert.equal(validatePhotoSource({size:MAX_PROFILE_SOURCE_BYTES,type:'image/jpeg'}),true);
  assert.throws(()=>validatePhotoSource({size:MAX_PROFILE_SOURCE_BYTES+1,type:'image/jpeg'}));
  assert.throws(()=>validatePhotoSource({type:'image/png'}));
  assert.throws(()=>validatePhotoSource({size:0,type:'image/png'}));
  assert.throws(()=>validatePhotoSource({size:500,type:'application/pdf'}));
});

test('avatar crop always covers output and clamps drag/zoom',()=>{
  const cover=avatarCropRect(100,200,200,1);
  assert.equal(cover.width,200);
  assert.equal(cover.height,400);
  assert.equal(cover.x,0);
  assert.equal(cover.y,-100);
  const zoomed=avatarCropRect(100,200,200,2,1000,-1000);
  assert.equal(zoomed.zoom,2);
  assert.equal(zoomed.x,0);
  assert.equal(zoomed.y,200-zoomed.height);
  assert.throws(()=>avatarCropRect(0,300,200));
});

test('search respects blocks on every account identifier and Unicode names', () => {
  const rows = [
    {uid:'one',fullName:'José'}, {id:'two',fullName:'José'},
    {localUserId:'three',fullName:'José'}, {uid:'four',fullName:'José',isActive:false},
    {uid:'five',fullName:'José'}
  ];
  assert.deepEqual(rankPeople(rows,'Jose\u0301',new Set(['one','two','three'])),[rows[4]]);
  assert.deepEqual(rankPeople(rows,'jose',null),[]);
  for (const name of ['සිතුම්','குமார்']) {
    assert.equal(rankPeople([{fullName:name}],name)[0].fullName,name);
    assert.equal(filterPosts([{body:name}],name).length,1);
  }
  assert.equal(filterPosts([{authorUsername:'Nila'}],'@nila').length,1);
});

test('a stalled profile or search read can time out and a fresh attempt can succeed', async () => {
  let complete;
  const slow = new Promise(resolve => { complete=resolve; });
  await assert.rejects(boundedRead(slow,5),/timed out/);
  const fresh = boundedRead(Promise.resolve('new'));
  complete('old');
  assert.equal(await fresh,'new');
  await assert.rejects(boundedRead(Promise.reject(new Error('offline'))),/offline/);
});
