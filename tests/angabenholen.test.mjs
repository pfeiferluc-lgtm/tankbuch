import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leseAngaben } from '../docs/js/kern/angaben.js';

const holen = () => import('../werkzeuge/angaben-holen.mjs');
const N = 1 / 111195; // ein Meter in Grad Breite
const st = (meter, tags = {}) => ({ lat: 50 + meter * N, lon: 8, tags });

test('Abfrage: ein Land, nur Tankstellen, alle Schlüssel der Spec, am Ende die Anzahl', async () => {
  const { anfrage, SPALTEN } = await holen(), a = anfrage('RP');
  for (const k of ['payment:cash', 'payment:girocard', 'payment:debit_cards', 'payment:credit_cards', 'payment:visa', 'payment:mastercard', 'payment:contactless', 'payment:fuel_cards', 'payment:dkv', 'payment:uta', 'payment:app', 'automated', 'opening_hours', 'brand', 'name', 'operator', 'access', 'disused', 'abandoned']) assert.ok(SPALTEN.includes(k), k);
  assert.ok(SPALTEN.every(k => a.includes(k.includes(':') ? `"${k}"` : k)));
  assert.match(a, /area\["ISO3166-2"="DE-RP"\]/); assert.match(a, /nwr\[amenity=fuel\]\(area\.a\)/); assert.match(a, /out count;$/);
  assert.equal(new Set(SPALTEN).size, SPALTEN.length);
});
test('Antwort: Spalten werden gelesen, eine falsche Zeilenzahl bricht ab', async () => {
  const { lies, SPALTEN } = await holen();
  const zeile = t => ['50.1', '7.8', ...SPALTEN.map(k => t[k] ?? ''), ''].join('\t'), zahl = n => [...Array(SPALTEN.length + 2).fill(''), String(n)].join('\t');
  assert.deepEqual(lies([zeile({ brand: 'Aral', 'payment:cash': 'yes' }), zahl(1)].join('\n')), [{ lat: 50.1, lon: 7.8, tags: { brand: 'Aral', 'payment:cash': 'yes' } }]);
  for (const t of [zeile({}), [zeile({}), zahl(2)].join('\n'), '', zahl(0), '<html>']) assert.throws(() => lies(t), /unvollständig/);
});
test('Bauen: Angaben bleiben, Nachbarn bis 250 m auch ohne Angabe, alle anderen fallen weg', async () => {
  const { baue } = await holen();
  const text = baue([
    st(0, { brand: 'Aral', 'payment:cash': 'yes', 'payment:girocard': 'no' }), st(240, { brand: 'Shell' }), st(260, { brand: 'Esso' }), st(5000, { brand: 'JET' }),
    st(9000, { name: 'HEM Süd', automated: 'yes', opening_hours: '24/7' }),
  ], '2026-12-01');
  const j = JSON.parse(text), l = leseAngaben(j);
  assert.equal(j.stand, '2026-12-01'); assert.match(j.quelle, /OpenStreetMap.*ODbL/);
  assert.deepEqual(l.map(x => x.marke), ['aral', 'shell', 'hem']);
  assert.deepEqual([l[0].bar, l[0].girocard, l[0].kredit, l[1].bar], [true, false, null, null]);
  assert.deepEqual([l[2].automat, l[2].rund], [true, true]);
});
test('Bauen: geschlossene, private und unverortete fallen weg, namenlose bleiben als Nachbarn', async () => {
  const { baue } = await holen();
  const l = leseAngaben(JSON.parse(baue([
    st(0, { brand: 'Aral', 'payment:cash': 'yes' }), st(20, { disused: 'yes', 'payment:cash': 'no' }), st(40, { abandoned: 'yes', 'payment:cash': 'no' }),
    st(60, { access: 'private', 'payment:cash': 'no' }), st(80, { access: 'no', 'payment:cash': 'no' }), { lat: NaN, lon: NaN, tags: { 'payment:cash': 'yes' } }, st(100, {}),
  ], '2026-12-01')));
  assert.deepEqual(l.map(x => [x.marke, x.bar]), [['aral', true], ['frei', null]]);
});
test('Bauen: die Marke kommt aus Marke oder Name, der Betreiber zählt nur ohne beides', async () => {
  const { baue } = await holen(), p = { 'payment:cash': 'yes' };
  const m = t => leseAngaben(JSON.parse(baue([st(0, { ...t, ...p })], '2026-12-01')))[0].marke;
  assert.equal(m({ brand: 'Aral', name: 'Shell' }), 'aral'); assert.equal(m({ name: 'Esso Station' }), 'esso');
  assert.equal(m({ operator: 'Shell' }), 'shell'); assert.equal(m({ name: 'Autohof', operator: 'Shell' }), 'frei');
});
test('die ausgelieferte Datei ist lesbar, groß genug und nennt Quelle und Lizenz', () => {
  const text = readFileSync(new URL('../docs/daten/angaben.json', import.meta.url), 'utf8'), j = JSON.parse(text), l = leseAngaben(j);
  assert.equal(l.length, j.liste.length); assert.ok(l.length > 1500, String(l.length)); assert.ok(text.length < 400000, String(text.length));
  assert.match(j.quelle, /OpenStreetMap.*ODbL/); assert.match(j.stand, /^\d{4}-\d\d-\d\d$/);
  assert.ok(l.every(x => x.lat > 47 && x.lat < 55.2 && x.lon > 5.8 && x.lon < 15.1));
  for (const k of ['bar', 'girocard', 'kredit', 'kontaktlos', 'tankkarte', 'automat']) assert.ok(l.filter(x => x[k] === true).length > 20, k);
});
