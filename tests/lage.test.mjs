import test from 'node:test';
import assert from 'node:assert/strict';
import { guenstigKachel, lageWort, mitRabatt, preislage, tagesbalken } from '../docs/js/kern/lage.js';

const jetzt = new Date(2027, 9, 5, 17, 30);
const T = [['a', 'Eins'], ['b', 'Zwei'], ['c', 'Drei']].map(([id, name]) => ({ id, name, marke: '', ort: 'Musterstadt', strasse: 'Weg 1', lat: 50, lon: 7 }));
const wahl = { sorte: 'diesel', liter: 40, tankstellen: T };
const p = (diesel, offen = true, e10 = null) => ({ offen, e5: null, e10, diesel });
const stand = (preise, alter = 0) => ({ zeit: jetzt.getTime() - alter, ids: ['a', 'b', 'c'], preise });
const DREI = { a: p(1.589), b: p(1.559), c: p(1.609) };
// Je Tag eine Zeile je Stunde: st = { Stunde: Preis }
const verlauf = (tage, st, id = 'b', feld = 4) => Array.from({ length: tage }, (_, t) => Object.entries(st).map(([h, wert]) => {
  const z = [new Date(2027, 9, 4 - t, +h, 5).getTime(), id, null, null, null];
  z[feld] = wert;
  return z;
})).flat();
const lage = (x = {}) => preislage({ schluessel: 's', wahl, stand: stand(DREI), verlauf: [], jetzt, ...x });

test('ohne Schlüssel, Auswahl oder Stand gibt es keine Aussage', () => {
  assert.equal(lage({ schluessel: null }).art, 'schluessel');
  assert.equal(lage({ wahl: { ...wahl, tankstellen: [] } }).art, 'wahl');
  assert.equal(lage({ stand: null }).art, 'leer');
  for (const x of [{ schluessel: null }, { wahl: { ...wahl, tankstellen: [] } }, { stand: null }]) assert.equal(lage(x).stimmung, 'ruhig');
});

test('neu gewählte Tankstellen ohne Preis im Stand gelten nicht als geschlossen', () => {
  assert.equal(lage({ stand: { zeit: jetzt.getTime(), ids: ['x'], preise: { x: p(1.5) } } }).art, 'leer');
});

test('alle geschlossen oder keine mit dieser Sorte', () => {
  const zu = lage({ stand: stand({ a: p(1.5, false), b: p(1.6, false), c: p(null, false) }) });
  assert.equal(zu.art, 'geschlossen');
  assert.equal(zu.stimmung, 'ruhig');
  const ohne = lage({ stand: stand({ a: p(null), b: p(null), c: p(1.5, false) }) });
  assert.equal(ohne.art, 'ohne');
  assert.equal(ohne.stimmung, 'ruhig');
});

test('günstigste geöffnete Tankstelle, Unterschied zur teuersten geöffneten', () => {
  const l = lage();
  assert.equal(l.art, 'da');
  assert.equal(l.beste.name, 'Zwei');
  assert.equal(l.beste.preis, 1.559);
  assert.deepEqual(l.andere.map(x => [x.name, x.preis]), [['Eins', 1.589], ['Drei', 1.609]]);
  assert.ok(Math.abs(l.unterschied - 2) < 1e-9);
});

test('eine geschlossene Tankstelle zählt weder als günstigste noch als teuerste und steht hinten', () => {
  const l = lage({ stand: stand({ a: p(1.4, false), b: p(1.559), c: p(1.609) }) });
  assert.equal(l.beste.name, 'Zwei');
  assert.ok(Math.abs(l.unterschied - 2) < 1e-9);
  assert.deepEqual(l.andere.map(x => [x.name, x.offen]), [['Drei', true], ['Eins', false]]);
  const eine = lage({ stand: stand({ a: p(1.4, false), b: p(1.559), c: p(1.9, false) }) });
  assert.equal(eine.unterschied, 0);
});

test('Empfehlung und Stimmung', () => {
  assert.equal(lage({ verlauf: null }).rat.art, 'fehlt');
  assert.equal(lage({ verlauf: null }).stimmung, 'ruhig');
  const wenig = lage({ verlauf: verlauf(4, { 17: 1.56 }) });
  assert.deepEqual([wenig.rat.art, wenig.rat.tage, wenig.stimmung], ['zu-wenig', 4, 'ruhig']);
  const gut = lage({ verlauf: verlauf(5, { 8: 1.7, 17: 1.56, 20: 1.6 }) });
  assert.deepEqual([gut.rat.art, gut.stimmung], ['jetzt', 'guenstig']);
  const teuer = lage({ verlauf: verlauf(5, { 17: 1.6, 18: 1.56 }) });
  assert.deepEqual([teuer.rat.art, teuer.rat.stunde, teuer.stimmung], ['warten', 18, 'teuer']);
  assert.ok(Math.abs(teuer.rat.ersparnis - 1.6) < 1e-9);
  assert.equal(lage({ verlauf: verlauf(5, { 8: 1.6 }) }).rat.art, 'unklar');
  assert.equal(lage({ verlauf: verlauf(5, { 8: 1.6 }) }).stimmung, 'ruhig');
});

test('Preise älter als eine Stunde tragen keine Aussage', () => {
  const v = verlauf(5, { 17: 1.6, 18: 1.56 });
  const alt = lage({ verlauf: v, stand: stand(DREI, 61 * 60000) }), frisch = lage({ verlauf: v, stand: stand(DREI, 59 * 60000) });
  assert.deepEqual([alt.alt, alt.stimmung, alt.beste.preis], [true, 'ruhig', 1.559]);
  assert.deepEqual([frisch.alt, frisch.stimmung], [false, 'teuer']);
  assert.equal(alt.zeit, jetzt.getTime() - 61 * 60000);
});

test('eine andere Sorte überstimmt die bevorzugte', () => {
  const l = lage({ sorte: 'e10', stand: stand({ a: p(1.5, true, 1.7), b: p(1.5, true, 1.8), c: p(1.5, true, 1.75) }) });
  assert.deepEqual([l.beste.name, l.beste.preis], ['Eins', 1.7]);
});

test('Kachel „Günstig“', () => {
  const k = v => guenstigKachel(lage({ verlauf: v }));
  assert.equal(k(verlauf(5, { 8: 1.7, 17: 1.56 })).wert, 'jetzt');
  assert.equal(k(verlauf(5, { 17: 1.6, 18: 1.56 })).wert, 'ab 18');
  assert.match(k(verlauf(5, { 17: 1.6, 18: 1.56 })).unter, /4 ct/);
  assert.equal(k(verlauf(2, { 17: 1.6 })).wert, 'noch 3 Tage');
  assert.equal(k(verlauf(4, { 17: 1.6 })).wert, 'noch 1 Tag');
  assert.match(k(null).unter, /Preisverlauf fehlt gerade/);
  assert.equal(guenstigKachel(lage({ schluessel: null })).wert, '–');
  assert.equal(guenstigKachel(lage({ verlauf: verlauf(5, { 17: 1.6, 18: 1.56 }), stand: stand(DREI, 2 * 36e5) })).wert, '–');
});

test('das Wort zur Farbe', () => {
  assert.equal(lageWort(lage({ verlauf: verlauf(5, { 8: 1.7, 17: 1.56 }) }), 'Diesel'), 'Diesel gerade günstig');
  assert.equal(lageWort(lage({ verlauf: verlauf(5, { 17: 1.6, 18: 1.56 }) }), 'Diesel'), 'Diesel noch teuer');
  assert.equal(lageWort(lage(), 'Diesel'), '');
});

test('Tagesbalken: Mittel je Stunde der einen Tankstelle', () => {
  const v = [...verlauf(1, { 8: 1.6 }), ...verlauf(1, { 8: 1.7 }), ...verlauf(3, { 9: 1.9 }, 'a'), ...verlauf(1, { 10: 1.8 }, 'b', 3)];
  const b = tagesbalken(v, 'b', 'diesel');
  assert.equal(b.length, 24);
  assert.ok(Math.abs(b[8] - 1.65) < 1e-9);
  assert.equal(b[9], null);
  assert.equal(b[10], null);
  assert.ok(tagesbalken(null, 'b', 'diesel').every(x => x === null));
});

test('mitRabatt: Cent je Liter, auf 0,1 Cent genau, ohne Preis kein Preis', () => {
  assert.equal(mitRabatt(1.659, 1), 1.649);
  assert.equal(mitRabatt(1.659, 1.5), 1.644);
  for (const r of [undefined, null, 0]) assert.equal(mitRabatt(1.659, r), 1.659);
  assert.equal(mitRabatt(null, 2), null);
  // 1.1 + 2.2 = 3.3000000000000003: Gleiches muss gleich bleiben.
  assert.equal(mitRabatt(1.699, 2), mitRabatt(1.679, 0));
});
test('Rabatt: entscheidet, wer die günstigste ist und wie groß der Unterschied, der Preis bleibt der an der Säule', () => {
  const l = lage({ wahl: { ...wahl, tankstellen: T.map(t => (t.id === 'a' ? { ...t, rabatt: 4 } : t)) } });
  assert.deepEqual([l.beste.name, l.beste.preis, l.beste.zahlt], ['Eins', 1.589, 1.549]);
  assert.deepEqual(l.andere.map(x => [x.name, x.preis, x.zahlt]), [['Zwei', 1.559, 1.559], ['Drei', 1.609, 1.609]]);
  assert.ok(Math.abs(l.unterschied - 2.4) < 1e-9);
});
test('Rabatt: geschlossen bleibt geschlossen, und der Verlauf wird mit dem Preis an der Säule verglichen', () => {
  const zu = lage({ wahl: { ...wahl, tankstellen: T.map(t => ({ ...t, rabatt: 3 })) }, stand: stand({ a: p(1.4, false), b: p(1.559), c: p(null) }) });
  assert.equal(zu.beste.name, 'Zwei'); assert.deepEqual(zu.andere.map(x => x.zahlt), [null, 1.37]);
  const ohne = lage({ verlauf: verlauf(6, { 17: 1.56, 20: 1.5 }) }).rat, mit = lage({ wahl: { ...wahl, tankstellen: T.map(t => ({ ...t, rabatt: 3 })) }, verlauf: verlauf(6, { 17: 1.56, 20: 1.5 }) }).rat;
  assert.deepEqual(mit, ohne);
});
