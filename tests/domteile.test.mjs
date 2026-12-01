import './hilfe/dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ICON } from '../docs/js/ansicht/symbole.js';
import { balken, kurve } from '../docs/js/ansicht/domkurve.js';
import { markeVon } from '../docs/js/kern/marken.js';
import { doppelpreis, kachel, nurVorlesen, preisZahl, schild, symbol, symbolknopf } from '../docs/js/ansicht/domteile.js';

test('preisZahl: dritte Stelle hochgestellt, vorgelesen wird der ganze Preis', () => {
  const e = preisZahl(1.559), [sicht, gelesen] = e.children;
  assert.equal(sicht.attrs['aria-hidden'], 'true');
  assert.deepEqual([sicht.children[0], sicht.children[1].tagName, sicht.children[1].text().trim()], ['1,55', 'sup', '9']);
  assert.equal(gelesen.text(), '1,559');
});

test('schild: Logo, wenn eines da ist, sonst der Name in Markenfarbe', () => {
  const mit = schild({ marke: 'Shell', name: 'Shell Beispielstadt' }, { shell: 'data:image/png;base64,AA' });
  assert.equal(mit.className, 'logo');
  assert.deepEqual([mit.children[0].tagName, mit.children[0].attrs.src, mit.children[0].attrs.alt], ['img', 'data:image/png;base64,AA', 'Shell']);
  const ohne = schild({ marke: 'Shell', name: '' }, {});
  assert.equal(ohne.className, 'logo schild shell');
  assert.equal(ohne.text(), 'Shell');
  assert.equal(schild({ marke: '', name: 'Tankstelle am Markt' }, undefined).className, 'logo schild frei');
});

test('schild: Ein Wort, das nicht ins Logo passt, wird nicht abgeschnitten, sondern durch die Zapfsäule ersetzt', () => {
  const lang = schild({ marke: 'Supermarkt-Tankstelle', name: '' }, {});
  assert.deepEqual(lang.children.map(e => e.className), ['symbol', 'nur-vorlesen']);
  assert.equal(lang.children[1].text(), 'Supermarkt-Tankstelle');
  assert.equal(schild({ marke: 'MARKANT', name: '' }, {}).children[0].className, 'symbol');
  assert.equal(schild({ marke: 'Raiffeisen', name: '' }, {}).children[0].className, 'symbol');
  for (const marke of ['ED', 'Gulf', 'Classic', 'Tamoil', 'Globus']) assert.equal(schild({ marke, name: '' }, {}).text(), marke);
});
test('schild: star und ORLEN haben je ihr eigenes Logo', () => {
  const bild = (marke, logos) => schild({ marke, name: '' }, logos).children[0].attrs?.src;
  const star = 'data:image/png;base64,AA', orlen = 'data:image/png;base64,BB';
  assert.equal(bild('STAR', { orlen: star, 'orlen-neu': orlen }), star);
  assert.equal(bild('ORLEN', { orlen: star, 'orlen-neu': orlen }), orlen);
  assert.equal(schild({ marke: 'ORLEN', name: '' }, { orlen: star }).text(), 'Orlen');
  // Calpam kam nach den Angaben aus OpenStreetMap dazu: Dort zählt die Marke weiter als frei.
  assert.equal(bild('CALPAM', { calpam: star }), star);
  assert.equal(markeVon('CALPAM', '').art, 'frei');
});

test('symbol: nur Zierde, jedes Symbol ist gezeichnet', () => {
  for (const name of ['start', 'preise', 'zapf', 'verlauf', 'statistik', 'regler', 'nah', 'karte', 'weiter', 'runter', 'haken', 'stern', 'uhr']) assert.ok(ICON[name], name);
  const e = symbol('karte');
  assert.equal(e.attrs['aria-hidden'], 'true');
  assert.match(e.innerHTML, /^<svg viewBox="0 0 24 24">/);
  assert.throws(() => symbol('gibtsnicht'), /gibtsnicht/);
});

test('symbolknopf: hat immer einen Namen zum Vorlesen', () => {
  let n = 0;
  const e = symbolknopf('karte', 'Karte', () => { n++; }, { 'aria-pressed': 'false' });
  assert.deepEqual([e.tagName, e.attrs['aria-label'], e.attrs['aria-pressed']], ['button', 'Karte', 'false']);
  e.feuere('click');
  assert.equal(n, 1);
});

test('kachel: mit Ziel ein Knopf, ohne Ziel keiner', () => {
  const mit = kachel({ class: 'mint halb', onclick() {} }, 'Text'), ohne = kachel({ class: 'butter' }, 'Text');
  assert.deepEqual([mit.tagName, mit.className, mit.attrs.type ?? mit.type], ['button', 'kachel mint halb', 'button']);
  assert.deepEqual([ohne.tagName, ohne.className], ['div', 'kachel butter']);
});

test('nurVorlesen steht im Text, ist aber nicht zu sehen', () => {
  assert.equal(nurVorlesen('weniger').className, 'nur-vorlesen');
});

const svg = e => e.innerHTML;
test('kurve: ohne Werte nichts, ein Wert ein Punkt, mehrere eine Linie mit Punkt am Ende', () => {
  assert.equal(kurve([]), null);
  const eins = svg(kurve([6.1]));
  assert.equal((eins.match(/<circle/g) ?? []).length, 1);
  assert.equal((eins.match(/<path/g) ?? []).length, 0);
  const drei = svg(kurve([6.1, 6.4, 5.9]));
  assert.equal((drei.match(/<circle/g) ?? []).length, 1);
  assert.match(drei, /class="strich"/);
  assert.doesNotMatch(drei, /NaN|undefined/);
});
test('kurve: gleiche Werte ergeben eine waagerechte Linie, keine Division durch null', () => {
  const y = [...svg(kurve([6, 6, 6])).match(/class="strich" d="([^"]*)"/)[1].matchAll(/[\d.]+ ([\d.]+)/g)].map(m => m[1]);
  assert.equal(new Set(y).size, 1);
});
test('kurve: der höchste Wert liegt oben', () => {
  const [, hoch, tief] = [...svg(kurve([5, 8, 4])).match(/class="strich" d="([^"]*)"/)[1].matchAll(/[\d.]+ ([\d.]+)/g)].map(m => Number(m[1]));
  assert.ok(hoch < tief);
});

test('balken: je Wert einer, der gewählte ist hervorgehoben, ohne Werte nichts', () => {
  const t = svg(balken([10, 0, 30], 2));
  assert.equal((t.match(/<rect/g) ?? []).length, 3);
  assert.equal((t.match(/class="an"/g) ?? []).length, 1);
  assert.ok(t.indexOf('class="an"') > t.lastIndexOf('<rect'));
  assert.doesNotMatch(t, /NaN|height="-/);
  assert.equal(balken([], 0), null);
  assert.doesNotMatch(svg(balken([0, 0], 1)), /NaN/);
});

test('doppelpreis: groß der Preis an der Säule, daneben klein der mit Rabatt, ohne Rabatt nur der Preis', () => {
  const e = doppelpreis(1.659, 1.649), [gross, klein] = e.children;
  assert.equal(e.className, 'doppelpreis'); assert.equal(gross.className, 'preis'); assert.equal(klein.className, 'rabattpreis');
  assert.match(gross.text(), /1,659/); assert.equal(klein.text().replace(/\s+/g, ' ').trim(), 'mit Rabatt 1,64 9 1,649');
  for (const zahlt of [1.659, null, undefined]) assert.equal(doppelpreis(1.659, zahlt).className, 'preis');
});
