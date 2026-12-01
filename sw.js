/* Service worker Dashboard PPUD — notifikasi HP (Web Push) + simpanan halaman di perangkat.
 * Halaman /dashboard/ dilayani dari simpanan (cepat & tetap terbuka tanpa sinyal), lalu versi terbaru diunduh diam-diam;
 * bila isinya berubah, halaman yang terbuka diberi tahu ({ versiBaru: true }) → bar "Versi baru tersedia · Muat ulang".
 * Ikon/manifest di /dashboard/ dan pustaka CDN berversi tetap (unpkg/jsdelivr @x.y.z) disimpan sekali pakai.
 * Data (Apps Script, data.ppud.my.id) TIDAK lewat sini. Darurat: hapus berkas ini → peramban memakai jaringan biasa
 * (atau ganti isinya dengan versi yang memanggil self.registration.unregister()). */
var SIMPAN = 'ppud-halaman-v1', HALAMAN = '/dashboard/';
self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(SIMPAN).then(function (c) { return c.add(new Request(HALAMAN, { cache: 'reload' })); }).catch(function () {}));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('ppud-') === 0 && n !== SIMPAN; }).map(function (n) { return caches.delete(n); })); })
    .then(function () { return self.clients.claim(); }));
});
function perbaruiHalaman(lama) {
  var teksLama = lama ? lama.clone().text() : Promise.resolve(null);   // salin sekarang: badan 'lama' segera dipakai respondWith
  return fetch(HALAMAN, { cache: 'no-cache', credentials: 'same-origin' }).then(function (r) {
    if (!r || !r.ok || r.type !== 'basic') return r;
    var salin = r.clone();
    return Promise.all([r.clone().text(), teksLama]).then(function (t) {
      return caches.open(SIMPAN).then(function (c) { return c.put(HALAMAN, salin); }).then(function () {
        if (t[1] !== null && t[0] !== t[1]) self.clients.matchAll({ type: 'window' }).then(function (l) { l.forEach(function (c) { c.postMessage({ versiBaru: true }); }); });
        return r;
      });
    });
  });
}
self.addEventListener('fetch', function (e) {
  var q = e.request;
  if (q.method !== 'GET') return;
  var u = new URL(q.url);
  // halaman dashboard: dari simpanan dulu, perbarui di latar belakang
  if (q.mode === 'navigate' && u.origin === self.location.origin && (u.pathname === HALAMAN || u.pathname === HALAMAN + 'index.html')) {
    e.respondWith(caches.open(SIMPAN).then(function (c) { return c.match(HALAMAN); }).then(function (lama) {
      var baru = perbaruiHalaman(lama);
      if (lama) { e.waitUntil(baru.catch(function () {})); return lama; }
      return baru.catch(function () { return fetch(q); });
    }).catch(function () { return fetch(q); }));
    return;
  }
  // berkas tetap: ikon & manifest dashboard, pustaka CDN berversi
  var tetap = (u.origin === self.location.origin && /^\/dashboard\/(ikon-[\w-]+\.png|manifest\.webmanifest|bg-login\.jpg)$/.test(u.pathname)) ||
    ((u.hostname === 'unpkg.com' || u.hostname === 'cdn.jsdelivr.net') && /@\d+\.\d+\.\d+/.test(u.pathname));
  if (tetap) {
    e.respondWith(caches.open(SIMPAN).then(function (c) {
      return c.match(q).then(function (ada) {
        return ada || fetch(q).then(function (r) { if (r && (r.ok || r.type === 'opaque')) c.put(q, r.clone()); return r; });
      });
    }).catch(function () { return fetch(q); }));
  }
});

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { isi: e.data ? e.data.text() : '' }; }
  var opsi = {
    body: d.isi || '',
    icon: '/dashboard/ikon-192.png',
    badge: '/dashboard/ikon-badge.png',
    data: { url: d.url || '/dashboard/' },
    lang: 'id',
    timestamp: d.waktu || Date.now()
  };
  if (d.tag) { opsi.tag = d.tag; opsi.renotify = true; }
  e.waitUntil(self.registration.showNotification(d.judul || 'Dashboard PPUD', opsi));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || '/dashboard/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.location.origin + '/dashboard/') === 0 && 'focus' in c) {
        return c.focus().then(function (f) { (f || c).postMessage({ buka: url }); });
      }
    }
    return self.clients.openWindow(url);
  }));
});
