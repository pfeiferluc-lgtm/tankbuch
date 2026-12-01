import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bisZu, entlang, leseStrecken, suchpunkte, zielorte } from '../docs/js/kern/strecke.js';
import { entfernung, orteZu } from '../docs/js/kern/preise.js';
import { entpacke } from '../docs/js/tankstellen.js';
import { antwort, gerade, GRAD } from './hilfe/strecke.mjs';

const nahe = (a, b, spiel, text) => assert.ok(Math.abs(a - b) <= spiel, `${text ?? ''} ${a} statt ${b}`);
const eine = (punkte, namen) => leseStrecken(antwort({ punkte, namen }))[0];
const ostwaerts = (lat, km) => km * GRAD / Math.cos(lat * Math.PI / 180);

test('Strecke: das Beispiel aus der Beschreibung des Formats', () => {
  const [s] = leseStrecken({ code: 'Ok', routes: [{ legs: [{ summary: '', steps: [{ geometry: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' }] }] }] });
  assert.deepEqual(s.punkte.map(p => [p.lat, p.lon]), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
});
test('Strecke: der Name kommt aus der Zusammenfassung', () => {
  const l = leseStrecken(antwort({ punkte: gerade(2), namen: 'A 115, A 9' }, { punkte: gerade(2), namen: '' }));
  assert.deepEqual(l.map(s => s.name), ['Über A 115 und A 9', 'Strecke 2']);
});
test('Strecke: Teilstücke werden eine Linie, gemeinsame Punkte zählen nicht doppelt', () => {
  const g = gerade(10), s = eine([g.slice(0, 5), g.slice(4), [g[10], g[10]]]);
  nahe(s.km, 10, 0.02); assert.equal(s.punkte.length, 11);
  assert.ok(s.punkte.every((p, i) => i === 0 || p.km > s.punkte[i - 1].km)); assert.equal(s.punkte[0].km, 0);
});
test('Strecke: dichte Punkte werden ausgedünnt, der letzte bleibt', () => {
  const s = eine(Array.from({ length: 1005 }, (_, i) => [50 + i * 0.01 * GRAD, 10]));
  assert.ok(s.punkte.length < 350, String(s.punkte.length)); nahe(s.km, 10.04, 0.02);
});
test('Strecke: Start gleich Ziel bleibt brauchbar', () => {
  const s = eine([[50, 10], [50, 10]]);
  assert.equal(s.km, 0); assert.ok(s.punkte.length >= 2); assert.equal(suchpunkte(s.punkte, 100).length, 1);
  const [x] = entlang(s.punkte, [{ lat: 50 + GRAD, lon: 10 }], 5, 100);
  nahe(x.neben, 1, 0.01); assert.equal(x.nach, 0);
});
test('Strecke: kein Weg', () => { for (const code of ['NoRoute', 'NoSegment']) assert.throws(() => leseStrecken({ code }), /keine Strecke gefunden/); });
test('Strecke: unbrauchbare Antworten', () => {
  const mit = geometry => ({ code: 'Ok', routes: [{ legs: [{ summary: '', steps: [{ geometry }] }] }] });
  for (const j of [null, {}, { code: 'Ok' }, { code: 'Ok', routes: [] }, { code: 'Ok', routes: [{}] }, { code: 'Ok', routes: [{ legs: [{ steps: [] }] }] }, mit(5), mit(''), mit('_'), mit('~~~~~~~~~~~~~~~~~~~~'), antwort({ punkte: [[95, 10], [95.1, 10]] }), { code: 'TooBig' }])
    assert.throws(() => leseStrecken(j), /Unerwartete Antwort vom Streckendienst/, JSON.stringify(j));
});

const kmVon = (strecke, x) => (x.lat - 50) / GRAD;
test('Suchpunkte: Anzahl je Abschnitt und Streckenlänge', () => {
  const lang = eine(gerade(400)).punkte;
  assert.deepEqual([50, 100, 200, 300].map(b => suchpunkte(lang, b).length), [2, 3, 5, 7]);
  assert.equal(suchpunkte(eine(gerade(30)).punkte, 100).length, 1);
  suchpunkte(lang, 100).forEach((x, i) => nahe(kmVon(lang, x), 22.5 + 45 * i, 0.1));
});
test('Suchpunkte: der letzte liegt höchstens am Ziel', () => { nahe(kmVon(null, suchpunkte(eine(gerade(48)).punkte, 100)[1]), 48, 0.05); });
test('Suchpunkte: mehr Abschnitt ändert die vorderen nicht', () => {
  const l = eine(gerade(400)).punkte;
  assert.deepEqual(suchpunkte(l, 200).slice(0, 3), suchpunkte(l, 100));
});
test('Suchpunkte: jede Stelle bis 10 km neben einer geraden Strecke liegt in einem Kreis von 25 km', () => {
  const m = suchpunkte(eine(gerade(400)).punkte, 300);
  for (let km = 0; km <= 300; km += 5) for (const seite of [-10, -5, 0, 5, 10]) {
    const lat = 50 + km * GRAD;
    assert.ok(m.some(x => entfernung(x, { lat, lon: 10 + ostwaerts(lat, seite) }) <= 25), `km ${km}, ${seite} daneben`);
  }
});

const daneben = (km, seite, id) => { const lat = 50 + km * GRAD; return { id, lat, lon: 10 + ostwaerts(lat, seite) }; };
test('Entlang: nach und neben stimmen auf 100 m', () => {
  const [x] = entlang(eine(gerade(120)).punkte, [daneben(34, 0.8, 'a')], 1, 100);
  assert.equal(x.id, 'a'); nahe(x.nach, 34, 0.1); nahe(x.neben, 0.8, 0.1);
});
test('Entlang: zwischen zwei weit entfernten Punkten zählt die Linie, nicht der nächste Punkt', () => {
  const [x] = entlang(eine([[50, 10], [50 + 80 * GRAD, 10]]).punkte, [daneben(40, 1.5, 'a')], 2, 100);
  nahe(x.nach, 40, 0.2); nahe(x.neben, 1.5, 0.1);
});
test('Entlang: weiter weg als der Abstand fällt weg', () => {
  const l = [daneben(10, 0.5, 'a'), daneben(20, 3, 'b'), daneben(30, 8, 'c')], p = eine(gerade(120)).punkte;
  assert.deepEqual([1, 5, 10].map(a => entlang(p, l, a, 100).map(x => x.id).join('')), ['a', 'ab', 'abc']);
});
test('Entlang: kurz hinter dem Abschnitt zählt nicht, hinter dem Ziel schon', () => {
  const l = [daneben(99, 0, 'a'), daneben(103, 0, 'b')];
  assert.deepEqual(entlang(eine(gerade(200)).punkte, l, 5, 100).map(x => x.id), ['a']);
  assert.deepEqual(entlang(eine(gerade(101)).punkte, l, 5, 200).map(x => x.id), ['a', 'b']);
});
test('Entlang: führt die Strecke später noch einmal vorbei, zählt der Abschnitt', () => {
  // Hin und 4 km daneben zurück: Die Station liegt näher am Rückweg, gesucht wird aber nur auf dem Hinweg.
  const hin = gerade(90), zurueck = [...hin].reverse().map(([lat]) => [lat, 10 + ostwaerts(50, 4)]);
  const [x] = entlang(eine([...hin, ...zurueck]).punkte, [daneben(20, 3, 'a')], 5, 50);
  nahe(x.nach, 20, 0.2); nahe(x.neben, 3, 0.1);
});
test('bisZu: der Teil bis dorthin, mindestens zwei Punkte', () => {
  const p = eine(gerade(200)).punkte;
  nahe(bisZu(p, 50).at(-1).km, 51, 1.1); assert.equal(bisZu(p, 0).length, 2); assert.equal(bisZu(p, 999).length, p.length);
});

const st = (ort, lat, lon) => ({ name: 'Station', ort, lat, lon });
const FRIEDBERG = [st('Friedberg', 48.35, 10.98), st('Friedberg', 48.36, 11.0), st('Augsburg', 48.37, 10.9), st('Augsburg', 48.36, 10.88), st('Dasing', 48.38, 11.05), st('Friedberg', 50.33, 8.75), st('Frankfurt am Main', 50.11, 8.68), st('Frankfurt am Main', 50.12, 8.7), st('Bad Nauheim', 50.36, 8.74)];
test('Zielorte: gleichnamige Orte kommen einzeln und mit dem größten Nachbarn', () => {
  const l = zielorte(FRIEDBERG, 'friedberg');
  assert.deepEqual(l.map(o => [o.ort, o.bei]), [['Friedberg', 'Augsburg'], ['Friedberg', 'Frankfurt am Main']]);
  nahe(l[0].lat, 48.355, 1e-9); nahe(l[1].lat, 50.33, 1e-9);
});
test('Zielorte: ein eindeutiger Ort sieht aus wie bei orteZu', () => {
  assert.deepEqual(zielorte(FRIEDBERG, 'augs'), orteZu(FRIEDBERG, 'augs').map(o => ({ ...o, bei: '' })));
  assert.deepEqual(zielorte(FRIEDBERG, 'a'), []);
});
test('Zielorte: über eine Kette von Tankstellen bleibt eine große Stadt ein Ort', () => {
  const stadt = [0, 8, 16, 24].map(k => st('Großstadt', 52 + k * GRAD, 13));
  assert.equal(zielorte([stadt[0], stadt[3], stadt[1], stadt[2]], 'groß').length, 1);
});
test('Zielorte: ohne größeren Nachbarn bleibt bei leer', () => {
  assert.deepEqual(zielorte([st('Insel', 54, 8), st('Insel', 48, 12)], 'insel').map(o => o.bei), ['', '']);
});

test('Zielorte: im echten Verzeichnis heißen keine zwei gleichnamigen Orte gleich', () => {
  const liste = entpacke(JSON.parse(readFileSync(new URL('../docs/daten/tankstellen.json', import.meta.url), 'utf8')));
  for (const ort of new Set(liste.map(s => s.ort).filter(Boolean))) {
    const bei = zielorte(liste, ort).filter(o => o.ort === ort).map(o => o.bei);
    assert.equal(new Set(bei).size, bei.length, `${ort}: ${bei}`);
    if (bei.length > 1) assert.ok(bei.every(Boolean), `${ort}: ${bei}`);
  }
});
test('Zielorte: ein Nachbar zählt für den Ort, dem er näher liegt', () => {
  const l = zielorte([st('Heim', 49, 8), st('Heim', 49.2, 8), st('Großstadt', 49.03, 8), st('Großstadt', 49.04, 8), st('Kleinstadt', 49.21, 8)], 'heim');
  assert.deepEqual(l.map(o => o.bei), ['Großstadt', 'Kleinstadt']);
});
