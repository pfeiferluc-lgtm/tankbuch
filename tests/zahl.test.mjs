import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq } from 'node:assert/strict';
import { leseZahl, runde, fmt, tage, plusTage, monat, ersterTag, naechsterMonat, tageImMonat, monatsname, excelDatum, excelZeit, ergaenze } from '../docs/js/kern/zahl.js';

test('Kilometerstand: Punkt ist Tausenderpunkt, nur ganze Zahlen', () => {
  eq(leseZahl('18.452', 'km'), 18452);
  eq(leseZahl('118.452', 'km'), 118452);
  eq(leseZahl('18452 km', 'km'), 18452);
  eq(leseZahl(' 18 452 ', 'km'), 18452);
  eq(leseZahl('18,5', 'km'), null);
  eq(leseZahl('18.45', 'km'), null);
  eq(leseZahl('-3', 'km'), null);
  eq(leseZahl('abc', 'km'), null);
});

test('Dezimalzahl: Punkt oder Komma als Komma, mit beidem ist der Punkt Tausenderpunkt', () => {
  eq(leseZahl('1.729', 'dezimal'), 1.729);
  eq(leseZahl('1,729', 'dezimal'), 1.729);
  eq(leseZahl('1.048,24', 'dezimal'), 1048.24);
  eq(leseZahl('48,24 €', 'dezimal'), 48.24);
  eq(leseZahl(',5', 'dezimal'), 0.5);
  eq(leseZahl('40', 'dezimal'), 40);
  eq(leseZahl('', 'dezimal'), null);
  eq(leseZahl(null, 'dezimal'), null);
  eq(leseZahl('-3', 'dezimal'), null);
  eq(leseZahl('1,2,3', 'dezimal'), null);
  eq(leseZahl('1.048.24', 'dezimal'), null);
});

test('kaufmännisch runden und deutsch ausgeben', () => {
  eq(runde(72.275, 2), 72.28);
  eq(runde(1.005, 2), 1.01);
  eq(runde(0, 2), 0);
  eq(runde(1e-9, 2), 0);
  eq(runde(-2.345, 2), -2.35);
  eq(fmt(18452, 0), '18.452');
  eq(fmt(1.7, 3), '1,700');
  eq(fmt(null, 2), '');
});

test('Tage und Monate, auch über Zeitumstellung und Schaltjahr', () => {
  eq(tage('2027-03-27', '2027-03-29'), 2);
  eq(tage('2026-12-01', '2026-12-01'), 0);
  eq(plusTage('2028-02-28', 1), '2028-02-29');
  eq(plusTage('2027-03-01', -1), '2027-02-28');
  eq(monat('2026-12-31'), '2026-12');
  eq(ersterTag('2026-12'), '2026-12-01');
  eq(naechsterMonat('2026-12'), '2027-01');
  eq(naechsterMonat('2026-01'), '2026-02');
  eq(tageImMonat('2027-02'), 28);
  eq(tageImMonat('2028-02'), 29);
  eq(monatsname('2026-12'), 'Dezember');
  eq(monatsname('2027-03'), 'März');
});

test('Excel-Werte für Datum und Zeit', () => {
  eq(excelDatum('2026-12-01'), 46357);
  eq(excelZeit('18:00'), 0.75);
});

test('aus zwei Werten wird der dritte', () => {
  deepEq(ergaenze({ liter: 41.3, preis: 1.75, gesamt: null }), { liter: 41.3, preis: 1.75, gesamt: 72.28, hinweis: false });
  deepEq(ergaenze({ liter: null, preis: 1.6, gesamt: 80 }), { liter: 50, preis: 1.6, gesamt: 80, hinweis: false });
  deepEq(ergaenze({ liter: 40, preis: null, gesamt: 68 }), { liter: 40, preis: 1.7, gesamt: 68, hinweis: false });
  deepEq(ergaenze({ liter: 40, preis: null, gesamt: null }), { liter: 40, preis: null, gesamt: null, hinweis: false });
  deepEq(ergaenze({ liter: 0, preis: null, gesamt: 68 }), { liter: 0, preis: null, gesamt: 68, hinweis: false });
});

test('Hinweis erst ab mehr als 2 Cent Abweichung', () => {
  eq(ergaenze({ liter: 40, preis: 1.7, gesamt: 68.02 }).hinweis, false);
  eq(ergaenze({ liter: 40, preis: 1.7, gesamt: 68.03 }).hinweis, true);
  eq(ergaenze({ liter: 40, preis: 1.7, gesamt: 67.97 }).hinweis, true);
});
