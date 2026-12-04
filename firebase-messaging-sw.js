/* Mi Paraiso app worker (one worker for the whole site, scope ./):
   1) App (Nov 20, 2026): always the latest version (pages are fetched fresh from the internet every time;
      the saved copies are used only when there is no connection) and the "No connection" screen.
   2) Push notifications (neighbor chat). The Firebase settings come in the registration address (?c=...),
      sent by the dashboard, so nothing is hard-coded here. Without ?c= no push is set up. */
var MP_CACHE = 'mp-app-v3'; // Dec 4, 2026: v3 clears saved pages that got stuck on an old version (see mpPage_)
var MP_VER = new URL('app-version', self.location.href).href; // saved copy's version (cache entry)
function mpVerNow() {
  var t = new Promise(function (ok) { setTimeout(function () { ok(''); }, 800); });
  var v = fetch(new URL('version.txt', self.location.href).href, { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.text() : ''; }).then(function (x) { return String(x || '').trim(); }).catch(function () { return ''; });
  return Promise.race([v, t]);
}
// Dec 4, 2026: download the page for one exact version. The ?v= makes GitHub's servers hand out the NEW page; without it, a phone
// opening within ~10 minutes of a deploy could get the old page, save it under the new version number, and stay stuck on it.
function mpPage_(c, key, v) {
  return fetch(key + (v ? '?v=' + encodeURIComponent(v) : ''), { cache: 'reload' }).then(function (res) {
    if (res && res.ok) { c.put(key, res.clone()); if (v) c.put(MP_VER, new Response(v)); }
    return res;
  });
}
var MP_KEEP = ['offline.html', 'icon-192.png', 'manifest.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(MP_CACHE).then(function (c) {
      // Dec 1, 2026: save the dashboard page during the FIRST visit, so the second open is already instant
      var page = mpVerNow().then(function (v) { return mpPage_(c, new URL('app.html', self.location.href).href, v); }).catch(function () {});
      return Promise.all([page, c.addAll(MP_KEEP.map(function (u) { return new Request(u, { cache: 'reload' }); }))]); })
    .catch(function () {}).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== MP_CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return; // the dashboard itself (Google) is always live
  // Dec 1, 2026: the dashboard page (app.html), hosted here since Dec 1, 2026 (was Google's /exec). Each open asks GitHub for version.txt (tiny; gives up after 0.8 s).
  // Same version as the saved copy -> the saved copy opens at once. New version (a deploy) -> the new page is downloaded,
  // saved and shown right away. No connection / slow answer -> the saved copy.
  if (r.mode === 'navigate' && /\/app\.html(\?|#|$)/.test(r.url)) {
    var key = r.url.split(/[?#]/)[0];
    e.respondWith(caches.open(MP_CACHE).then(function (c) {
      return Promise.all([c.match(key), c.match(MP_VER), mpVerNow()]).then(function (x) {
        var hit = x[0], vnow = x[2];
        return (x[1] ? x[1].text() : Promise.resolve('')).then(function (vold) {
          if (hit && vnow && vnow === vold) return hit;
          if (hit && !vnow) { // slow answer: open the saved copy now, but keep checking in the background so the NEXT open is current
            e.waitUntil(fetch(new URL('version.txt', self.location.href).href, { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; })
              .then(function (v) { v = String(v || '').trim(); if (v && v !== vold) return mpPage_(c, key, v); }).catch(function () {}));
            return hit;
          }
          return mpPage_(c, key, vnow).catch(function () { return hit || caches.match('offline.html', { ignoreSearch: true }); });
        });
      });
    }));
    return;
  }
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r, { cache: 'no-cache' }).catch(function () {
      return caches.match('offline.html', { ignoreSearch: true });
    }));
    return;
  }
  e.respondWith(fetch(r).then(function (res) {
    if (res && res.ok && MP_KEEP.some(function (k) { return r.url.indexOf(k) !== -1; })) {
      var copy = res.clone(); caches.open(MP_CACHE).then(function (c) { c.put(r, copy); });
    }
    return res;
  }).catch(function () { return caches.match(r, { ignoreSearch: true }); }));
});

try {
  var cfg = JSON.parse(new URL(self.location.href).searchParams.get('c') || 'null');
  if (cfg) {
    importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
    importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
    firebase.initializeApp(cfg); firebase.messaging(); // shows notifications while the app is closed
  }
} catch (e) {}
