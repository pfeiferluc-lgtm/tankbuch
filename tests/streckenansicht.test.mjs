import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meldung } from './hilfe/dom.mjs';
import { antwort, gerade, GRAD } from './hilfe/strecke.mjs';
import { leseStrecken } from '../docs/js/kern/strecke.js';
import { entfernung } from '../docs/js/kern/preise.js';
import { erzeugePreise } from '../docs/js/preise.js';
import { ansichtPreise } from '../docs/js/ansicht/preise.js';

let takte = [], versatz = 0;
globalThis.setInterval = f => takte.push(f);
globalThis.clearInterval = n => { takte[n - 1] = null; };
globalThis.document.visibilityState = 'visible';
const tick = async () => { for (const f of [...takte]) f?.(); await warte(); };
const minute = async () => { versatz += 60000; await tick(); };
const warte = () => new Promise(r => setTimeout(r, 5));
const text = e => (e.children ?? []).map(c => (typeof c === 'object' && c ? text(c) : String(c))).join(' ') + (e.textContent && !(e.children ?? []).length ? e.textContent : '');
const HIER = { lat: 48.01234, lon: 10.02345 }, kmLat = km => 48 + km * GRAD, ost = km => 10 + km * GRAD / Math.cos(48.5 * Math.PI / 180);
const VERZEICHNIS = [{ name: 'Anfang', ort: 'Startdorf', lat: 48, lon: 10 }, { name: 'Ende', ort: 'Zielstadt', lat: kmLat(390), lon: 10 }, { name: 'West', ort: 'Doppelort', lat: 51, lon: 7 }, { name: 'Ost', ort: 'Doppelort', lat: 51, lon: 13 }];
const st = (id, km, seite, e10, mehr = {}) => ({ id, name: `Station ${id}`, brand: 'ARAL', street: 'Weg', houseNumber: '1', place: 'Musterstadt', lat: kmLat(km), lng: ost(seite), isOpen: true, e5: e10 + 0.06, e10, diesel: e10 - 0.1, ...mehr });
const ALLE = [st('a', 12, 0.3, 1.699), st('b', 34, 0.8, 1.589), st('c', 71, 2.1, 1.609), st('d', 40, 0.5, 1.559, { isOpen: false }), st('e', 20, 8, 1.499), st('f', 118, 1, 1.489), st('g', 150, 0.2, 1.479), st('h', 60, 0.1, 1.7, { e10: null, diesel: 1.55 })];
const weg = (punkte = gerade(390, 48), namen = 'A 9, A 3') => leseStrecken(antwort({ punkte, namen }));

function baue({ schluessel = '12345678-1234-4234-8234-123456789012', wege = weg(), stationen = [], verzeichnis = VERZEICHNIS, pos = HIER } = {}) {
  versatz = 0; takte = []; meldung.textContent = '';
  const anfragen = { adressen: [], aus: false, halt: null }, m = new Map(), merke = { hole: k => m.get(k) ?? null, setze: (k, v) => (v === null ? m.delete(k) : m.set(k, v)) };
  const preise = erzeugePreise({ merke, jetzt: () => Date.now() + versatz, async fetch(u) {
    anfragen.adressen.push(String(u));
    if (anfragen.halt) await anfragen.halt;
    if (anfragen.aus) throw new Error('offline');
    const q = new URL(u).searchParams, o = { lat: Number(q.get('lat')), lon: Number(q.get('lng')) };
    return { ok: true, status: 200, json: async () => ({ ok: true, prices: {}, stations: ALLE.filter(s => entfernung(o, { lat: s.lat, lon: s.lng }) <= 25) }) };
  } });
  if (schluessel) preise.setzeSchluessel(schluessel);
  for (const s of stationen) preise.waehle(s);
  const gesucht = [], dienst = { wege, async suche(...x) { gesucht.push(x); if (dienst.wege instanceof Error) throw dienst.wege; return dienst.wege; } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition(gut, schlecht) { if (pos) gut({ coords: { latitude: pos.lat, longitude: pos.lon, accuracy: 10 } }); else schlecht(new Error('nein')); } } } });
  const geoeffnet = [], app = { preise, strecken: dienst, speicher: { hole: async () => null, setze: async () => {} }, zustand: { eintraege: [], fahrdaten: { staende: [], zeitraeume: [] }, stichtag: '2026-12-01' }, eingerichtet: () => false, dropbox: { verbunden: () => false }, tankstellen: async () => verzeichnis, einstellungen() {}, zeichne() {}, oeffneStation: (...x) => geoeffnet.push(x) };
  const a = ansichtPreise(app); a.el.hidden = false; a.el.contains = () => false;
  return { a, preise, anfragen, gesucht, dienst, app, m, geoeffnet };
}
const knoepfe = a => [...a.kopf, ...a.el.alle(e => e.tagName === 'button')];
const knopf = (a, wort) => knoepfe(a).find(e => text(e).trim() === wort);
const druecke = async (a, wort) => { await knopf(a, wort).feuere('click'); await warte(); };
const feld = (a, name) => a.el.alle(e => e.name === name)[0];
async function tippe(a, name, wort, wahl) { const f = feld(a, name); f.value = wort; await f.feuere('input'); await warte(); if (wahl) await druecke(a, wahl); }
const zeilen = a => a.el.alle(e => e.className === 'umkreis').flatMap(u => u.alle(e => e.tagName === 'li'));
const ids = a => zeilen(a).map(z => text(z).match(/Station (\w)/)[1]).join('');
const stand = a => a.el.alle(e => e.className === 'strecke-stand').map(text).join(' ').replace(/\s+/g, ' ').trim();
const umkreise = x => x.anfragen.adressen.filter(u => u.includes('list.php')).map(u => Math.floor((Number(new URL(u).searchParams.get('lat')) - 48) / GRAD));
async function starte(o) { const x = baue(o); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke'); await tippe(x.a, 'nach', 'ziel', 'Zielstadt'); await druecke(x.a, 'Strecke suchen'); return x; }

test('Strecke: der dritte Knopf im Kopf schaltet hin und zurück, die anderen verlassen sie', async () => {
  const { a } = baue(); a.aktualisiere(); await warte();
  assert.equal(knopf(a, 'Strecke').attrs['aria-pressed'], 'false');
  await druecke(a, 'Strecke');
  assert.equal(knopf(a, 'Strecke').attrs['aria-pressed'], 'true'); assert.ok(feld(a, 'nach')); assert.equal(feld(a, 'ort'), undefined);
  await druecke(a, 'Strecke'); assert.equal(feld(a, 'nach'), undefined); assert.ok(feld(a, 'ort'));
  await druecke(a, 'Strecke'); await druecke(a, 'Karte'); assert.equal(feld(a, 'nach'), undefined);
  await druecke(a, 'Strecke'); await druecke(a, 'In meiner Nähe'); assert.equal(feld(a, 'nach'), undefined); assert.equal(knopf(a, 'Strecke').attrs['aria-pressed'], 'false');
});
test('Strecke: ohne Schlüssel steht der Weg zur Einrichtung da', async () => {
  const { a } = baue({ schluessel: null }); a.aktualisiere(); await warte();
  await druecke(a, 'Strecke');
  assert.match(text(a.el), /Schlüssel eintragen/); assert.equal(feld(a, 'nach'), undefined);
});
test('Strecke: hinaus gehen nur die nächste Tankstelle, die Ortsmitte und Punkte der Strecke, gespeichert wird nichts davon', async () => {
  const x = await starte();
  assert.deepEqual(x.gesucht.map(([v, n]) => [v.lat, v.lon, n.lat, n.lon]), [[48, 10, kmLat(390), 10]]);
  assert.deepEqual(umkreise(x), [22]);
  assert.match(x.anfragen.adressen[0], /lng=10\.000&rad=25/);
  const alles = JSON.stringify([x.anfragen.adressen, x.gesucht, [...x.m]]);
  for (const t of ['48.012', '10.023', '48.0123']) assert.ok(!alles.includes(t), t);
  assert.ok(!JSON.stringify([...x.m]).includes('Zielstadt'));
});
test('Strecke: ein Startort ersetzt den Standort', async () => {
  const x = baue({ pos: null }); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke');
  await tippe(x.a, 'von', 'startd', 'Startdorf'); await tippe(x.a, 'nach', 'zielst', 'Zielstadt'); await druecke(x.a, 'Strecke suchen');
  assert.equal(x.gesucht.length, 1); assert.equal(x.gesucht[0][0].lat, 48);
});
test('Strecke: ein getippter Ort gilt nur, wenn es genau einen so gibt', async () => {
  const x = baue(); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke');
  await tippe(x.a, 'nach', 'Doppelort'); await druecke(x.a, 'Strecke suchen');
  assert.equal(x.gesucht.length, 0); assert.match(stand(x.a), /Bitte den Ort aus der Liste wählen/);
  await tippe(x.a, 'nach', 'Ziel'); await druecke(x.a, 'Strecke suchen'); assert.equal(x.gesucht.length, 0);
  await tippe(x.a, 'nach', ''); await druecke(x.a, 'Strecke suchen'); assert.equal(x.gesucht.length, 0); assert.match(stand(x.a), /wohin/i);
  await tippe(x.a, 'nach', 'zielstadt '); await druecke(x.a, 'Strecke suchen'); assert.equal(x.gesucht.length, 1);
});
test('Strecke: nach der Auswahl geändert heißt neu wählen', async () => {
  const x = baue(); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke');
  await tippe(x.a, 'nach', 'ziel', 'Zielstadt'); assert.equal(feld(x.a, 'nach').value, 'Zielstadt');
  await tippe(x.a, 'nach', 'Doppelort'); await druecke(x.a, 'Strecke suchen');
  assert.equal(x.gesucht.length, 0);
});
test('Strecke: nach Preis, dann ohne Preis, Geschlossene zuletzt, mit Weg und Abstand', async () => {
  const x = await starte(); await minute(); await minute();
  assert.equal(ids(x.a), 'bcahd');
  assert.match(text(zeilen(x.a)[0]), /Station b Musterstadt, nach 34 km, 0,8 km neben der Strecke/);
  assert.match(text(zeilen(x.a)[0]), /1,589/);
  assert.match(text(zeilen(x.a)[4]), /geschlossen/);
});
test('Strecke: die Abschnitte kommen einer je Minute, der Stand zählt mit', async () => {
  const x = await starte();
  assert.deepEqual(umkreise(x), [22]);
  await tick();
  assert.match(stand(x.a), /^1 von 3 Abschnitten durchsucht ?, Stand \d\d:\d\d Uhr, der nächste in (59|60) s$/);
  versatz += 59000; await tick(); assert.equal(umkreise(x).length, 1);
  versatz += 1000; await tick(); assert.deepEqual(umkreise(x), [22, 67]);
  await minute(); assert.deepEqual(umkreise(x), [22, 67, 112]);
  assert.match(stand(x.a), /^3 von 3 Abschnitten durchsucht, Stand \d\d:\d\d Uhr$/);
  await minute(); assert.equal(umkreise(x).length, 3, 'danach ist Ruhe');
});
test('Strecke: solange gesucht wird, warten die Favoriten', async () => {
  const x = await starte({ stationen: [{ id: 'fav', name: 'Favorit', marke: 'Shell', ort: 'X', strasse: '', lat: 48, lon: 10 }] });
  // Beim Öffnen der Ansicht kamen schon die Favoriten dran, die Suche beginnt erst eine Minute später.
  assert.deepEqual(x.anfragen.adressen.map(u => u.includes('prices.php')), [true]);
  await minute(); await minute(); await minute();
  assert.deepEqual(x.anfragen.adressen.map(u => u.includes('prices.php')), [true, false, false, false]);
});
test('Strecke: eine offene Tankstellenseite hat Vorrang, danach geht es weiter', async () => {
  const x = await starte();
  x.preise.vorrang(true); await minute(); await tick(); assert.equal(umkreise(x).length, 1);
  x.preise.vorrang(false); await tick(); assert.equal(umkreise(x).length, 2);
});
test('Strecke: bricht die Verbindung ab, bleibt die Liste, und „Weiter suchen“ holt genau das Fehlende', async () => {
  const x = await starte(); const vorher = ids(x.a);
  x.anfragen.aus = true; await minute();
  assert.equal(ids(x.a), vorher); assert.ok(vorher); assert.match(stand(x.a), /Keine Verbindung zum Preisdienst/);
  await minute(); assert.equal(umkreise(x).length, 2, 'nicht von selbst weiter');
  x.anfragen.aus = false; await druecke(x.a, 'Weiter suchen'); await minute();
  assert.deepEqual(umkreise(x), [22, 67, 67].concat(umkreise(x).slice(3))); assert.doesNotMatch(stand(x.a), /Keine Verbindung/);
  await minute(); assert.deepEqual(umkreise(x), [22, 67, 67, 112]);
});
test('Strecke: ein längerer Abschnitt fragt nur die neuen Punkte, ein kürzerer gar nichts', async () => {
  const x = await starte(); await minute(); await minute();
  await druecke(x.a, '50 km'); await minute(); assert.equal(umkreise(x).length, 3); assert.equal(ids(x.a), 'bad');
  await druecke(x.a, '200 km'); await minute(); await minute(); await minute();
  assert.deepEqual(umkreise(x), [22, 67, 112, 157, 202]); assert.match(ids(x.a), /^gfbc/);
});
test('Strecke: der Abstand filtert ohne neue Anfrage', async () => {
  const x = await starte();
  const n = umkreise(x).length;
  await druecke(x.a, '1 km'); assert.equal(ids(x.a), 'bad'); await druecke(x.a, '10 km'); assert.equal(ids(x.a)[0], 'e');
  assert.equal(umkreise(x).length, n);
});
test('Strecke: ohne Treffer steht das da', async () => {
  const x = await starte({ wege: weg(gerade(120, 53)) });
  await minute(); await minute();
  assert.match(text(x.a.el), /Bis 5 km neben der Strecke ist auf den nächsten 100 km keine Tankstelle gemeldet/);
});
test('Strecke: eine andere Strecke fragt den gemeinsamen Anfang nicht noch einmal', async () => {
  const ab60 = [...gerade(60, 48), ...Array.from({ length: 200 }, (_, i) => [kmLat(60 + i * 0.5), ost(i + 1)])];
  const zweite = weg(ab60, 'A 7'), name = `Über A 7, ${Math.round(zweite[0].km)} km`, x = await starte({ wege: [...weg(), ...zweite] });
  assert.equal(knopf(x.a, 'Über A 9 und A 3, 390 km').attrs['aria-pressed'], 'true');
  await minute(); assert.deepEqual(umkreise(x).slice(0, 2), [22, 67]);
  await druecke(x.a, name);
  assert.equal(knopf(x.a, name).attrs['aria-pressed'], 'true');
  await minute(); await minute();
  assert.equal(umkreise(x).filter(k => k === 22).length, 1); assert.equal(umkreise(x).length, 4);
  assert.ok(!ids(x.a).includes('c') && ids(x.a).includes('b'), ids(x.a));
});
test('Strecke: eine neue Suche verwirft die späte Antwort der alten', async () => {
  let los; const x = baue(); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke');
  x.anfragen.halt = new Promise(r => { los = r; });
  await tippe(x.a, 'nach', 'ziel', 'Zielstadt'); await druecke(x.a, 'Strecke suchen');
  x.dienst.wege = weg(gerade(120, 53), 'A 1'); await druecke(x.a, 'Strecke suchen');
  x.anfragen.halt = null; los(); await warte();
  assert.equal(ids(x.a), ''); assert.ok(knopf(x.a, 'Über A 1, 120 km'));
  await minute(); await minute(); await minute();
  assert.match(stand(x.a), /^3 von 3/); assert.equal(ids(x.a), '');
});
test('Strecke: unsichtbar wird nicht gefragt, danach geht es weiter', async () => {
  const x = await starte();
  x.a.el.hidden = true; await minute(); assert.equal(umkreise(x).length, 1);
  x.a.el.hidden = false; x.a.aktualisiere(); await tick(); assert.equal(umkreise(x).length, 2);
  await druecke(x.a, 'Strecke'); await minute(); assert.equal(umkreise(x).length, 2, 'auf der Liste ruht die Suche');
  await druecke(x.a, 'Strecke'); await tick(); assert.equal(umkreise(x).length, 3);
  globalThis.document.visibilityState = 'hidden'; await minute(); globalThis.document.visibilityState = 'visible';
  assert.equal(umkreise(x).length, 3);
});
test('Strecke: Waze und Route bei jeder Tankstelle, das Ziel in Waze bei der Strecke', async () => {
  const x = await starte(), l = zeilen(x.a)[0].alle(e => e.tagName === 'a');
  assert.deepEqual(l.map(e => text(e)), ['In Waze öffnen', 'Route']);
  assert.equal(l[0].attrs.href, `https://waze.com/ul?ll=${kmLat(34).toFixed(5)},${ost(0.8).toFixed(5)}&navigate=yes`);
  assert.equal(l[0].attrs.rel, 'noopener'); assert.equal(l[0].attrs.target, '_blank');
  const z = x.a.el.alle(e => e.tagName === 'a' && text(e) === 'Zielstadt in Waze öffnen')[0];
  assert.equal(z.attrs.href, `https://waze.com/ul?ll=${kmLat(390).toFixed(5)},10.00000&navigate=yes`);
});
test('Strecke: ein Tipp auf die Zeile oder das Kartenschild öffnet die Tankstellenseite', async () => {
  const x = await starte();
  await zeilen(x.a)[0].alle(e => e.className === 'wer')[0].feuere('click');
  await x.a.el.alle(e => /^stift/.test(e.className))[0].feuere('click');
  assert.equal(x.geoeffnet.length, 2); assert.equal(x.geoeffnet[0][0].id, 'b');
});
test('Strecke: die Sorte der Knöpfe gilt auch hier', async () => {
  const x = await starte(); await minute(); assert.ok(ids(x.a).endsWith('hd')); await druecke(x.a, 'Diesel');
  assert.match(text(zeilen(x.a)[0]), /1,489/); assert.ok(!ids(x.a).endsWith('hd'), 'mit Dieselpreis nicht mehr am Ende');
});
test('Strecke: mehr als zehn Tankstellen erst auf Wunsch', async () => {
  for (let i = 0; i < 8; i++) ALLE.push(st(String(i), 5 + i, 0.2, 1.8 + i / 100));
  const x = await starte(); ALLE.splice(8);
  assert.equal(zeilen(x.a).length, 10); await druecke(x.a, 'Alle 11 zeigen'); assert.equal(zeilen(x.a).length, 11);
});
for (const [name, o, satz] of [['ohne Standort', { pos: null }, /Der Standort ist nicht verfügbar/], ['ohne Verzeichnis', { verzeichnis: [] }, /Das Verzeichnis der Tankstellen fehlt/], ['ohne Streckendienst', { wege: new Error('Keine Verbindung zum Streckendienst.') }, /Keine Verbindung zum Streckendienst\./], ['weit weg von allem', { pos: { lat: 40, lon: 10 } }, /In deiner Nähe ist keine Tankstelle bekannt/]])
  test(`Strecke: ${name} steht ein klarer Satz da`, async () => {
    const x = baue(o); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke');
    const f = feld(x.a, 'nach'); f.value = 'Zielstadt'; await druecke(x.a, 'Strecke suchen');
    assert.match(stand(x.a), satz); assert.equal(umkreise(x).length, 0);
  });
test('Strecke: die Hinweise sagen, was an wen geht und was die App nicht weiß', async () => {
  const x = baue(); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke');
  const t = text(x.a.el);
  for (const r of [/routing\.openstreetmap\.de/, /© OpenStreetMap-Mitwirkende/, /Tankerkönig/, /Luftlinie/, /Fahrtrichtung/, /nicht gespeichert/, /Display an/]) assert.match(t, r);
});

test('Strecke: der Rabatt eines Favoriten ordnet die Liste und steht klein daneben', async () => {
  const x = await starte({ stationen: [{ id: 'a', name: 'Station a', marke: 'ARAL', ort: 'X', strasse: '', lat: 48, lon: 10 }] });
  x.preise.aendere('a', { rabatt: 12 });
  await minute(); await minute(); await minute();
  assert.equal(ids(x.a), 'abchd');
  assert.match(text(zeilen(x.a)[0]).replace(/\s+/g, ' '), /1,699 mit Rabatt .*1,579/);
  assert.doesNotMatch(text(zeilen(x.a)[1]), /Rabatt/);
  const schild = x.a.el.alle(e => /^stift/.test(e.className ?? '')).find(e => /guenstig/.test(e.className));
  assert.match(schild.attrs['aria-label'], /Station a, 1,699 €, mit Rabatt 1,579 €, am günstigsten/);
});

test('Strecke: ein gleichnamiger Ort steht nach der Wahl ganz im Feld und am Waze-Knopf', async () => {
  const x = baue({ verzeichnis: [...VERZEICHNIS, { name: 'A', ort: 'Weststadt', lat: 51.05, lon: 7 }, { name: 'B', ort: 'Oststadt', lat: 51.05, lon: 13 }] }); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke');
  await tippe(x.a, 'nach', 'Doppel', 'Doppelort (bei Oststadt)');
  assert.equal(feld(x.a, 'nach').value, 'Doppelort (bei Oststadt)');
  await druecke(x.a, 'Strecke suchen');
  assert.deepEqual([x.gesucht[0][1].lat, x.gesucht[0][1].lon], [51, 13]);
  assert.ok(x.a.el.alle(e => e.tagName === 'a' && text(e) === 'Doppelort (bei Oststadt) in Waze öffnen').length);
});
for (const [name, stoere, satz] of [['ein Tippfehler', x => tippe(x.a, 'nach', 'Zielstatt'), /Bitte den Ort aus der Liste wählen/], ['ein Funkloch', async x => { x.dienst.wege = new Error('Keine Verbindung zum Streckendienst.'); }, /Keine Verbindung zum Streckendienst/]])
  test(`Strecke: ${name} bei einer neuen Suche wirft das Gefundene nicht weg`, async () => {
    const x = await starte(); await minute();
    const vorher = ids(x.a); assert.ok(vorher);
    await stoere(x); await druecke(x.a, 'Strecke suchen');
    assert.match(stand(x.a), satz); assert.match(stand(x.a), /2 von 3 Abschnitten durchsucht/);
    assert.equal(ids(x.a), vorher); assert.ok(knopf(x.a, 'Über A 9 und A 3, 390 km')); assert.equal(x.a.el.alle(e => e.className === 'umkreis').length, 1);
    await minute(); assert.deepEqual(umkreise(x), [22, 67, 112], 'und die Suche geht weiter');
    assert.match(stand(x.a), /3 von 3/);
  });
test('Strecke: ein zweiter Tipp während der Berechnung ändert nichts', async () => {
  let los; const x = baue(); x.a.aktualisiere(); await warte(); await druecke(x.a, 'Strecke'); await tippe(x.a, 'nach', 'ziel', 'Zielstadt');
  const halt = new Promise(r => { los = r; }), suche = x.dienst.suche;
  x.dienst.suche = async (...y) => { await halt; return suche(...y); };
  const erster = knopf(x.a, 'Strecke suchen').feuere('click'); await warte(); knopf(x.a, 'Strecke suchen').feuere('click'); await warte();
  los(); await erster; await warte();
  assert.equal(x.gesucht.length, 1); assert.ok(knopf(x.a, 'Über A 9 und A 3, 390 km'));
});
test('Strecke: während eine neue Strecke berechnet wird, fragt die alte nicht', async () => {
  let los; const x = await starte(), halt = new Promise(r => { los = r; });
  x.dienst.suche = async () => { await halt; return weg(gerade(120, 53), 'A 1'); };
  const suche = knopf(x.a, 'Strecke suchen').feuere('click'); await warte();
  await minute(); assert.deepEqual(umkreise(x), [22]);
  los(); await suche; await warte(); assert.equal(umkreise(x).length, 2); assert.ok(umkreise(x)[1] > 500);
});
test('Strecke: das Display bleibt an, solange gesucht wird, sonst nicht', async () => {
  const x = baue(), sperren = []; x.a.aktualisiere(); await warte();
  navigator.wakeLock = { async request(art) { const s = { art, an: true, addEventListener(n, f) { s.aus = f; }, async release() { if (s.an) { s.an = false; s.aus(); } } }; sperren.push(s); return s; } };
  const an = () => sperren.filter(s => s.an).length;
  await druecke(x.a, 'Strecke'); await tippe(x.a, 'nach', 'ziel', 'Zielstadt'); await tick(); assert.equal(sperren.length, 0);
  await druecke(x.a, 'Strecke suchen'); await tick(); assert.deepEqual([sperren.length, an(), sperren[0].art], [1, 1, 'screen']);
  // Waze davor: Das System löst die Sperre selbst, bei der Rückkehr kommt eine neue.
  globalThis.document.visibilityState = 'hidden'; await sperren[0].release(); await tick(); assert.equal(an(), 0);
  globalThis.document.visibilityState = 'visible'; await tick(); assert.deepEqual([sperren.length, an()], [2, 1]);
  await druecke(x.a, 'Strecke'); await tick(); assert.equal(an(), 0, 'auf der Liste ruht die Suche');
  await druecke(x.a, 'Strecke'); await tick(); assert.equal(an(), 1);
  await minute(); await minute(); await tick(); assert.match(stand(x.a), /^3 von 3/); assert.equal(an(), 0, 'fertig');
});
test('Strecke: lässt sich das Display nicht anhalten, läuft die Suche trotzdem', async () => {
  const x = baue(); x.a.aktualisiere(); await warte();
  navigator.wakeLock = { request: async () => { throw new Error('Stromsparmodus'); } };
  await druecke(x.a, 'Strecke'); await tippe(x.a, 'nach', 'ziel', 'Zielstadt'); await druecke(x.a, 'Strecke suchen');
  await minute(); await minute(); assert.match(stand(x.a), /^3 von 3/);
});
test('Strecke: ältere Abschnitte nennen ihren Stand, auch während noch gesucht wird', async () => {
  const x = await starte(); x.preise.vorrang(true); versatz += 5 * 3600000; await tick();
  assert.match(stand(x.a), /^1 von 3 Abschnitten durchsucht ?, Stand \d\d:\d\d Uhr, der nächste wird geladen$/);
});
test('Preise: der Weg zu den Favoriten verlässt die Strecke, Eingaben und Ergebnis bleiben', async () => {
  const x = baue(); x.a.aktualisiere(); await warte();
  assert.equal(x.a.belegt(), false);
  await druecke(x.a, 'Strecke'); await tippe(x.a, 'nach', 'ziel', 'Zielstadt'); assert.equal(x.a.belegt(), true);
  await druecke(x.a, 'Strecke suchen'); x.a.zeigeFavoriten();
  assert.equal(feld(x.a, 'nach'), undefined); assert.ok(feld(x.a, 'ort')); assert.equal(x.a.belegt(), true);
  await druecke(x.a, 'Strecke'); assert.equal(feld(x.a, 'nach').value, 'Zielstadt'); assert.ok(ids(x.a));
  await druecke(x.a, 'Strecke'); await druecke(x.a, 'Karte'); x.a.zeigeFavoriten(); assert.ok(knopf(x.a, 'Liste'), 'die Karte zeigt die Favoriten schon');
});
