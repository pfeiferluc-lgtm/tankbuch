import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grob, suchpunkt, umgebung } from '../docs/js/kern/umgebung.js';

// 0,01 Grad Breite sind rund 1,11 km.
const S = (name, nord) => ({ name, ort: `${name}dorf`, lat: 50 + nord, lon: 7.8 });
const L = [S('C', 0.2), S('B', 0.05), S('A', 0.01)], HIER = { lat: 50, lon: 7.8 };

test('Umgebung: alles bis 10 km, das Nächste zuerst, mit Entfernung', () => {
  const l = umgebung(L, HIER, 10);
  assert.deepEqual(l.map(s => s.name), ['A', 'B']);
  assert.ok(Math.abs(l[0].weg - 1.112) < 0.01 && Math.abs(l[1].weg - 5.56) < 0.01);
  assert.equal(L[0].weg, undefined, 'das Verzeichnis bleibt unverändert');
});
test('Umgebung: leeres Verzeichnis oder weitab ergibt eine leere Liste', () => {
  assert.deepEqual(umgebung([], HIER, 10), []);
  assert.deepEqual(umgebung(L, { lat: 10, lon: 10 }, 10), []);
});
test('Suchpunkt: gesucht wird um die nächste Tankstelle, nie um den Standort', () => {
  const o = suchpunkt(L, { lat: 50.0123, lon: 7.8011 });
  assert.deepEqual([o.lat, o.lon, o.ort], [L[2].lat, L[2].lon, 'Adorf']);
  // Zwei Standorte mit derselben nächsten Tankstelle ergeben dieselbe Anfrage.
  assert.deepEqual(suchpunkt(L, { lat: 50.002, lon: 7.81 }), o);
});
test('Suchpunkt: ohne Verzeichnis und weiter als 25 km weg gibt es keinen', () => {
  assert.equal(suchpunkt([], HIER), null);
  assert.equal(suchpunkt(L, { lat: 48, lon: 7.8 }), null);
});
test('Suchpunkt: fehlt der Ort, steht der Name da', () => {
  assert.equal(suchpunkt([{ ...L[2], ort: undefined }], HIER).ort, 'A');
});
test('Grob: für den Kartenausschnitt zählt der Standort nur auf etwa 1 km', () => {
  assert.deepEqual(grob({ lat: 50.12345, lon: 7.83777 }), { lat: 50.12, lon: 7.84 });
});
