const CACHE = 'tefsen-web-shell-v116';

const SHELL = [
  './', './index.html', './manifest.webmanifest', './offline.html', './css/offline.css?v=111', './js/offline-reading.mjs',
  './js/services/community-enhancements.mjs', './js/shared-folders.mjs',
  './css/app.css', './css/premium.css', './css/premium-v2.css', './css/social-cleanup.css', './css/admin.css', './css/v2.css', './css/v3-polish.css', './css/v4-profile.css', './css/v25-settings.css?v=111', './css/v27-moderation.css', './css/v28-recognition.css', './css/light-theme.css?v=111', './css/stage1-safe.css', './css/text-first.css?v=106',
  './js/startup.js?v=115', './js/app.js?v=116', './js/member-tools.mjs?v=112', './js/member-network.js?v=113', './js/play-space.mjs?v=113', './js/play-board.mjs?v=113', './js/solo-worker.js?v=113', './js/my-writing.mjs?v=111', './js/services/membership.mjs', './js/interface-language.mjs?v=92',
  './locales/es.json', './locales/fr.json', './locales/pt.json', './locales/de.json', './locales/si.json', './locales/ta.json', './js/social-controls.js?v=109', './js/services/text-first-workflow.mjs?v=109', './js/services/text-first-workflow.mjs?v=116', './js/services/profile-photo-callable.js', './js/services/profile-photo-policy.mjs', './js/services/avatar-cropper.js', './js/services/avatar-crop-math.mjs', './js/stage1-safe.js?v=110', './js/config/schema.js?v=82', './js/firebase-client.js', './js/store.js', './js/utils.js',
  './js/services/auth-service.js?v=82', './js/services/account-bootstrap-service.js', './js/services/privacy-request-service.js', './js/services/data-service.js?v=112', './js/services/following-feed.mjs', './js/services/demo-data.js',
  './js/services/public-profile-service.js', './js/services/success-story-service.js', './js/services/journey-story-service.js', './js/services/notification-service.js?v=113', './js/services/notification-state-service.js', './js/services/settings-service.js?v=110', './js/services/app-check-readiness-service.js', './js/services/moderation-model.js', './js/services/moderation-service.js?v=82',
  './css/community-appearance.css?v=113', './js/public-feed-view.js?v=110', './js/signal-design.js?v=110',
  './js/services/public-feed-service.js?v=90', './js/services/public-feed-model.mjs?v=88', './js/services/community-write-service.js?v=109', './js/services/community-options.mjs?v=87',
  './assets/tefsen-launcher.png?v=108'
];

function isFirebaseRuntimeConfig(url) {
  return url.pathname.endsWith('/js/config/firebase-config.js');
}

function isNavigationRequest(request) {
  return request.mode === 'navigate' || request.destination === 'document';
}

async function networkOnlyConfig(request) {
  return fetch(request, { cache:'no-store' });
}

async function navigationResponse(request) {
  try {
    // The only navigation fallback is offline.html. Stream HTML immediately.
    return await fetch(request, { cache:'no-cache' });
  } catch {
    return (await caches.match('./offline.html')) || Response.error();
  }
}

async function staticAssetResponse(request) {
  try {
    const response = await fetch(request, { cache:'no-cache' });
    // The network response always wins, even if Cache Storage is full or unavailable.
    const write = response.ok && response.type === 'basic'
      ? saveAsset(request, response.clone()).catch(() => {}) : null;
    return { response, write };
  } catch {
    return { response: (await caches.match(request)) || Response.error() };
  }

  async function saveAsset(request, response) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response);
  }
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL.map(path => new Request(path, { cache:'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('tefsen-web-shell-') && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  if (isFirebaseRuntimeConfig(url)) {
    event.respondWith(networkOnlyConfig(request));
    return;
  }

  if (isNavigationRequest(request)) {
    event.respondWith(navigationResponse(request));
    return;
  }

  const asset = staticAssetResponse(request);
  event.respondWith(asset.then(result => result.response));
  event.waitUntil(asset.then(result => result.write));
});
