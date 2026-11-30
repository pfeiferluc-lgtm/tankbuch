import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq, ok } from 'node:assert/strict';
import assert from 'node:assert/strict';
import { entpacke, frageStandort, vorschlaege } from '../docs/js/tankstellen.js';
import { neuesFormular, pruefeVorschlag, setze } from '../docs/js/ansicht/formular.js';

// Grundpunkt 50,0000 N 7,8000 O. 0,001 Grad Breite sind rund 111 m.
const punkt = (nord, ost = 0) => ({ lat: 50 + nord / 111195, lon: 7.8 + ost / (111195 * Math.cos(50 * Math.PI / 180)) });
const L = [{ name: 'C', ort: 'Cdorf', ...punkt(5000) }, { name: 'B', ort: 'Bdorf', ...punkt(900, 300) }, { name: 'A', ort: 'Adorf', ...punkt(0) }];
const P = punkt(150), P300 = punkt(0, 300), WEIT_WEG = { lat: 48.1, lon: 11.6 };
const Z = [{ name: 'X', ort: 'Xdorf' }, { name: 'Y', ort: 'Ydorf' }];

test('bis 200 m vorausgewählt, bis 1 km zur Auswahl, nach Abstand', () => {
  eq(vorschlaege(L, P, []).vorauswahl.name, 'A');
  eq(vorschlaege(L, P300, []).vorauswahl, null);
  eq(vorschlaege(L, P300, []).auswahl.length, 2);
  deepEq(vorschlaege(L, P300, []).auswahl.map(s => s.name), ['A', 'B']);
  deepEq(vorschlaege(L, punkt(800, 300), []).auswahl.map(s => s.name), ['B', 'A']);
  eq(vorschlaege(L, punkt(199), []).vorauswahl.name, 'A');
  eq(vorschlaege(L, punkt(-201), []).vorauswahl, null);
  deepEq(vorschlaege(L, punkt(-999), []).auswahl.map(s => s.name), ['A']);
  deepEq(vorschlaege(L, punkt(-1001), []).auswahl, []);
});

test('weit weg oder ohne Standort: nur zuletzt genutzte', () => {
  deepEq(vorschlaege(L, WEIT_WEG, Z), { vorauswahl: null, auswahl: Z });
  deepEq(vorschlaege(L, null, Z), { vorauswahl: null, auswahl: Z });
  deepEq(vorschlaege([], P, Z), { vorauswahl: null, auswahl: Z });
});

test('erst die nahen, dann die zuletzt genutzten, keine doppelt', () => {
  deepEq(vorschlaege(L, P, [{ name: 'A', ort: 'Adorf' }, ...Z]).auswahl, [{ name: 'A', ort: 'Adorf' }, { name: 'B', ort: 'Bdorf' }, ...Z]);
  const zweimal = [{ name: 'A', ort: 'Adorf', ...punkt(0) }, { name: 'A', ort: 'Adorf', ...punkt(60) }];
  deepEq(vorschlaege(zweimal, P, []).auswahl, [{ name: 'A', ort: 'Adorf' }]);
});

test('Koordinaten verlassen das Modul nicht', () => {
  const v = vorschlaege(L, P, []);
  ok(!('lat' in v.vorauswahl));
  deepEq(Object.keys(v.vorauswahl), ['name', 'ort']);
  for (const s of v.auswahl) deepEq(Object.keys(s), ['name', 'ort']);
});

const geo = (fn) => ({ getCurrentPosition: fn });
const da = geo((gut) => gut({ coords: { latitude: 50.1, longitude: 7.9, accuracy: 20 } }));
const verweigert = geo((gut, schlecht) => schlecht({ code: 1 })), haengt = geo(() => {});
test('Standort: Position, oder null bei jedem Fehler', async () => {
  deepEq(await frageStandort(da), { lat: 50.1, lon: 7.9 });
  eq(await frageStandort(verweigert), null);
  eq(await frageStandort(haengt, 20), null);
  eq(await frageStandort(undefined), null);
  eq(await frageStandort(geo(() => { throw new Error('gesperrt'); })), null);
  eq(await frageStandort(geo(gut => gut({ coords: { latitude: 50.1, longitude: 7.9, accuracy: 4000 } }))), null, 'ungenauer Standort hilft nicht');
});

test('die gepackte Liste wird zu Stationen, Unbekanntes zu einer leeren Liste', () => {
  deepEq(entpacke({ format: 'tankstellen-1', namen: ['A', 'B'], orte: ['Adorf'], liste: [[500012, 78001, 1, 0]] }), [{ name: 'B', ort: 'Adorf', lat: 50.0012, lon: 7.8001 }]);
  deepEq(entpacke({ format: 'anderes' }), []);
  deepEq(entpacke(null), []);
});

// ---------------------------------------------------------------- im Formular
const JETZT = new Date(2027, 0, 15, 9, 5), HEUTE = '2027-01-15', A = { name: 'A', ort: 'Adorf' }, B = { name: 'B', ort: 'Bdorf' };
const kurz = f => [f.tankstelle, f.ort, f.vorgeschlagen];
test('leeres Formular bekommt die vorausgewählte Tankstelle, eine neue Suche ersetzt sie', () => {
  const f = pruefeVorschlag(neuesFormular(JETZT), A, HEUTE);
  deepEq(kurz(f), ['A', 'Adorf', true]);
  deepEq(kurz(pruefeVorschlag(f, B, HEUTE)), ['B', 'Bdorf', true]);
  deepEq(kurz(pruefeVorschlag(f, null, HEUTE)), ['', '', false], 'woanders, ohne Treffer: alter Vorschlag verschwindet');
});
test('von Hand Eingetragenes bleibt', () => {
  deepEq(kurz(pruefeVorschlag({ ...neuesFormular(JETZT), tankstelle: 'Eigene' }, A, HEUTE)), ['Eigene', '', false]);
  deepEq(kurz(pruefeVorschlag({ ...neuesFormular(JETZT), tankstelle: 'A', ort: 'Adorf' }, null, HEUTE)), ['A', 'Adorf', false]);
});
test('ein angefangener Entwurf behält seine Tankstelle, auch wenn man inzwischen woanders ist', () => {
  const f = setze(pruefeVorschlag(neuesFormular(JETZT), A, HEUTE), 'km', '18452');
  deepEq(kurz(pruefeVorschlag(f, B, HEUTE)), ['A', 'Adorf', true]);
  deepEq(kurz(pruefeVorschlag(f, null, HEUTE)), ['A', 'Adorf', true]);
});
test('anderes Datum: der Standort gilt nicht', () => {
  const f = pruefeVorschlag(neuesFormular(JETZT), A, HEUTE);
  deepEq(kurz(pruefeVorschlag({ ...f, datum: '2027-01-14' }, A, HEUTE)), ['', '', false]);
  deepEq(kurz(pruefeVorschlag({ ...f, datum: '2027-01-14', vorgeschlagen: false }, A, HEUTE)), ['A', 'Adorf', false], 'selbst gewählte bleibt');
  deepEq(kurz(pruefeVorschlag({ ...neuesFormular(JETZT), datum: '2027-01-14' }, A, HEUTE)), ['', '', false]);
});
test('beim Bearbeiten eines alten Eintrags greift kein Vorschlag', () => {
  deepEq(kurz(pruefeVorschlag({ ...neuesFormular(JETZT), bearbeitet: true }, A, HEUTE)), ['', '', false]);
});

// ---------------------------------------------------------------- Liste bauen
test('Liste bauen: Name vor Marke vor Betreiber, Ort aus der Adresse, sonst der nächste', async () => {
  const { packe } = await import('../werkzeuge/tankstellen-holen.mjs');
  const orte = [{ name: 'Nahdorf', lat: 50.01, lon: 7.8 }, { name: 'Ferndorf', lat: 50.2, lon: 7.8 }];
  const s = (lat, lon, tags) => ({ type: 'node', lat, lon, tags: { amenity: 'fuel', ...tags } });
  const j = packe([
    s(50.00001, 7.80004, { name: ' Aral  Müller ', brand: 'Aral', 'addr:city': 'Musterdorf' }),
    { type: 'way', center: { lat: 50.0004, lon: 7.8 }, tags: { amenity: 'fuel', brand: 'ED' } },
    s(50.18, 7.8, { operator: 'Raiffeisen' }),
    s(50.3, 7.9, { name: 'Werkstankstelle', access: 'private' }),
    s(50.3, 7.9, { name: 'Zu', disused: 'yes' }),
    s(50.3, 7.9, {}),
  ], orte, '2026-11-30');
  eq(j.stand, '2026-11-30');
  deepEq(entpacke(j).map(x => [x.name, x.ort, x.lat, x.lon]), [['Aral Müller', 'Musterdorf', 50, 7.8], ['ED', 'Nahdorf', 50.0004, 7.8], ['Raiffeisen', 'Ferndorf', 50.18, 7.8]]);
});
test('Liste bauen: doppelt eingetragene Tankstelle (Punkt und Fläche) nur einmal, gleiche Namen an anderen Orten bleiben', async () => {
  const { packe } = await import('../werkzeuge/tankstellen-holen.mjs');
  const orte = [{ name: 'Nahdorf', lat: 50.01, lon: 7.8 }], t = { amenity: 'fuel', name: 'Aral' };
  const j = packe([{ lat: 50, lon: 7.8, tags: t }, { center: { lat: 50.0003, lon: 7.8 }, tags: t }, { lat: 50.05, lon: 7.8, tags: t }], orte, '');
  eq(entpacke(j).length, 2);
  eq(j.namen.length, 1);
});
test('vereine: nahe Stationen zuerst, zuletzt genutzte dahinter, keine doppelt', async () => {
  const { vereine } = await import('../docs/js/tankstellen.js');
  deepEq(vereine([{ name: 'Aral', ort: 'A' }], [{ name: 'ED', ort: 'B' }, { name: 'Aral', ort: 'A' }, { name: 'Aral', ort: 'C' }]), [{ name: 'Aral', ort: 'A' }, { name: 'ED', ort: 'B' }, { name: 'Aral', ort: 'C' }]);
});

// ---------------------------------------------------------------- Kleine Abfrage (CSV)
const holen = () => import('../werkzeuge/tankstellen-holen.mjs');
test('Abruf: die Abfrage verlangt nur die nötigen Spalten und die Anzahl zum Gegenprüfen', async () => {
  const { abfrage } = await holen(), t = abfrage('tankstellen', 'RP'), o = abfrage('orte', 'RP');
  assert.ok(t.startsWith('[out:csv(::lat,::lon,name,brand,operator,access,disused,abandoned,"addr:city",::count;false;"\\t")]'), t);
  assert.match(t, /"DE-RP"/);
  assert.match(t, /\.x out center qt;\.x out count;$/);
  assert.ok(o.includes('place~"^(city|town|village)$"'));
});
const zeile = (...f) => f.join('\t');
test('Abruf: Zeilen werden zu Einträgen, leere Felder fallen weg', async () => {
  const { leseCsv } = await holen();
  const csv = [zeile('50.1', '7.8', 'Station A', 'ARAL', '', '', '', '', 'Musterstadt', ''), zeile('50.2', '7.9', '', '', 'Betreiber', 'private', '', '', '', ''), zeile('', '', '', '', '', '', '', '', '', '2'), ''].join('\n');
  assert.deepEqual(leseCsv('tankstellen', csv), [{ lat: 50.1, lon: 7.8, tags: { name: 'Station A', brand: 'ARAL', 'addr:city': 'Musterstadt' } }, { lat: 50.2, lon: 7.9, tags: { operator: 'Betreiber', access: 'private' } }]);
});
test('Abruf: abgebrochene Antwort wird nicht als vollständig angenommen', async () => {
  const { leseCsv } = await holen(), a = zeile('50.1', '7.8', 'Musterstadt', ''), zahl = n => zeile('', '', '', String(n));
  assert.equal(leseCsv('orte', [a, zahl(1)].join('\n')).length, 1);
  for (const text of [a, [a, zahl(2)].join('\n'), '', zahl(0), '<html>rate_limited</html>', [a, zahl(1), zahl(1)].join('\n')]) assert.throws(() => leseCsv('orte', text), /unvollständig/, text);
});
test('Abruf: eine Zeile ohne brauchbare Lage bricht nichts ab, packe lässt sie weg', async () => {
  const { leseCsv, packe } = await holen();
  const e = leseCsv('tankstellen', [zeile('', '', 'Ohne Lage', '', '', '', '', '', '', ''), zeile('', '', '', '', '', '', '', '', '', '1')].join('\n'));
  assert.equal(packe(e, [{ name: 'Musterstadt', lat: 50, lon: 8 }], '2026-11-30').liste.length, 0);
});
