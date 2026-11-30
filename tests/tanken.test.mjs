import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq } from 'node:assert/strict';
import { tankzeilen, tankstatistik, jeTankstelle } from '../docs/js/kern/tanken.js';
import { runde } from '../docs/js/kern/zahl.js';
import { EINTRAEGE, tank, geloescht, nah } from './beispiel.mjs';

const TEIL_ZUERST = [tank('2026-12-03', '08:00', 1000, { liter: 10, voll: false }), tank('2026-12-05', '08:00', 1300, { liter: 30 }), tank('2026-12-09', '08:00', 1800, { liter: 40 })];
const LUECKE_TEIL = [tank('2026-12-03', '08:00', 1000, { liter: 30 }), tank('2026-12-05', '08:00', 1300, { liter: 10, voll: false, luecke: true }), tank('2026-12-09', '08:00', 1800, { liter: 40 })];
const verbrauch = z => z.map(r => r.verbrauch);

test('Verbrauch von voll zu voll, Teilbetankung zählt zum nächsten Abschnitt', () => {
  const z = tankzeilen(EINTRAEGE);
  deepEq(z.map(r => r.id), ['t1', 't2', 't3', 't4', 't5', 't6']);
  deepEq(z.map(r => (r.verbrauch === null ? null : runde(r.verbrauch, 4))), [null, null, 7, null, 7.2, 7]);
  eq(z[2].abschnittKm, 700);
  eq(z[2].abschnittLiter, 49);
  nah(z[2].abschnittKosten, 85.3);
  nah(z[2].kosten100, 85.30 / 700 * 100);
  deepEq(z.map(r => r.strecke), [null, 400, 300, 400, 500, 590]);
});

test('„davor fehlt einer“ macht den Abschnitt ungültig, danach beginnt er neu', () => {
  const z = tankzeilen(EINTRAEGE);
  eq(z[3].verbrauch, null);
  eq(z[3].abschnittKm, null);
  eq(z[4].abschnittKm, 500);
  deepEq(verbrauch(tankzeilen(LUECKE_TEIL)), [null, null, null]);
});

test('Teiltankung zuerst: gerechnet wird erst ab der ersten Volltankung', () => {
  deepEq(verbrauch(tankzeilen(TEIL_ZUERST)), [null, null, 8]);
});

test('Monats- und Jahresstatistik', () => {
  const z = tankzeilen(EINTRAEGE), [dez, jan] = tankstatistik(z, 'monat');
  eq(dez.zeitraum, '2026-12');
  eq(dez.anzahl, 5);
  nah(dez.liter, 150);
  nah(dez.kosten, 259.66);
  nah(dez.schnitt, 259.66 / 150);
  eq(dez.min, 1.7);
  eq(dez.max, 1.8);
  nah(dez.verbrauch, 85 / 1200 * 100);
  nah(dez.kosten100, (85.3 + 63.36) / 1200 * 100);
  eq(jan.zeitraum, '2027-01');
  nah(jan.verbrauch, 7);
  const jahre = tankstatistik(z, 'jahr');
  deepEq(jahre.map(j => [j.zeitraum, j.anzahl]), [['2026', 5], ['2027', 1]]);
  eq(tankstatistik(tankzeilen([tank('2026-12-03', '08:00', 1000)]), 'monat')[0].verbrauch, null);
});

test('je Tankstelle, gleicher Name in anderem Ort getrennt', () => {
  const s = jeTankstelle(tankzeilen(EINTRAEGE));
  deepEq(s.map(x => [x.tankstelle, x.anzahl, x.zuletzt]), [['A', 4, '2027-01-09'], ['B', 2, '2026-12-29']]);
  nah(s[0].liter, 40 + 29 + 25 + 41.3);
  nah(s[0].schnitt, (68 + 49.3 + 43 + 72.28) / 135.3);
  const zwei = jeTankstelle(tankzeilen([tank('2026-12-03', '08:00', 1, { ort: 'X' }), tank('2026-12-04', '08:00', 2, { ort: 'W' })]));
  deepEq(zwei.map(x => x.ort), ['W', 'X']);
});

test('leer und gelöscht', () => {
  deepEq(tankzeilen([]), []);
  deepEq(tankstatistik([], 'monat'), []);
  deepEq(jeTankstelle([]), []);
  deepEq(tankzeilen(EINTRAEGE.map(geloescht)), []);
});
