import { test } from 'node:test';
import { strictEqual as eq, ok } from 'node:assert/strict';
import { kennzahlen, abfrageOffen } from '../docs/js/kern/kennzahlen.js';
import { BEISPIEL as B, EINTRAEGE, LEER, tank, stand, geloescht, nah } from './beispiel.mjs';

const S = '2026-12-01';
const ohneStand1Dez = EINTRAEGE.filter(e => e.id !== 's1');

test('Kennzahlen des Beispiels', () => {
  const k = kennzahlen(B);
  eq(k.stand, 16990); eq(k.standDatum, '2027-01-09'); eq(k.kmJahr, 500);
  nah(k.kosten, 331.94); nah(k.kostenJahr, 72.28); nah(k.schnittpreis, 331.94 / 191.3);
  nah(k.verbrauch, 126.3 / 1790 * 100); nah(k.kosten100, 220.94 / 1790 * 100);
  eq(k.prognose, null); eq(k.prognoseArt, '');
});

test('Prognose im ersten Jahr', () => {
  const k = kennzahlen({ ...B, eintraege: EINTRAEGE.filter(e => e.datum <= '2026-12-14') });
  nah(k.prognose, 3600 / 77 * 365); eq(k.prognoseArt, 'hochgerechnet'); eq(k.kmJahr, 4700);
});

test('letzter Stand am 1. Januar: das neue Jahr hat noch keine Werte', () => {
  const k = kennzahlen({ ...B, eintraege: EINTRAEGE.filter(e => e.datum <= '2027-01-01') });
  eq(k.standDatum, '2027-01-01'); eq(k.kmJahr, null); eq(k.kostenJahr, 0); eq(k.prognose, null);
});

test('ohne Daten ist alles leer', () => {
  for (const [n, v] of Object.entries(kennzahlen(LEER))) ok(v === null || v === '', n);
});

test('nur Cupra-Daten: Kilometer da, Tankwerte leer', () => {
  const k = kennzahlen({ ...B, eintraege: [] });
  eq(k.stand, 14600); eq(k.kosten, null); eq(k.kostenJahr, null); eq(k.kmJahr, 14600 - 11900 + 1100);
});

test('Monatsabfrage', () => {
  eq(abfrageOffen([], '2026-11-30', S), null);
  eq(abfrageOffen([], '2026-12-01', S), '2026-12');
  eq(abfrageOffen(EINTRAEGE, '2026-12-20', S), null);
  eq(abfrageOffen(ohneStand1Dez, '2026-12-20', S), '2026-12');
  eq(abfrageOffen([tank('2027-02-01', '09:00', 18000)], '2027-02-01', S), null);
  eq(abfrageOffen([tank('2027-02-02', '09:00', 18000)], '2027-02-02', S), '2027-02');
  eq(abfrageOffen([stand('2027-02-06', 18000)], '2027-02-07', S), null);
  eq(abfrageOffen([geloescht(stand('2027-02-01', 18000))], '2027-02-02', S), '2027-02');
  eq(abfrageOffen([stand('2027-01-01', 18000)], '2027-02-01', S), '2027-02');
});
