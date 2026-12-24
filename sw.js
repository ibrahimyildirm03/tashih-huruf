/*
 * Tashîh-i hurûf — çevrimdışı çalışma.
 * Uygulama dosyaları kurulumda önbelleğe alınır; sayfa ve ders listesi önce internetten,
 * yoksa önbellekten gelir. Ses dosyaları (sesler/*.mp3) ayrı bir önbellekte tutulur:
 * bir kez dinlenen ya da "İnternetsiz dinlemek için indir" ile indirilen ders internetsiz çalar.
 * Sayfayı güncelledikten sonra SURUM değerini artırın (ses önbelleği silinmez).
 */
const SURUM = 'tashih-v14';
const SES = 'tashih-sesler';
const SABIT = ['./', './?kaynak=uygulama', 'index.html', 'sesler.json', 'manifest.json', 'ikon-192-lacivert.png', 'ikon-512-lacivert.png', 'apple-touch-icon-lacivert.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SURUM);
    await Promise.all(SABIT.map((u) => c.add(new Request(u, { cache: 'no-cache' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const ad of await caches.keys()) if (ad !== SURUM && ad !== SES) await caches.delete(ad);
    await self.clients.claim();
  })());
});

// Önbellekteki tam dosyadan istenen aralığı (Range) üretir: iPhone'da sarma için gerekli
async function aralik(istek, yanit) {
  const r = istek.headers.get('range');
  if (!r) return yanit;
  const veri = await yanit.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(r) || [];
  let bas = m[1] ? +m[1] : 0, son = m[2] ? +m[2] : veri.byteLength - 1;
  if (!m[1] && m[2]) { bas = veri.byteLength - +m[2]; son = veri.byteLength - 1; }
  son = Math.min(son, veri.byteLength - 1);
  return new Response(veri.slice(bas, son + 1), {
    status: 206,
    headers: {
      'Content-Type': yanit.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${bas}-${son}/${veri.byteLength}`,
      'Content-Length': String(son - bas + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

self.addEventListener('fetch', (e) => {
  const istek = e.request;
  if (istek.method !== 'GET') return;
  const url = new URL(istek.url);

  if (url.origin === self.location.origin && /\/(sesler\/[^/]+\.mp3|kitap\/[^/]+)$/.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(SES);
      const anahtar = url.origin + url.pathname;
      let tam = await c.match(anahtar);
      if (!tam) {
        try {
          const y = await fetch(anahtar);
          if (y.ok && y.status === 200) { await c.put(anahtar, y.clone()); tam = y; }
          else return fetch(istek);
        } catch (err) {
          return new Response('', { status: 503 });
        }
      }
      return aralik(istek, tam.clone());
    })());
    return;
  }

  const yerel = url.origin === self.location.origin;
  const yazi = ['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname);
  if (!yerel && !yazi) return;
  e.respondWith((async () => {
    const c = await caches.open(SURUM);
    const anahtar = istek.mode === 'navigate' ? 'index.html' : istek;
    try {
      const y = await fetch(istek, yerel ? { cache: 'no-cache' } : {});
      if (y && (y.ok || y.type === 'opaque')) c.put(anahtar, y.clone());
      return y;
    } catch (err) {
      const k = await c.match(anahtar, { ignoreSearch: true });
      return k || new Response('Çevrimdışısınız.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
