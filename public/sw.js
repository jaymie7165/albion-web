// public/sw.js — minimální service worker (jen kvůli tomu, aby prohlížeč nabídl instalaci webu jako aplikace).
// Nic nekešuje a nic nepřepisuje: každý požadavek jde normálně na server, takže se nikdy neukáže zastaralý ani cizí obsah.
// Pokud už máš v public/ vlastní fungující sw.js, tenhle soubor nenahrávej.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
