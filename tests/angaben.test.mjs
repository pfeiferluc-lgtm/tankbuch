import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ausOsm, fuehreZusammen, leseAngaben, ordneZu, packeAngaben, PUNKTE, vereine } from '../docs/js/kern/angaben.js';
import { erzeugeAngaben } from '../docs/js/angaben.js';
import { Konflikt } from '../docs/js/dropbox.js';

const LAT = 1 / 111195;   // ein Meter nach Norden
const bei = (meter, mehr = {}) => ({ lat: 50 + meter * LAT, lon: 8, marke: 'ARAL', name: 'Aral', ...mehr });
const osm = (meter, mehr = {}) => ({ lat: 50 + meter * LAT, lon: 8, marke: 'aral', bar: null, girocard: null, kredit: null, kontaktlos: null, tankkarte: null, app: null, automat: null, rund: false, ...mehr });
const p = o => Object.fromEntries(Object.entries(o).map(([k, v]) => ['payment:' + k, v]));

test('OSM: nur ausdrückliche Einträge zählen', () => {
  assert.deepEqual(Object.keys(PUNKTE), ['bar', 'girocard', 'kredit', 'kontaktlos', 'tankkarte', 'app']);
  const probe = (tags, punkt, soll) => assert.equal(ausOsm(tags)[punkt], soll, JSON.stringify(tags));
  for (const [tags, punkt, soll] of [
    [p({ cash: 'yes' }), 'bar', true], [p({ cash: 'no' }), 'bar', false], [p({ cash: 'limited' }), 'bar', null], [p({ cash: 'only' }), 'bar', true], [{}, 'bar', null], [p({ coins: 'yes' }), 'bar', null],
    [p({ girocard: 'yes' }), 'girocard', true], [p({ debit_cards: 'yes' }), 'girocard', true], [p({ girocard: 'no' }), 'girocard', false], [p({ girocard: 'yes', debit_cards: 'no' }), 'girocard', null], [p({ girocard: 'no', debit_cards: 'yes' }), 'girocard', null], [p({ maestro: 'yes' }), 'girocard', null],
    [p({ credit_cards: 'yes' }), 'kredit', true], [p({ visa: 'yes' }), 'kredit', true], [p({ mastercard: 'yes' }), 'kredit', true], [p({ credit_cards: 'no' }), 'kredit', false], [p({ visa: 'no' }), 'kredit', null], [p({ visa: 'no', mastercard: 'no' }), 'kredit', false], [p({ credit_cards: 'yes', visa: 'no' }), 'kredit', null], [p({ credit_cards: 'no', visa: 'yes' }), 'kredit', null],
    [p({ contactless: 'yes' }), 'kontaktlos', true], [p({ contactless: 'no' }), 'kontaktlos', false],
    [p({ dkv: 'yes' }), 'tankkarte', true], [p({ uta: 'yes', dkv: 'no' }), 'tankkarte', true], [p({ fuel_cards: 'yes' }), 'tankkarte', true], [p({ dkv: 'no' }), 'tankkarte', null], [p({ fuel_cards: 'no' }), 'tankkarte', false], [p({ fuel_cards: 'no', dkv: 'yes' }), 'tankkarte', null],
    [p({ app: 'yes' }), 'app', true], [p({ app: 'no' }), 'app', false], [p({ apple_pay: 'yes' }), 'app', null],
    [{ automated: 'yes' }, 'automat', true], [{ automated: 'no' }, 'automat', false], [{ automated: 'vielleicht' }, 'automat', null], [{ opening_hours: '24/7' }, 'automat', null],
    [{ automated: 'yes', opening_hours: '24/7' }, 'rund', true], [{ automated: 'yes', opening_hours: 'Mo-Su 06:00-22:00' }, 'rund', false], [{ automated: 'yes' }, 'rund', false],
  ]) probe(tags, punkt, soll);
});

test('Zuordnen: gleiche Marke bis 150 m, andere bis 60 m', () => {
  const trifft = (l, s) => ordneZu(l, s) !== null;
  assert.equal(trifft([osm(140)], bei(0)), true);
  assert.equal(trifft([osm(160)], bei(0)), false);
  assert.equal(trifft([osm(59, { marke: 'shell' })], bei(0)), true);
  assert.equal(trifft([osm(61, { marke: 'shell' })], bei(0)), false);
  assert.equal(trifft([osm(59, { marke: 'frei' })], bei(0, { marke: '', name: 'Tankstelle Nord' })), true);
  assert.equal(trifft([osm(61, { marke: 'frei' })], bei(0, { marke: '', name: 'Tankstelle Nord' })), false, 'zweimal unbekannt ist keine gleiche Marke');
  assert.equal(trifft([], bei(0)), false);
});
test('Zuordnen: gleiche Marke geht vor, zwei gleich gut mögliche gelten als unbekannt', () => {
  const a = osm(100), s = osm(40, { marke: 'shell' });
  assert.equal(ordneZu([s, a], bei(0)), a);
  assert.equal(ordneZu([osm(40), osm(-45)], bei(0)), null);
  assert.equal(ordneZu([osm(40, { marke: 'shell' }), osm(-45, { marke: 'frei' })], bei(0)), null);
  const nah = osm(10);
  assert.equal(ordneZu([osm(-80), nah], bei(0)), nah);
  const genau = osm(2, { marke: 'frei' });
  assert.equal(ordneZu([osm(120), genau], bei(0)), genau, 'fast dieselbe Stelle geht vor');
});

test('Packen und Lesen: verlustfrei, ohne Angabe nur Nachbarn und Zwillinge', () => {
  const voll = osm(0, { bar: true, girocard: false, kredit: true, kontaktlos: null, tankkarte: true, app: false, automat: true, rund: true });
  const nachbar = osm(200, { marke: 'shell' }), fern = osm(5000, { marke: 'jet' }), zwillingA = osm(9000), zwillingB = osm(9120), fremd = osm(9100, { marke: 'frei' });
  const j = JSON.parse(JSON.stringify(packeAngaben([voll, nachbar, fern, zwillingA, zwillingB, fremd], '2026-12-01')));
  assert.equal(j.format, 'angaben-1');
  const l = leseAngaben(j), rund5 = x => Math.round(x * 1e5) / 1e5;
  assert.deepEqual(l.map(x => [x.lat, x.lon, x.marke]), [voll, nachbar, zwillingA, zwillingB].map(x => [rund5(x.lat), 8, x.marke]));
  assert.deepEqual({ ...l[0], lat: 0 }, { ...voll, lat: 0 });
  assert.deepEqual({ ...l[1], lat: 0 }, { ...nachbar, lat: 0 });
});
test('Lesen: fremdes Format und kaputte Zeilen', () => {
  for (const j of [null, {}, { format: 'angaben-2', marken: [], liste: [] }, { format: 'angaben-1' }, { format: 'angaben-1', marken: ['aral'], liste: 'x' }]) assert.deepEqual(leseAngaben(j), []);
  assert.deepEqual(leseAngaben({ format: 'angaben-1', marken: ['aral'], liste: [[5000000, 800000, 0, 2], null, [5000000, 800000, 4, 2], ['x', 800000, 0, 2], [5000000, 800000, 0, -1], [5000000, 800000, 0, 1e9]] }).length, 1);
});

test('Vereinen: eigene Angaben gehen vor, „?“ gibt OpenStreetMap frei', () => {
  const v = vereine(osm(0, { bar: true, kredit: false, automat: true, rund: true }), { bar: false, app: true });
  assert.deepEqual(v.bar, { wert: false, quelle: 'eigen' });
  assert.deepEqual(v.app, { wert: true, quelle: 'eigen' });
  assert.deepEqual(v.kredit, { wert: false, quelle: 'osm' });
  assert.deepEqual(v.girocard, { wert: null, quelle: null });
  assert.deepEqual([v.automat, v.rund], [{ wert: true, quelle: 'osm' }, true]);
  assert.deepEqual(vereine(null, null).automat, { wert: null, quelle: null });
  assert.equal(vereine(osm(0, { automat: true, rund: true }), { automat: true }).rund, true);
});
const E = (lat, geaendert, werte = { bar: true }) => ({ lat, lon: 8, marke: 'aral', werte, geaendert });
test('Zusammenführen: je Tankstelle die neuere Fassung, gelöschte kommen nicht zurück', () => {
  const alt = E(50, '2026-12-01T10:00:00.000Z'), neu = E(50, '2026-12-02T10:00:00.000Z', {}), b = E(51, '2026-12-01T10:00:00.000Z');
  assert.deepEqual(fuehreZusammen([alt], [neu, b]), [neu, b]);
  assert.deepEqual(fuehreZusammen([neu, b], [alt]), [neu, b]);
  assert.deepEqual(fuehreZusammen([], []), []);
});

// ------------------------------ Ablage auf dem Gerät und in der Dropbox
const TEXT = o => new TextEncoder().encode(JSON.stringify(o));
function bau({ liste = [], verzeichnis = [], verbunden = true, datei = null, netz = true, vorher = null, geht = true } = {}) {
  const w = { uhr: Date.parse('2026-12-01T10:00:00Z'), k: new Map(vorher ? [['angaben', vorher]] : []), datei, rev: 1, geholt: 0, netz, verbunden, vorSchreiben: null, schreiben: 0, geladen: 0 };
  w.neu = () => erzeugeAngaben({
    speicher: { hole: async k => w.k.get(k) ?? null, setze: async (k, v) => { if (!geht) throw new Error('voll'); w.k.set(k, JSON.parse(JSON.stringify(v))); } },
    dropbox: { verbunden: () => w.verbunden, async lade() { w.geladen++; if (!w.netz) throw new Error('kein Netz'); return w.datei && { bytes: w.datei, rev: String(w.rev) }; },
      async schreibe(pfad, b, rev) { w.vorSchreiben?.(); w.vorSchreiben = null; if (!w.netz) throw new Error('kein Netz'); if ((w.datei ? String(w.rev) : null) !== rev) throw new Konflikt('anders'); assert.equal(pfad, '/Tankstellen/angaben.json'); w.schreiben++; w.datei = b; w.rev++; return { rev: String(w.rev) }; } },
    hole: async () => { w.geholt++; if (!w.netz) throw new Error('kein Netz'); return packeAngaben(liste, '2026-12-01'); },
    tankstellen: async () => w.verzeichnis?.() ?? verzeichnis, jetzt: () => w.uhr,
  });
  w.inhalt = () => JSON.parse(new TextDecoder().decode(w.datei));
  return w;
}
const T = (meter, id, mehr = {}) => bei(meter, { id, ...mehr });
const V = (meter, mehr = {}) => ({ lat: Math.round((50 + meter * LAT) * 1e4) / 1e4, lon: 8, name: 'Aral', ort: 'Ort', ...mehr });

test('Laden: OpenStreetMap erst beim ersten Mal und nur einmal', async () => {
  const w = bau({ liste: [osm(0, { bar: true })], verzeichnis: [V(0)] }), a = w.neu();
  assert.equal(w.geholt, 0);
  assert.equal(a.fuer(T(0, 'x')).bar.wert, null);
  await Promise.all([a.lade(), a.lade()]);
  await a.lade();
  assert.equal(w.geholt, 1);
  assert.deepEqual(a.fuer(T(20, 'x')).bar, { wert: true, quelle: 'osm' });
});
test('Laden: ohne Netz gelten die eigenen Angaben weiter, beim nächsten Mal wird neu geholt', async () => {
  const w = bau({ liste: [osm(0, { bar: true })], netz: false, vorher: { format: 'tankbuch-angaben-1', liste: [{ ...E(50, '2026-12-01T09:00:00.000Z', { app: true }), id: 'x' }] } }), a = w.neu();
  await a.lade();
  assert.deepEqual(a.fuer(T(0, 'x')).app, { wert: true, quelle: 'eigen' });
  assert.equal(a.fuer(T(0, 'x')).bar.wert, null);
  w.netz = true;
  await a.lade();
  assert.equal(a.fuer(T(0, 'x')).bar.wert, true);
});
test('Laden: ein leeres Verzeichnis gilt nicht als geladen', async () => {
  const w = bau({ verbunden: false, liste: [osm(0, { bar: true })] }), leer = [];
  let verzeichnis = leer;
  w.verzeichnis = () => verzeichnis;
  const a = w.neu();
  await a.lade();
  verzeichnis = [V(0), V(120)];
  await a.lade();
  await a.merke(verzeichnis[0], { app: true });
  assert.equal(a.eigene(verzeichnis[0]).app, true);
  assert.deepEqual(a.eigene(verzeichnis[1]), {}, 'nicht bei der Nachbarin');
  await a.lade();
  assert.equal(w.geholt, 2);
});
test('Merken: auf dem Gerät und in der Dropbox, „?“ bleibt als neuere Fassung stehen', async () => {
  const w = bau(), a = w.neu();
  await a.lade();
  await a.merke(T(0, 'x'), { bar: true, app: false, kredit: null });
  assert.deepEqual(a.eigene(T(0, 'x')), { bar: true, app: false });
  assert.equal(w.inhalt().format, 'tankbuch-angaben-1');
  assert.deepEqual(w.inhalt().liste.map(e => [e.lat, e.lon, e.marke, e.werte, e.geaendert]), [[50, 8, 'aral', { bar: true, app: false }, '2026-12-01T10:00:00.000Z']]);
  assert.deepEqual(w.k.get('angaben'), w.inhalt());
  await a.merke(T(0, 'x'), { bar: null, app: null });
  assert.deepEqual(a.eigene(T(0, 'x')), {});
  assert.deepEqual(w.inhalt().liste.map(e => [e.werte, e.geaendert > '2026-12-01T10:00:00.000Z']), [[{}, true]]);
  const b = w.neu();
  await b.lade();
  assert.deepEqual(b.eigene(T(0, 'x')), {});
});
test('Merken: ohne Dropbox und bei vollem Speicher gilt es trotzdem', async () => {
  const w = bau({ verbunden: false }), a = w.neu();
  await a.merke(T(0, 'x'), { bar: true });
  assert.deepEqual([w.geladen, w.schreiben, w.k.get('angaben').liste.length], [0, 0, 1]);
  const voll = bau({ geht: false, verbunden: false }), b = voll.neu();
  await b.merke(T(0, 'x'), { bar: true });
  assert.equal(b.fuer(T(0, 'x')).bar.wert, true);
});
test('Merken vor dem Laden: was schon auf dem Gerät steht, geht nicht verloren', async () => {
  const w = bau({ verbunden: false, vorher: { format: 'tankbuch-angaben-1', liste: [E(52, '2026-11-01T09:00:00.000Z')] } });
  await w.neu().merke(T(0, 'x'), { bar: true });
  assert.equal(w.k.get('angaben').liste.length, 2);
});
test('Abgleich: zwei Geräte, Konflikt beim Schreiben, kein Schreiben ohne Änderung', async () => {
  const w = bau({ datei: TEXT({ format: 'tankbuch-angaben-1', liste: [E(51, '2026-11-01T09:00:00.000Z')] }) }), a = w.neu();
  await a.lade();
  assert.equal(await a.gleicheAb(), true);
  assert.equal(w.schreiben, 0);
  assert.equal(await a.gleicheAb(), false);
  w.vorSchreiben = () => { w.datei = TEXT({ format: 'tankbuch-angaben-1', liste: [E(51, '2026-11-01T09:00:00.000Z'), E(53, '2026-11-30T09:00:00.000Z')] }); w.rev++; };
  await a.merke(T(0, 'x'), { bar: true });
  assert.deepEqual(w.inhalt().liste.map(e => e.lat), [51, 50, 53]);
  assert.equal(w.schreiben, 1);
});
test('Abgleich: ohne Netz bleibt es auf dem Gerät und kommt beim nächsten Mal nach', async () => {
  const w = bau(), a = w.neu();
  await a.lade();
  w.netz = false;
  await a.merke(T(0, 'x'), { bar: true });
  assert.equal(w.datei, null);
  w.netz = true;
  await a.gleicheAb();
  assert.equal(w.inhalt().liste.length, 1);
});
test('Abgleich: eine unlesbare Datei in der Dropbox wird nicht überschrieben', async () => {
  for (const kaputt of [new TextEncoder().encode('{'), TEXT({ format: 'anders', liste: [] }), TEXT({ format: 'tankbuch-angaben-1', liste: 'x' })]) {
    const w = bau({ datei: kaputt }), a = w.neu();
    await a.merke(T(0, 'x'), { bar: true });
    assert.equal(w.datei, kaputt);
    assert.equal(a.eigene(T(0, 'x')).bar, true);
  }
});
test('Beschädigte eigene Angaben werden einzeln übergangen', async () => {
  const w = bau({ verbunden: false, vorher: { format: 'tankbuch-angaben-1', liste: [null, { lat: 'x' }, { ...E(50, 'kein Datum') }, { ...E(50, '2026-11-01T09:00:00.000Z', { bar: 'ja', app: true, fremd: true }) }] } }), a = w.neu();
  await a.lade();
  assert.deepEqual(a.eigene(bei(0)), { app: true });
  for (const vorher of [5, 'x', { format: 'anders', liste: [] }]) { const x = bau({ verbunden: false, vorher }).neu(); await x.lade(); assert.deepEqual(x.eigene(bei(0)), {}); }
});

test('Eigene Angaben: dieselbe Tankstelle aus Verzeichnis und von Tankerkönig, 90 m versetzt', async () => {
  const verzeichnis = [V(0)], ausVerzeichnis = bau({ verbunden: false, verzeichnis }), a = ausVerzeichnis.neu();
  await a.lade();
  await a.merke(verzeichnis[0], { bar: true });
  assert.equal(a.eigene(T(90, 'x')).bar, true);
  await a.merke(T(90, 'x'), { bar: true, app: true });
  assert.equal(ausVerzeichnis.k.get('angaben').liste.length, 1, 'dieselbe Angabe, kein zweiter Satz');
  assert.equal(a.eigene(verzeichnis[0]).app, true);
  const b = bau({ verbunden: false, verzeichnis }).neu();
  await b.lade();
  await b.merke(T(90, 'x'), { bar: true });
  assert.equal(b.eigene(verzeichnis[0]).bar, true);
});
test('Eigene Angaben: zwei Tankstellen derselben Marke nebeneinander bleiben getrennt', async () => {
  // Mit Kennung entscheidet die Kennung, auch im selben Abstand.
  const a = bau({ verbunden: false }).neu();
  await a.lade();
  await a.merke(T(0, 'west'), { bar: false });
  assert.deepEqual(a.eigene(T(60, 'ost')), {});
  assert.deepEqual(a.eigene(T(3, 'ost')), {});
  assert.equal(a.eigene(T(40, 'west')).bar, false);
  // Ohne Kennung: zwei Einträge im Verzeichnis.
  const verzeichnis = [V(0), V(120)], b = bau({ verbunden: false, verzeichnis }).neu();
  await b.lade();
  await b.merke(verzeichnis[0], { bar: false });
  assert.deepEqual(b.eigene(verzeichnis[1]), {});
  assert.deepEqual(b.eigene(T(125, 'ost')), {});
  assert.equal(b.eigene(T(5, 'west')).bar, false);
  // Das Verzeichnis kennt nur eine Seite, OpenStreetMap beide.
  const c = bau({ verbunden: false, verzeichnis: [V(0)], liste: [osm(0), osm(80)] }).neu();
  await c.lade();
  await c.merke(V(0), { bar: false });
  assert.deepEqual(c.eigene(T(82, 'ost')), {});
  assert.equal(c.eigene(T(10, 'west')).bar, false);
  // Genau dazwischen weiß es niemand.
  assert.deepEqual(c.eigene(T(40, 'mitte')), {});
});
test('Eigene Angaben: zwei Kennungen am selben Punkt überschreiben einander nicht', async () => {
  const w = bau(), a = w.neu();
  await a.lade();
  await a.merke(T(0, 'a'), { bar: true });
  w.uhr += 1000;
  await a.merke(T(0, 'b'), { bar: false });
  assert.deepEqual([a.eigene(T(0, 'a')), a.eigene(T(0, 'b'))], [{ bar: true }, { bar: false }]);
  const b = w.neu();
  await b.lade(); await b.gleicheAb();
  assert.deepEqual([b.eigene(T(0, 'a')), b.eigene(T(0, 'b'))], [{ bar: true }, { bar: false }]);
});
test('Zusammenführen: bekommt ein Eintrag seine Kennung, bleibt die Fassung ohne Kennung nicht daneben stehen', () => {
  const ohne = E(50, '2026-12-01T10:00:00.000Z'), mitId = { ...E(50, '2026-12-02T10:00:00.000Z', {}), id: 'a' }, zweite = { ...E(50, '2026-12-01T12:00:00.000Z'), id: 'b' };
  assert.deepEqual(fuehreZusammen([ohne, zweite], [mitId]), [zweite, mitId]);
  assert.deepEqual(fuehreZusammen([mitId], [ohne]), [mitId]);
  const neuer = E(50, '2026-12-03T10:00:00.000Z');
  assert.deepEqual(fuehreZusammen([mitId], [neuer]), [mitId, neuer], 'eine neuere ohne Kennung bleibt und gilt');
});
test('OpenStreetMap: die Nachbarin ohne Angaben verhindert eine falsche Zuordnung', async () => {
  const a = bau({ verbunden: false, liste: [osm(0, { bar: false }), osm(80)] }).neu();
  await a.lade();
  assert.equal(a.fuer(T(5, 'west')).bar.wert, false);
  assert.equal(a.fuer(T(78, 'ost')).bar.wert, null);
  assert.equal(a.fuer(T(40, 'mitte')).bar.wert, null);
});
