import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectPublicUser} from '../js/services/public-profile-service.js';
import {FIELD_ALIASES} from '../js/config/schema.js';
import {buildSettingsModel} from '../js/services/settings-service.js';

test('Eclipse and manual review can appear separately or together', () => {
  for (const verified of [false,true]) for (const paid of [false,true]) {
    const publicProfile = projectPublicUser({verified, eclipseBadge:paid, subscriptionExpiryTime:42, subscriptionTier:'pro'});
    assert.equal(publicProfile.verified, verified);
    assert.equal(publicProfile.eclipseBadge, paid);
    assert.equal(publicProfile.subscriptionExpiryTime, undefined);
    assert.equal(publicProfile.subscriptionTier, undefined);
  }
  assert.ok(!FIELD_ALIASES.userVerified.some(key => /premium/i.test(key)));
});

test('settings show the correct membership tier independently of verification', () => {
  for (const plan of ['Tefsen Plus','Tefsen Pro']) {
    const profile = {hasPremiumHSVerification:true, subscriptionTier:plan==='Tefsen Pro'?'pro':'plus',subscriptionExpiryTime:Date.now()+60000};
    assert.equal(buildSettingsModel({profile}).plan.label, plan);
    assert.equal(buildSettingsModel({profile:{...profile,verified:true,hasPremiumHSVerification:false}}).plan.label, 'Free');
  }
});

test('Tamil and Sinhala cover the default catalog and keep format arguments intact', async () => {
  const read = async lang => JSON.parse(await readFile(new URL('../locales/'+lang+'.json', import.meta.url)));
  const base = await read('es');
  const markers = text => (text.match(/\{\d+\}/g) || []).sort();
  for (const lang of ['si','ta']) {
    const translations = await read(lang);
    for (const key of Object.keys(base)) assert.ok(translations[key]?.trim(), key);
    for (const [key,value] of Object.entries(translations)) assert.deepEqual(markers(value),markers(key),key);
  }
});

import {membership, postingPolicy, demoAllowance} from '../js/services/membership.mjs';
test('cached profiles expire at the exact Android boundary and ignore stale labels',()=>{
  const now = 1750000000000;
  const pro={hasPremiumHSVerification:true,subscriptionExpiryTime:now+1,subscriptionTier:'pro',subscriptionActive:true};
  assert.equal(membership(pro,now).plan,'Tefsen Pro');
  assert.equal(membership(pro,now+1).plan,'Free');
  assert.equal(postingPolicy(pro,{now:now+1}).maxChars,300);
  assert.equal(postingPolicy(pro,{now}).dailyTextPosts,40);
  assert.equal(postingPolicy(pro,{now:now+1}).dailyTextPosts,20);
  assert.equal(postingPolicy({},{admin:true}).dailyTextPosts,40);
  assert.equal(postingPolicy({},{admin:true}).subscribed,false);
  for(const expiry of [null,undefined,NaN,Infinity,'2099-01-01',String(now+1),{seconds:now}]) {
    assert.equal(membership({...pro,subscriptionExpiryTime:expiry},now).active,false);
  }
  assert.equal(membership({...pro,hasPremiumHSVerification:false,premium:true},now).active,false);
  assert.equal(membership({...pro,subscriptionTier:undefined,subscriptionPlan:'Tefsen Pro'},now).plan,'Tefsen Plus');
  assert.equal(buildSettingsModel({profile:{subscriptionActive:true}}).plan.label,'Free');
});
test('rolling slots survive midnight, expire exactly and account for downgrades',()=>{
  const now=Date.UTC(2026,11,29,0,1), day=86400000;
  const times=[now-day,now-120000,now,now-day+1];
  assert.deepEqual(demoAllowance(times,2,now),{used:3,limit:2,remaining:0,refreshAfterMs:1,nextSlotMs:day-120000});
  assert.equal(demoAllowance([],20,now).remaining,20);
});
