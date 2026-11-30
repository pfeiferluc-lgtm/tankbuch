import { test } from 'node:test';
import assert from 'node:assert/strict';
import './hilfe/dom.mjs';
import { erzeugePreise } from '../docs/js/preise.js';
import { ansichtPreise } from '../docs/js/ansicht/preise.js';

let takt; let versatz = 0;
globalThis.setInterval = f => { takt = f; return 0; };
globalThis.document.visibilityState = 'visible';
const ST = n => ({ id: `0000000${n}-0000-4000-8000-000000000000`, name: `Station ${n}`, marke: ['ARAL', 'Shell', 'JET'][n - 1], strasse: 'Weg 1', ort: 'Musterstadt', lat: 50.1 + n / 100, lon: 7.8 });
const text = e => (e.children ?? []).map(c => (typeof c === 'object' && c ? text(c) : String(c))).join(' ') + (e.textContent && !(e.children ?? []).length ? e.textContent : '');
function baue({ schluessel = '12345678-1234-4234-8234-123456789012', stationen = [1, 2, 3], antwort = {} } = {}) {
  versatz = 0;
  const anfragen = { n: 0, aus: false }, m = new Map(), merke = { hole: k => m.get(k) ?? null, setze: (k, v) => (v === null ? m.delete(k) : m.set(k, v)) };
  const preise = erzeugePreise({ merke, jetzt: () => Date.now() + versatz, fetch: async () => { anfragen.n++; if (anfragen.aus) throw new Error('offline'); return { ok: true, status: 200, json: async () => ({ ok: true, prices: antwort }) }; } });
  if (schluessel) preise.setzeSchluessel(schluessel);
  for (const n of stationen) preise.waehle(ST(n));
  const speicher = { hole: async () => null, setze: async () => {} };
  const app = { preise, speicher, zustand: { eintraege: [], fahrdaten: { staende: [], zeitraeume: [] }, stichtag: '2026-12-01' }, eingerichtet: () => false, dropbox: { verbunden: () => false }, tankstellen: async () => [], einstellungen() {}, zeichne() {} };
  const a = ansichtPreise(app); a.el.hidden = false; a.el.contains = () => false;
  return { a, preise, anfragen };
}
const warte = () => new Promise(r => setTimeout(r, 20));

test('Preise: drei Tankstellen mit Preis, die günstigste offene ist markiert', async () => {
  const { a } = baue({ antwort: { [ST(1).id]: { status: 'open', e5: 1.759, e10: 1.699, diesel: 1.609 }, [ST(2).id]: { status: 'open', e5: 1.739, e10: 1.679, diesel: 1.599 }, [ST(3).id]: { status: 'closed' } } });
  a.aktualisiere(); await warte();
  const z = a.el.alle(e => e.className === 'tafel-zeile');
  assert.equal(z.length, 3);
  assert.deepEqual(z.map(x => /am günstigsten/.test(text(x))), [false, true, false]);
  assert.match(text(z[2]), /geschlossen/);
});
test('Preise: ohne Schlüssel keine Tafel, sondern der Weg zur Einrichtung', async () => {
  const { a } = baue({ schluessel: null });
  a.aktualisiere(); await warte();
  assert.equal(a.el.alle(e => e.className === 'tafel-zeile').length, 0);
  assert.match(text(a.el), /Schlüssel eintragen/);
});
test('Preise: ein unbekannter Stand heißt nicht „geschlossen“', async () => {
  const { a } = baue({ stationen: [1], antwort: {} });
  a.aktualisiere(); await warte();
  assert.doesNotMatch(text(a.el.alle(e => e.className === 'tafel-zeile')[0]), /geschlossen/);
});
test('Preise: eine neu gewählte Tankstelle wird nachgeladen, sobald die Minute um ist', async () => {
  const { a, preise, anfragen } = baue({ stationen: [1], antwort: { [ST(1).id]: { status: 'open', e5: 1.759, e10: 1.699, diesel: 1.609 } } });
  a.aktualisiere(); await warte();
  preise.waehle(ST(2)); versatz = 61000;
  takt(); await warte();
  assert.equal(anfragen.n, 2);
  versatz = 122000; takt(); await warte();
  assert.equal(anfragen.n, 2, 'ohne Antwort zur Station nicht jede Minute neu fragen');
});
test('Preise: die Fehlermeldung bleibt, bis wieder Preise da sind', async () => {
  const { a, anfragen } = baue({ stationen: [1], antwort: { [ST(1).id]: { status: 'open', e5: 1.759, e10: 1.699, diesel: 1.609 } } });
  anfragen.aus = true; a.aktualisiere(); await warte();
  assert.match(text(a.el), /Keine Verbindung zum Preisdienst/);
  takt(); await warte();
  assert.match(text(a.el), /Keine Verbindung zum Preisdienst/);
  anfragen.aus = false; versatz = 61000; takt(); await warte();
  assert.doesNotMatch(text(a.el), /Keine Verbindung/);
});
test('Preise: Nachladen im Hintergrund nimmt niemandem das Eingabefeld weg', async () => {
  const { a } = baue({ stationen: [1], antwort: { [ST(1).id]: { status: 'open', e5: 1.759, e10: 1.699, diesel: 1.609 } } });
  a.aktualisiere(); await warte();
  const feld = a.el.alle(e => e.name === 'ort')[0];
  const alt = Object.getOwnPropertyDescriptor(globalThis.document, 'activeElement');
  Object.defineProperty(globalThis.document, 'activeElement', { value: feld, configurable: true }); a.el.contains = e => e === feld;
  versatz = 61000; const E = Date.now; Date.now = () => E() + 6 * 60000; takt(); await warte(); Date.now = E;
  assert.equal(a.el.alle(e => e.name === 'ort')[0], feld);
  if (alt) Object.defineProperty(globalThis.document, 'activeElement', alt); else delete globalThis.document.activeElement;
});
test('Preise: alte Preise zeigen auch bei einem Fehler ihre Zeit, ältere als heute mit Datum', async () => {
  const { a, anfragen } = baue({ stationen: [1], antwort: { [ST(1).id]: { status: 'open', e5: 1.759, e10: 1.699, diesel: 1.609 } } });
  a.aktualisiere(); await warte();
  anfragen.aus = true; versatz = 61000; const E = Date.now; Date.now = () => E() + 2 * 864e5; takt(); await warte();
  const t = text(a.el); Date.now = E;
  assert.match(t, /Keine Verbindung zum Preisdienst/);
  assert.match(t, /Preise vom \d\d\.\d\d\., \d\d:\d\d Uhr/);
});
test('Preise: keine Klassennamen, die eine andere Ansicht schon gestaltet', async () => {
  const { readFileSync, readdirSync } = await import('node:fs'), ort = new URL('../docs/js/ansicht/', import.meta.url);
  const klassen = f => new Set([...readFileSync(new URL(f, ort), 'utf8').matchAll(/class: ['`]([^'`$]*)/g)].flatMap(m => m[1].trim().split(/\s+/)));
  const gemeinsam = new Set(['ansicht', 'hilfe', 'achtung', 'neben', 'haupt', 'knopf', 'feld', 'schritte', '']);
  const andere = new Set(readdirSync(ort).filter(f => !/^preis|^dom/.test(f)).flatMap(f => [...klassen(f)]));
  assert.deepEqual([...klassen('preise.js')].filter(k => andere.has(k) && !gemeinsam.has(k)), []);
});
test('Preise: die Quelle steht immer dabei', async () => {
  const { a } = baue({ stationen: [] });
  a.aktualisiere(); await warte();
  assert.match(text(a.el), /Tankerkönig \(CC BY 4\.0\)/);
  setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref();
});
