import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entzerre, KACHEL, kacheln, naechste, passe, spannweite, vonWelt, zuWelt } from '../docs/js/kern/karte.js';

const M = { lat: 51.3127, lon: 9.4797 }, nah = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test('Karte: Umrechnung hin und zurück, bekannte Kachel', () => {
  for (const z of [6, 12, 17]) { const w = vonWelt(zuWelt(M, z), z); nah(w.lat, M.lat); nah(w.lon, M.lon); }
  nah(zuWelt({ lat: 0, lon: 0 }, 1).x, 256); nah(zuWelt({ lat: 0, lon: 0 }, 1).y, 256);
  const w = zuWelt({ lat: 52.5163, lon: 13.3777 }, 12); // Brandenburger Tor: 12/2200/1343
  assert.deepEqual([Math.floor(w.x / KACHEL), Math.floor(w.y / KACHEL)], [2200, 1343]);
});
test('Karte: die Kacheln decken den Ausschnitt lückenlos und keine mehr', () => {
  const k = kacheln(M, 12, 375, 400);
  assert.ok(Math.min(...k.map(t => t.links)) <= 0 && Math.max(...k.map(t => t.links)) + KACHEL >= 375);
  assert.ok(Math.min(...k.map(t => t.oben)) <= 0 && Math.max(...k.map(t => t.oben)) + KACHEL >= 400);
  assert.ok(k.every(t => t.links > -KACHEL && t.links < 375 && t.oben > -KACHEL && t.oben < 400));
  assert.equal(new Set(k.map(t => `${t.x}/${t.y}`)).size, k.length);
  assert.ok(kacheln({ lat: 85, lon: 179.9 }, 6, 800, 800).every(t => t.x >= 0 && t.x < 64 && t.y >= 0 && t.y < 64));
});
test('Karte: der Ausschnitt zeigt alle Punkte mit Rand', () => {
  const punkte = [M, { lat: 51.47, lon: 9.49 }, { lat: 51.29, lon: 9.55 }], a = passe(punkte, 375, 400), m = zuWelt(a, a.z);
  for (const p of punkte) { const w = zuWelt(p, a.z); assert.ok(Math.abs(w.x - m.x) <= 375 / 2 - 40 && Math.abs(w.y - m.y) <= 400 / 2 - 40); }
  for (let d = 0.02; d < 1; d *= 1.15) {
    const l = [M, { lat: M.lat + d, lon: M.lon + d / 9 }], s = passe(l, 375, 400), oben = Math.min(...l.map(p => zuWelt(p, s.z).y)) - (zuWelt(s, s.z).y - 200);
    assert.ok(oben >= 100, `oben bleibt Platz für die Knöpfe (${oben.toFixed(0)} bei ${d.toFixed(2)})`);
  }
  assert.equal(passe([M], 375, 400).z, 14);
  const leer = passe([], 375, 400); assert.equal(leer.z, 6); assert.ok(leer.lat > 50 && leer.lat < 52);
});
test('Karte: überlappende Schilder werden zu Punkten, die wichtigen bleiben', () => {
  const s = [{ id: 'a', x: 100, y: 100, rang: 2 }, { id: 'b', x: 110, y: 105, rang: 1 }, { id: 'c', x: 300, y: 100, rang: 3 }];
  assert.deepEqual(entzerre(s).map(x => [x.id, x.klein]), [['a', true], ['b', false], ['c', false]]);
});
test('Karte: gesucht wird um den nächsten Ort aus der Liste', () => {
  const liste = [{ ort: "Fern", lat: 52, lon: 8 }, { ort: "Nah", lat: 51.32, lon: 9.48 }];
  assert.equal(naechste(liste, M).ort, 'Nah'); assert.equal(naechste([], M), null);
  assert.equal(spannweite(M, 17, 375, 400), 3); assert.equal(spannweite(M, 8, 375, 400), 25);
  const r = spannweite(M, 12, 375, 400); assert.ok(r >= 4 && r <= 7);
});
