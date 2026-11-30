import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq } from 'node:assert/strict';
import { ausgaben } from '../docs/js/kern/ausgaben.js';
import { BEISPIEL, LEER, stand, tank } from './beispiel.mjs';

const rund = x => (x === null ? null : Math.round(x * 1000) / 1000);
const kurz = z => [z.zeitraum, rund(z.kosten), rund(z.liter), rund(z.verbraucht)];
// Dezember: 1.000 km mit 6,0 l/100 km. Januar: 500 km ohne Volltankung, also Gesamtschnitt 6,6. Februar: 200 km mit 7,0.
const Z = { ...LEER, eintraege: [
  stand('2026-12-01', 10000), tank('2026-12-05', '08:00', 10200, { liter: 30, preis: 1.7, gesamt: 51 }), tank('2026-12-20', '08:00', 10800, { liter: 36, preis: 1.75, gesamt: 63 }),
  stand('2027-01-01', 11000), stand('2027-02-01', 11500), tank('2027-02-10', '08:00', 11700, { liter: 63, preis: 1.75, gesamt: 110.25 })] };

test('Geld und Liter je Monat', () => deepEq(ausgaben(Z).monate.map(kurz), [['2026-12', 114, 66, 60], ['2027-01', null, null, 33], ['2027-02', 110.25, 63, 14]]));
test('Geld und Liter je Jahr', () => deepEq(ausgaben(Z).jahre.map(kurz), [['2026', 114, 66, 60], ['2027', 110.25, 63, 47]]));
test('Geld und Liter insgesamt', () => deepEq(kurz(ausgaben(Z).gesamt), ['gesamt', 224.25, 129, 107]));
test('Beispiel: Kosten und Liter stimmen mit der Tankstatistik überein', () => {
  const a = ausgaben(BEISPIEL);
  deepEq(a.jahre.filter(j => j.kosten !== null).map(j => [j.zeitraum, rund(j.kosten), rund(j.liter)]), [['2026', 259.66, 150], ['2027', 72.28, 41.3]]);
  deepEq([rund(a.gesamt.kosten), rund(a.gesamt.liter)], [331.94, 191.3]);
});
test('ohne Verbrauch bleibt „verbraucht“ leer, nicht 0', () => {
  const a = ausgaben({ ...LEER, eintraege: [stand('2026-12-01', 10000), tank('2026-12-05', '08:00', 10200, { liter: 30, preis: 1.7, gesamt: 51 })] });
  deepEq(a.monate.map(kurz), [['2026-12', 51, 30, null]]);
  deepEq(kurz(a.gesamt), ['gesamt', 51, 30, null]);
});
test('Monate vor dem Stichtag bekommen keinen Verbrauch aus der App-Zeit', () => {
  const a = ausgaben({ ...BEISPIEL, fahrdaten: { ...BEISPIEL.fahrdaten, zeitraeume: BEISPIEL.fahrdaten.zeitraeume.map(z => ({ ...z, verbrauch: null })) } });
  eq(a.monate.filter(m => m.zeitraum < '2026-12').every(m => m.verbraucht === null), true);
  eq(a.monate.find(m => m.zeitraum === '2026-12').verbraucht > 0, true);
});
test('keine Einträge: nichts', () => deepEq(ausgaben(LEER), { monate: [], jahre: [], gesamt: { zeitraum: 'gesamt', kosten: null, liter: null, verbraucht: null } }));
