// Service Worker：离线可用 + 二次访问秒开
// 修改了页面文件后，把 CACHE_VERSION 加 1 即可让用户端更新缓存
const CACHE_VERSION = 'pkmn-station-v7';
const SHELL = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './manifest.json',
  './avatar.webp',
  './favicon.png',
  './icon-192.png',
  './404.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function putCache(request, response) {
  if (response && response.ok && (response.type === 'basic' || response.type === 'cors')) {
    const copy = response.clone();
    caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // 页面与数据：网络优先，失败时回退缓存（保证内容最新，断网也能打开）
  if (req.mode === 'navigate' || (sameOrigin && url.pathname.endsWith('/games.json'))) {
    const cacheKey = req.mode === 'navigate' ? './index.html' : new Request(url.origin + url.pathname);
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (req.mode !== 'navigate') putCache(cacheKey, res);
          return res;
        })
        .catch(() => caches.match(cacheKey).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // 同源静态资源与 CDN 图片：先用缓存秒开，同时后台更新
  const isCdnAsset = /(^|\.)jsdelivr\.net$|raw\.githubusercontent\.com$/.test(url.hostname);
  if (sameOrigin || isCdnAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req).then((res) => putCache(req, res)).catch(() => cached);
        return cached || network;
      })
    );
  }
});
