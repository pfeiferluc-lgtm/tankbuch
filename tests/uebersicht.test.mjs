import test from 'node:test';
import assert from 'node:assert/strict';
import { fuellung, monatskacheln, startwerte } from '../docs/js/kern/uebersicht.js';
import { tankzeilen } from '../docs/js/kern/tanken.js';
import { BEISPIEL, LEER, T1, T2, T3, geloescht, nah, stand, tank } from './beispiel.mjs';

const mit = (...eintraege) => ({ ...LEER, eintraege });

test('ohne Einträge ist alles leer, ohne Fehler', () => {
  const s = startwerte(LEER, '2026-12-01');
  assert.equal(s.verbrauch, null);
  assert.equal(s.stand, null);
  assert.deepEqual([s.monat.name, s.monat.kosten, s.monat.vormonat, s.monat.unterschied], ['Dezember', null, null, null]);
  assert.deepEqual(s.monat.balken.map(b => b.kosten), Array(8).fill(0));
});

test('Verbrauch erst ab der zweiten Vollfüllung', () => {
  assert.equal(startwerte(mit(T1), '2026-12-05').verbrauch, null);
  const s = startwerte(mit(T1, T2, T3), '2026-12-20').verbrauch;
  nah(s.wert, 7);
  nah(s.schnitt, 7);
  assert.deepEqual(s.reihe.map(x => x.datum), ['2026-12-14']);
});

test('die Kurve zeigt die letzten zwölf gemessenen Werte', () => {
  const viele = Array.from({ length: 15 }, (_, i) => tank(`2027-${String(1 + Math.floor(i / 2)).padStart(2, '0')}-${i % 2 ? '20' : '05'}`, '12:00', 20000 + i * 500, { liter: 30 + i }));
  const s = startwerte(mit(...viele), '2027-09-01').verbrauch;
  assert.equal(s.reihe.length, 12);
  assert.equal(s.reihe.at(-1).datum, viele.at(-1).datum);
  nah(s.wert, 44 / 5);
});

test('Monat: Ausgaben, Abstand zum Vormonat, acht Balken über den Jahreswechsel', () => {
  const s = startwerte(BEISPIEL, '2027-01-12').monat;
  assert.equal(s.name, 'Januar');
  nah(s.kosten, 72.28);
  nah(s.vormonat, 259.66);
  nah(s.unterschied, 72.28 - 259.66, 1e-6);
  assert.deepEqual(s.balken.map(b => b.name), ['Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember', 'Januar']);
  nah(s.balken[6].kosten, 259.66);
  assert.equal(startwerte(mit(T1), '2026-12-05').monat.unterschied, null);
});

test('Anfang Januar ohne neue Einträge: nichts wird erfunden', () => {
  const z = mit(tank('2026-12-04', '12:00', 15000), tank('2026-12-28', '12:00', 15800));
  const s = startwerte(z, '2027-01-03');
  assert.equal(s.monat.kosten, null);
  nah(s.monat.vormonat, 102);
  assert.equal(s.monat.unterschied, null);
  assert.deepEqual([s.stand.km, s.stand.datum, s.stand.kmJahr], [15800, '2026-12-28', null]);
});

test('Kilometerstand und Kilometer dieses Jahres', () => {
  const s = startwerte(BEISPIEL, '2027-01-12').stand;
  assert.equal(s.km, 16990);
  nah(s.kmJahr, 500);
});

test('Kilometer dieses Jahres nur, wenn sie bekannt und größer als null sind', () => {
  const km = (heute, ...l) => startwerte(mit(...l), heute).stand.kmJahr;
  assert.equal(km('2026-12-05', T1), null, 'ein einziger Stand');
  assert.equal(km('2027-05-02', stand('2026-12-05', 15000), stand('2027-03-05', 20000), stand('2027-04-01', 20500), stand('2027-05-01', 21000)), null, 'lange Lücke über Neujahr, nur der April ist bekannt');
  assert.equal(km('2027-03-21', stand('2027-01-01', 15000), stand('2027-03-01', 14850)), null, 'rückwärts');
  nah(km('2027-03-21', stand('2027-01-01', 15000), stand('2027-01-31', 15400)), 400);
});

test('gelöschte Einträge zählen nirgends', () => {
  const s = startwerte(mit(T1, T2, geloescht(T3)), '2026-12-20');
  assert.equal(s.verbrauch, null);
  nah(s.monat.kosten, 104);
});

const neu = (x = {}) => ({ id: 'neu', art: 'tank', datum: '2027-01-20', zeit: '18:00', km: 17490, liter: 30, preis: null, gesamt: null, tankstelle: '', ort: '', voll: true, luecke: false, ...x });
test('Füllung: derselbe Verbrauch wie nach dem Speichern', () => {
  const f = fuellung(BEISPIEL, neu());
  const gespeichert = tankzeilen([...BEISPIEL.eintraege, neu({ gesamt: 50, preis: 1.7 })]).find(z => z.id === 'neu').verbrauch;
  nah(f.verbrauch, gespeichert);
  nah(f.verbrauch, 6);
  nah(f.unterschied, f.verbrauch - f.schnitt);
});
test('Füllung: nichts, wenn auch gespeichert nichts gerechnet würde', () => {
  assert.equal(fuellung(BEISPIEL, neu({ voll: false })), null);
  assert.equal(fuellung(BEISPIEL, neu({ luecke: true })), null);
  assert.equal(fuellung(BEISPIEL, neu({ km: 16000 })), null, 'Kilometerstand unter dem letzten');
  assert.equal(fuellung(BEISPIEL, neu({ km: null })), null);
  assert.equal(fuellung(BEISPIEL, neu({ liter: null })), null);
  assert.equal(fuellung(LEER, neu()), null);
  assert.equal(fuellung(BEISPIEL, neu({ datum: '' })), null);
  assert.equal(fuellung(BEISPIEL, neu({ zeit: '' })), null);
});
test('Füllung: kein Verbrauch, der das Speichern nicht übersteht', () => {
  // Zwischen zwei Einträgen mit einem Kilometerstand, der über dem späteren liegt.
  assert.equal(fuellung(BEISPIEL, neu({ datum: '2026-12-16', km: 16995 })), null);
});
test('Füllung: beim Ändern zählt der alte Eintrag nicht doppelt', () => {
  const alt = BEISPIEL.eintraege.find(e => e.id === 't6');
  const f = fuellung(BEISPIEL, { ...alt, liter: 40 });
  nah(f.verbrauch, 40 / 590 * 100);
  const ohne = fuellung({ ...BEISPIEL, eintraege: BEISPIEL.eintraege.filter(e => e.id !== 't6') }, { ...alt, liter: 40 });
  nah(f.schnitt, ohne.schnitt);
});
test('Füllung: ohne bisherigen Schnitt gibt es keinen Abstand', () => {
  const f = fuellung(mit(T1), neu({ datum: '2026-12-20', km: 15300 }));
  nah(f.verbrauch, 6);
  assert.deepEqual([f.schnitt, f.unterschied], [null, null]);
});

test('Monatskacheln: neueste zuerst, Summen nur aus Tankvorgängen', () => {
  const k = monatskacheln(BEISPIEL);
  assert.deepEqual(k.map(m => m.monat), ['2027-01', '2026-12']);
  assert.deepEqual([k[0].name, k[0].eintraege.map(e => e.id)], ['Januar 2027', ['t6', 's2']]);
  nah(k[0].kosten, 72.28);
  nah(k[0].liter, 41.3);
  nah(k[0].km, 500);
  nah(k[1].kosten, 259.66);
  nah(k[1].km, 1800);
  const nur = monatskacheln(mit(stand('2026-12-01', 14690)))[0];
  assert.deepEqual([nur.kosten, nur.liter, nur.eintraege.length], [null, null, 1]);
  assert.deepEqual(monatskacheln(mit(geloescht(T1))), []);
});
