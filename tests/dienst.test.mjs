import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import vm from 'node:vm';

const docs = new URL('../docs/', import.meta.url), quelle = () => readFileSync(new URL('sw.js', docs), 'utf8');
const BASIS = 'https://beispiel.test/tankbuch/';

// Ein Service Worker mit nachgebauter Umgebung: Zwischenspeicher im Gedächtnis, Netz als Funktion.
function starte({ vorhanden = [], netz = async () => { throw new TypeError('kein Netz'); } } = {}) {
  const speicher = new Map(vorhanden.map(n => [n, new Map()])), hoert = {}, spuren = { skip: 0, claim: 0 };
  const adresse = r => (typeof r === 'string' ? new URL(r, BASIS).href : r.url);
  const offen = name => {
    if (!speicher.has(name)) speicher.set(name, new Map());
    const m = speicher.get(name);
    return { addAll: async liste => { for (const r of liste) m.set(adresse(r), 'Datei ' + adresse(r)); }, match: async r => m.get(adresse(r)), put: async (r, a) => { m.set(adresse(r), a); } };
  };
  const self = {
    location: { origin: 'https://beispiel.test' }, registration: { scope: BASIS }, addEventListener: (n, f) => { hoert[n] = f; },
    skipWaiting: async () => { spuren.skip++; }, clients: { claim: async () => { spuren.claim++; } },
  };
  const umgebung = { self, URL, Promise, console, fetch: netz, Request: class { constructor(u, o) { this.url = new URL(u, BASIS).href; this.optionen = o; } },
    caches: { open: async n => offen(n), keys: async () => [...speicher.keys()], delete: async n => speicher.delete(n), match: async () => { throw new Error('caches.match durchsucht fremde Zwischenspeicher'); } } };
  vm.runInNewContext(quelle(), umgebung);
  const warte = async (name, mehr = {}) => { let p; hoert[name]({ waitUntil: x => { p = x; }, ...mehr }); await p; };
  const hole = (url, o = {}) => { let p = null; hoert.fetch({ request: { url, method: 'GET', mode: 'cors', ...o }, respondWith: x => { p = x; } }); return p; };
  return { speicher, spuren, warte, hole };
}

test('sw.js ist auf dem Stand der Dateien in docs (sonst: node werkzeuge/sw-bauen.mjs)', async () => {
  const { baue } = await import('../werkzeuge/sw-bauen.mjs');
  assert.equal(quelle(), baue());
});

test('die Dateiliste enthält alles, was die App braucht, und nichts, was es nicht gibt', () => {
  const alle = readdirSync(docs, { recursive: true }).filter(d => statSync(new URL(d, docs)).isFile() && !/(^|\/)\./.test(d) && d !== 'sw.js').sort();
  const liste = JSON.parse(/const DATEIEN = (\[[^\]]*\])/.exec(quelle())[1].replaceAll("'", '"'));
  assert.deepEqual([...liste].sort(), ['./', ...alle.filter(d => d !== 'index.html')].sort());
  assert.ok(alle.includes('vorlage/Tankbuch.xlsx') && alle.includes('js/start.js') && alle.includes('stil.css'));
});

test('beim Aktivieren verschwinden nur eigene alte Zwischenspeicher', async () => {
  const sw = starte({ vorhanden: ['tankbuch-alt', 'andere-app-v12', 'dritte-app'] });
  await sw.warte('install');
  await sw.warte('activate');
  const namen = [...sw.speicher.keys()].sort();
  assert.equal(namen.length, 3);
  assert.deepEqual(namen.slice(0, 2), ['andere-app-v12', 'dritte-app']);
  assert.match(namen[2], /^tankbuch-[0-9a-f]{12}$/);
  assert.equal(sw.spuren.claim, 1);
});

test('ohne Netz lädt die App aus dem Zwischenspeicher, auch mit #monatsstand', async () => {
  const sw = starte();
  await sw.warte('install');
  assert.equal(await sw.hole(BASIS + '#monatsstand', { mode: 'navigate' }), 'Datei ' + BASIS);
  assert.equal(await sw.hole(BASIS + 'index.html', { mode: 'navigate' }), 'Datei ' + BASIS);
  assert.equal(await sw.hole(BASIS + 'js/start.js'), `Datei ${BASIS}js/start.js`);
});

test('fremde Adressen, andere Apps derselben Adresse und Schreibzugriffe laufen am Dienst vorbei', async () => {
  const sw = starte();
  await sw.warte('install');
  assert.equal(sw.hole('https://api.dropboxapi.com/2/files/list_folder', { method: 'POST' }), null);
  assert.equal(sw.hole('https://content.dropboxapi.com/x'), null);
  assert.equal(sw.hole('https://beispiel.test/andere-app/index.html', { mode: 'navigate' }), null);
  assert.equal(sw.hole(BASIS + 'js/start.js', { method: 'POST' }), null);
});

test('was nicht in der Liste steht, kommt aus dem Netz', async () => {
  const sw = starte({ netz: async r => 'Netz ' + r.url });
  await sw.warte('install');
  assert.equal(await sw.hole(BASIS + 'unbekannt.txt'), `Netz ${BASIS}unbekannt.txt`);
});

test('eine neue Fassung wartet, bis die App sie abruft (nie mitten in einer Eingabe)', async () => {
  const sw = starte();
  await sw.warte('install');
  assert.equal(sw.spuren.skip, 0);
  await sw.warte('message', { data: 'uebernehmen' });
  assert.equal(sw.spuren.skip, 1);
});

// ---------------------------------------------------------------- Mitteilungen
// Fenster anderer Apps unter derselben Adresse dürfen nicht angefasst werden.
function mitMitteilungen(fenster = []) {
  const gezeigt = [], geoeffnet = [], hoert = {};
  const self = {
    location: { origin: 'https://beispiel.test' }, addEventListener: (n, f) => { hoert[n] = f; },
    registration: { scope: BASIS, showNotification: async (titel, o) => { gezeigt.push([titel, o]); } },
    clients: { matchAll: async () => fenster, openWindow: async u => { geoeffnet.push(u); } },
  };
  vm.runInNewContext(quelle(), { self, URL, Promise, console, caches: {}, Request: class {} });
  const loese = async (name, mehr) => { let p; hoert[name]({ waitUntil: x => { p = x; }, ...mehr }); await p; };
  return { gezeigt, geoeffnet, push: daten => loese('push', { data: daten === undefined ? null : { json: () => JSON.parse(daten) } }), antippen: (ziel = 'monatsstand') => { let zu = 0; return loese('notificationclick', { notification: { close: () => { zu++; }, data: { ziel } } }).then(() => zu); } };
}
const fensterAttrappe = url => ({ url, post: [], fokus: 0, postMessage(x) { this.post.push(x); }, async focus() { this.fokus++; return this; }, navigate() { throw new Error('nicht neu laden'); } });

test('Mitteilung: zeigt den Text, feste Kennung ersetzt die vorige', async () => {
  const sw = mitMitteilungen();
  await sw.push('{"text":"Kilometerstand für Februar eintragen","ziel":"monatsstand"}');
  await sw.push('{"text":"Testmitteilung","ziel":"monatsstand"}');
  assert.deepEqual(sw.gezeigt.map(([titel, o]) => [titel, o.body]), [['Tankbuch', 'Kilometerstand für Februar eintragen'], ['Tankbuch', 'Testmitteilung']]);
  assert.equal(sw.gezeigt[0][1].tag, sw.gezeigt[1][1].tag);
  assert.match(sw.gezeigt[0][1].tag, /^tankbuch-/);
});
test('Mitteilung: unlesbarer oder leerer Inhalt zeigt trotzdem etwas (sonst sperrt das iPhone die Mitteilungen)', async () => {
  const sw = mitMitteilungen();
  for (const d of ['kaputt', 'null', '{"text":5}', undefined]) await sw.push(d);
  assert.deepEqual(sw.gezeigt.map(([, o]) => o.body), Array(4).fill('Kilometerstand eintragen'));
});
test('Antippen: offene App kommt nach vorn und zeigt die Abfrage, ohne neu zu laden', async () => {
  const fremd = fensterAttrappe('https://beispiel.test/andere-app/'), f = fensterAttrappe(BASIS + '#x'), sw = mitMitteilungen([fremd, f]);
  assert.equal(await sw.antippen(), 1);
  assert.deepEqual([f.post, f.fokus, fremd.post, fremd.fokus, sw.geoeffnet], [['monatsstand'], 1, [], 0, []]);
});
test('Antippen: ohne offene App öffnet sich die Abfrage', async () => {
  const sw = mitMitteilungen([fensterAttrappe('https://beispiel.test/andere-app/')]);
  await sw.antippen();
  assert.deepEqual(sw.geoeffnet, [BASIS + '#monatsstand']);
});
test('Preisalarm: eigene Kennung, ersetzt die Monatserinnerung nicht', async () => {
  const sw = mitMitteilungen();
  await sw.push('{"text":"Kilometerstand für Februar eintragen","ziel":"monatsstand"}');
  await sw.push('{"text":"Preisalarm: Dein Wunschpreis ist erreicht","ziel":"preise"}');
  await sw.push('{"text":"x","ziel":"fremd"}');
  const [monat, alarm, fremd] = sw.gezeigt.map(([, o]) => [o.tag, o.data.ziel]);
  assert.notEqual(alarm[0], monat[0]);
  assert.equal(alarm[1], 'preise');
  assert.deepEqual(fremd, monat);
});
test('Preisalarm antippen: öffnet die Preise, Fremdes öffnet die Abfrage', async () => {
  const f = fensterAttrappe(BASIS), offen = mitMitteilungen([f]), zu = mitMitteilungen();
  await offen.antippen('preise'); await offen.antippen('https://boese.test');
  await zu.antippen('preise');
  assert.deepEqual([f.post, zu.geoeffnet], [['preise', 'monatsstand'], [BASIS + '#preise']]);
});
test('Antippen: verweigert das iPhone das Fokussieren, bleibt die Abfrage trotzdem verschickt', async () => {
  const f = fensterAttrappe(BASIS); f.focus = async () => { throw new Error('InvalidAccessError'); };
  const sw = mitMitteilungen([f]);
  await sw.antippen();
  assert.deepEqual(f.post, ['monatsstand']);
});
