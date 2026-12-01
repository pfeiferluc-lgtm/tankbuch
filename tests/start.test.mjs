// Die App als Ganzes: startet sie, auch wenn Gemerktes unlesbar ist, und geht ein Eintrag nie wegen der Anzeige verloren?
import test from 'node:test';
import assert from 'node:assert/strict';
import { El, meldung } from './hilfe/dom.mjs';

process.on('beforeExit', () => process.exit(process.exitCode ?? 0));
const warte = () => new Promise(r => setTimeout(r, 40));
const ID = '00000001-0000-4000-8000-000000000000', STATION = { id: ID, name: 'Aral 1', marke: 'ARAL', strasse: 'Weg 1', ort: 'Musterstadt', lat: 50.1, lon: 8 };
const Echt = Date; let nun = new Echt(2027, 9, 5, 17, 30).getTime();
globalThis.Date = class extends Echt { constructor(...a) { if (a.length) super(...a); else super(nun); } static now() { return nun; } };
const PREISE = JSON.stringify({ zeit: nun - 60000, ids: [ID], preise: { [ID]: { offen: true, e5: 1.759, e10: 1.699, diesel: 1.609 } } });
const wahl = tankstellen => JSON.stringify({ sorte: 'e10', liter: 40, tankstellen });

let lauf = 0;
async function starte({ gemerkt = {}, k = {}, fetch = async () => { throw new Error('offline'); } } = {}) {
  const teile = { meldung }, lager = { eintraege: new Map(), k: new Map(Object.entries(k).map(([n, wert]) => [n, { wert }])) }, m = new Map(Object.entries({ 'tankbuch-preise-schluessel': '12345678-1234-4234-8234-123456789012', ...gemerkt })), meldungen = [];
  const anfrage = result => { const r = { result }; queueMicrotask(() => r.onsuccess?.()); return r; };
  const ablage = wo => ({ getAll: () => anfrage([...lager[wo].values()]), get: n => anfrage(lager[wo].get(n)), put: (v, n) => { lager[wo].set(n, v); return anfrage(); } });
  globalThis.indexedDB = { open: () => anfrage({ close() {}, transaction(wo) { const t = { objectStore: () => ablage(wo) }; setTimeout(() => t.oncomplete?.()); return t; } }) };
  globalThis.localStorage = { getItem: n => m.get(n) ?? null, setItem: (n, v) => m.set(n, v), removeItem: n => m.delete(n) };
  El.prototype.querySelector = () => new El('span');
  Object.defineProperty(meldung, 'textContent', { configurable: true, get: () => '', set: t => meldungen.push(t) });
  Object.assign(document, { documentElement: new El('html'), body: new El('body'), activeElement: null, visibilityState: 'visible', addEventListener() {}, getElementById: n => (teile[n] ??= new El('div')) });
  Object.assign(globalThis, { matchMedia: () => ({ addEventListener() {} }), getComputedStyle: () => ({ getPropertyValue: () => '' }), addEventListener() {}, location: { hash: '', pathname: '/', search: '' }, setInterval: () => 0, fetch });
  await import(`../docs/js/start.js?lauf=${++lauf}`);
  await warte();
  return { teile, lager, m, meldungen, text: () => teile.inhalt.text().replace(/\s+/g, ' ') };
}

test('Start: was am Gerät unlesbar gemerkt ist, hält die App nicht auf', async () => {
  const w = await starte({ gemerkt: { 'tankbuch-preise': wahl([null, 5, 'x', { name: 'ohne Kennung' }, STATION]), 'tankbuch-preise-stand': PREISE }, k: { preisverlauf: [null, 5, ['x', ID], [nun, ID, 1.7, 1.6, 1.5]] } });
  assert.deepEqual(w.meldungen, []);
  assert.equal(w.teile.inhalt.children.length, 5);
  assert.match(w.text(), /1,699/);
  for (const stand of ['5', '{}', '{"zeit":"x","preise":{}}', '{"zeit":1,"preise":null}']) {
    const x = await starte({ gemerkt: { 'tankbuch-preise': wahl([STATION]), 'tankbuch-preise-stand': stand } });
    assert.deepEqual(x.meldungen, [], stand);
    assert.match(x.text(), /Noch keine Preise|Preise werden geladen/, stand);
  }
});

test('Start: lässt sich eine Ansicht nicht zeichnen, gilt der Eintrag trotzdem als gespeichert und die übrigen Ansichten laufen weiter', async () => {
  const w = await starte({ gemerkt: { 'tankbuch-preise': wahl([STATION]), 'tankbuch-preise-stand': PREISE } });
  // Ein Bild, das sich nicht zeichnen lässt: Die Marke ist keine Zeichenkette.
  w.m.set('tankbuch-preise', wahl([{ ...STATION, marke: 5 }]));
  const alle = [w.teile.inhalt, document.body].flatMap(e => e.alle(() => true));
  await alle.find(e => /himmel/.test(e.className)).feuere('click');
  const form = [w.teile.inhalt, document.body].flatMap(e => e.alle(x => x.tagName === 'form' && /kompakt|eingabe/.test(x.className) && x.alle(y => y.name === 'km').length && !x.alle(y => y.name === 'liter').length)).at(-1);
  const km = form.alle(e => e.name === 'km')[0];
  km.value = '20000';
  await km.feuere('input');
  await form.feuere('submit');
  await warte();
  assert.deepEqual([...w.lager.eintraege.values()].map(x => x.eintrag.km), [20000]);
  assert.ok(w.meldungen.some(t => /eingetragen/.test(t)), w.meldungen.join(' | '));
  assert.ok(!w.meldungen.some(t => /Nicht gespeichert/.test(t)), w.meldungen.join(' | '));
  assert.match(w.teile.verlauf?.text() ?? w.text(), /20\.000/);
});

test('Start: eine neue Fassung wartet, solange die Strecke etwas enthält, und die Mitteilung führt zu den Favoriten', async () => {
  const hoert = {}, gepostet = [], dienst = { controller: {}, addEventListener: (n, f) => { hoert[n] = f; }, register: async () => {}, getRegistration: async () => ({ waiting: { postMessage: t => gepostet.push(t) }, update: async () => {} }) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: dienst } });
  const sicht = [];
  const starten = starte({ gemerkt: { 'tankbuch-preise': wahl([STATION]), 'tankbuch-preise-stand': PREISE } });
  document.addEventListener = (n, f) => { if (n === 'visibilitychange') sicht.push(f); };
  const w = await starten, zeige = async wert => { document.visibilityState = wert; for (const f of sicht) await f(); await warte(); };
  const knopf = wort => w.teile.kopfteil.children.find(k => k.text().includes(wort)), feld = () => w.teile.inhalt.alle(e => e.name === 'nach')[0];
  await zeige('hidden'); assert.deepEqual(gepostet, ['uebernehmen']);
  await zeige('visible');
  await w.teile.inhalt.alle(e => /koralle/.test(e.className))[0].feuere('click');
  await knopf('Strecke').feuere('click'); await warte();
  feld().value = 'Musterstadt';
  await zeige('hidden'); assert.deepEqual(gepostet, ['uebernehmen'], 'die Eingabe bleibt');
  await zeige('visible');
  hoert.message({ data: 'preise' }); assert.equal(feld(), undefined); assert.match(w.text(), /Aral 1/);
  await zeige('hidden'); assert.deepEqual(gepostet, ['uebernehmen'], 'auch neben der Strecke');
});

test('Start: beim Öffnen geht die Suche um den Standort vor und bringt die Favoriten mit, beim Tanken gibt es keine', async t => {
  let ortungen = 0; const gefragt = [], nav = ['start', 'preise', 'tanken', 'verlauf', 'statistik'].map(n => Object.assign(new El('button'), { dataset: { ansicht: n } }));
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition(ja) { ortungen++; ja({ coords: { latitude: 50.1, longitude: 8, accuracy: 10 } }); } } } });
  const alt = document.querySelectorAll; t.after(() => { document.querySelectorAll = alt; });
  document.querySelectorAll = was => (was === 'nav button' ? nav : []);
  const antworten = { 'tankstellen.json': { format: 'tankstellen-1', namen: ['Aral'], orte: ['Musterstadt'], liste: [[501000, 80000, 0, 0]] }, 'list.php': { ok: true, stations: [{ id: ID, name: 'Aral 1', brand: 'ARAL', street: 'Weg', houseNumber: '1', place: 'Musterstadt', lat: 50.1, lng: 8, isOpen: true, e5: 1.7, e10: 1.649, diesel: 1.5 }] } };
  const fetch = async u => { const n = Object.keys(antworten).find(x => String(u).includes(x)); gefragt.push(/(\w+\.\w+)(\?|$)/.exec(String(u))?.[1]); if (!n) throw new Error('offline'); return { ok: true, status: 200, json: async () => antworten[n] }; };
  const sicht = [], starten = starte({ fetch, gemerkt: { 'tankbuch-preise': wahl([STATION]), 'tankbuch-preise-stand': JSON.stringify({ ...JSON.parse(PREISE), zeit: nun - 36e5 }) } });
  document.addEventListener = (n, f) => { if (n === 'visibilitychange') sicht.push(f); };
  const w = await starten, zeige = async n => { await nav.find(b => b.dataset.ansicht === n).feuere('click'); await warte(); }, dienst = () => gefragt.filter(x => /php/.test(x));
  assert.equal(ortungen, 1); assert.deepEqual(dienst(), ['list.php']); assert.match(w.text(), /1,649/);
  nun += 6 * 60000;
  await zeige('verlauf'); await zeige('tanken'); const vorher = ortungen;
  for (const f of sicht) await f(); await warte();
  assert.deepEqual(dienst(), ['list.php'], 'nur wo Preise stehen'); assert.equal(ortungen, vorher);
  await zeige('preise');
  assert.deepEqual(dienst(), ['list.php', 'list.php']); assert.match(w.text(), /Tankstellen bis 10 km um deinen Standort/);
  nun += 6 * 60000;
  for (const f of sicht) await f(); await warte();
  assert.deepEqual(dienst(), ['list.php', 'list.php', 'list.php'], 'auch beim Zurückkommen in die App, vor den Favoriten');
});
