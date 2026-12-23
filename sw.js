/* White Horse offline helper. Keeps a copy of the app, its fonts and recent covers on the phone.
   It never touches Spotify, GitHub or any other data request, and never swaps a newer version for an older one. */
const SHELL = 'wh-shell-1', FONTS = 'wh-fonts-1', PICS = 'wh-pics-1', PAGE = 'PaleHorse.html', MAX = 320;
const pageUrl = () => new URL(PAGE, self.registration.scope).href;
const ver = t => ((/<meta name="ph-version" content="([^"]+)"/.exec(t) || [])[1] || '').split(/[.-]/).map(Number);
const older = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0); return false; };
async function keep(res, chosen) {   // store a page only if it's whole, really White Horse, and not older than the one here (unless the app asked for that version)
  const t = await res.text(), v = ver(t); if (!v.length || !v[0] || !/<\/html>\s*$/i.test(t)) return;
  const c = await caches.open(SHELL), had = await c.match(pageUrl()); if (had && !chosen && older(v, ver(await had.text()))) return;
  await c.put(pageUrl(), new Response(t, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
}
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(fetch(pageUrl(), { cache: 'no-cache' }).then(r => r.ok ? keep(r) : null).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (/^wh-/.test(k) && ![SHELL, FONTS, PICS].includes(k)) await caches.delete(k); await self.clients.claim(); })()));
const late = ms => new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms));
async function page(e, u) {
  const c = await caches.open(SHELL), had = await c.match(pageUrl()), net = fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) e.waitUntil(keep(r.clone(), u.searchParams.has('v')).catch(() => {})); return r; });
  if (!had) return net;
  if (u.search && !/^\?icon=/.test(u.search)) { try { const r = await Promise.race([net, late(6000)]); return r.ok ? r : had; } catch { net.catch(() => {}); return had; } }   // an update or a sign-in: ask the network first
  e.waitUntil(net.catch(() => {})); return had;
}
async function stash(e, name, max) {   // saved copy first; otherwise fetch it and keep it
  const c = await caches.open(name), had = await c.match(e.request.url); if (had) return had;
  let r; try { r = await fetch(e.request.url, { mode: 'cors', credentials: 'omit' }); } catch { return fetch(e.request); }
  if (r.ok) { const k = r.clone(); e.waitUntil((async () => { try { await c.put(e.request.url, k); if (max && Math.random() < .08) { const l = await c.keys(); for (const x of l.slice(0, Math.max(0, l.length - max))) await c.delete(x); } } catch {} })()); }
  return r;
}
let off = false; self.addEventListener('message', e => { if (e.data === 'off') off = true; });   // turned off in the app: step aside at once
self.addEventListener('fetch', e => {
  if (off) return; const q = e.request; if (q.method !== 'GET' || q.headers.has('range')) return; let u; try { u = new URL(q.url); } catch { return; }
  if (u.origin === self.location.origin) {
    if (q.mode === 'navigate') { if (u.pathname.endsWith('/' + PAGE)) e.respondWith(page(e, u)); return; }
    if (/\.png$/i.test(u.pathname) && q.destination === 'image') e.respondWith(caches.open(SHELL).then(async c => { const had = await c.match(q.url), net = fetch(q).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(c.put(q.url, k).catch(() => {})); } return r; }); if (!had) return net; e.waitUntil(net.catch(() => {})); return had; }));
    return;
  }
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.host)) return e.respondWith(stash(e, FONTS));
  if (q.destination === 'image' && /(^|\.)(scdn\.co|spotifycdn\.com|image\.tmdb\.org|mzstatic\.com)$/.test(u.host)) return e.respondWith(stash(e, PICS, MAX));
});
