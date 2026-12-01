import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { erzeugeStreckendienst } from '../docs/js/strecke.js';
import { antwort, gerade } from './hilfe/strecke.mjs';

const A = { lat: 52.52, lon: 13.405 }, B = { lat: 48.137, lon: 11.576 };
function baue(r = { ok: true, status: 200, json: async () => antwort({ punkte: gerade(5), namen: 'A 9' }) }) {
  const rufe = [], uhr = { t: 0 };
  return { rufe, uhr, dienst: erzeugeStreckendienst({ jetzt: () => uhr.t, fetch: async (u, o) => { rufe.push([u, o]); if (r instanceof Error) throw r; return r; } }) };
}

test('Streckendienst: gesendet werden nur Start und Ziel, ohne Speicher und mit der Herkunft der App', async () => {
  const { dienst, rufe } = baue(), l = await dienst.suche(A, B);
  assert.equal(rufe[0][0], 'https://routing.openstreetmap.de/routed-car/route/v1/driving/13.4050,52.5200;11.5760,48.1370?alternatives=2&steps=true&overview=false&geometries=polyline');
  const { signal, ...rest } = rufe[0][1];
  assert.deepEqual(rest, { cache: 'no-store', referrerPolicy: 'origin' }); assert.ok(signal instanceof AbortSignal);
  assert.deepEqual(l.map(s => s.name), ['Über A 9']);
});
test('Streckendienst: ohne Netz', async () => { await assert.rejects(baue(new TypeError('Load failed')).dienst.suche(A, B), /^Error: Keine Verbindung zum Streckendienst\.$/); });
test('Streckendienst: gestört', async () => { await assert.rejects(baue({ ok: false, status: 503, json: async () => { throw new SyntaxError('x'); } }).dienst.suche(A, B), /Der Streckendienst ist gerade nicht erreichbar \(503\)\./); });
test('Streckendienst: kein Weg kommt als 400 mit Grund', async () => { await assert.rejects(baue({ ok: false, status: 400, json: async () => ({ code: 'NoRoute', message: 'x' }) }).dienst.suche(A, B), /keine Strecke gefunden/); });
test('Streckendienst: eine Antwort, die keine ist', async () => { await assert.rejects(baue({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } }).dienst.suche(A, B), /Unerwartete Antwort/); });
test('Streckendienst: höchstens eine Anfrage je Sekunde', async () => {
  const { dienst, rufe, uhr } = baue();
  await dienst.suche(A, B);
  uhr.t = 999; await assert.rejects(dienst.suche(A, B), /eine Anfrage je Sekunde/); assert.equal(rufe.length, 1);
  uhr.t = 1000; await dienst.suche(A, B); assert.equal(rufe.length, 2);
});
test('Streckendienst: die Sicherheitsregel der App lässt ihn zu', () => {
  const regel = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8').match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(regel.split(';').find(t => t.trim().startsWith('connect-src')), / https:\/\/routing\.openstreetmap\.de(\s|$)/);
});
