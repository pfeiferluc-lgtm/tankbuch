import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, tank } from './beispiel.mjs';
import { faellig } from '../werkzeuge/helfer/termin.mjs';

const eq = assert.equal;
const f = (datum, zeit, gesendet = [], e = []) => faellig({ jetzt: { datum, zeit }, eintraege: e, stichtag: '2026-12-01', gesendet });

test('am Ersten um 8 und um 18 Uhr', () => {
  eq(f('2027-02-01', '07:59'), null);
  assert.deepEqual(f('2027-02-01', '08:00'), { schluessel: '2027-02-01T08', monat: '2027-02', text: 'Kilometerstand für Februar eintragen' });
  eq(f('2027-02-01', '12:00', ['2027-02-01T08']), null);
  eq(f('2027-02-01', '18:00', ['2027-02-01T08']).schluessel, '2027-02-01T18');
  eq(f('2027-02-01', '17:59', ['2027-02-01T08']), null);
  eq(f('2027-02-01', '20:00').schluessel, '2027-02-01T18');
});
test('vom 2. bis 4. um 8 Uhr, verpasste Termine nur einmal (der jüngste)', () => {
  eq(f('2027-02-02', '02:00'), null);
  eq(f('2027-02-02', '07:59'), null);
  eq(f('2027-02-02', '09:30').schluessel, '2027-02-02T08');
  eq(f('2027-02-02', '18:30', ['2027-02-02T08']), null);
  eq(f('2027-02-03', '08:00', ['2027-02-02T08']).schluessel, '2027-02-03T08');
  eq(f('2027-02-04', '20:59').schluessel, '2027-02-04T08');
});
test('ab 21 Uhr und ab dem 5. keine Mitteilung', () => {
  eq(f('2027-02-04', '21:00'), null);
  eq(f('2027-02-01', '23:59'), null);
  eq(f('2027-02-05', '09:00'), null);
  eq(f('2027-02-28', '09:00'), null);
});
test('nur solange der Stand des Monats fehlt', () => {
  eq(f('2027-02-01', '08:00', [], [stand('2027-02-01', 18000)]), null);
  eq(f('2027-02-02', '08:00', [], [tank('2027-02-01', '07:00', 18000)]), null);
  eq(f('2027-02-02', '08:00', [], [stand('2027-01-31', 18000)]).monat, '2027-02');
  eq(f('2027-02-02', '08:00', [], [stand('2027-02-01', 18000, { geloescht: true })]).monat, '2027-02');
});
test('vor dem Stichtag keine Mitteilung, am Stichtag schon', () => {
  eq(f('2026-11-01', '08:00'), null);
  eq(f('2026-12-01', '08:00').text, 'Kilometerstand für Dezember eintragen');
});
