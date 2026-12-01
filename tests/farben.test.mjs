import test from 'node:test';
import assert from 'node:assert/strict';
import { LAGEN, css, farbe, grund, kontrast, ueber } from './hilfe/farben.mjs';

const KACHELN = ['--f', '--pe', '--s', '--m', '--b', '--ko'];
// Text auf welcher Fläche. Die Flächen liegen von links nach rechts übereinander auf dem Grund.
const TEXTE = [
  ['--t'], ['--l'], ['--rot'], ['--bern'],
  ['--t', '--f'], ['--l', '--f'], ['--rot', '--f'], ['--bern', '--f'], ['--t', '--f', '--zh'], ['--l', '--f', '--zh'],
  ['--pt', '--pe'], ['--ps', '--pe'], ['--pt', '--pe', '--pille'], ['--ps', '--pe', '--pille'],
  ['--st', '--s'], ['--mt', '--m'], ['--bt', '--b'], ['--kt', '--ko'], ['--mt', '--m', '--zh'], ['--st', '--s', '--zh'],
  // Das grüne Rabattschild liegt auf jeder Fläche, auf der Preise stehen.
  ...[[], ['--f'], ['--pe'], ['--pe', '--pille'], ['--ak'], ['--f', '--ak']].map(unter => ['--mt', ...unter, '--m']),
  ['--aufak', '--ak'], ['--rot', '--rot-grund'], ['--bern', '--bern-grund'], ['--t', '--deck'], ['--l', '--deck'], ['--rot', '--deck'], ['--t', '--feld'], ['--l', '--feld'],
  ...KACHELN.flatMap(k => [['--navt', k, '--nav'], ['--navl', k, '--nav']]), ['--navt', '--nav'], ['--navl', '--nav'],
];
// Flächen und Zeichen ohne Text: mindestens 3:1.
const ZEICHEN = [['--ak'], ['--ak', '--f'], ['--gut'], ['--rot'], ['--bern'], ['--daten', '--f'], ['--rand', '--f'], ['--rand']];

for (const [name, l] of Object.entries(LAGEN)) {
  const unten = grund(l);
  const schlechtester = ([vorn, ...flaechen]) => Math.min(...unten.map(g => {
    const flaeche = flaechen.reduce((u, k) => ueber(farbe(l[k]), u), g);
    return kontrast(ueber(farbe(l[vorn]), flaeche), flaeche);
  }));
  test(`Lage ${name}: jeder Text ist an der ungünstigsten Stelle mindestens 4,5:1 lesbar`, () => {
    const zuSchwach = TEXTE.map(p => [p.join(' auf '), schlechtester(p)]).filter(([, k]) => k < 4.5).map(([p, k]) => `${p}: ${k.toFixed(2)}`);
    assert.deepEqual(zuSchwach, []);
  });
  test(`Lage ${name}: Zeichen und Ränder mindestens 3:1`, () => {
    assert.deepEqual(ZEICHEN.map(p => [p.join(' auf '), schlechtester(p)]).filter(([, k]) => k < 3).map(([p, k]) => `${p}: ${k.toFixed(2)}`), []);
  });
}

test('jede Lage legt dieselben Farben fest, keine erbt von einer anderen', () => {
  const soll = Object.keys(LAGEN['ruhig hell']).sort();
  for (const [name, l] of Object.entries(LAGEN)) assert.deepEqual(Object.keys(l).sort(), soll, name);
});

test('Text ist nie blasser als seine Farbe: keine Deckkraft unter Text', () => {
  const regeln = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, wahl, inhalt]) => /(^|[^-])opacity:\s*0?\.\d/.test(inhalt) && !/^\s*(#grund|\.kurve|\.balken|\.grafik|@|from|to)/.test(wahl) && !/:disabled|svg|path|rect/.test(wahl));
  assert.deepEqual(regeln.map(r => r[1].trim()), []);
});

test('Schriftgrößen wachsen mit der Systemschrift (rem, em oder min damit, nie reine px)', () => {
  const px = [...css.matchAll(/font(?:-size)?:\s*([^;}]*)/g)].map(m => m[1]).filter(w => /(^|\s)\d+(\.\d+)?px/.test(w)).filter(w => w !== '17px');
  assert.deepEqual(px, []);
});

test('Bewegung, Transparenz und Kontrast der Systemeinstellungen sind berücksichtigt', () => {
  for (const x of ['prefers-reduced-motion: reduce', 'prefers-reduced-transparency: reduce', 'prefers-contrast: more']) assert.ok(css.includes(x), x);
});

// Was in einer Zeile stehen bleiben muss, wächst bei sehr großer Systemschrift nur bis zum Platz auf dem Bildschirm (WCAG 1.4.10).
for (const wahl of ['.titel h1', '#status', '.wannknopf', '.blatt-kopf h2', '.schliessen', '.drei-sorten dd', '.station-fuss > *']) {
  test(`große Systemschrift: ${wahl} wächst höchstens bis zur Breite des Bildschirms`, () => {
    const groessen = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, w]) => w.trim().split(/\s*,\s*/).includes(wahl)).flatMap(([, , i]) => [...i.matchAll(/font-size:\s*([^;}]+)/g)].map(m => m[1].trim()));
    assert.ok(groessen.length > 0);
    for (const g of groessen) assert.match(g, /^min\([\d.]+rem, [\d.]+vw\)$/);
  });
}

test('große Systemschrift: Titel brechen nicht mitten im Wort um', () => {
  for (const [, inhalt] of css.matchAll(/(?:^|\n)\.titel h1 \{([^}]*)\}/g)) assert.doesNotMatch(inhalt, /overflow-wrap:\s*anywhere/);
});

test('große Systemschrift: die Beschriftung im Diagramm wächst nicht aus der festen Zeichnung', () => {
  for (const [, inhalt] of css.matchAll(/\.skala[^{}]*\{([^}]*)\}/g)) assert.doesNotMatch(inhalt, /font-size/);
});

for (const wahl of ['.preisstand', '.kachel-kopf']) {
  test(`große Systemschrift: ${wahl} bricht um, statt über den Rand zu laufen`, () => {
    const [, inhalt] = css.match(new RegExp(`\\n${wahl.replace('.', '\\.')} \\{([^}]*)\\}`));
    assert.match(inhalt, /flex-wrap:\s*wrap/);
  });
}
