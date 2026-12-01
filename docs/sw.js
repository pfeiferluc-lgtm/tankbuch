// Offline-Dienst der App. Die Datei docs/sw.js entsteht aus werkzeuge/sw-vorlage.js mit: node werkzeuge/sw-bauen.mjs
// Alles kommt aus dem Zwischenspeicher, damit die App an der Zapfsäule sofort und ohne Netz startet.
const FASSUNG = 'tankbuch-3ed1f26f26be';
const DATEIEN = [
  './',
  'daten/angaben.json',
  'daten/tankstellen.json',
  'js/abgleich.js',
  'js/angaben.js',
  'js/ansicht/ausgaben.js',
  'js/ansicht/diagramm.js',
  'js/ansicht/dom.js',
  'js/ansicht/domkurve.js',
  'js/ansicht/domteile.js',
  'js/ansicht/eingabe.js',
  'js/ansicht/einstellungen.js',
  'js/ansicht/formular.js',
  'js/ansicht/karte.js',
  'js/ansicht/mitteilungen.js',
  'js/ansicht/monatsfrage.js',
  'js/ansicht/preise.js',
  'js/ansicht/preisrat.js',
  'js/ansicht/preisschluessel.js',
  'js/ansicht/station.js',
  'js/ansicht/statistik.js',
  'js/ansicht/strecke.js',
  'js/ansicht/symbole.js',
  'js/ansicht/tanken.js',
  'js/ansicht/uebersicht.js',
  'js/ansicht/verlauf.js',
  'js/ansicht/widget.js',
  'js/ansicht/zeitraum.js',
  'js/dropbox.js',
  'js/excel/befuellen.js',
  'js/excel/mappe.js',
  'js/excel/zip.js',
  'js/kern/angaben.js',
  'js/kern/ausgaben.js',
  'js/kern/fahrdaten.js',
  'js/kern/karte.js',
  'js/kern/kennzahlen.js',
  'js/kern/lage.js',
  'js/kern/marken.js',
  'js/kern/modell.js',
  'js/kern/oeffnung.js',
  'js/kern/preise.js',
  'js/kern/preisliste.js',
  'js/kern/strecke.js',
  'js/kern/tanken.js',
  'js/kern/uebersicht.js',
  'js/kern/umgebung.js',
  'js/kern/widget.js',
  'js/kern/zahl.js',
  'js/kopf.js',
  'js/mitteilungen.js',
  'js/preise.js',
  'js/preislauf.js',
  'js/speicher.js',
  'js/start.js',
  'js/strecke.js',
  'js/tankstellen.js',
  'konfig.js',
  'manifest.webmanifest',
  'stil.css',
  'symbol-180.png',
  'symbol-192.png',
  'symbol-512.png',
  'vorlage/Tankbuch.xlsx',
  'widget/tankbuch.js'
];
const basis = self.registration.scope, adressen = new Set(DATEIEN.map(d => new URL(d, basis).href));

self.addEventListener('install', e => e.waitUntil((async () => {
  const speicher = await caches.open(FASSUNG);
  await speicher.addAll(DATEIEN.map(d => new Request(new URL(d, basis).href, { cache: 'reload' })));
})()));

// Unter derselben Adresse liegen andere Apps: nur die eigenen alten Zwischenspeicher löschen.
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('tankbuch-') && name !== FASSUNG) await caches.delete(name);
  await self.clients.claim();
})()));

// Eine neue Fassung wartet, bis die App sie in einem ruhigen Moment abruft.
self.addEventListener('message', e => { if (e.data === 'uebernehmen') e.waitUntil(self.skipWaiting()); });

async function antwort(adresse, anfrage) {
  return (await (await caches.open(FASSUNG)).match(adresse)) ?? fetch(anfrage);
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(basis)) return;
  if (e.request.mode === 'navigate' && (url.pathname === new URL(basis).pathname || url.pathname.endsWith('/index.html'))) { e.respondWith(antwort(basis, e.request)); return; }
  url.hash = ''; url.search = '';
  if (adressen.has(url.href)) e.respondWith(antwort(url.href, e.request));
  else e.respondWith(fetch(e.request));
});

// Mitteilung des Mac-Helfers. Es wird immer etwas gezeigt, sonst sperrt das iPhone die Mitteilungen der App.
self.addEventListener('push', e => {
  let text = null, ziel = 'monatsstand';
  try { const j = e.data.json(); text = j.text; if (j.ziel === 'preise') ziel = 'preise'; } catch { /* dann der feste Text */ }
  e.waitUntil(self.registration.showNotification('Tankbuch', { body: typeof text === 'string' ? text : 'Kilometerstand eintragen', icon: 'symbol-192.png', tag: `tankbuch-${ziel}`, renotify: true, data: { ziel } }));
});
// Unter derselben Adresse laufen andere Apps: nur ein eigenes Fenster nach vorn holen.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const ziel = e.notification.data?.ziel === 'preise' ? 'preise' : 'monatsstand';
  e.waitUntil((async () => {
    const fenster = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(f => f.url.startsWith(basis));
    if (!fenster) return self.clients.openWindow(basis + '#' + ziel);
    fenster.postMessage(ziel);
    return fenster.focus().catch(() => {});
  })());
});
