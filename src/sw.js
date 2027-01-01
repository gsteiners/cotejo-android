// The program, kept in the tablet. The books and the highlights are elsewhere (`store.ts`), and nothing here touches them, but for the files of books
// that the browser brought from Koofr by itself (`bring.ts`), as the reader may be closed when they come.
const PREFIX = 'stacks-leitor-';
const CACHE = `${PREFIX}__VERSION__`;
const FILES = ['./', './manifest.webmanifest', './manifest.en.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable.png'];
/** The board of Excalidraw (`board/load.ts` keeps it here the first time one is opened). Who never opened one never waits for it. */
const BOARD = new Request('./quadro/__BOARD__', { cache: 'reload', integrity: 'sha256-__BOARD_HASH__' });
const usesBoard = async () => {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && (await (await caches.open(name)).keys()).some((r) => r.url.includes('/quadro/'))) return true;
  return false;
};
// A new version comes with its board, or a board would stop opening without internet.
const fill = async () => (await caches.open(CACHE)).addAll([...FILES.map((f) => new Request(f, { cache: 'reload' })), ...(await usesBoard() ? [BOARD] : [])]);

self.addEventListener('install', (e) => e.waitUntil(fill()));
// A new version waits until the user asks for it: a page being read is not changed under them.
self.addEventListener('message', (e) => { if (e.data === 'apply') self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // Other programs at this address have caches too: only the old ones of this program go.
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const page = e.request.mode === 'navigate' && /\/(index\.html)?$/.test(new URL(e.request.url).pathname);
    const wanted = page ? './' : e.request;
    const kept = await (await caches.open(CACHE)).match(wanted);
    if (kept) return kept;
    if (page) e.waitUntil(fill().catch(() => {})); // another program emptied the cache: it is filled again
    return fetch(e.request);
  })());
});

/** Keeps the files that came. They are only here until this ends, and it is the page that puts each in the library, now or when the reader opens. */
async function keepBrought(registration) {
  await navigator.locks.request('stacks-leitor-guardar', async () => { // the page may be keeping the same ones
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('stacks-leitor', { create: true });
    const missing = [];
    for (const record of await registration.matchAll()) {
      const [name, id] = /#((\w+)\.(?:pdf|epub))$/.exec(record.request.url)?.slice(1) ?? [];
      if (!name) continue;
      try {
        const answer = await record.responseReady;
        if (!answer.ok) throw new Error(String(answer.status));
        const file = await folder.getFileHandle(name, { create: true });
        if (!(await file.getFile()).size) await answer.body.pipeTo(await file.createWritable());
      } catch { missing.push(id); }
    }
    if (registration.failureReason === 'aborted') await giveUp(missing);
  });
  for (const client of await self.clients.matchAll({ includeUncontrolled: true })) client.postMessage('brought');
}
/** The user stopped it in the notice of Android: the reader would ask for these again. */
const giveUp = (ids) => new Promise((resolve, reject) => {
  const opening = indexedDB.open('stacks-leitor');
  opening.onupgradeneeded = () => opening.transaction.abort(); // only the page makes it
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const change = opening.result.transaction('settings', 'readwrite');
    const settings = change.objectStore('settings');
    const asked = settings.get('coming');
    asked.onsuccess = () => { if (asked.result) settings.put(asked.result.map((c) => (ids.includes(c.id) ? { ...c, off: true } : c)), 'coming'); };
    change.oncomplete = () => { opening.result.close(); resolve(); };
    change.onabort = () => { opening.result.close(); reject(change.error); };
  };
});
for (const how of ['backgroundfetchsuccess', 'backgroundfetchfail', 'backgroundfetchabort']) self.addEventListener(how, (e) => e.waitUntil(keepBrought(e.registration)));
self.addEventListener('backgroundfetchclick', (e) => e.waitUntil((async () => {
  const [open] = await self.clients.matchAll({ type: 'window' });
  await (open ? open.focus() : self.clients.openWindow('./'));
})()));
