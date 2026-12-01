import './hilfe/dom.mjs';
import { meldung } from './hilfe/dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ansichtStart } from '../docs/js/ansicht/uebersicht.js';
import { tank, stand } from './beispiel.mjs';

process.on('beforeExit', () => process.exit(process.exitCode ?? 0));
const Echt = Date;
const am = (t, ...d) => { const fest = new Echt(...d).getTime(); globalThis.Date = class extends Echt { constructor(...a) { if (a.length) super(...a); else super(fest); } static now() { return fest; } }; t.after(() => { globalThis.Date = Echt; }); };
const A = { id: 'a', name: 'Aral A', marke: 'ARAL', ort: 'Beispielstadt', strasse: 'Weg 1', lat: 50, lon: 8, offen: true, preis: 1.559 };
const B = { ...A, id: 'b', name: 'JET B', marke: 'JET', preis: 1.589 }, C = { ...A, id: 'c', name: 'Shell C', marke: 'Shell', preis: 1.609 };
const ZEIT = new Echt(2027, 9, 5, 17, 25).getTime();
const da = (mehr = {}) => ({ art: 'da', stimmung: 'ruhig', beste: A, andere: [B, C], unterschied: 2, rat: { art: 'fehlt' }, zeit: ZEIT, alt: false, ...mehr });
const leer = art => ({ art, stimmung: 'ruhig', beste: null, andere: [], unterschied: 0, rat: { art: 'fehlt' }, zeit: null, alt: false });

function app({ lage = da(), eintraege = [], verbunden = true, faellig = false, fehler = '' } = {}) {
  const ruf = [], stub = {
    ruf, merke: { hole: () => null, setze() {} }, zustand: { eintraege, fahrdaten: { staende: [], zeitraeume: [] }, stichtag: '2026-12-01' }, offen: new Set(),
    eingerichtet: () => true, dropbox: { verbunden: () => verbunden }, tankstellen: async () => [],
    preise: { einstellungen: () => ({ sorte: 'diesel', liter: 40, tankstellen: [A, B, C] }) },
    preislauf: { lage: () => lage, logos: () => ({}), fehler: () => fehler, faellig: () => faellig, beobachte() {}, async aktualisiere() { ruf.push('abfrage'); return true; }, async ladeDropbox() { ruf.push('dropbox'); } },
    waehle: n => ruf.push(`ansicht ${n}`), oeffnePreise: () => ruf.push('favoriten'), einstellungen: () => ruf.push('einstellungen'), oeffneStation: s => ruf.push(`station ${s.id}`), oeffneStatistik: w => ruf.push(`statistik ${w}`), zeigeStand: () => ruf.push('stand'),
    async sichere(e) { stub.zustand = { ...stub.zustand, eintraege: [...stub.zustand.eintraege, e] }; },
  };
  const a = ansichtStart(stub);
  a.aktualisiere();
  return { a, stub, ruf, text: () => a.el.text().replace(/\s+/g, ' ') };
}
const kachel = (a, klasse) => a.el.alle(e => e.className?.split?.(' ').includes('kachel') && e.className.split(' ').includes(klasse))[0];
const t = e => e.text().replace(/\s+/g, ' ').trim();

test('Start: Preiskachel mit Preis, Unterschied bei der eingestellten Literzahl und den beiden anderen', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const { a } = app(), k = kachel(a, 'petrol');
  assert.match(t(k), /Aral A/);
  assert.match(t(k), /1,559/);
  assert.match(t(k), /2,00 € weniger als bei Shell \(40 l\)/);
  assert.match(t(k), /JET 1,58 9 1,589/);
  assert.match(t(k), /Shell 1,60 9 1,609/);
  assert.doesNotMatch(t(k), /günstig|teuer/);
});
test('Start: bis zu vier weitere als Pille, darüber drei und der Weg zu den übrigen', async test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const weitere = n => Array.from({ length: n }, (_, i) => ({ ...B, id: `w${i}`, preis: 1.6 + i / 100 })), geschlossen = n => ({ ...leer('geschlossen'), andere: weitere(n) });
  for (const [lage, n, pillen, letzte] of [[da, 4, 4, /JET/], [da, 5, 4, /^2 weitere$/], [da, 9, 4, /^6 weitere$/], [geschlossen, 4, 4, /JET/], [geschlossen, 10, 4, /^7 weitere$/]]) {
    const { a, ruf } = app({ lage: lage === da ? da({ andere: weitere(n) }) : lage(n) }), l = a.el.alle(e => e.className === 'pillen')[0].children;
    assert.equal(l.length, pillen); assert.match(t(l.at(-1)), letzte); assert.match(t(l[0]), /1,60 0/);
    await l.at(-1).feuere('click');
    assert.ok(ruf.includes(n > 4 ? 'favoriten' : 'station w3'), JSON.stringify(ruf));
  }
});
test('Start: eine freie Tankstelle steht mit kurzem Namen da, „weitere“ ist ein eigener Text', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const frei = { ...B, marke: '', name: 'SB-Tankstelle und Getränkemarkt Mustermann', preis: 1.609 };
  const k = kachel(app({ lage: da({ andere: [B, frei] }) }).a, 'petrol');
  assert.match(t(k), /Mustermann 1,60 9/);
  assert.match(t(k), /weniger als bei Mustermann/);
  assert.doesNotMatch(t(k), /Getränkemarkt/);
  const mehr = app({ lage: da({ andere: Array(6).fill(frei) }) }).a.el.alle(e => e.className === 'pillen')[0].children.at(-1);
  assert.equal(mehr.children[0].tagName, 'span');
});
test('Start: ohne Auswahl steht da, wie viele gehen', () => assert.match(app({ lage: leer('wahl') }).text(), /Wähle bis zu zehn/));
test('Start: „noch teuer“ mit Uhrzeit und geschätzter Ersparnis', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const { a } = app({ lage: da({ stimmung: 'teuer', rat: { art: 'warten', stunde: 18, preis: 1.519, ersparnis: 1.6, cent: 4 } }) });
  assert.match(t(kachel(a, 'petrol')), /noch teuer/);
  assert.match(t(kachel(a, 'petrol')), /ab 18 Uhr etwa 1,60 € weniger/);
  assert.match(t(kachel(a, 'koralle')), /ab 18/);
});
test('Start: „gerade günstig“', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const { a } = app({ lage: da({ stimmung: 'guenstig', rat: { art: 'jetzt' } }) });
  assert.match(t(kachel(a, 'petrol')), /gerade günstig/);
  assert.match(t(kachel(a, 'koralle')), /jetzt/);
});
test('Start: alte Preise bleiben mit Uhrzeit stehen', test_ => {
  am(test_, 2027, 9, 5, 19, 30);
  const { a } = app({ lage: da({ alt: true }) });
  assert.match(t(kachel(a, 'petrol')), /1,559/);
  assert.match(t(kachel(a, 'petrol')), /Preise von 17:25 Uhr/);
  const gestern = app({ lage: da({ alt: true, zeit: new Echt(2027, 9, 4, 17, 25).getTime() }) });
  assert.match(t(kachel(gestern.a, 'petrol')), /Preise vom 04\.10\., 17:25 Uhr/);
});
test('Start: gleiche Marke heißt beim Namen, eine einzige geöffnete nennt keinen Unterschied', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const D = { ...A, id: 'd', name: 'Aral Nord', preis: 1.609 };
  assert.match(t(kachel(app({ lage: da({ andere: [B, D] }) }).a, 'petrol')), /weniger als bei Aral Nord/);
  const zu = app({ lage: da({ unterschied: 0, andere: [{ ...B, offen: false }, { ...C, offen: true, preis: null }] }) }), text = t(kachel(zu.a, 'petrol'));
  assert.doesNotMatch(text, /weniger/);
  assert.match(text, /JET geschlossen/);
  assert.match(text, /Shell –/);
});
test('Start: Geschlossene zählen beim Unterschied nicht, auch wenn sie teurer sind', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  assert.match(t(kachel(app({ lage: da({ unterschied: 1.2, andere: [B, { ...C, offen: false }] }) }).a, 'petrol')), /1,20 € weniger als bei JET/);
});

test('Start: Leerfälle der Preiskachel führen zum nächsten Schritt', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const probe = (art, wort, ziel, mehr = {}) => { const { a, ruf } = app({ lage: { ...leer(art), ...mehr.lage }, fehler: mehr.fehler }); const k = kachel(a, 'petrol'); assert.match(t(k), wort); ruf.length = 0; k.feuere('click'); assert.deepEqual(ruf, [ziel]); };
  probe('schluessel', /Preise einrichten/, 'einstellungen');
  probe('wahl', /Tankstellen wählen/, 'favoriten');
  probe('leer', /Preise werden geladen/, 'favoriten');
  probe('leer', /Keine Verbindung zum Preisdienst\./, 'favoriten', { fehler: 'Keine Verbindung zum Preisdienst.' });
  const zu = app({ lage: { ...leer('geschlossen'), andere: [{ ...A, offen: false }, { ...B, offen: false }], zeit: ZEIT } });
  assert.match(t(kachel(zu.a, 'petrol')), /Gerade alle geschlossen/);
  const ohne = app({ lage: { ...leer('ohne'), andere: [{ ...A, preis: null }], zeit: ZEIT } });
  assert.match(t(kachel(ohne.a, 'petrol')), /Kein Preis für Diesel/);
});
test('Start: Günstig-Kachel sagt, was fehlt', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  assert.match(t(kachel(app({ lage: da({ rat: { art: 'zu-wenig', tage: 2, noetig: 5 } }) }).a, 'koralle')), /noch 3 Tage/);
  assert.match(t(kachel(app().a, 'koralle')), /Preisverlauf fehlt gerade/);
});
test('Start: ohne Einträge steht in jeder Kachel, was noch fehlt', test_ => {
  am(test_, 2026, 11, 1, 8);
  const { a } = app({ lage: leer('schluessel') });
  assert.match(t(kachel(a, 'mint')), /ab der zweiten Vollfüllung/);
  assert.match(t(kachel(a, 'butter')), /noch nichts getankt/);
  assert.match(t(kachel(a, 'himmel')), /noch kein Stand/);
});
test('Start: Verbrauch, Monat und Kilometerstand aus den Einträgen', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const { a } = app({ eintraege: [stand('2027-01-01', 20000), tank('2027-09-20', '12:00', 30000), tank('2027-10-01', '12:00', 30500, { liter: 30, gesamt: 48 })] });
  const mint = t(kachel(a, 'mint')), butter = t(kachel(a, 'butter')), himmel = t(kachel(a, 'himmel'));
  assert.match(mint, /Verbrauch/);
  assert.match(mint, /6,0/);
  assert.match(mint, /Schnitt 6,0/);
  assert.match(butter, /Oktober/);
  assert.match(butter, /48 €/);
  assert.match(butter, /(weniger|mehr) als im September/);
  assert.match(himmel, /30\.500 km/);
  assert.match(himmel, /10\.500 km in diesem Jahr/);
});
test('Start: Anfang Januar steht der Vormonat da und keine erfundenen Kilometer', test_ => {
  am(test_, 2027, 0, 3, 10);
  const { a } = app({ eintraege: [tank('2026-12-04', '12:00', 15000), tank('2026-12-28', '12:00', 15800), stand('2027-01-01', 15900)] });
  const butter = t(kachel(a, 'butter'));
  assert.match(butter, /Januar/);
  assert.match(butter, /noch nichts getankt/);
  assert.match(butter, /Dezember 102 €/);
  assert.doesNotMatch(t(kachel(a, 'himmel')), /-\d/);
});

test('Start: jeder Tipp führt zum richtigen Ziel', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const { a, ruf } = app({ eintraege: [stand('2027-10-01', 30000)] });
  ruf.length = 0;
  for (const k of ['mint', 'butter', 'himmel', 'koralle']) kachel(a, k).feuere('click');
  assert.deepEqual(ruf, ['statistik alle', 'statistik uebersicht', 'stand', 'favoriten']);
  ruf.length = 0;
  for (const b of kachel(a, 'petrol').alle(e => e.tagName === 'button')) b.feuere('click');
  assert.deepEqual(ruf, ['station a', 'station b', 'station c']);
});
test('Start: die offene Monatsabfrage steht ganz oben, Kilometerstand führt dann dorthin', test_ => {
  am(test_, 2027, 0, 3, 10);
  const { a, ruf } = app();
  const erste = a.el.children[0];
  assert.match(erste.className, /monatsfrage/);
  assert.equal(erste.hidden, false);
  assert.match(t(erste), /Kilometerstand für (Dezember|Januar) eintragen/);
  ruf.length = 0;
  kachel(a, 'himmel').feuere('click');
  assert.deepEqual(ruf, []);
  assert.equal(globalThis.document.activeElement?.name, 'km');
  globalThis.document.activeElement = null;
});
test('Start: ist die Abfrage erledigt, sagt die Mitteilung das', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const { a } = app({ eintraege: [stand('2027-10-01', 30000)] });
  assert.equal(a.el.children[0].hidden, true);
  a.oeffneMonatsfrage();
  assert.match(meldung.textContent, /schon eingetragen/);
});
test('Start: „Mit Dropbox verbinden“ nur ohne Verbindung', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  assert.doesNotMatch(app().text(), /Mit Dropbox verbinden/);
  const ohne = app({ verbunden: false });
  assert.match(ohne.text(), /Mit Dropbox verbinden/);
  ohne.ruf.length = 0;
  ohne.a.el.alle(e => e.className === 'streifen')[0].feuere('click');
  assert.deepEqual(ohne.ruf, ['einstellungen']);
});
test('Start: der Takt fragt, wenn es fällig ist, und nur, solange Start zu sehen ist', async test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  globalThis.document.visibilityState = 'visible';
  const { a, ruf } = app({ faellig: true });
  ruf.length = 0;
  await a.takt();
  assert.deepEqual(ruf.filter(x => x === 'abfrage'), ['abfrage']);
  a.el.hidden = true; ruf.length = 0;
  await a.takt();
  assert.deepEqual(ruf, []);
  a.el.hidden = false; globalThis.document.visibilityState = 'hidden';
  await a.takt();
  assert.deepEqual(ruf, []);
  globalThis.document.visibilityState = 'visible';
  const ruhe = app({ faellig: false }); ruhe.ruf.length = 0;
  await ruhe.a.takt();
  assert.deepEqual(ruhe.ruf.filter(x => x === 'abfrage'), []);
});
test('Start: während jemand in der Monatsabfrage tippt, wird nicht neu gezeichnet', test_ => {
  am(test_, 2027, 0, 3, 10);
  const { a } = app(), feld = a.el.alle(e => e.tagName === 'input' && e.name === 'km')[0], vorher = a.el.alle(e => e.name === 'km')[0];
  feld.focus();
  a.aktualisiere();
  assert.equal(a.el.alle(e => e.name === 'km')[0], vorher);
  globalThis.document.activeElement = null;
});

test('Start: mit Rabatt steht klein daneben, was du zahlst, groß bleibt der Preis an der Säule', test_ => {
  am(test_, 2027, 9, 5, 17, 30);
  const k = kachel(app({ lage: da({ beste: { ...A, zahlt: 1.549 }, andere: [{ ...B, zahlt: 1.569 }, { ...C, zahlt: 1.609 }] }) }).a, 'petrol');
  assert.match(t(k), /1,559 mit Rabatt 1,54 9 1,549/);
  assert.match(t(k), /JET 1,58 9 1,589 mit Rabatt 1,56 9 1,569/);
  assert.match(t(k), /Shell 1,60 9 1,609$/);
  const zu = kachel(app({ lage: { ...leer('geschlossen'), andere: [{ ...B, offen: false, zahlt: 1.5 }] } }).a, 'petrol');
  assert.doesNotMatch(t(zu), /Rabatt/);
});
