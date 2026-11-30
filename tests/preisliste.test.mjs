import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adresse, leseOrt } from '../docs/js/kern/preisliste.js';
import { erzeugePreise, PreisFehler } from '../docs/js/preise.js';

const SCHLUESSEL = '12345678-1234-4234-8234-123456789012';
function dienst() {
  const m = new Map(), merke = { hole: k => m.get(k) ?? null, setze: (k, v) => (v === null ? m.delete(k) : m.set(k, v)) }, rufe = [];
  return { m, rufe, p: erzeugePreise({ merke, fetch: async u => { rufe.push(u); throw new Error('keine Anfrage erwartet'); } }) };
}

test('Preisliste: Postleitzahl und Ort werden gelesen', () => {
  assert.deepEqual(leseOrt('  10115   Berlin '), { plz: '10115', ort: 'Berlin' });
  assert.deepEqual(leseOrt('61348 Bad Homburg vor der Höhe'), { plz: '61348', ort: 'Bad Homburg vor der Höhe' });
  for (const t of ['', '10115', 'Berlin', '1011 Berlin', '101155 Berlin', '10115 ---', '10115 /../x?y']) assert.equal(leseOrt(t), null, t);
});
test('Preisliste: die Adresse nennt Ort und Spritart', () => {
  const b = { plz: '10115', ort: 'Berlin' };
  assert.equal(adresse(b, 'diesel'), 'https://www.benzinpreis-aktuell.de/10115-berlin-aktuelle-dieselpreise?umkreis=10');
  assert.equal(adresse(b, 'e5'), 'https://www.benzinpreis-aktuell.de/10115-berlin-aktuelle-benzinpreise?umkreis=10');
  assert.equal(adresse(b, 'e10'), 'https://www.benzinpreis-aktuell.de/10115-berlin-aktuelle-e10preise?umkreis=10');
});
test('Preisliste: Umlaute, ß und Leerzeichen so, wie die Seite sie schreibt', () => {
  const teil = ort => /\/10115-(.*)-aktuelle/.exec(adresse({ plz: '10115', ort }, 'diesel'))[1];
  assert.equal(teil('Köln'), 'koeln');
  assert.equal(teil('Bad Ems'), 'bad-ems');
  assert.equal(teil('Großenlüder'), 'grossenlueder');
  assert.equal(teil('St. Goarshausen'), 'st-goarshausen');
  // Zerlegte Umlaute, wie sie manche Tastaturen liefern.
  assert.equal(teil('Köln'), 'koeln');
});
test('Preisliste: der Ort bleibt auf dem Gerät und löst keine Anfrage aus', () => {
  const { p, rufe } = dienst();
  assert.equal(p.ort(), null);
  p.setzeOrt('10115 Berlin');
  assert.deepEqual(p.ort(), { plz: '10115', ort: 'Berlin' });
  assert.deepEqual(rufe, []);
  assert.throws(() => p.setzeOrt('Berlin'), PreisFehler);
  assert.deepEqual(p.ort(), { plz: '10115', ort: 'Berlin' });
  p.setzeOrt(null);
  assert.equal(p.ort(), null);
});
test('Preisliste: mit dem Schlüssel wird alles davon verworfen, auch für später', () => {
  const { p, m } = dienst();
  p.setzeOrt('10115 Berlin');
  assert.throws(() => p.setzeSchluessel('falsch'), PreisFehler);
  assert.deepEqual(p.ort(), { plz: '10115', ort: 'Berlin' }, 'ein ungültiger Schlüssel verwirft nichts');
  p.setzeSchluessel(SCHLUESSEL);
  assert.equal(p.ort(), null);
  assert.ok(![...m.values()].some(v => /Berlin|10115/.test(v)));
  p.setzeSchluessel('');
  assert.equal(p.ort(), null);
});
test('Preisliste: ein unlesbarer Vermerk zählt als kein Ort', () => {
  const { p, m } = dienst();
  m.set('tankbuch-preise-ort', '{kaputt');
  assert.equal(p.ort(), null);
  m.set('tankbuch-preise-ort', '{"plz":"10115"}');
  assert.equal(p.ort(), null);
});
