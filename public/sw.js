const BASE = new URL(self.registration.scope).pathname;
const CACHE = `suseak-live-v19:${BASE}`;
const SHELL = [BASE, `${BASE}index.html`, `${BASE}icon.svg`];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(`${BASE}index.html`, { cache: 'reload' });
      const html = await response.clone().text();
      await cache.put(`${BASE}index.html`, response.clone());
      await cache.put(BASE, response.clone());
      const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((match) => match[1]);
      await Promise.all([...new Set([...SHELL, ...assets])].map(async (path) => {
        try {
          await cache.add(path);
        } catch {
          // 일부 파일이 없어도 나머지 화면 저장은 계속한다.
        }
      }));
    } catch {
      await Promise.all(SHELL.map(async (path) => {
        try { await cache.add(path); } catch { /* 설치 실패가 화면을 막지 않게 한다. */ }
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE && key.startsWith('suseak-live-')).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE)) return;
  // Video playback uses byte-range requests. Caching a 206 response throws and
  // would replace the media with the offline text fallback.
  if (request.headers.has('range') || /\.(mp4|m4a|webm)$/i.test(url.pathname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const home = await cache.match(BASE) || await cache.match(`${BASE}index.html`);
        if (home) return home;
      }
      return new Response('오프라인 상태이며 이 주소의 저장된 화면이 없습니다. 네트워크에 연결해 한 번 연 뒤 다시 시도해 주세요.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  })());
});
