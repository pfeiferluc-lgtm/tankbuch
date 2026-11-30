import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq, ok, throws } from 'node:assert/strict';
import { sortiert, pruefe, fuehreZusammen, leseTankdaten, schreibeTankdaten, leseFahrdaten, FormatFehler } from '../docs/js/kern/modell.js';
import { EINTRAEGE as E, FAHRDATEN, STICHTAG, T1, T3, tank, stand, geloescht } from './beispiel.mjs';

const O = { stichtag: STICHTAG, cupraStand: 14600 };
const N = tank('2027-01-15', '12:00', 17400);
const sperren = e => pruefe(e, E, O).sperren.length;
const hinweise = e => pruefe(e, E, O).hinweise.length;

test('sortiert nach Datum, dann Kilometern, ohne gelöschte', () => {
  deepEq(sortiert(E).map(e => e.id), ['s1', 't1', 't2', 't3', 't4', 't5', 's2', 't6']);
  eq(sortiert([geloescht(T1)]).length, 0);
});

test('Sperre bei kleinerem, gleichem oder zu großem Kilometerstand', () => {
  eq(sperren(tank('2026-12-12', '10:00', 15199)), 1);
  eq(sperren(tank('2026-12-12', '10:00', 15200)), 1);
  eq(sperren(tank('2026-12-12', '10:00', 15500)), 1);
  eq(sperren(tank('2026-12-12', '10:00', 15501)), 1);
  eq(sperren(tank('2026-12-12', '10:00', 15300)), 0);
  eq(sperren(tank('2026-12-10', '07:00', 15201)), 1);
  eq(sperren(tank('2026-12-10', '09:00', 15201)), 0);
});

test('Monatsstand darf gleich dem Nachbarn sein und hat keine Uhrzeit', () => {
  eq(sperren(stand('2026-12-12', 15200)), 0);
  eq(sperren(stand('2026-12-12', 15500)), 0);
  eq(sperren(stand('2026-12-12', 15199)), 1);
  eq(sperren(stand('2026-12-12', 15501)), 1);
  eq(sperren(tank('2027-01-01', '09:00', 16490)), 0);
  eq(sperren(tank('2027-01-01', '09:00', 16470)), 0);
  eq(sperren(tank('2027-01-01', '09:00', 16400)), 1);
});

test('Ändern vergleicht nicht mit sich selbst, gelöschte zählen nicht', () => {
  eq(sperren({ ...T3, km: 15480 }), 0);
  eq(pruefe(tank('2026-12-12', '10:00', 15600), E.map(e => e.id === 't3' ? geloescht(e) : e), O).sperren.length, 0);
});

test('Pflichtfelder', () => {
  for (const f of ['datum', 'zeit', 'km', 'liter', 'preis', 'gesamt', 'tankstelle', 'ort']) ok(sperren({ ...T3, [f]: null }) > 0, f);
  for (const f of ['tankstelle', 'ort']) ok(sperren({ ...T3, [f]: '  ' }) > 0, f);
  for (const f of ['liter', 'preis', 'gesamt']) ok(sperren({ ...T3, [f]: 0 }) > 0, f);
  ok(sperren(stand('2027-01-15', null)) > 0);
  ok(sperren(stand(null, 17400)) > 0);
});

test('Hinweise sperren nicht', () => {
  eq(hinweise(N), 0);
  eq(sperren(N), 0);
  eq(hinweise({ ...N, preis: 0.79, gesamt: 23.7 }), 1);
  eq(hinweise({ ...N, preis: 0.8, gesamt: 24 }), 0);
  eq(hinweise({ ...N, preis: 3, gesamt: 90 }), 0);
  eq(hinweise({ ...N, preis: 3.01, gesamt: 90.3 }), 1);
  eq(hinweise({ ...N, liter: 70, gesamt: 119 }), 0);
  eq(hinweise({ ...N, liter: 70.01, gesamt: 119.02 }), 1);
  eq(hinweise({ ...N, km: 16990 + 1500 }), 0);
  eq(hinweise({ ...N, km: 16990 + 1501 }), 1);
  eq(hinweise({ ...N, gesamt: 51.03 }), 1);
  eq(hinweise(stand('2027-01-15', 16990 + 1501)), 1);
});

test('Anschluss an Cupra wird nur beim ersten Eintrag ab Stichtag verglichen', () => {
  ok(pruefe(stand('2026-12-01', 14000), [], O).rueckfrage);
  eq(pruefe(stand('2026-12-01', 14690), [], O).rueckfrage, null);
  eq(pruefe(stand('2026-12-01', 14600), [], O).rueckfrage, null);
  eq(pruefe(tank('2026-11-20', '10:00', 100), [], O).rueckfrage, null);
  eq(pruefe(stand('2026-12-05', 14100), [stand('2026-12-01', 14000)], O).rueckfrage, null);
  eq(pruefe(stand('2026-12-01', 14000), [], { ...O, cupraStand: null }).rueckfrage, null);
});

test('Zusammenführen: jüngere Änderung gewinnt, auf beiden Seiten gleich', () => {
  const alt = { ...T1, geaendert: '2026-12-03T18:00:00.000Z' }, neu = { ...T1, km: 14801, geaendert: '2026-12-03T19:00:00.000Z' };
  eq(fuehreZusammen([alt], [neu])[0].km, 14801);
  eq(fuehreZusammen([neu], [alt])[0].km, 14801);
  eq(fuehreZusammen([alt], [geloescht(alt)])[0].geloescht, true);
  deepEq(fuehreZusammen([alt], [{ ...alt, km: 1 }]), fuehreZusammen([{ ...alt, km: 1 }], [alt]));
  const X = [T1, T3], Y = [T3, neu, stand('2027-02-01', 18000, { id: 'y' })];
  deepEq(fuehreZusammen(X, Y), fuehreZusammen(Y, X));
  eq(fuehreZusammen(X, Y).length, 3);
});

test('tankdaten.json: Hin und zurück, unlesbares wird abgelehnt', () => {
  deepEq(sortiert(leseTankdaten(schreibeTankdaten(E))), sortiert(E));
  deepEq(leseTankdaten(schreibeTankdaten([])), []);
  for (const t of ['{kaputt', '', 'null', '{"format":"x","eintraege":[]}', '{"format":"tankbuch-1"}', '{"format":"tankbuch-1","eintraege":[{"id":"a"}]}'])
    throws(() => leseTankdaten(t), FormatFehler, t);
  eq(schreibeTankdaten(E), schreibeTankdaten([...E].reverse()));
});

test('fahrdaten.json', () => {
  deepEq(leseFahrdaten(JSON.stringify(FAHRDATEN)), FAHRDATEN);
  throws(() => leseFahrdaten('{"format":"x"}'), FormatFehler);
});
