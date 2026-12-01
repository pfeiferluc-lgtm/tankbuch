import './hilfe/dom.mjs';
import { meldung } from './hilfe/dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { erzeugeAngaben } from '../docs/js/angaben.js';
import { oeffneStation, tankname } from '../docs/js/ansicht/station.js';
import { packeAngaben } from '../docs/js/kern/angaben.js';
import { erzeugePreise } from '../docs/js/preise.js';
import { tank } from './beispiel.mjs';

process.on('beforeExit', () => process.exit(process.exitCode ?? 0));
let takt = null;
globalThis.setInterval = f => { takt = f; return 7; };
globalThis.clearInterval = () => { takt = null; };
document.visibilityState = 'visible';
const Echt = Date;
let nun = 0;
// Dienstag, 5. Oktober 2027, 17:30 Uhr
const start = t => { nun = new Echt(2027, 9, 5, 17, 30).getTime(); globalThis.Date = class extends Echt { constructor(...a) { if (a.length) super(...a); else super(nun); } static now() { return nun; } }; t.after(() => { globalThis.Date = Echt; }); };
const warte = () => new Promise(r => setTimeout(r, 5));
const ID = n => `0000000${n}-0000-4000-8000-000000000000`;
const ST = (n, mehr = {}) => ({ id: ID(n), name: `Aral ${n}`, marke: 'ARAL', strasse: 'Weg 1', ort: 'Musterstadt', lat: 50 + n / 10, lon: 8, ...mehr });
const ZEITEN = [{ text: 'Mo-Fr', start: '06:00:00', end: '22:30:00' }, { text: 'Samstag', start: '07:00:00', end: '20:00:00' }];
const detailAntwort = (n, mehr = {}) => ({ ok: true, station: { id: ID(n), name: `Aral ${n}`, brand: 'ARAL', street: 'Weg', houseNumber: '1', place: 'MUSTERSTADT', lat: 50 + n / 10, lng: 8, isOpen: true, e5: 1.759, e10: 1.699, diesel: 1.609, wholeDay: false, openingTimes: ZEITEN, overrides: [], ...mehr } });

function bau({ schluessel = true, favoriten = [], detail = {}, osm = [], eintraege = [], verzeichnis = [], vorher = {}, voll = false } = {}) {
  const w = { m: new Map(Object.entries(vorher)), anfragen: [], netz: true, haelt: null, ruf: [], detail, voll };
  const merke = { hole: k => w.m.get(k) ?? null, setze: (k, v) => { if (w.voll) throw new Error('voll'); if (v === null) w.m.delete(k); else w.m.set(k, v); } };
  w.preise = erzeugePreise({ merke, jetzt: () => nun, fetch: async u => {
    const weg = String(u).replace(/^.*\/json\//, '').replace(/&apikey=.*/, '');
    w.anfragen.push(weg);
    const antwort = () => { if (!w.netz) throw new Error('offline'); const id = /id=([^&]*)/.exec(weg)?.[1]; return { ok: true, status: 200, json: async () => (weg.startsWith('detail') ? w.detail[id] ?? detailAntwort(Number(id[7])) : { ok: true, prices: {} }) }; };
    if (w.haelt) { await w.haelt; }
    return antwort();
  } });
  w.voll = false;
  if (schluessel) w.preise.setzeSchluessel('12345678-1234-4234-8234-123456789012');
  for (const f of favoriten) w.preise.waehle(f);
  w.voll = voll;
  const k = new Map();
  w.app = {
    merke, preise: w.preise, zustand: { eintraege }, tankstellen: async () => verzeichnis,
    preislauf: { logos: () => ({}), neu: () => w.ruf.push('neu'), async ladeDropbox() { w.ruf.push('dropbox'); }, beobachte: f => { w.hoere = f; return () => { w.hoere = null; }; } },
    angaben: erzeugeAngaben({ speicher: { hole: async x => k.get(x) ?? null, setze: async (x, v) => { k.set(x, v); } }, dropbox: { verbunden: () => false }, hole: async () => packeAngaben(osm, '2027-10-01'), tankstellen: async () => verzeichnis, jetzt: () => nun }),
    ansichten: { tanken: { setzeTankstelle: s => w.ruf.push(['tankstelle', s.name, s.ort]) } }, waehle: n => w.ruf.push(`ansicht ${n}`), einstellungen: () => w.ruf.push('einstellungen'), zeichne: () => w.ruf.push('zeichne'),
  };
  w.oeffne = async (s, umfeld) => { oeffneStation(w.app, s, umfeld); w.d = document.body.children.filter(e => e.className === 'station').at(-1); await warte(); return w.d; };
  w.schliesse = d => d.feuere('close');
  w.text = (d = w.d) => d.text().replace(/\s+/g, ' ');
  w.teil = klasse => w.d.alle(e => (e.className ?? '').split(' ').includes(klasse))[0];
  w.knopf = wort => w.d.alle(e => e.tagName === 'button' && (e.text().replace(/\s+/g, ' ').trim() === wort || e.attrs['aria-label'] === wort))[0];
  w.warteBis = async sekunden => { nun += sekunden * 1000; takt?.(); await warte(); };
  return w;
}
const t = e => e.text().replace(/\s+/g, ' ').trim();
const merkeStand = (n, preise, vor = 0) => ({ 'tankbuch-preise-stand': JSON.stringify({ zeit: new Echt(2027, 9, 5, 17, 30).getTime() - vor, ids: [ID(n)], preise: { [ID(n)]: preise } }) });
const merkeDetail = (n, tage = 0, mehr = {}) => ({ 'tankbuch-preise-detail': JSON.stringify({ [ID(n)]: { zeit: new Echt(2027, 9, 5, 17, 30).getTime() - tage * 864e5, detail: { name: `Aral ${n}`, marke: 'ARAL', strasse: 'Weg 1', ort: 'Musterstadt', lat: 50, lon: 8, zeiten: [{ text: 'Mo-Fr', von: '06:00', bis: '22:30' }], sonder: [], rund: false, offen: true, e5: 1.7, e10: 1.6, diesel: 1.5, ...mehr } } }) });
const OFFEN = { offen: true, e5: 1.759, e10: 1.699, diesel: 1.609 };

// ------------------------------ Gemerktes
test('Gemerktes: unlesbare Uhrzeiten gelten als nicht gemerkt und werden neu geholt', async tt => {
  start(tt);
  for (const zeit of [{ von: 600, bis: '22:30' }, { von: '06:00', bis: {} }]) {
    const w = bau({ vorher: merkeDetail(1, 0, { zeiten: [{ text: 'Mo-Fr', ...zeit }] }) });
    await w.oeffne(ST(1));
    assert.match(w.text(), /Mo-Fr 6 bis 22:30 Uhr/);
    assert.deepEqual(w.anfragen, [`detail.php?id=${ID(1)}`]);
    await w.schliesse(w.d);
  }
});

// ------------------------------ Preise
test('Preise: alle drei Sorten, die bevorzugte hervorgehoben, mit Uhrzeit', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(1)], vorher: { ...merkeStand(1, OFFEN, 5 * 60000 - 1), ...merkeDetail(1, 1) } });
  await w.oeffne(ST(1));
  assert.match(w.text(), /Aral 1/);
  assert.match(w.text(), /Weg 1, Musterstadt/);
  const sorten = w.teil('drei-sorten').children;
  assert.deepEqual(sorten.map(t), ['Super E5 1,75 9 1,759', 'Super E10 1,69 9 1,699', 'Diesel 1,60 9 1,609']);
  assert.deepEqual(sorten.map(x => x.className ?? ''), ['', 'bevorzugt', '']);
  assert.match(t(w.teil('station-preise')), /Stand 17:25 Uhr/);
  await w.schliesse(w.d);
});
test('Preise: eine andere gezeigte Sorte wird hervorgehoben, nicht geführt heißt „–“', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(1)], vorher: { ...merkeStand(1, { ...OFFEN, e10: null }), ...merkeDetail(1, 0, { e10: null }) } });
  await w.oeffne(ST(1), { sorte: 'diesel' });
  assert.deepEqual(w.teil('drei-sorten').children.map(x => x.className ?? ''), ['', '', 'bevorzugt']);
  assert.match(t(w.teil('drei-sorten').children[1]), /Super E10 –/);
  await w.schliesse(w.d);
});
test('Preise: geschlossen zeigt den letzten gemeldeten Preis mit Uhrzeit', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(1)], vorher: { ...merkeStand(1, { offen: false, e5: null, e10: null, diesel: null }), ...merkeDetail(1, 1) } });
  await w.oeffne(ST(1));
  assert.match(t(w.teil('station-preise')), /Letzter gemeldeter Preis vom 04\.10\., 17:30 Uhr/);
  assert.match(t(w.teil('station-preise')), /1,600/);
  assert.match(t(w.teil('station-stand')), /^Geschlossen/);
  await w.schliesse(w.d);
  const leer = bau({ favoriten: [ST(2)], vorher: { ...merkeStand(2, { offen: false, e5: null, e10: null, diesel: null }), ...merkeDetail(2, 1, { e5: null, e10: null, diesel: null }) } });
  await leer.oeffne(ST(2));
  assert.equal(leer.teil('drei-sorten').children.filter(x => /–/.test(t(x))).length, 3);
  assert.doesNotMatch(t(leer.teil('station-preise')), /Letzter/);
  await leer.schliesse(leer.d);
});
test('Preise: neue Preise einer Favoritin erscheinen in der offenen Seite', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(1)], vorher: { ...merkeStand(1, OFFEN), ...merkeDetail(1) } });
  await w.oeffne(ST(1));
  nun += 60000;
  w.m.set('tankbuch-preise-stand', JSON.stringify({ zeit: nun, ids: [ID(1)], preise: { [ID(1)]: { ...OFFEN, e10: 1.649 } } }));
  w.hoere();
  assert.match(t(w.teil('drei-sorten')), /1,649/);
  await w.schliesse(w.d);
  assert.equal(w.hoere, null);
});
test('Stand: ein alter Stand behauptet nicht, dass gerade geöffnet ist', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(1)], vorher: { ...merkeStand(1, OFFEN, 2 * 36e5), ...merkeDetail(1, 1) } });
  await w.oeffne(ST(1));
  assert.equal(w.teil('station-stand').hidden, true);
  assert.match(t(w.teil('station-preise')), /Stand 15:30 Uhr/);
  await w.schliesse(w.d);
});

// ------------------------------ Öffnungszeiten
test('Öffnungszeiten: im Wortlaut, die heutige Zeile markiert, der Satz dazu', async tt => {
  start(tt);
  const w = bau({ detail: { [ID(1)]: detailAntwort(1, { overrides: ['13.04.2030, 15:00:00 - 13.11.2030, 15:00:00: geschlossen'] }) } });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.deepEqual(w.anfragen, [`detail.php?id=${ID(1)}`]);
  const z = w.teil('zeiten').children;
  assert.deepEqual(z.map(t), ['Mo-Fr 6 bis 22:30 Uhr', 'Samstag 7 bis 20 Uhr']);
  assert.match(t(w.teil('sondertage')), /13\.04\.2030/);
  await w.schliesse(w.d);
  const ohne = bau();
  await ohne.oeffne(ST(2, { ...OFFEN, zeit: nun }));
  assert.deepEqual(ohne.teil('zeiten').children.map(x => x.attrs['aria-current']), ['date', undefined]);
  assert.equal(t(ohne.teil('station-stand')), 'Geöffnet bis 22:30 Uhr');
  await ohne.schliesse(ohne.d);
});
test('Öffnungszeiten: gemerkter Stand ohne Netz, mit Datum, wenn er alt ist', async tt => {
  start(tt);
  const w = bau({ vorher: merkeDetail(1, 9) });
  w.netz = false;
  await w.oeffne(ST(1));
  assert.match(t(w.teil('zeiten')), /Mo-Fr 6 bis 22:30 Uhr/);
  assert.match(w.text(), /Öffnungszeiten vom 26\.09\.2027/);
  assert.match(w.text(), /Keine Verbindung zum Preisdienst/);
  await w.schliesse(w.d);
});
test('Öffnungszeiten: ohne Netz und ohne gemerkten Stand ein Satz und ein neuer Versuch', async tt => {
  start(tt);
  const w = bau();
  w.netz = false;
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.match(w.text(), /Keine Verbindung zum Preisdienst/);
  await w.warteBis(61);
  assert.equal(w.anfragen.length, 1, 'nicht jede Minute von selbst');
  w.netz = true;
  await w.knopf('Noch einmal versuchen').feuere('click');
  await warte();
  assert.match(t(w.teil('zeiten')), /Mo-Fr/);
  assert.equal(w.anfragen.length, 2);
  await w.schliesse(w.d);
});
test('Öffnungszeiten: keine gemeldet und rund um die Uhr', async tt => {
  start(tt);
  const w = bau({ detail: { [ID(1)]: detailAntwort(1, { openingTimes: [] }), [ID(2)]: detailAntwort(2, { openingTimes: [], wholeDay: true }) } });
  await w.oeffne(ST(1));
  assert.match(w.text(), /Öffnungszeiten.*nicht bekannt/);
  await w.schliesse(w.d);
  nun += 61000;
  await w.oeffne(ST(2));
  assert.equal(t(w.teil('station-stand')), 'Rund um die Uhr geöffnet');
  assert.doesNotMatch(w.text(), /Die Zeiten sind nicht bekannt/);
  await w.schliesse(w.d);
});
test('Anfrage: Minute belegt → Countdown, danach genau eine Anfrage, und so lange fragt sonst nichts', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(2)], vorher: { 'tankbuch-preise-anfrage': String(new Echt(2027, 9, 5, 17, 29, 40).getTime()) } });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.match(w.text(), /Öffnungszeiten kommen in 40 Sekunden/);
  await w.warteBis(39);
  assert.match(w.text(), /Öffnungszeiten kommen in 1 Sekunde\b/);
  assert.equal(w.anfragen.length, 0);
  nun += 1500;
  await w.preise.aktualisiere();
  assert.deepEqual(w.anfragen, [], 'die Preisansicht wartet, bis die Seite gefragt hat');
  takt(); await warte();
  assert.deepEqual(w.anfragen, [`detail.php?id=${ID(1)}`]);
  await w.warteBis(1); await w.warteBis(1);
  assert.equal(w.anfragen.length, 1);
  nun += 60000;
  await w.preise.aktualisiere();
  assert.equal(w.anfragen.length, 2, 'danach geht es weiter');
  await w.schliesse(w.d);
});
test('Anfrage: eine Favoritin mit frischem Stand kostet keine', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(1)], vorher: { ...merkeStand(1, OFFEN), ...merkeDetail(1) } });
  await w.oeffne(ST(1));
  await w.warteBis(6 * 60);
  assert.deepEqual(w.anfragen, []);
  await w.schliesse(w.d);
});
test('Anfrage: andere Tankstellen nach fünf Minuten, solange die Seite offen ist', async tt => {
  start(tt);
  const w = bau({ vorher: merkeDetail(1) });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.deepEqual(w.anfragen, []);
  await w.warteBis(4 * 60);
  assert.deepEqual(w.anfragen, []);
  await w.warteBis(61);
  assert.equal(w.anfragen.length, 1);
  await w.warteBis(60);
  assert.equal(w.anfragen.length, 1);
  await w.schliesse(w.d);
  assert.equal(takt, null);
  const alt = bau({ vorher: merkeDetail(1, 1) });
  await alt.oeffne(ST(1, { ...OFFEN, zeit: nun - 6 * 60000 }));
  assert.equal(alt.anfragen.length, 1);
  await alt.schliesse(alt.d);
});
test('Anfrage: im Hintergrund ruht sie', async tt => {
  start(tt);
  const w = bau({ vorher: merkeDetail(1) });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  document.visibilityState = 'hidden';
  await w.warteBis(10 * 60);
  document.visibilityState = 'visible';
  assert.deepEqual(w.anfragen, []);
  await w.schliesse(w.d);
});
test('Anfrage: die späte Antwort zur ersten Tankstelle landet nie auf der Seite der zweiten', async tt => {
  start(tt);
  let los;
  const w = bau({ detail: { [ID(1)]: detailAntwort(1, { openingTimes: [{ text: 'Sonntag', start: '01:00:00', end: '02:00:00' }], e10: 9.999 }) } });
  w.haelt = new Promise(r => { los = r; });
  const a = await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  await w.schliesse(a);
  w.haelt = null;
  const b = await w.oeffne(ST(2, { ...OFFEN, zeit: nun }));
  los(); await warte();
  assert.doesNotMatch(w.text(b), /Sonntag|9,99/);
  assert.match(w.text(b), /Öffnungszeiten kommen in 60 Sekunden/);
  nun += 60500;
  await w.preise.aktualisiere();
  takt(); await warte();
  assert.deepEqual(w.anfragen, [`detail.php?id=${ID(1)}`, `detail.php?id=${ID(2)}`]);
  assert.match(w.text(b), /Mo-Fr/);
  await w.schliesse(b);
});
test('Anfrage: geschlossen, während sie wartet → nichts bleibt gesperrt', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(2)], vorher: { 'tankbuch-preise-anfrage': String(new Echt(2027, 9, 5, 17, 29, 40).getTime()) } });
  await w.oeffne(ST(1));
  await w.schliesse(w.d);
  nun += 61000;
  await w.preise.aktualisiere();
  assert.equal(w.anfragen.length, 1);
});
test('Speicher voll und beschädigter Merkstand: die Seite öffnet trotzdem mit Preisen', async tt => {
  start(tt);
  for (const kaputt of ['{', '5', JSON.stringify({ [ID(1)]: { zeit: 'x' } }), JSON.stringify({ [ID(1)]: { zeit: 1, detail: { zeiten: [null] } } })]) {
    const w = bau({ vorher: { 'tankbuch-preise-detail': kaputt, 'tankbuch-preise-schluessel': '12345678-1234-4234-8234-123456789012' }, schluessel: false });
    w.voll = true;
    const setze = w.app.merke.setze;
    w.app.merke.setze = setze;
    await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
    assert.match(t(w.teil('drei-sorten')), /1,699/);
    await w.schliesse(w.d);
  }
});

// ------------------------------ Automat und Bezahlen
const OSM = mehr => ({ lat: 50.1, lon: 8, marke: 'aral', bar: null, girocard: null, kredit: null, kontaktlos: null, tankkarte: null, app: null, automat: null, rund: false, ...mehr });
const gemerkt = { ...merkeDetail(1) };
test('Automat: ja, nein, nicht bekannt, mit Herkunft', async tt => {
  start(tt);
  for (const [o, soll, herkunft] of [
    [OSM({ automat: true, rund: true }), /24 Stunden am Automaten Ja/, /Aus OpenStreetMap/],
    [OSM({ automat: true }), /Tankautomat vorhanden, Zeiten nicht bekannt/, /Aus OpenStreetMap/],
    [OSM({ automat: false }), /24 Stunden am Automaten Nein/, /Aus OpenStreetMap/],
    [OSM({ bar: true }), /24 Stunden am Automaten Nicht bekannt/, /^((?!Aus OpenStreetMap).)*$/],
  ]) {
    const w = bau({ osm: [o], vorher: gemerkt });
    await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
    const k = w.teil('automat');
    assert.match(t(k), soll); assert.match(t(k), herkunft);
    assert.equal(/\bmint\b/.test(k.className), Boolean(o.rund));
    await w.schliesse(w.d);
  }
});
test('Automat: „Rund um die Uhr geöffnet“ macht daraus kein Ja', async tt => {
  start(tt);
  const w = bau({ vorher: merkeDetail(1, 0, { rund: true, zeiten: [] }) });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.match(w.text(), /Rund um die Uhr geöffnet/);
  assert.match(t(w.teil('automat')), /Nicht bekannt/);
  await w.schliesse(w.d);
});
test('Bezahlen: Ja mit Haken, Nein als „kein …“, Unbekanntes fehlt', async tt => {
  start(tt);
  const w = bau({ osm: [OSM({ bar: false, girocard: true, kontaktlos: true, tankkarte: false, app: false, kredit: null })], vorher: gemerkt });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.deepEqual(w.teil('bezahlen').children.map(x => [t(x), x.className]), [['Girocard', ''], ['kontaktlos', ''], ['kein Bargeld', 'nein'], ['keine Tankkarte', 'nein'], ['keine App', 'nein']]);
  assert.match(w.text(), /OpenStreetMap-Mitwirkende/);
  await w.schliesse(w.d);
  const leer = bau({ vorher: gemerkt });
  await leer.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.equal(leer.teil('bezahlen'), undefined);
  assert.match(leer.text(), /Bezahlen Nicht bekannt/);
  await leer.schliesse(leer.d);
});
test('Angaben ergänzen: Ja, Nein und „?“ gelten sofort', async tt => {
  start(tt);
  const w = bau({ osm: [OSM({ bar: true, automat: true })], vorher: gemerkt });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  await w.knopf('Angaben ergänzen').feuere('click');
  const gruppen = () => w.d.alle(e => e.className === 'dreifach');
  assert.deepEqual(gruppen().map(g => t(g).replace(/ Ja.*/, '')), ['24 Stunden am Automaten', 'Bargeld', 'Girocard', 'Kreditkarte', 'kontaktlos', 'Tankkarte', 'App']);
  const knopf = (g, n) => gruppen()[g].alle(e => e.tagName === 'button')[n];
  assert.deepEqual([0, 1, 2].map(n => knopf(1, n).attrs['aria-pressed']), ['false', 'false', 'true']);
  const feld = knopf(1, 1);
  await feld.feuere('click'); await warte();
  assert.equal(knopf(1, 1), feld, 'der angetippte Knopf bleibt derselbe');
  assert.deepEqual([0, 1, 2].map(n => knopf(1, n).attrs['aria-pressed']), ['false', 'true', 'false']);
  assert.match(t(w.teil('bezahlen')), /kein Bargeld/);
  assert.match(w.text(), /Von dir ergänzt/);
  await knopf(0, 0).feuere('click'); await warte();
  assert.match(t(w.teil('automat')), /24 Stunden am Automaten Ja/);
  await knopf(1, 2).feuere('click'); await warte();
  assert.match(t(w.teil('bezahlen')), /Bargeld/);
  assert.doesNotMatch(t(w.teil('bezahlen')), /kein Bargeld/);
  assert.deepEqual(w.app.angaben.eigene(ST(1)), { automat: true });
  await w.schliesse(w.d);
});
test('Angaben: zwei Tankstellen derselben Marke nebeneinander bleiben getrennt', async tt => {
  start(tt);
  const w = bau({ vorher: gemerkt }), nah = ST(2, { lat: 50.1004 });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  await w.knopf('Angaben ergänzen').feuere('click');
  await w.d.alle(e => e.className === 'dreifach')[1].alle(e => e.tagName === 'button')[1].feuere('click'); await warte();
  await w.schliesse(w.d);
  await w.oeffne({ ...nah, ...OFFEN, zeit: nun });
  assert.doesNotMatch(w.text(), /kein Bargeld/);
  await w.schliesse(w.d);
});

// ------------------------------ Favoriten
test('Stern: wählt, entfernt und stellt Alarm und Rabatt beim Versehen wieder her', async tt => {
  start(tt);
  const w = bau({ vorher: gemerkt });
  let zu = 0;
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }), { beimSchliessen: () => zu++ });
  const stern = () => w.d.alle(e => e.attrs['aria-pressed'] !== undefined && /Favorit/.test(e.attrs['aria-label'] ?? ''))[0];
  assert.equal(stern().attrs['aria-pressed'], 'false');
  assert.doesNotMatch(w.text(), /Preisalarm/);
  await stern().feuere('click');
  assert.deepEqual(w.preise.einstellungen().tankstellen.map(x => x.id), [ID(1)]);
  assert.equal(stern().attrs['aria-pressed'], 'true');
  assert.match(w.text(), /Preisalarm/);
  const alarm = w.d.alle(e => e.name === 'alarm')[0];
  alarm.value = '1,659'; await alarm.feuere('change');
  assert.equal(w.preise.einstellungen().tankstellen[0].alarm, 1.659);
  const rabatt = w.d.alle(e => e.name === 'rabatt')[0];
  rabatt.value = '99'; await rabatt.feuere('change');
  assert.match(meldung.textContent, /Der Rabatt passt nicht/);
  rabatt.value = '2'; await rabatt.feuere('change');
  assert.equal(w.preise.einstellungen().tankstellen[0].rabatt, 2);
  await stern().feuere('click');
  assert.deepEqual(w.preise.einstellungen().tankstellen, []);
  assert.doesNotMatch(w.text(), /Preisalarm/);
  await stern().feuere('click');
  assert.deepEqual(w.preise.einstellungen().tankstellen.map(x => [x.alarm, x.rabatt]), [[1.659, 2]]);
  assert.ok(w.ruf.includes('neu') && w.ruf.includes('dropbox'));
  await w.schliesse(w.d);
  assert.equal(zu, 1);
  assert.ok(w.ruf.includes('zeichne'));
});
test('Stern: beim elften eine Meldung, sonst nichts', async tt => {
  start(tt);
  const w = bau({ favoriten: Array.from({ length: 10 }, (_, i) => ({ ...ST(2), id: `fav-${i}` })), vorher: gemerkt });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  const stern = w.d.alle(e => e.attrs['aria-pressed'] !== undefined && /Favorit/.test(e.attrs['aria-label'] ?? ''))[0];
  await stern.feuere('click');
  assert.match(meldung.textContent, /schon zehn Tankstellen/);
  assert.equal(stern.attrs['aria-pressed'], 'false');
  assert.equal(w.preise.einstellungen().tankstellen.length, 10);
  await w.schliesse(w.d);
});

// ------------------------------ Entfernung, Route, Hier tanken, ohne Schlüssel
test('Entfernung nur, wenn der Standort gerade bekannt ist', async tt => {
  start(tt);
  const w = bau({ vorher: gemerkt });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.doesNotMatch(w.text(), /km/);
  await w.schliesse(w.d);
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }), { pos: { lat: 50.12, lon: 8 } });
  assert.match(w.text(), /2,2 km entfernt/);
  await w.schliesse(w.d);
});
test('Route in Apple Karten', async tt => {
  start(tt);
  const w = bau({ vorher: gemerkt });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  const a = w.d.alle(e => e.tagName === 'a')[0];
  assert.equal(a.attrs.href, 'https://maps.apple.com/?daddr=50.1,8&dirflg=d');
  assert.equal(a.attrs.rel, 'noopener');
  await w.schliesse(w.d);
});
test('Hier tanken: setzt die Tankstelle und öffnet Tanken', async tt => {
  start(tt);
  const w = bau({ vorher: gemerkt });
  let zu = 0;
  const d = await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  d.close = () => zu++;
  await w.knopf('Hier tanken').feuere('click');
  assert.equal(zu, 1);
  assert.deepEqual(w.ruf.filter(x => Array.isArray(x) || /ansicht/.test(x)), [['tankstelle', 'Aral 1', 'Musterstadt'], 'ansicht tanken']);
  await w.schliesse(w.d);
});
test('Hier tanken: früherer Name, sonst Verzeichnis, sonst Tankerkönig', () => {
  const s = ST(1), V = (n, m = 0, ort = 'Musterstadt') => ({ name: n, ort, lat: 50.1 + m / 111195, lon: 8 });
  const E = (tankstelle, mehr = {}) => tank('2027-09-01', '12:00', 15000, { tankstelle, ort: 'Musterstadt', ...mehr });
  assert.deepEqual(tankname(s, [], []), { name: 'Aral 1', ort: 'Musterstadt' });
  assert.deepEqual(tankname(s, [], [V('Aral', 30)]), { name: 'Aral', ort: 'Musterstadt' });
  assert.deepEqual(tankname(s, [E('Aral Muster')], [V('Aral', 30)]), { name: 'Aral Muster', ort: 'Musterstadt' });
  assert.deepEqual(tankname(s, [E('Aral Muster'), E('Aral')], [V('Aral', 30)]), { name: 'Aral', ort: 'Musterstadt' }, 'der Name aus dem Verzeichnis, wenn dort so getankt wurde');
  assert.deepEqual(tankname(s, [E('Aral Muster', { geloescht: true })], [V('Aral', 30)]), { name: 'Aral', ort: 'Musterstadt' });
  assert.deepEqual(tankname(s, [E('Shell')], []), { name: 'Aral 1', ort: 'Musterstadt' });
  assert.deepEqual(tankname(s, [E('Aral', { ort: 'Anderswo' })], []), { name: 'Aral 1', ort: 'Musterstadt' });
  assert.deepEqual(tankname(s, [E('Aral Nord')], [V('Aral Nord', 4000), V('Aral Süd', 10)]), { name: 'Aral Süd', ort: 'Musterstadt' }, 'zwei derselben Marke im Ort: nicht die andere');
  assert.deepEqual(tankname({ ...s, marke: '', name: 'Tankstelle Nord' }, [E('Bei Müller')], []), { name: 'Tankstelle Nord', ort: 'Musterstadt' }, 'ohne Marke zählt nur derselbe Name');
});
test('Ohne Schlüssel: Name, Ort, Automat und Bezahlen, keine Anfrage und der Weg zum Schlüssel', async tt => {
  start(tt);
  const w = bau({ schluessel: false, osm: [OSM({ bar: true, automat: true, rund: true })] });
  await w.oeffne({ id: '50.1/8', name: 'Aral', marke: '', strasse: '', ort: 'Musterstadt', lat: 50.1, lon: 8, offen: null }, { pos: { lat: 50.12, lon: 8 } });
  assert.deepEqual(w.anfragen, []);
  assert.match(w.text(), /Aral Musterstadt 2,2 km entfernt/);
  assert.match(t(w.teil('automat')), /Ja/);
  assert.equal(w.teil('drei-sorten'), undefined);
  assert.equal(w.d.alle(e => /Favorit/.test(e.attrs['aria-label'] ?? '')).length, 0);
  let zu = 0;
  w.d.close = () => zu++;
  await w.knopf('Schlüssel eintragen').feuere('click');
  assert.deepEqual([zu, w.ruf.includes('einstellungen')], [1, true]);
  await w.warteBis(600);
  assert.deepEqual(w.anfragen, []);
  await w.schliesse(w.d);
});
test('Ohne Schlüssel gilt eine eigene Angabe auch, wenn später über Tankerkönig geöffnet wird', async tt => {
  start(tt);
  const w = bau({ schluessel: false, verzeichnis: [{ name: 'Aral', ort: 'Musterstadt', lat: 50.1, lon: 8 }] });
  await w.app.angaben.lade();
  await w.oeffne({ id: '50.1/8', name: 'Aral', marke: '', strasse: '', ort: 'Musterstadt', lat: 50.1, lon: 8, offen: null });
  await w.knopf('Angaben ergänzen').feuere('click');
  await w.d.alle(e => e.className === 'dreifach')[1].alle(e => e.tagName === 'button')[1].feuere('click'); await warte();
  await w.schliesse(w.d);
  w.preise.setzeSchluessel('12345678-1234-4234-8234-123456789012');
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun, lat: 50.1008 }));
  assert.match(w.text(), /kein Bargeld/);
  await w.schliesse(w.d);
});

// ------------------------------ Rabattkarte
test('Rabatt: je Sorte klein der Preis mit Rabatt, dazu ein Satz, und beides sofort nach dem Eintragen', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(1)], vorher: merkeDetail(1, 0, { ...OFFEN, diesel: null }) }), sorten = () => w.teil('drei-sorten').children.map(t), satz = /Groß steht der Preis an der Säule, grün der mit deinem Rabatt von (\S+) Cent je Liter\./;
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun, diesel: null }));
  assert.doesNotMatch(w.text(), satz); assert.doesNotMatch(sorten().join(), /Rabatt/);
  const feld = w.d.alle(e => e.name === 'rabatt')[0];
  feld.value = '1,5'; await feld.feuere('change');
  assert.match(sorten()[0], /1,759 mit Rabatt .*1,744$/); assert.match(sorten()[1], /1,699 mit Rabatt .*1,684$/); assert.match(sorten()[2], /Diesel –$/);
  assert.equal(w.text().match(satz)[1], '1,5');
  feld.value = '1'; await feld.feuere('change'); assert.equal(w.text().match(satz)[1], '1');
  const stern = w.d.alle(e => e.attrs['aria-label'] === 'Favorit')[0];
  await stern.feuere('click'); assert.doesNotMatch(sorten().join(), /Rabatt/); assert.doesNotMatch(w.text(), satz);
  await stern.feuere('click'); assert.match(sorten()[0], /mit Rabatt/);
  await w.schliesse(w.d);
});
test('Rabatt: die Erklärung sagt, wo er zählt und wo nicht', async tt => {
  start(tt);
  const w = bau({ favoriten: [ST(1)], vorher: merkeDetail(1) });
  await w.oeffne(ST(1, { ...OFFEN, zeit: nun }));
  assert.match(w.text(), /Beim Vergleichen zählt der Preis mit Rabatt\. Preisalarm, Preisverlauf und Widget nehmen den Preis an der Säule\./);
  await w.schliesse(w.d);
});
