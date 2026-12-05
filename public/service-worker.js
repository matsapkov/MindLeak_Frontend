const CACHE_NAME = 'mindleak-cache-v3';
const SHELL = '/';
const SCRIPT_PATHS = new Set([
    '/main.bundle.js', '/TechSupport.bundle.js',
    '/dist/main.bundle.js', '/dist/TechSupport.bundle.js',
    '/handlebars/dist/handlebars.min.js'
]);

function staticKind(url) {
    if (url.origin !== self.location.origin || url.search) return null;
    const path = url.pathname;
    if (path === SHELL) return 'html';
    if (SCRIPT_PATHS.has(path)) return 'script';
    if (/^\/components\/[\w-]+\/[\w-]+\.hbs$/.test(path)) return 'template';
    if (/^\/img\/(?:[\w-]+\/)*[\w.-]+\.(?:svg|png|jpe?g|webp|gif|ico)$/i.test(path)) return 'image';
    return null;
}

function cacheable(response, kind, requestUrl) {
    if (response.status !== 200 || response.redirected || response.url !== requestUrl) return false;
    if (/\b(?:private|no-store)\b/i.test(response.headers.get('Cache-Control') || '')) return false;
    const vary = (response.headers.get('Vary') || '').toLowerCase().split(/\s*,\s*/);
    if (vary.some(field => ['*', 'cookie', 'authorization'].includes(field))) return false;
    const mime = (response.headers.get('Content-Type') || '').split(';')[0].toLowerCase();
    if (kind === 'html') return mime === 'text/html';
    if (kind === 'image') return mime.startsWith('image/');
    if (kind === 'script') return /\/(?:x-)?(?:javascript|ecmascript)$/.test(mime);
    return ['text/plain', 'application/octet-stream', 'text/x-handlebars-template'].includes(mime);
}

async function serveStatic(request, kind) {
    const cache = await caches.open(CACHE_NAME);
    const key = new Request(request.url, { credentials: 'omit' });
    let response;
    try {
        response = await fetch(key, { cache: 'no-store', redirect: 'error' });
    } catch {
        return (await cache.match(key)) || Response.error();
    }
    if (cacheable(response, kind, key.url)) {
        await cache.put(key, response.clone()).catch(() => {});
    } else {
        await cache.delete(key).catch(() => {});
    }
    return response;
}

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const shell = new Request(new URL(SHELL, self.location.origin), { credentials: 'omit' });
        const response = await fetch(shell, { cache: 'no-store', redirect: 'error' });
        if (!cacheable(response, 'html', shell.url)) throw new Error('Offline shell unavailable');
        await (await caches.open(CACHE_NAME)).put(shell, response);
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const previous = (await caches.keys()).filter(name => name.startsWith('mindleak-cache-') && name !== CACHE_NAME);
        await Promise.all(previous.map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET' || request.headers.has('Authorization') || request.headers.has('Range')) return;
    const kind = staticKind(new URL(request.url));
    if (kind) event.respondWith(serveStatic(request, kind));
});
