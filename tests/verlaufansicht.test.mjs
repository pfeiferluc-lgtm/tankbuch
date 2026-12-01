import './hilfe/dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ansichtVerlauf } from '../docs/js/ansicht/verlauf.js';
import { ansichtStatistik } from '../docs/js/ansicht/statistik.js';
import { oeffneEinstellungen } from '../docs/js/ansicht/einstellungen.js';
import { blatt } from '../docs/js/ansicht/dom.js';
import { BEISPIEL, EINTRAEGE, LEER, stand, tank } from './beispiel.mjs';

process.on('beforeExit', () => process.exit(process.exitCode ?? 0));
const glatt = e => e.text().replace(/\s+/g, ' ').replace(/\s+(?=[,.])/g, '').trim();
const hat = k => e => String(e.className).split(' ').includes(k);
const ARAL = 'data:image/png;base64,AAAA';
function app(zustand = BEISPIEL, mehr = {}) {
  return { zustand, offen: new Set(), merke: { hole: () => null, setze() {} }, preislauf: { logos: () => ({ aral: ARAL }) }, tankstellen: async () => [], async sichere() {}, zeichne() {}, ...mehr };
}
const verlauf = (...a) => { const v = ansichtVerlauf(app(...a)); v.aktualisiere(); return v.el; };

// ---------------------------------------------------------------- Verlauf
test('Verlauf: eine Kachel je Monat, neueste zuerst, mit Summe, Kilometern und Litern', () => {
  const l = verlauf().alle(hat('monat'));
  assert.equal(l.length, 2); assert.ok(l.every(hat('kachel')));
  assert.deepEqual(l.map(k => glatt(k.alle(hat('kachel-kopf'))[0])), ['Januar 2027 72,28 €', 'Dezember 2026 259,66 €']);
  assert.deepEqual(l.map(k => glatt(k.children[1])), ['500 km, 41,3 Liter', '1.800 km, 150,0 Liter']);
  assert.deepEqual(l.map(k => k.alle(hat('eintrag')).length), [2, 6]);
});
test('Verlauf: ein Monat ohne Tanken hat keine Summe, einer ohne Kilometer keine', () => {
  const nur = verlauf({ ...LEER, eintraege: [stand('2027-03-01', 20000)] }).alle(hat('monat'))[0];
  assert.equal(glatt(nur.alle(hat('kachel-kopf'))[0]), 'März 2027');
  assert.doesNotMatch(glatt(nur), /null|NaN|–|€|Liter/);
  const eins = verlauf({ ...LEER, eintraege: [tank('2027-03-05', '08:00', 20000)] }).alle(hat('monat'))[0];
  assert.equal(glatt(eins.children[1]), '30,0 Liter');
});
test('Verlauf: jeder Tankvorgang mit Schild, Tag, Ort, Litern, Preis, Kilometern, Betrag und Verbrauch', () => {
  const e = tank('2027-03-05', '08:00', 20000, { tankstelle: 'Aral Süd', ort: 'Musterstadt' }), f = tank('2027-03-15', '08:00', 20500, { liter: 35, gesamt: 59.5, tankstelle: 'Freie', ort: '' });
  const [neu, alt] = verlauf({ ...LEER, eintraege: [e, f] }).alle(hat('eintrag'));
  assert.equal(glatt(alt), 'Aral Süd 05.03., Musterstadt 30,00 l zu 1,70 0 1,700 € 20.000 km 51,00 €');
  assert.equal(alt.alle(x => x.tagName === 'img')[0].attrs.src, ARAL);
  assert.match(glatt(neu), /^Frei Freie 15\.03\. 35,00 l zu 1,70 0 1,700 € 20\.500 km, 500 km gefahren 59,50 € 7,0 l\/100 km$/);
  assert.ok(neu.alle(hat('schild'))[0]);
});
test('Verlauf: Kilometerstände, Lücken und nicht vollgetankt bleiben erkennbar, offene Einträge auch', () => {
  const a = app(); a.offen = new Set(['t2', 's1']);
  const v = ansichtVerlauf(a); v.aktualisiere();
  const t = v.el.alle(hat('eintrag')).map(glatt);
  assert.ok(t.some(x => /^km Kilometerstand 01\.01\. 16\.490 km$/.test(x)), t.join('\n'));
  assert.ok(t.some(x => /davor fehlt ein Tankvorgang/.test(x)) && t.some(x => /nicht vollgetankt/.test(x)));
  assert.equal(t.filter(x => /nur auf diesem Gerät/.test(x)).length, 2);
  assert.match(glatt(v.el), /2 Einträge sind noch nicht in der Dropbox/);
});
test('Verlauf: Antippen öffnet wie bisher das Ändern mit Löschen', async () => {
  const a = app(), v = ansichtVerlauf(a); v.aktualisiere();
  const [neuester] = v.el.alle(hat('eintrag'));
  assert.equal(neuester.tagName, 'button');
  await neuester.feuere('click');
  const d = document.body.children.at(-1);
  assert.equal(d.tagName, 'dialog');
  assert.match(glatt(d), /^Tankvorgang/);
  assert.ok(d.alle(e => e.tagName === 'button' && glatt(e) === 'Löschen')[0]);
  assert.equal(d.alle(e => e.tagName === 'input' && e.name === 'km')[0].value, '16.990');
});
test('Verlauf: leer lädt er zum Tanken ein, Nachtragen geht immer', () => {
  const leer = glatt(verlauf(LEER));
  assert.match(leer, /Noch keine Einträge/); assert.match(leer, /Kilometerstand nachtragen/);
  assert.match(glatt(verlauf()), /Kilometerstand nachtragen/);
});
test('Verlauf: ohne gemeinsame Preisabfrage erscheinen Schilder ohne Logo', () => {
  const v = ansichtVerlauf(app(BEISPIEL, { preislauf: undefined })); v.aktualisiere();
  assert.ok(v.el.alle(hat('schild')).length > 0);
});

// ---------------------------------------------------------------- Statistik
function statistik(wahl, zustand = BEISPIEL) { const s = ansichtStatistik(app(zustand)); s.aktualisiere(); if (wahl) s.zeige(wahl); return s.el; }
const grafiken = el => el.alle(e => e.tagName === 'figure').map(f => ({ titel: glatt(f.alle(e => e.tagName === 'figcaption')[0]), svg: f.alle(e => e.innerHTML)[0].innerHTML, kachel: hat('kachel')(f) }));
const werte = el => el.alle(hat('wert')).map(w => [glatt(w.children[0]), glatt(w.children[1])]);

test('Statistik: die wichtigste Zahl steht zuerst und groß', () => {
  const erste = (wahl, z) => { const l = statistik(wahl, z).alle(hat('erster')); assert.equal(l.length, 1); return glatt(l[0]); };
  assert.equal(erste(null), 'Insgesamt ausgegeben 331,94 €');
  assert.equal(erste('monat'), 'Im Januar 2027 ausgegeben 72,28 €');
  assert.equal(erste('jahr'), '2027 ausgegeben 72,28 €');
  assert.equal(erste('alle'), 'Insgesamt ausgegeben 331,94 €');
});
test('Statistik: ohne Tankvorgang ist die erste Zahl die Strecke', () => {
  const z = { ...LEER, eintraege: [stand('2027-03-01', 20000), stand('2027-04-01', 20900)] };
  const el = statistik('jahr', z), [e] = el.alle(hat('erster'));
  assert.equal(glatt(e).replace(/ nicht.*| mit.*| läuft.*/, ''), '2027 gefahren 900 km');
  assert.equal(werte(el).filter(([n]) => /ausgegeben|Kosten/.test(n)).length, 0);
});
test('Statistik: erst die Zahl, dann Diagramme, dann Werte, Tabelle und Tankstellen', () => {
  const art = e => (hat('wahl')(e) ? 'wahl' : hat('blaettern')(e) || hat('zeitraum')(e) ? 'zeit' : e.tagName === 'figure' ? 'bild' : e.alle(hat('erster')).length ? 'zahl' : hat('werte')(e) ? 'werte' : e.alle(x => x.tagName === 'details').length || e.tagName === 'details' ? 'tabelle' : 'mehr');
  const folge = el => el.children.map(art).filter((x, i, l) => x !== l[i - 1]);
  for (const w of ['monat', 'jahr', 'alle']) assert.deepEqual(folge(statistik(w)), ['wahl', 'zeit', 'zahl', 'bild', 'werte', 'tabelle', 'mehr'], w);
});
test('Statistik: der Verbrauch ist eine Linie, Kilometer und Kosten bleiben Säulen', () => {
  for (const w of ['monat', 'jahr', 'alle']) {
    const g = grafiken(statistik(w)), finde = r => g.find(x => r.test(x.titel));
    assert.ok(g.every(x => x.kachel));
    const v = finde(/^Verbrauch/);
    assert.match(v.svg, /class="punkt/); assert.doesNotMatch(v.svg, /class="saeule/);
    assert.match(finde(/^Kilometer/).svg, /class="saeule/); assert.match(finde(/^Kosten/).svg, /class="saeule/);
  }
  assert.match(grafiken(statistik('alle')).find(x => /^Verbrauch/.test(x.titel)).svg, /class="linie"/);
  assert.match(glatt(statistik('monat').alle(e => e.tagName === 'figure').find(f => /^Verbrauch/.test(glatt(f)))), /getankt laut Cupra/);
});
test('Statistik: alle bisherigen Werte sind noch da', () => {
  const namen = (w, z) => werte(statistik(w, z)).map(([n]) => n);
  assert.deepEqual(namen('monat'), ['Im Januar 2027 ausgegeben', 'Verbrauch', 'Kosten je 100 km', 'Gefahren', 'Ø am Tag', 'Getankt', 'Ø Literpreis']);
  assert.deepEqual(namen('alle'), ['Insgesamt ausgegeben', 'Verbrauch', 'Kosten je 100 km', 'Gefahren', 'Getankt', 'Ø Literpreis', 'Kilometerstand']);
  const jahre = werte((() => { const s = ansichtStatistik(app()); s.zeige('jahr'); s.el.alle(e => e.attrs['aria-label'] === 'Zurück')[0].feuere('click'); return s.el; })());
  for (const n of ['2026 ausgegeben', 'Gefahren', 'Ø im Monat', 'Stärkster Monat', 'Schwächster Monat', 'Getankt', 'Ø Literpreis']) assert.ok(jahre.some(([x]) => x === n), `${n} in ${jahre.map(x => x[0])}`);
});
test('Statistik: Tabelle und Tankstellen sind noch da, Tankstellen mit Schild', () => {
  const el = statistik('alle'), tabelle = el.alle(e => e.tagName === 'table')[0];
  assert.match(glatt(tabelle), /km l\/100 km € 2026 .*259,66 2027 .*72,28/);
  const orte = el.alle(hat('tankstellen'))[0];
  assert.equal(orte.children.length, 2); assert.equal(orte.alle(hat('logo')).length, 2);
  assert.match(glatt(orte), /A Adorf 4×/);
});
test('Statistik, Übersicht: Summe groß, Ausgaben je Monat als Säulen, Liter und Tabellen je Jahr', () => {
  const el = statistik(null);
  assert.deepEqual(werte(el).map(([n]) => n), ['Insgesamt ausgegeben', 'Getankt', 'Verbraucht']);
  const [g] = grafiken(el);
  assert.equal(g.titel, 'Ausgegeben je Monat'); assert.match(g.svg, /Dezember 2026: 259,66 €/);
  assert.deepEqual(el.alle(e => e.tagName === 'table').map(t => glatt(t.alle(e => e.tagName === 'tr').at(-1)).split(' ')[0]), ['Jahr', 'Jahr']);
  assert.match(glatt(el), /Verbraucht ist gerechnet/);
});
test('Statistik: leer und nur Kilometerstände ergeben keinen Fehler', () => {
  for (const w of [null, 'monat', 'jahr', 'alle']) {
    assert.match(glatt(statistik(w, LEER)), /erscheint nach dem ersten Eintrag/);
    assert.doesNotMatch(glatt(statistik(w, { ...LEER, eintraege: [stand('2027-03-01', 20000)] })), /NaN|null|undefined/);
  }
});
test('Statistik: Zeitraum wählen und blättern geht wie bisher', async () => {
  const s = ansichtStatistik(app()); s.aktualisiere();
  const k = t => s.el.alle(e => e.tagName === 'button' && glatt(e) === t)[0];
  assert.equal(k('Übersicht').attrs['aria-pressed'], 'true');
  await k('Monat').feuere('click');
  assert.match(glatt(s.el.alle(hat('blaettern'))[0]), /Januar 2027/);
  await s.el.alle(e => e.attrs['aria-label'] === 'Zurück')[0].feuere('click');
  assert.match(glatt(s.el.alle(hat('erster'))[0]), /Im Dezember 2026 ausgegeben 259,66 €/);
});

// ---------------------------------------------------------------- Einstellungen
test('Einstellungen: alle Abschnitte sind noch da', async () => {
  globalThis.fetch = async () => ({ ok: false });
  const preise = { einstellungen: () => ({ sorte: 'e10', liter: 40, tankstellen: [] }), schluessel: () => null };
  const a = app(BEISPIEL, { preise, eingerichtet: () => true, statusText: () => 'gesichert', dropbox: { verbunden: () => true }, mitteilungen: { zustand: async () => ({ art: 'aus' }) } });
  const d = oeffneEinstellungen(a);
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(d.alle(e => e.tagName === 'h3').map(glatt), ['Dropbox', 'Mitteilungen', 'Spritpreise', 'Widget und CarPlay', 'Daten']);
  const t = glatt(d);
  for (const w of ['Jetzt abgleichen', 'Trennen', 'Mitteilungen einschalten', 'Bevorzugte Spritart', 'Bei Tankerkönig anfordern', 'Stichtag', 'Einträge', 'Tankstellen, Automat und Bezahlen: © OpenStreetMap-Mitwirkende, Lizenz ODbL.']) assert.ok(t.includes(w), w);
  assert.match(t, new RegExp(`Einträge ${EINTRAEGE.length}`));
});
test('Fenster: beim Öffnen liegt der Fokus auf der Überschrift, nicht auf „Fertig“', () => {
  const a = app(BEISPIEL), v = ansichtVerlauf(a); v.aktualisiere();
  v.el.alle(hat('eintrag'))[0].feuere('click');
  const h2 = document.body.children.at(-1).alle(e => e.tagName === 'h2')[0];
  assert.equal(h2.attrs.tabindex ?? h2.tabindex, '-1'); assert.ok('autofocus' in h2.attrs || h2.autofocus);
});

test('ein Blatt wird beim Öffnen mit seinem Titel vorgelesen', () => {
  assert.equal(blatt('Einstellungen', []).attrs['aria-label'], 'Einstellungen');
});
