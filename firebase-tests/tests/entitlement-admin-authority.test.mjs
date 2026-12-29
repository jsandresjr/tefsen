import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const app = await readFile(new URL('../../app/js/app.js', import.meta.url), 'utf8');
const data = await readFile(new URL('../../app/js/services/data-service.js', import.meta.url), 'utf8');
const settings = await readFile(new URL('../../app/js/services/settings-service.js', import.meta.url), 'utf8');
const index = await readFile(new URL('../../app/index.html', import.meta.url), 'utf8');
const sw = await readFile(new URL('../../app/sw.js', import.meta.url), 'utf8');

async function exists(relativePath){
  try {
    await access(new URL(relativePath, import.meta.url));
    return true;
  } catch {
    return false;
  }
}

function sourceBlock(content,startNeedle,endNeedle){
  const start=content.indexOf(startNeedle);
  const end=content.indexOf(endNeedle,start);
  assert.ok(start>=0 && end>start,`Missing block: ${startNeedle}`);
  return content.slice(start,end);
}

test('data layer has no email-derived admin authority',()=>{
  assert.doesNotMatch(data,/jsandresjr@gmail\.com/i);
  assert.doesNotMatch(data,/String\(email[^\n]+ADMIN/);
  assert.doesNotMatch(data,/function isAdminRole/);
});

test('posting policy accepts explicit trusted admin capability',async()=>{
  const { postingPolicy } = await import('../../app/js/services/membership.mjs');
  const profile = { role:'admin', admin:true, verified:true };
  assert.equal(postingPolicy(profile).dailyTextPosts,20);
  assert.equal(postingPolicy(profile,{admin:'false'}).dailyTextPosts,20);
  assert.equal(postingPolicy(profile,{admin:true}).dailyTextPosts,40);
  assert.equal(postingPolicy(profile,{admin:true}).subscribed,false);
  assert.match(data, /postingPolicy as getWebPostingPolicy/);
  assert.doesNotMatch(data, /profile\?\.role\s*===\s*['"]admin/);
});

test('profile updates do not write identity authority fields',()=>{
  const block=sourceBlock(data,'export async function updateUserProfile','export async function removeProfilePhoto');
  const payload=sourceBlock(block, 'const details = {};', 'let photo =');
  assert.match(payload,/updateDoc\(userRef, \{ \.\.\.details, updatedAt: serverTimestamp\(\) \}\)/);
  assert.doesNotMatch(payload,/\.\.\.data|Object\.assign\(details,\s*data|details\[|subscription|hasPremium/i);
  assert.doesNotMatch(payload,/uid:/);
  assert.doesNotMatch(payload,/email/);
  assert.doesNotMatch(payload,/role/);
  assert.doesNotMatch(payload,/verified/);
  assert.match(payload,/fullName/);
  assert.match(payload,/username/);
});

test('app admin presentation uses custom-claim capability rather than profile role',()=>{
  assert.doesNotMatch(app,/String\(state\.profile\?\.role[^\n]+admin/i);
  assert.doesNotMatch(app,/String\(p\.role[^\n]+admin/i);
  assert.match(app,/adminCapability = isAdmin === true/);
  assert.match(app,/adminAuthorized:adminCapability/);
});

test('composer uses trusted capability for displayed limits and a callable for live publishing',()=>{
  assert.match(app,/getWebPostingPolicy\(state\.profile\s*\|\|\s*\{\},\s*\{admin:adminCapability\}\)/);
  assert.match(app,/publishCommunityPost\(user\.uid, postId, validation\.content, poll, options\)/);
});

test('settings admin state is explicitly authorization-driven',()=>{
  assert.match(settings,/adminAuthorized = false/);
  assert.match(settings,/const admin = adminAuthorized === true/);
  assert.doesNotMatch(settings,/profile\.role[^\n]+admin/i);
});

test('Web subscription page does not hard-code price or promotional trial eligibility',()=>{
  assert.doesNotMatch(app,/\$2\.99/);
  assert.doesNotMatch(app,/3-day free trial/i);
  assert.doesNotMatch(app,/\$\d+\.\d\d/);
  assert.match(app,/Google Play shows current prices and subscription terms/);
  assert.match(app,/Restore purchases in the Android app/);
});

test('legacy trial DOM patch stays deleted and unloaded',async()=>{
  assert.equal(await exists('../../app/js/trial-ui.js'),false);
  assert.doesNotMatch(index,/trial-ui\.js/);
  assert.doesNotMatch(sw,/trial-ui\.js/);
});

test('PWA shell remains versioned after later completion steps',()=>{
  assert.match(sw,/tefsen-web-shell-v\d+/);
});
