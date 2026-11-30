import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq, ok } from 'node:assert/strict';
import { monatsreihe, jahresreihe, letzterStand } from '../docs/js/kern/fahrdaten.js';
import { plusTage } from '../docs/js/kern/zahl.js';
import { BEISPIEL as B, LEER, STICHTAG, FAHRDATEN, T1, tank, stand, nah } from './beispiel.mjs';

const monate = z => Object.fromEntries(monatsreihe(z).map(x => [x.monat, x]));
const jahr = (z, j) => jahresreihe(z).find(x => x.jahr === j);
const nurStaende = (...paare) => ({ ...LEER, eintraege: paare.map(([d, km]) => stand(d, km)) });
const ohne = (z, art, datum) => ({ ...z, eintraege: z.eintraege.filter(e => !(e.art === art && e.datum === datum)) });
const bis = datum => ({ ...B, eintraege: B.eintraege.filter(e => e.datum <= datum) });
const mit = (z, e) => ({ ...z, eintraege: [...z.eintraege, e] });
const mitCupra = (z, staende = [], zeitraeume = []) => ({ ...z, fahrdaten: { ...z.fahrdaten, staende: [...z.fahrdaten.staende, ...staende], zeitraeume: [...z.fahrdaten.zeitraeume, ...zeitraeume] } });
const cs = (datum, km, ignoriert = false) => ({ datum, km, quelle: 'Portal', ignoriert });
const cz = (von, bis, km, verbrauch) => ({ von, bis, km, verbrauch, quelle: 'Portal' });
const nurStand = (d1, k1, d2, k2) => ({ ...B, eintraege: [stand(d1, k1), stand(d2, k2)] });
const abstand = n => nurStaende(['2027-01-01', 20000], ['2027-02-20', 22000], [plusTage('2027-02-20', n), 25000]);
const entfernt = n => nurStaende(['2027-01-20', 19800], ['2027-02-01', 20000], [plusTage('2027-03-01', -n), 21000], ['2027-03-11', 21500]);

test('Beispiel: jeder Monat', () => {
  const m = monate(B);
  deepEq(Object.keys(m), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
  eq(m['2026-08'].km, 1100); eq(m['2026-08'].anfang, null); eq(m['2026-08'].verbrauch, 6.4); eq(m['2026-08'].herkunft, 'Cupra'); eq(m['2026-08'].kennzeichen, ''); eq(m['2026-08'].tage, 31);
  eq(m['2026-09'].km, 150); eq(m['2026-09'].tage, 3); eq(m['2026-09'].kennzeichen, 'Teilmonat'); eq(m['2026-09'].proTag, 50);
  nah(m['2026-10'].km, 1250); eq(m['2026-10'].kennzeichen, 'geschätzt'); nah(m['2026-10'].verbrauch, 6.48); nah(m['2026-10'].cupraVerbrauch, 6.48);
  nah(m['2026-11'].km, 1390); eq(m['2026-11'].herkunft, 'Cupra'); eq(m['2026-11'].verbrauch, null); eq(m['2026-11'].kennzeichen, 'geschätzt');
  eq(m['2026-12'].km, 1800); eq(m['2026-12'].kennzeichen, ''); eq(m['2026-12'].herkunft, 'App'); nah(m['2026-12'].verbrauch, 85 / 1200 * 100); eq(m['2026-12'].cupraVerbrauch, null);
  eq(m['2027-01'].km, 500); eq(m['2027-01'].tage, 8); eq(m['2027-01'].proTag, 62.5); eq(m['2027-01'].kennzeichen, 'läuft'); eq(m['2027-01'].ende, 16990);
});

test('Beispiel: Jahre', () => {
  const [j26, j27] = jahresreihe({ ...B, monate: monatsreihe(B) });
  eq(j26.km, 5690); eq(j26.zusatz, 1100); eq(j26.kennzeichen, 'Teiljahr'); eq(j26.prognose, null); eq(j26.tage, 95);
  nah(j26.schnittMonat, (1100 + 1250 + 1390 + 1800) / 4);
  deepEq(j26.staerkster, { monat: '2026-12', km: 1800 });
  deepEq(j26.schwaechster, { monat: '2026-08', km: 1100 });
  eq(j27.km, 500); eq(j27.prognose, null); eq(j27.kennzeichen, 'läuft'); eq(j27.vorjahr, null); eq(j27.schnittMonat, null); eq(j27.staerkster, null);
});

test('Prognose ab 30 Tagen, im ersten Jahr hochgerechnet ab dem ersten Stand', () => {
  const j = jahresreihe(bis('2026-12-14'))[0];
  nah(j.prognose, 3600 / 77 * 365); eq(j.prognoseArt, 'hochgerechnet'); eq(j.kennzeichen, 'läuft');
  const t = tage => jahr(nurStaende(['2027-12-20', 1000], ['2028-01-01', 2000], [plusTage('2028-01-01', tage), 5000]), '2028');
  eq(t(29).prognose, null); nah(t(30).prognose, 3000 / 30 * 366); eq(t(30).prognoseArt, '');
});

test('ohne Monatsstand vom 01.12. heißen November und Dezember „Übergang“', () => {
  const u = monate(ohne(B, 'stand', '2026-12-01'));
  nah(u['2026-11'].km, 1420); eq(u['2026-11'].herkunft, 'Übergang'); eq(u['2026-12'].herkunft, 'Übergang'); eq(u['2027-01'].herkunft, 'App');
});

test('erster App-Stand kleiner als Cupra: über die Grenze wird nicht gerechnet', () => {
  const z = nurStand('2026-12-01', 14000, '2027-01-01', 15000), k = monate(z);
  eq(k['2026-11'].km, null); eq(k['2026-11'].kennzeichen, 'Lücke'); eq(k['2026-12'].km, 1000); eq(k['2026-12'].kennzeichen, '');
  eq(jahr(z, '2026').kennzeichen, 'unvollständig');
  nah(jahr(z, '2026').km, 1100 + 150 + 1250 + 1000);
  eq(jahr(z, '2026').prognose, null);
  const spaet = monate(nurStand('2026-12-05', 14000, '2027-01-01', 15000));
  eq(spaet['2026-12'].kennzeichen, 'Lücke'); eq(spaet['2026-12'].km, null);
});

test('Lücke: 45 Tage werden gerechnet, 46 nicht, die Jahressumme bleibt', () => {
  ok(monate(abstand(45))['2027-03'].km !== null);
  eq(monate(abstand(46))['2027-03'].kennzeichen, 'Lücke'); eq(monate(abstand(46))['2027-03'].km, null); eq(monate(abstand(46))['2027-03'].tage, null);
  eq(monate(abstand(46))['2027-04'].kennzeichen, 'Lücke');
  eq(jahr(abstand(46), '2027').km, 5000);
});

test('3 Tage Abstand gilt als genau, 4 Tage als geschätzt', () => {
  eq(monate(entfernt(3))['2027-02'].kennzeichen, '');
  eq(monate(entfernt(4))['2027-02'].kennzeichen, 'geschätzt');
});

test('am Ersten zwei Werte: der kleinere zählt', () => {
  eq(monate(mit(B, tank('2026-12-01', '10:00', 14730)))['2026-12'].anfang, 14690);
  eq(monate(mit(ohne(B, 'stand', '2026-12-01'), tank('2026-12-01', '10:00', 14695)))['2026-12'].anfang, 14695);
});

test('nachgetragenes Tanken vor dem Stichtag und Cupra nach dem Stichtag ändern die Fahrdaten nicht', () => {
  deepEq(monatsreihe(mit(B, tank('2026-11-20', '10:00', 14300))), monatsreihe(B));
  deepEq(monatsreihe(mitCupra(B, [cs('2026-12-05', 99999)], [cz('2026-12-01', '2026-12-31', 5, 99)])), monatsreihe(B));
  deepEq(monatsreihe(mitCupra(B, [cs('2026-10-20', 50000, true)])), monatsreihe(B));
});

test('letzter Stand', () => {
  deepEq(letzterStand(B), { datum: '2027-01-09', km: 16990 });
  deepEq(letzterStand({ ...B, eintraege: [] }), { datum: '2026-11-28', km: 14600 });
  deepEq(letzterStand({ ...B, eintraege: [stand('2026-12-01', 14000)] }), { datum: '2026-12-01', km: 14000 });
  eq(letzterStand(LEER), null);
});

test('leere und kleinste Daten', () => {
  deepEq(monatsreihe(LEER), []); deepEq(jahresreihe(LEER), []);
  deepEq(monatsreihe(nurStaende(['2026-12-01', 14690])), []);
  const m = monatsreihe(nurStaende(['2026-12-05', 14690]));
  deepEq(m.map(x => [x.monat, x.km, x.proTag, x.kennzeichen]), [['2026-12', 0, null, 'läuft']]);
  deepEq(monatsreihe(nurStaende(['2026-12-05', 100], ['2026-12-15', 400])).map(x => [x.km, x.tage, x.kennzeichen]), [[300, 10, 'läuft']]);
});

test('Jahre: Vorjahr nur zwischen vollständigen, Schätzung am Jahreswechsel, fehlende Jahresgrenze', () => {
  const j = jahresreihe(nurStaende(['2027-01-01', 20000], ['2028-01-01', 32000], ['2029-01-01', 47000]));
  deepEq(j.map(x => [x.jahr, x.km, x.vorjahr, x.kennzeichen]), [['2027', 12000, null, ''], ['2028', 15000, 3000, '']]);
  const g = nurStaende(['2027-01-01', 20000], ['2027-12-26', 31600], ['2028-01-10', 32200]);
  eq(jahr(g, '2027').kennzeichen, 'geschätzt'); nah(jahr(g, '2027').km, 11840);
  const u = nurStaende(['2027-01-01', 20000], ['2027-02-01', 21000], ['2027-12-01', 31000], ['2028-02-01', 34000], ['2028-03-01', 35500]);
  eq(jahr(u, '2027').kennzeichen, 'unvollständig'); eq(jahr(u, '2027').km, 1000);
  eq(jahr(u, '2028').kennzeichen, 'unvollständig'); eq(jahr(u, '2028').km, 1500);
});

test('Cupra-Strecken: nur volle Monate, Stände haben Vorrang, vollständiges Jahr aus Strecken', () => {
  const nur = mitCupra(LEER, [], [cz('2026-05-01', '2026-05-30', 900, null), cz('2026-06-01', '2026-06-30', 700, null)]);
  deepEq(monatsreihe(nur).map(x => [x.monat, x.km]), [['2026-06', 700]]);
  const d = mitCupra(B, [], [cz('2026-10-01', '2026-10-31', 1, null)]);
  nah(monate(d)['2026-10'].km, 1250); eq(monate(d)['2026-10'].direkt, 1); eq(jahr(d, '2026').km, 5690);
  const alle = mitCupra(LEER, [], Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`).map(m => cz(m + '-01', `${m}-${new Date(Date.UTC(2025, +m.slice(5), 0)).getUTCDate()}`, 1000, null)));
  deepEq(jahresreihe(alle).map(x => [x.jahr, x.km, x.kennzeichen]), [['2025', 12000, '']]);
});

test('Cupra-Verbrauch: ohne Kilometer nur als einziger Wert des Monats, nur ganz im Monat', () => {
  const v = (...z) => monate(mitCupra({ ...LEER, fahrdaten: { ...FAHRDATEN, zeitraeume: [] } }, [], z))['2026-10'].verbrauch;
  eq(v(cz('2026-10-01', '2026-10-15', null, 6)), 6);
  nah(v(cz('2026-10-01', '2026-10-15', null, 6), cz('2026-10-16', '2026-10-31', 100, 7)), 7);
  eq(v(cz('2026-09-30', '2026-10-15', 100, 6)), null);
  eq(v(cz('2026-10-01', '2026-10-10', 100, 6), cz('2026-10-10', '2026-10-31', 100, 8)), 8);
});

test('Verbrauch ab Stichtag nur aus Abschnitten ab Stichtag', () => {
  const z = { ...LEER, eintraege: [tank('2026-11-20', '10:00', 14300, { liter: 40 }), T1] };
  eq(monatsreihe(z)[0].verbrauch, null);
  eq(STICHTAG, '2026-12-01');
});
