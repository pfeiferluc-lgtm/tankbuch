import { test } from 'node:test';
import assert from 'node:assert/strict';
import { El } from './hilfe/dom.mjs';
import { erzeugeKarte } from '../docs/js/ansicht/karte.js';

const zuege = [];
El.prototype.getContext = () => { const z = { punkte: [], striche: [] }; zuege.push(z); return { scale() {}, beginPath() {}, lineTo(x, y) { z.punkte.push([x, y]); }, stroke() { z.striche.push(this.lineWidth); } }; };
const GRAD = 180 / Math.PI / 6371, gerade = (n, schritt) => Array.from({ length: n }, (_, i) => ({ lat: 50 + i * schritt * GRAD, lon: 10 }));
const leinwand = k => k.el.alle(e => e.tagName === 'canvas')[0];
const baue = () => { const k = erzeugeKarte({ waehle() {} }); zuege.length = 0; return k; };

test('Linie: erst der breite Rand, dann die Farbe, durch alle sichtbar verschiedenen Punkte', () => {
  const k = baue(), p = gerade(5, 10);
  k.passe(p); k.linie(p);
  const z = zuege.at(-1);
  assert.equal(z.punkte.length, 5); assert.equal(z.striche.length, 2); assert.ok(z.striche[0] > z.striche[1]);
  assert.ok(z.punkte[0][1] > z.punkte[4][1], 'Norden ist oben');
  assert.equal(leinwand(k).hidden, false);
});
test('Linie: Punkte, die auf demselben Bildpunkt lägen, fallen weg, der letzte nicht', () => {
  const k = baue(), p = [...gerade(2, 100), ...gerade(2000, 0.001).map(x => ({ ...x, lat: x.lat + 100 * GRAD }))];
  k.passe(gerade(2, 100)); k.linie(p);
  const z = zuege.at(-1);
  assert.ok(z.punkte.length < 20, String(z.punkte.length));
});
test('Linie: ohne Strecke ist nichts zu sehen', () => {
  const k = baue(), p = gerade(5, 10);
  assert.equal(leinwand(k).hidden, true, 'von Anfang an');
  k.linie(p); k.linie([]);
  assert.equal(leinwand(k).hidden, true);
});
