/* Newest version when the network answers within 3 seconds, saved copy otherwise. */
var CACHE = 'sauna-5', SOUNDS = 'sauna-sounds-1';
var FILES = ['./', 'style.css', 'core.js', 'ui.js', 'media.js', 'plan.js', 'extras.js', 'app.js', 'manifest.json',
  'fonts/barlow-300.woff', 'fonts/barlow-500.woff', 'icons/icon-180.png', 'icons/icon-192.png'];
function quiet() {}
self.addEventListener('install', function (e) {
  // 'reload' skips the browser's own cache, so one visit never mixes old and new files.
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () {
    return saveSound(new URL('sounds/chime.m4a', location.href).href);  // has to work offline from the start
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('sauna-') === 0 && k !== CACHE && k !== SOUNDS; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Players ask for sounds in pieces, so a saved sound has to be cut to the piece requested.
function piece(request, saved) {
  var range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range) { return saved; }
  return saved.arrayBuffer().then(function (all) {
    var from = Number(range[1]), to = range[2] ? Math.min(Number(range[2]), all.byteLength - 1) : all.byteLength - 1;
    if (from > to) { return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + all.byteLength } }); }
    return new Response(all.slice(from, to + 1), { status: 206, headers: {
      'Content-Type': saved.headers.get('Content-Type') || 'audio/mp4', 'Accept-Ranges': 'bytes',
      'Content-Length': String(to - from + 1), 'Content-Range': 'bytes ' + from + '-' + to + '/' + all.byteLength } });
  });
}
var saving = {};
function saveSound(url) {
  if (saving[url]) { return saving[url]; }
  // 'no-store' matters: the player is fetching pieces of the same file, and the browser's cache
  // could hand one of those back instead of the whole sound. A failure is retried on the next play.
  saving[url] = fetch(url, { cache: 'no-store' }).then(function (r) {
    if (r.status !== 200) { return; }
    return caches.open(SOUNDS).then(function (c) { return c.put(url, r); });
  }).catch(quiet).then(function () { delete saving[url]; });
  return saving[url];
}

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) { return; }
  if (url.pathname.indexOf('/sounds/') >= 0) {
    var saved = caches.open(SOUNDS).then(function (c) { return c.match(url.href); });
    e.respondWith(saved.then(function (hit) { return hit ? piece(e.request, hit) : fetch(e.request); }));
    // The first play streams, and saves a copy for next time.
    e.waitUntil(saved.then(function (hit) { return hit ? null : saveSound(url.href); }));
    return;
  }
  var fresh = fetch(e.request, { cache: 'no-cache' }).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { return c.put(e.request, copy); }).catch(quiet); }
    return r;
  });
  fresh.catch(quiet);
  var slow = new Promise(function (resolve) { setTimeout(resolve, 3000); });
  e.respondWith(Promise.race([fresh, slow]).catch(quiet).then(function (r) {
    return r || caches.match(e.request, { ignoreSearch: true }).then(function (saved) { return saved || fresh; });
  }));
});
