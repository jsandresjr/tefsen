import {postLimits} from './text-first-workflow.mjs?v=109';

// The private users document uses a verified boolean and epoch milliseconds,
// exactly as read by Android. A cached UI label or public badge is not proof.
export function membership(profile, now = Date.now()) {
  const expiresAt = profile?.subscriptionExpiryTime;
  const active = profile?.hasPremiumHSVerification === true &&
    Number.isSafeInteger(expiresAt) && expiresAt > now;
  const pro = active && profile.subscriptionTier === 'pro';
  return { active, plan: active ? (pro ? 'Tefsen Pro' : 'Tefsen Plus') : 'Free',
    expiresAt: Number.isSafeInteger(expiresAt) ? expiresAt : null,
    status:active ? 'active' : 'inactive' };
}

export function postingPolicy(profile, {admin = false, now = Date.now()} = {}) {
  admin = admin === true;
  const plan = membership(profile, now);
  const subscribed = plan.active;
  const limits = postLimits({subscribed,admin});
  return {subscribed, admin, name:admin ? 'Admin' : plan.plan, maxChars:limits.maxChars,
    dailyTextPosts:limits.dailyPosts, dailyImagePosts:0, maxImagesPerPost:0, maxTotalImageBytes:0};
}

export function demoAllowance(times,limit,now=Date.now()) {
  const recent = times.filter(t => Number.isFinite(t) && t > now-86400000).sort((a,b)=>a-b);
  const used=recent.length;
  return {used,limit,remaining:Math.max(0,limit-used),
    refreshAfterMs:used ? recent[0]+86400000-now : null,
    nextSlotMs:used>=limit ? recent[used-limit]+86400000-now : null};
}
