import test from 'node:test';
import assert from 'node:assert/strict';
import {hasPro, discover, creatorReport, templates, appendTemplate, localDay, recentUnique} from '../js/member-tools.mjs';

const row = (id, authorId, extra = {}) => ({id:String(id),authorId,createdAtMillis:id,topic:'music', ...extra});
const run = posts => discover(posts,new Set(['self','blocked']),new Set(['tech','food']));
test('first replies match Android author priority and topic ranking', () => {
  const {first} = run([row(9,'busy'),row(1,'busy',{topic:'tech'}),row(2,'new'),row(3,'friend',{topic:'food'})]);
  assert.deepEqual(first.map(p=>p.id), ['3','2','1']);
});
test('only visible public posts from other members can be suggested', () => {
  const rows = [row(1,'self'),row(2,'blocked',{firebaseUid:'alias'}),row(3,'x',{hidden:true}),
    row(4,'y',{visibility:'followers'}),row(5,'z',{status:'scheduled'}),row(6,'alias',{firebaseUid:'self'})];
  assert.deepEqual(run(rows),{first:[],writers:[]});
});
test('closed, restricted, solved and answered posts never invite a first reply', () => {
  for (const extra of [{replyAudience:'closed'},{replyAudience:'following'},{solvedStatus:true},
      {acceptedAnswerId:'a'},{answerCount:1},{commentCount:1}]) assert.equal(run([row(1,'p',extra)]).first.length,0);
});
test('writer matches count distinct shared topics, tying on latest matching post', () => {
  const {writers} = run([row(3,'a',{topic:'tech'}),row(5,'a',{topic:'tech'}),row(2,'b',{topic:'tech'}),
    row(1,'b',{topic:'food'}),row(4,'c',{topic:'food'}),row(7,'c'),row(8,'d')]);
  assert.deepEqual(writers.map(w=>w.uid),['b','a','c','d']);
});
test('newest window includes late IDs and excludes hidden duplicate updates', () => {
  const rows = Array.from({length:50},(_,i) => row(i,'a'));
  assert.deepEqual(recentUnique([...rows,row(100,'z'),row(49,'b',{hidden:true})]).slice(0,2).map(p=>p.id),['100','48']);
});
test('analytics uses adjacent periods without duplicate posts, future dates or negative likes', () => {
  const span = 7*86400000, now = span*4;
  const top = row(now,'me',{answerCount:1,likeCount:3});
  const report = creatorReport([top,top,row(now-span,'me',{likeCount:-3}),row(now-span-1,'me'),
    row(now-span*2,'me'),row(now-span*2-1,'me'),row(now+1,'me'),row(now-1,'me',{hidden:true})],7,now);
  assert.deepEqual(report.current,{posts:2,likes:3,replies:1,answered:1});
  assert.equal(report.previous.posts,2);
  assert.equal(report.percent,50);
  assert.equal(report.top,top);
});
test('active Plus and expired Pro cannot open creator tools', () => {
  const paid = {hasPremiumHSVerification:true,subscriptionTier:'pro',subscriptionExpiryTime:101};
  assert.ok(hasPro(paid,100));
  assert.equal(hasPro(paid,101),false);
  assert.equal(hasPro({...paid,subscriptionTier:'plus'},100),false);
});
test('templates preserve unfinished text, refuse overflow and cap distinct entries', () => {
  assert.deepEqual(templates([null,' ', ' One ','One', 'Two']),['One','Two']);
  assert.equal(templates(Array.from({length:31},(_,i)=>String(i))).length,30);
  assert.equal(appendTemplate('ab','cd',4),null);
  assert.equal(appendTemplate('ab','cd',5),'ab\ncd');
  assert.equal(appendTemplate('ab\n','cd',5),'ab\ncd');
});
test('scheduled days use local midnight instead of UTC', () => {
  const t = new Date(2026,11,1).getTime();
  assert.equal(localDay(t),'2026-12-01');
  assert.equal(localDay(t-1),'2026-11-30');
});
