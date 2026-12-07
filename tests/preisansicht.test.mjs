import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { meldung } from './hilfe/dom.mjs';
import { erzeugePreise } from '../docs/js/preise.js';
import { ansichtPreise } from '../docs/js/ansicht/preise.js';
import { abschnittPreise } from '../docs/js/ansicht/preisschluessel.js';

let takt; let versatz = 0;
globalThis.setInterval = f => { takt = f; return 0; };
globalThis.document.visibilityState = 'visible';
const ST = n => ({ id: `0000000${n}-0000-4000-8000-000000000000`, name: `Station ${n}`, marke: ['ARAL', 'Shell', 'JET'][n - 1], strasse: 'Weg 1', ort: 'Musterstadt', lat: 50.1 + n / 100, lon: 7.8 });
const text = e => (e.children ?? []).map(c => (typeof c === 'object' && c ? text(c) : String(c))).join(' ') + (e.textContent && !(e.children ?? []).length ? e.textContent : '');
function baue({ schluessel = '12345678-1234-4234-8234-123456789012', stationen = [1, 2, 3], antwort = {}, orte = [], umkreis = [], verlauf = null } = {}) {
  versatz = 0;
  const anfragen = { n: 0, aus: false, adressen: [] }, m = new Map(), merke = { hole: k => m.get(k) ?? null, setze: (k, v) => (v === null ? m.delete(k) : m.set(k, v)) };
  const preise = erzeugePreise({ merke, jetzt: () => Date.now() + versatz, fetch: async u => { anfragen.n++; anfragen.adressen.push(String(u)); if (anfragen.aus) throw new Error('offline'); return { ok: true, status: 200, json: async () => ({ ok: true, prices: antwort, stations: umkreis }) }; } });
  if (schluessel) preise.setzeSchluessel(schluessel);
  for (const n of stationen) preise.waehle(ST(n));
  const speicher = { hole: async k => (k === 'preisverlauf' ? verlauf : null), setze: async () => {} };
  const app = { preise, speicher, zustand: { eintraege: [], fahrdaten: { staende: [], zeitraeume: [] }, stichtag: '2026-12-01' }, eingerichtet: () => false, dropbox: { verbunden: () => false }, tankstellen: async () => orte, einstellungen() {}, zeichne() {} };
  const a = ansichtPreise(app); a.el.hidden = false; a.el.contains = () => false;
  return { a, preise, anfragen, app };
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
  const andere = new Set(readdirSync(ort).filter(f => !/^preis|^dom|^strecke/.test(f)).flatMap(f => [...klassen(f)]));
  assert.deepEqual([...klassen('preise.js')].filter(k => andere.has(k) && !gemeinsam.has(k)), []);
});
test('Preise: die Quelle steht immer dabei', async () => {
  const { a } = baue({ stationen: [] });
  a.aktualisiere(); await warte();
  assert.match(text(a.el), /Tankerkönig \(CC BY 4\.0\)/);
});
const PREISE3 = { [ST(1).id]: { status: 'open', e5: 1.759, e10: 1.699, diesel: 1.609 }, [ST(2).id]: { status: 'open', e5: 1.739, e10: 1.679, diesel: 1.629 }, [ST(3).id]: { status: 'closed' } };
// Karte und „In meiner Nähe“ stehen als Symbolknöpfe im Kopf.
const knoepfe = a => [...a.kopf, ...a.el.alle(e => e.tagName === 'button')];
const druecke = (a, wort) => knoepfe(a).find(e => text(e).trim() === wort).feuere('click');
test('Preise: die Knöpfe zeigen eine andere Sorte nur vorübergehend', async () => {
  const { a, preise } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  await druecke(a, 'Diesel');
  assert.match(text(a.el.alle(e => e.className === 'tafel-zeile')[0]), /1,60/);
  assert.equal(preise.einstellungen().sorte, 'e10', 'die bevorzugte Sorte bleibt');
  a.el.hidden = true; a.verlassen(); a.el.hidden = false; a.aktualisiere(); await warte();
  assert.match(text(a.el.alle(e => e.className === 'tafel-zeile')[0]), /1,69/);
});
test('Preise: eine neue bevorzugte Sorte gilt sofort, auch nach einem Blick auf eine andere', async () => {
  const { a, preise } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  await druecke(a, 'Diesel');
  preise.stelle({ sorte: 'e5' }); a.aktualisiere(); await warte();
  assert.match(text(a.el.alle(e => e.className === 'tafel-zeile')[0]), /1,75/);
});
test('Preise: Antippen öffnet die Seite der Tankstelle, mit gezeigter Sorte und Zeit der Preise', async () => {
  const U = { id: ST(1).id.replace('1', '9'), name: 'Umkreis 9', brand: 'ARAL', street: 'Weg', houseNumber: '9', place: 'Ort', lat: 50.1, lng: 7.8, isOpen: true, e5: 1.7, e10: 1.6, diesel: 1.5 };
  const { a, app, preise } = baue({ stationen: [1], antwort: PREISE3, umkreis: [U], orte: [{ name: 'X', ort: 'Musterstadt', lat: 50.1, lon: 7.8 }] }), auf = [];
  app.oeffneStation = (s, umfeld) => auf.push([s, umfeld]);
  a.aktualisiere(); await warte();
  await druecke(a, 'Diesel');
  // Wer mit der Tastatur öffnet, steht nach dem Schließen wieder auf derselben Zeile, auch wenn sie neu gezeichnet wurde.
  const zeile = () => a.el.alle(e => e.className === 'tafel-zeile')[0], offene = zeile();
  offene.focus();
  await offene.feuere('click');
  document.activeElement = null;
  auf[0][1].beimSchliessen();
  assert.notEqual(zeile(), offene);
  assert.equal(document.activeElement, zeile());
  // Ebenso, wenn die Liste im Hintergrund neu gezeichnet wird.
  const alte = zeile();
  a.aktualisiere();
  assert.notEqual(zeile(), alte);
  assert.equal(document.activeElement, zeile());
  document.activeElement = null; auf.length = 0;
  await zeile().feuere('click');
  auf[0][1].beimSchliessen();
  assert.equal(document.activeElement, null);
  assert.deepEqual([auf[0][0].id, auf[0][1].sorte, auf[0][1].pos], [ST(1).id, 'diesel', null]);
  versatz = 61000;
  const feld = a.el.alle(e => e.name === 'ort')[0];
  feld.value = 'Muster'; await feld.feuere('input');
  await druecke(a, 'Musterstadt'); await warte();
  const vorher = Date.now();
  await a.el.alle(e => e.tagName === 'button' && e.className === 'wer' && /Umkreis 9/.test(text(e)))[0].feuere('click');
  assert.equal(auf[1][0].name, 'Umkreis 9');
  assert.ok(Math.abs(auf[1][0].zeit - vorher) < 5000);
  // Wer nur nachsieht, verliert die Berechnung nicht. Wer die Auswahl ändert, rechnet neu.
  const geo = { getCurrentPosition: ja => ja({ coords: { latitude: 50.1, longitude: 7.8, accuracy: 10 } }) }, alt = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { geolocation: geo }, configurable: true });
  await druecke(a, 'Berechnen'); await warte();
  if (alt) Object.defineProperty(globalThis, 'navigator', alt);
  const beste = () => a.el.alle(e => e.className === 'beste').length;
  assert.equal(beste(), 1);
  await a.el.alle(e => e.className === 'wer' && /^\s*Station 1/.test(text(e)) && e.tagName === 'button')[0].feuere('click');
  assert.equal(auf[2][0].id, ST(1).id);
  auf[2][1].beimSchliessen();
  assert.equal(beste(), 1);
  preise.entferne(ST(1).id);
  auf[2][1].beimSchliessen();
  assert.equal(beste(), 0);
});
const glatt = e => text(e).replace(/\s+/g, ' ').trim();
const klasse = (a, k) => a.el.alle(e => String(e.className).split(' ').includes(k))[0];
// Preisverlauf der letzten Tage zu den Stunden 6 bis 22, um 18 Uhr am günstigsten.
const tageVoll = (n, tage, kurve) => Array.from({ length: tage }, (_, i) => Array.from({ length: 17 }, (_, j) => { const w = 1.7 + kurve(j + 6); return [new Date(2027, 9, 4 - i, j + 6, 10).getTime(), ST(n).id, w + 0.06, w, w - 0.08]; })).flat();
const abends = h => (h === 18 || h === 19 ? -0.06 : h < 9 ? 0.07 : 0);
const uhrzeit = (t, ...d) => { const E = Date.now; Date.now = () => new Date(...d).getTime(); t.after(() => { Date.now = E; }); };
test('Preise: jede Tankstelle bringt die Zeit ihrer eigenen Preise mit, auch nach einer späteren Umkreissuche', async t => {
  const U = { id: ST(1).id.replace('1', '9'), name: 'Umkreis 9', brand: 'ARAL', street: 'Weg', houseNumber: '9', place: 'Ort', lat: 50.1, lng: 7.8, isOpen: true, e5: 1.7, e10: 1.6, diesel: 1.5 };
  const E = Date.now, echt = E(); let um = 0;
  Date.now = () => echt + um; t.after(() => { Date.now = E; });
  const { a, app, preise } = baue({ stationen: [1, 2], antwort: { [ST(1).id]: PREISE3[ST(1).id] }, umkreis: [U], orte: [{ name: 'X', ort: 'Musterstadt', lat: 50.1, lon: 7.8 }] }), auf = [];
  app.oeffneStation = s => auf.push(s);
  a.aktualisiere(); await warte();
  const suche = async () => { const feld = a.el.alle(e => e.name === 'ort')[0]; feld.value = 'Muster'; await feld.feuere('input'); await druecke(a, 'Musterstadt'); await warte(); };
  um = 2 * 60000; await suche();
  for (const z of a.el.alle(e => e.className === 'tafel-zeile')) await z.feuere('click');
  assert.equal(auf[0].zeit, preise.stand().zeit, 'der Favorit behält die Zeit seiner Abfrage');
  assert.ok(!Number.isFinite(auf[1].zeit), 'ohne Preis keine Zeit, sonst verdrängt er neuere Angaben');
  await a.el.alle(e => e.className === 'wer' && /Umkreis 9/.test(text(e)))[0].feuere('click');
  assert.equal(auf[2].zeit, echt + um);
});
test('Rat: noch teuer heißt warten, mit Uhrzeit, Dauer und Ersparnis bei der eingestellten Literzahl', async t => {
  uhrzeit(t, 2027, 9, 5, 17, 30);
  const { a, app } = baue({ antwort: PREISE3, verlauf: tageVoll(2, 6, abends) });
  a.aktualisiere(); await warte();
  const r = klasse(a, 'rat');
  assert.equal(app.preislauf.lage().stimmung, 'teuer');
  assert.equal(glatt(r), 'Super E10 noch teuer Ab 18 Uhr In 30 Minuten, meist 6 Cent weniger (2,40 € bei 40 l)');
  assert.equal(glatt(r.alle(e => e.className === 'zahl')[0]), 'Ab 18 Uhr');
});
test('Rat: die Wartezeit in Stunden, wenn es noch länger dauert', async t => {
  uhrzeit(t, 2027, 9, 5, 15, 40);
  const { a } = baue({ antwort: PREISE3, verlauf: tageVoll(2, 6, abends) });
  a.aktualisiere(); await warte();
  assert.match(glatt(klasse(a, 'rat')), /In etwa 2 Stunden, meist 6 Cent weniger/);
});
test('Rat: gerade günstig heißt jetzt tanken', async t => {
  uhrzeit(t, 2027, 9, 5, 18, 5);
  const { a } = baue({ antwort: PREISE3, verlauf: tageVoll(2, 6, abends) });
  a.aktualisiere(); await warte();
  assert.equal(glatt(klasse(a, 'rat')), 'Super E10 gerade günstig Jetzt tanken Bei Station 2 wird es heute voraussichtlich nicht günstiger.');
});
test('Rat: ein Balken je Stunde, die günstigen und die aktuelle erkennbar, dazu die Werte als Text', async t => {
  uhrzeit(t, 2027, 9, 5, 17, 30);
  const { a } = baue({ antwort: PREISE3, verlauf: tageVoll(2, 6, abends) });
  a.aktualisiere(); await warte();
  const band = klasse(a, 'tagesband'), l = band.children, hat = k => l.map((e, i) => (String(e.className).split(' ').includes(k) ? i : null)).filter(i => i !== null);
  assert.equal(l.length, 24); assert.equal(band.attrs['aria-hidden'], 'true');
  assert.deepEqual(hat('an'), [18, 19]); assert.deepEqual(hat('jetzt'), [17]);
  const hoch = l.map(e => parseFloat(e.style.height));
  assert.deepEqual([hoch[3], hoch[23]], [0, 0], 'ohne Werte kein Balken');
  assert.ok(hoch[7] === 100 && hoch[18] < hoch[12] && hoch[12] < 100 && hoch[18] > 0, String(hoch));
  const k = a.el.alle(e => /^kachel/.test(e.className) && /Preise über den Tag/.test(text(e)))[0];
  assert.match(glatt(k), /Im Schnitt bei Station 2 am günstigsten um 18 Uhr \(1,640 €\), am teuersten um 6 Uhr \(1,770 €\)\./);
});
test('Rat: gilt der gezeigten Sorte', async t => {
  uhrzeit(t, 2027, 9, 5, 17, 30);
  const { a } = baue({ antwort: PREISE3, verlauf: [...tageVoll(2, 6, abends), ...tageVoll(1, 6, () => 0)] });
  a.aktualisiere(); await warte();
  assert.match(glatt(klasse(a, 'rat')), /Super E10 noch teuer/);
  await druecke(a, 'Diesel');
  assert.match(glatt(klasse(a, 'rat')), /Diesel gerade günstig Jetzt tanken Bei Station 1/);
});
test('Rat: ohne Aussage steht der Grund da, ohne Balken und ohne Stimmungswort', async t => {
  uhrzeit(t, 2027, 9, 5, 17, 30);
  const faelle = [
    [{ antwort: PREISE3, verlauf: tageVoll(2, 2, abends) }, 'Wann tanken Noch 3 Tage Dann hat der Helfer auf dem Mac genug Preise für eine Empfehlung (2 von 5 Tagen).'],
    [{ antwort: PREISE3, verlauf: tageVoll(2, 4, abends) }, 'Wann tanken Noch 1 Tag Dann hat der Helfer auf dem Mac genug Preise für eine Empfehlung (4 von 5 Tagen).'],
    [{ antwort: PREISE3 }, 'Wann tanken Der Preisverlauf fehlt gerade. Er kommt vom Helfer auf dem Mac über Dropbox.'],
    [{ antwort: PREISE3, verlauf: tageVoll(2, 6, abends).filter(x => new Date(x[0]).getHours() !== 17) }, 'Wann tanken Für diese Uhrzeit gibt es noch keinen Preisverlauf.'],
    [{ antwort: { [ST(1).id]: { status: 'closed' }, [ST(2).id]: { status: 'closed' }, [ST(3).id]: { status: 'closed' } } }, 'Wann tanken Gerade sind alle geschlossen.'],
    [{ antwort: { [ST(1).id]: { status: 'open', diesel: 1.6, e5: false, e10: false } } }, 'Wann tanken Gerade ist kein Preis für Super E10 gemeldet.'],
  ];
  for (const [o, soll] of faelle) {
    const { a } = baue(o);
    a.aktualisiere(); await warte();
    assert.equal(glatt(klasse(a, 'rat')), soll);
    if (!/Für diese Uhrzeit/.test(soll)) assert.equal(klasse(a, 'tagesband'), undefined);
  }
});
test('Rat: zu alte Preise ergeben keine Empfehlung', async t => {
  uhrzeit(t, 2027, 9, 5, 17, 30);
  const { a, anfragen } = baue({ antwort: PREISE3, verlauf: tageVoll(2, 6, abends) });
  a.aktualisiere(); await warte();
  anfragen.aus = true; Date.now = () => new Date(2027, 9, 5, 19, 0).getTime(); takt(); await warte();
  assert.match(glatt(klasse(a, 'rat')), /^Wann tanken Die Preise sind älter als eine Stunde/);
  assert.doesNotMatch(text(a.el), /noch teuer|gerade günstig|Jetzt tanken/);
});
test('Rat: ohne gewählte Tankstelle und solange nichts geladen ist steht er nicht da', async () => {
  const leer = baue({ stationen: [] });
  leer.a.aktualisiere(); await warte();
  assert.equal(klasse(leer.a, 'rat'), undefined);
  const vor = baue(); vor.anfragen.aus = true;
  vor.a.aktualisiere(); await warte();
  assert.equal(klasse(vor.a, 'rat'), undefined);
});
test('Tafel: Mehrkosten in Euro je Zeile bei der eingestellten Literzahl, keine bei der günstigsten', async () => {
  const { a, preise } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  const zeilen = () => a.el.alle(e => e.className === 'tafel-zeile').map(glatt);
  assert.match(zeilen()[0], /\+0,80 € bei 40 l/);
  assert.match(zeilen()[1], /am günstigsten/); assert.doesNotMatch(zeilen()[1], /\+/);
  assert.doesNotMatch(zeilen()[2], /\+|günstigsten/, 'geschlossen');
  preise.stelle({ liter: 60 }); preise.waehle({ ...ST(1), alarm: 1.6 }); a.aktualisiere(); await warte();
  assert.match(zeilen()[0], /\+1,20 € bei 60 l/);
});
test('Tafel: gleich teuer heißt beide am günstigsten, allein steht nichts dabei', async () => {
  const gleich = { status: 'open', e5: 1.8, e10: 1.699, diesel: 1.6 };
  const zwei = baue({ stationen: [1, 2], antwort: { [ST(1).id]: gleich, [ST(2).id]: gleich } });
  zwei.a.aktualisiere(); await warte();
  assert.ok(zwei.a.el.alle(e => e.className === 'tafel-zeile').every(e => /am günstigsten/.test(text(e)) && !/\+/.test(text(e))));
  const eine = baue({ stationen: [1], antwort: { [ST(1).id]: gleich } });
  eine.a.aktualisiere(); await warte();
  assert.doesNotMatch(glatt(eine.a.el.alle(e => e.className === 'tafel-zeile')[0]), /günstigsten|\+/);
});
test('Sortenwechsel: die Stimmung folgt der gezeigten Sorte, nach dem Verlassen wieder der bevorzugten', async () => {
  const { a, app } = baue({ antwort: PREISE3 }), ruf = [];
  app.zeigeLage = (lage, sorte) => ruf.push([lage.beste?.name, sorte]);
  a.aktualisiere(); await warte();
  assert.equal(a.sorte(), 'e10');
  await druecke(a, 'Diesel');
  assert.deepEqual(ruf.at(-1), ['Station 1', 'diesel']); assert.equal(a.sorte(), 'diesel');
  a.verlassen();
  assert.deepEqual(ruf.at(-1), ['Station 2', 'e10']); assert.equal(a.sorte(), 'e10');
  const n = ruf.length; a.verlassen();
  assert.equal(ruf.length, n, 'nichts zu tun, nichts zu rufen');
});
test('Kopf: Karte, „In meiner Nähe“ und Strecke sind Symbolknöpfe mit vorlesbarem Text', async () => {
  const { a } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  assert.deepEqual(a.kopf.map(glatt), ['Karte', 'In meiner Nähe', 'Strecke']);
  assert.ok(a.kopf.every(e => e.tagName === 'button' && e.className === 'symbolknopf'));
  assert.ok(a.kopf.every(e => e.alle(x => x.className === 'nur-vorlesen').length === 1 && e.alle(x => x.className === 'symbol').length === 1));
  const [karte] = a.kopf;
  await druecke(a, 'Karte');
  assert.equal(a.kopf[0], karte, 'derselbe Knopf, damit der Fokus bleibt'); assert.equal(glatt(karte), 'Liste');
  assert.equal(a.el.alle(e => e.className === 'karte').length, 1);
  await druecke(a, 'Liste');
  assert.equal(glatt(karte), 'Karte'); assert.equal(a.el.alle(e => e.className === 'karte').length, 0);
});
test('Kopf: solange keine Tankstelle gewählt ist, steht „In meiner Nähe“ auch ausgeschrieben da', async () => {
  const sichtbar = a => a.el.alle(e => e.tagName === 'button' && e.className === 'neben' && glatt(e) === 'In meiner Nähe').length;
  for (const [o, soll] of [[{ stationen: [] }, 1], [{ schluessel: null, stationen: [] }, 1], [{ antwort: PREISE3 }, 0]]) {
    const { a } = baue(o); a.aktualisiere(); await warte();
    assert.equal(sichtbar(a), soll);
  }
});
test('Preise: Start und Preise teilen sich Abfrage, Verlauf und Logos', async () => {
  const { a, app, anfragen } = baue({ antwort: PREISE3 });
  assert.equal(typeof app.preislauf.aktualisiere, 'function');
  await app.preislauf.aktualisiere();
  assert.equal(anfragen.n, 1);
  assert.equal(a.el.alle(e => e.className === 'tafel-zeile').length, 3, 'neue Preise erscheinen von selbst');
  a.el.hidden = true; const davor = a.el.children;
  versatz = 61000; await app.preislauf.aktualisiere();
  assert.equal(a.el.children, davor, 'unsichtbar wird nicht gezeichnet');
});
test('Karte: Schilder mit Preis, die günstigste offene ist hervorgehoben, Antippen zeigt die Tankstelle', async () => {
  const { a } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte'); await warte();
  const s = a.el.alle(e => /^stift/.test(e.className ?? ''));
  assert.equal(s.length, 3);
  assert.equal(s.filter(x => /guenstig/.test(x.className)).length, 1);
  assert.match(s.find(x => /guenstig/.test(x.className)).attrs['aria-label'], /Station 2.*1,679/);
  assert.match(s.find(x => /Station 3/.test(x.attrs['aria-label'])).attrs['aria-label'], /geschlossen/);
  await s[0].feuere('click');
  assert.match(text(a.el.alle(e => e.className === 'kartenwahl')[0]), /Station 1/);
  assert.match(text(a.el), /OpenStreetMap-Mitwirkende/);
});
test('Karte: Kacheln kommen nur von OpenStreetMap und verraten nur die Adresse der App', async () => {
  const { a, anfragen } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte(); const vorher = anfragen.n;
  await druecke(a, 'Karte'); await warte();
  const k = a.el.alle(e => e.tagName === 'img' && /tile/.test(e.attrs.src ?? ''));
  assert.ok(k.length > 0 && k.every(x => /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/.test(x.attrs.src) && x.attrs.referrerpolicy === 'origin'));
  assert.equal(anfragen.n, vorher, 'die Karte fragt den Preisdienst nicht zusätzlich');
});
const ROH = n => ({ id: ST(n).id, name: `Station ${n}`, brand: 'bft', street: 'Weg', houseNumber: '1', place: 'Musterstadt', postCode: 12345, lat: 50.1 + n / 100, lng: 7.8, dist: 1, isOpen: true, e5: 1.7, e10: 1.6 + n / 100, diesel: 1.5 });
test('Karte: „Hier suchen“ fragt rund um den nächsten Ort der Liste, höchstens 25 km', async () => {
  const { a, anfragen } = baue({ antwort: PREISE3, orte: [{ name: 'Nah', ort: 'Musterstadt', lat: 50.1234, lon: 7.8012 }, { name: 'Fern', ort: 'Anderswo', lat: 51, lon: 9 }], umkreis: [ROH(4), ROH(5)] });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte'); versatz = 61000;
  await druecke(a, 'Hier suchen'); await warte();
  const u = new URL(anfragen.adressen.at(-1));
  assert.equal(u.searchParams.get('lat'), '50.123'); assert.equal(u.searchParams.get('lng'), '7.801');
  assert.ok(Number(u.searchParams.get('rad')) >= 3 && Number(u.searchParams.get('rad')) <= 25);
  assert.equal(a.el.alle(e => /^stift/.test(e.className ?? '')).length, 5);
});
test('Karte: eine gefundene Tankstelle lässt sich auswählen', async () => {
  const { a, preise } = baue({ stationen: [1], antwort: PREISE3, orte: [{ name: 'Nah', ort: 'Musterstadt', lat: 50.12, lon: 7.8 }], umkreis: [ROH(4)] });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte'); versatz = 61000;
  await druecke(a, 'Hier suchen'); await warte();
  await a.el.alle(e => /^stift/.test(e.className ?? '')).find(x => /Station 4/.test(x.attrs['aria-label'])).feuere('click');
  await druecke(a, 'Auswählen');
  assert.deepEqual(preise.einstellungen().tankstellen.map(t => t.name), ['Station 1', 'Station 4']);
});
test('Karte: weitab jeder Tankstelle wird nicht gesucht', async () => {
  const { a, anfragen } = baue({ antwort: PREISE3, orte: [{ name: 'Fern', ort: 'Anderswo', lat: 53, lon: 12 }] });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte'); versatz = 61000; const vorher = anfragen.n;
  await druecke(a, 'Hier suchen'); await warte();
  assert.equal(anfragen.n, vorher);
});
test('Karte: fehlt das Verzeichnis, sagt sie das und bleibt stehen', async () => {
  const { a, anfragen } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte'); versatz = 61000; const vorher = anfragen.n;
  await druecke(a, 'Hier suchen'); await warte();
  assert.equal(anfragen.n, vorher);
});
test('Karte: vergrößern und verkleinern wechseln die Kacheln', async () => {
  const { a } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte');
  const stufen = () => new Set(a.el.alle(e => e.tagName === 'img' && /tile/.test(e.attrs.src ?? '')).map(e => Number(e.attrs.src.split('/')[3])));
  const z = Math.max(...stufen());
  await a.el.alle(e => e.attrs['aria-label'] === 'Vergrößern')[0].feuere('click');
  assert.ok(stufen().has(z + 1));
});
test('Karte: sobald die neuen Bilder da sind, verschwinden die der vorigen Stufe', async () => {
  const { a } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte');
  const bilder = () => a.el.alle(e => e.tagName === 'img' && /tile/.test(e.attrs.src ?? '')), stufen = () => [...new Set(bilder().map(e => Number(e.attrs.src.split('/')[3])))];
  for (const e of bilder()) await e.feuere('load');
  const [z] = stufen();
  await a.el.alle(e => e.attrs['aria-label'] === 'Vergrößern')[0].feuere('click');
  assert.deepEqual(stufen(), [z, z + 1], 'bis dahin liegen beide übereinander');
  for (const e of bilder().filter(x => x.attrs.src.includes(`/${z + 1}/`))) await e.feuere('load');
  assert.deepEqual(stufen(), [z + 1]);
});
test('Geschlossene Tankstellen gelten nirgends als günstigste, auch wenn der Dienst ihren Preis nennt', async () => {
  const { a } = baue({ stationen: [1], antwort: PREISE3, orte: [{ name: 'Nah', ort: 'Musterstadt', lat: 50.12, lon: 7.8 }], umkreis: [{ ...ROH(4), isOpen: false, e10: 1.4 }, { ...ROH(5), e10: 1.5 }, { ...ROH(6), isOpen: false, e10: 1.5 }] });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte'); versatz = 61000;
  await druecke(a, 'Hier suchen'); await warte();
  const stift = n => a.el.alle(e => /^stift/.test(e.className ?? '')).find(x => new RegExp(`Station ${n}`).test(x.attrs['aria-label']));
  assert.deepEqual([4, 5, 6].map(n => /guenstig/.test(stift(n).className)), [false, true, false]);
  assert.match(stift(4).attrs['aria-label'], /geschlossen/);
  await stift(4).feuere('click');
  assert.match(text(a.el.alle(e => e.className === 'kartenwahl')[0]), /geschlossen/);
  await druecke(a, 'Liste');
  const l = a.el.alle(e => e.className === 'umkreis')[0].children.map(text);
  assert.match(l[0], /Station 5/); assert.match(l[1], /geschlossen/);
});
test('Karte: Ziehen läuft weiter, auch wenn das angetippte Element den Finger abgibt', async () => {
  const { a } = baue({ antwort: PREISE3 });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte');
  const karte = a.el.alle(e => e.className === 'karte')[0], stift = a.el.alle(e => /^stift/.test(e.className ?? ''))[0];
  karte.getBoundingClientRect = () => ({ left: 0, top: 0 }); karte.setPointerCapture = () => {};
  const x = () => Number(stift.style.transform.match(/-?[\d.]+/)[0]), vorher = x(), e = (clientX, mehr) => ({ target: stift, pointerId: 1, isPrimary: true, button: 0, clientX, clientY: 100, stopPropagation() {}, ...mehr });
  await karte.feuere('pointerdown', e(100)); await karte.feuere('pointermove', e(110));
  await karte.feuere('lostpointercapture', e(110));
  await karte.feuere('pointermove', e(140)); await karte.feuere('pointerup', e(140));
  assert.ok(Math.abs(x() - vorher - 40) < 0.5, `${x() - vorher} statt 40`);
});
test('Einstellungen: die bevorzugte Spritart lässt sich auch ohne Schlüssel wählen', async () => {
  const { app, preise } = baue({ schluessel: null });
  let gezeichnet = 0; app.zeichne = () => gezeichnet++;
  const s = abschnittPreise(app), knopf = t => s.alle(e => e.tagName === 'button' && text(e).trim() === t)[0];
  assert.match(text(s), /Bevorzugte Spritart/);
  assert.equal(knopf('Super E10').attrs['aria-pressed'], 'true');
  await knopf('Diesel').feuere('click');
  assert.equal(preise.einstellungen().sorte, 'diesel');
  assert.equal(knopf('Diesel').attrs['aria-pressed'], 'true'); assert.equal(knopf('Super E10').attrs['aria-pressed'], 'false');
  assert.equal(gezeichnet, 1);
});
test('Einstellungen: der Helfer auf dem Mac erfährt die neue Spritart', async () => {
  const { app } = baue(), geschrieben = [];
  app.eingerichtet = () => true; app.dropbox = { verbunden: () => true, lade: async () => null, schreibe: async (pfad, bytes) => geschrieben.push([pfad, JSON.parse(new TextDecoder().decode(bytes))]) };
  const s = abschnittPreise(app);
  await s.alle(e => e.tagName === 'button' && text(e).trim() === 'Super E5')[0].feuere('click'); await warte();
  assert.equal(geschrieben[0][0], '/Mitteilungen/preise.json'); assert.equal(geschrieben[0][1].sorte, 'e5');
});
const knopfMit = (el, t) => el.alle(e => e.tagName === 'button' && text(e).trim() === t)[0];
const links = el => el.alle(e => e.tagName === 'a');
test('Preisliste: ohne Schlüssel führt ein Link zur Liste für Ort und bevorzugte Spritart', async () => {
  const { a, preise, anfragen } = baue({ schluessel: null, stationen: [] });
  preise.stelle({ sorte: 'diesel' });
  a.aktualisiere(); await warte();
  assert.equal(links(a.el).length, 0);
  const feld = a.el.alle(e => e.tagName === 'input' && e.attrs.name === 'preisort')[0];
  feld.value = '10115 Berlin'; await feld.feuere('input');
  await knopfMit(a.el, 'Ort merken').feuere('click');
  const [l] = links(a.el);
  assert.equal(l.attrs.href, 'https://www.benzinpreis-aktuell.de/10115-berlin-aktuelle-dieselpreise?umkreis=10');
  assert.equal(l.attrs.target, '_blank'); assert.match(l.attrs.rel, /noopener/); assert.match(l.attrs.rel, /noreferrer/);
  assert.match(text(l), /Diesel.*Berlin/);
  assert.equal(anfragen.n, 0);
  await knopfMit(a.el, 'Ort ändern').feuere('click');
  assert.equal(links(a.el).length, 0);
  assert.equal(a.el.alle(e => e.tagName === 'input' && e.attrs.name === 'preisort')[0].value, '10115 Berlin');
});
test('Preisliste: die Eingabe übersteht das Nachladen im Hintergrund', async () => {
  const { a } = baue({ schluessel: null, stationen: [] });
  a.aktualisiere(); await warte();
  const feld = () => a.el.alle(e => e.tagName === 'input' && e.attrs.name === 'preisort')[0];
  feld().value = '10115 Ber'; await feld().feuere('input');
  takt(); await warte();
  assert.equal(feld().value, '10115 Ber');
});
test('Preisliste: mit dem Schlüssel bleibt nichts davon übrig', async () => {
  const { a, preise } = baue({ schluessel: null, stationen: [] });
  preise.setzeOrt('10115 Berlin');
  a.aktualisiere(); await warte();
  assert.equal(links(a.el).length, 1);
  preise.setzeSchluessel('12345678-1234-4234-8234-123456789012');
  a.aktualisiere(); await warte();
  assert.doesNotMatch(text(a.el), /benzinpreis|Preisliste|Berlin/);
  assert.equal(links(a.el).length, 0);
  preise.setzeSchluessel('');
  a.aktualisiere(); await warte();
  assert.equal(links(a.el).length, 0, 'auch nach dem Entfernen des Schlüssels ist der Ort weg');
});
const HIER = { lat: 50.1234, lon: 7.8177 };
const ortung = (p = HIER, genau = 20) => Object.defineProperty(globalThis.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition(gut, schlecht) { if (p) gut({ coords: { latitude: p.lat, longitude: p.lon, accuracy: genau } }); else schlecht({ code: 1 }); } } });
const VERZ = [{ name: 'Fern', ort: 'Anderswo', lat: 50.33, lon: 7.8 }, { name: 'Mittel', ort: 'Mitteldorf', lat: 50.16, lon: 7.8 }, { name: 'Aral', ort: 'Nahdorf', lat: 50.1212, lon: 7.8011 }];
const reihen = a => a.el.alle(e => e.className === 'umkreis')[0]?.children ?? [];
const ich = a => a.el.alle(e => e.className === 'karten-ich')[0];
test('Umgebung: die Liste fragt nur um die nächste Tankstelle und zählt die Entfernung vom Standort', async () => {
  ortung();
  const { a, anfragen } = baue({ antwort: PREISE3, orte: VERZ, umkreis: [{ ...ROH(4), lat: 50.2 }, { ...ROH(5), lat: 50.15 }, { ...ROH(6), lat: 50.24 }] });
  a.aktualisiere(); await warte(); versatz = 61000;
  await druecke(a, 'In meiner Nähe'); await warte();
  const u = new URL(anfragen.adressen.at(-1));
  assert.deepEqual([u.searchParams.get('lat'), u.searchParams.get('lng'), u.searchParams.get('rad')], ['50.121', '7.801', '15'], 'der Umkreis ist fest, sonst verriete er den Abstand');
  assert.ok(!anfragen.adressen.some(x => x.includes('50.123') || x.includes('7.817')));
  const l = reihen(a).map(text);
  assert.equal(l.length, 2, 'weiter als 10 km vom Standort wird nicht gezeigt');
  assert.match(l.find(x => /Station 5/.test(x)), /3,2 km/);
  assert.match(text(a.el), /bis 10 km um deinen Standort/);
});
test('Umgebung: ohne Schlüssel kommen die Tankstellen aus dem Verzeichnis, ohne Preise und ohne Anfrage', async () => {
  ortung();
  const { a, preise, anfragen } = baue({ schluessel: null, stationen: [], orte: VERZ });
  a.aktualisiere(); await warte();
  await druecke(a, 'In meiner Nähe'); await warte();
  assert.deepEqual(reihen(a).map(r => /Aral|Mittel|Fern/.exec(text(r))[0]), ['Aral', 'Mittel']);
  assert.match(text(reihen(a)[0]), /1,2 km/);
  assert.equal(anfragen.n, 0);
  assert.equal(knopfMit(a.el, 'Anzeigen'), undefined, 'ohne Schlüssel gibt es nichts auszuwählen');
  assert.deepEqual(links(a.el).map(x => x.attrs.href), ['https://maps.apple.com/?daddr=50.1212,7.8011&dirflg=d', 'https://maps.apple.com/?daddr=50.16,7.8&dirflg=d']);
  assert.match(text(a.el), /OpenStreetMap-Mitwirkende/);
  preise.setzeSchluessel('12345678-1234-4234-8234-123456789012');
  a.aktualisiere(); await warte();
  assert.equal(reihen(a).length, 0, 'mit dem Schlüssel gilt nur noch Tankerkönig');
  assert.doesNotMatch(text(a.el), /Nahdorf|Standort, aus dem Verzeichnis/);
});
test('Umgebung: ohne Schlüssel geht auch die Suche nach einem Ort', async () => {
  const { a, anfragen } = baue({ schluessel: null, stationen: [], orte: VERZ });
  a.aktualisiere(); await warte();
  const feld = a.el.alle(e => e.tagName === 'input' && e.attrs.name === 'ort')[0];
  feld.value = 'Mittel'; await feld.feuere('input');
  await druecke(a, 'Mitteldorf'); await warte();
  assert.equal(reihen(a).length, 2); assert.equal(anfragen.n, 0);
});
test('Umgebung: die Karte zeigt den Standort als Punkt, nach dem Verlassen ist er weg', async () => {
  ortung();
  const { a } = baue({ schluessel: null, stationen: [], orte: VERZ });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte'); await warte();
  assert.equal(ich(a).hidden, true);
  await druecke(a, 'In meiner Nähe'); await warte();
  assert.equal(ich(a).hidden, false);
  assert.equal(ich(a).attrs['aria-hidden'], 'true');
  const s = a.el.alle(e => /^stift/.test(e.className ?? ''));
  assert.equal(s.length, 2);
  await s[0].feuere('click');
  const w = a.el.alle(e => e.className === 'kartenwahl')[0];
  assert.match(text(w), /1,2 km/); assert.match(text(w), /Route/); assert.doesNotMatch(text(w), /Auswählen/);
  a.el.hidden = true; a.verlassen(); a.el.hidden = false; a.aktualisiere(); await warte();
  assert.equal(ich(a).hidden, true);
});
test('Umgebung: der Kartenausschnitt hängt nur vom gerundeten Standort ab', async () => {
  const bilder = async p => {
    ortung(p);
    const { a } = baue({ schluessel: null, stationen: [], orte: VERZ });
    a.aktualisiere(); await warte(); await druecke(a, 'Karte'); await druecke(a, 'In meiner Nähe'); await warte();
    const e = a.el.alle(x => x.tagName === 'img' && /tile/.test(x.attrs.src ?? '')).map(x => `${x.attrs.src} ${x.style.transform}`);
    return { e: e.sort(), punkt: ich(a).style.transform };
  };
  const x = await bilder(HIER), y = await bilder({ lat: 50.1201, lon: 7.8222 });
  assert.ok(x.e.length > 0); assert.deepEqual(x.e, y.e);
  assert.notEqual(x.punkt, y.punkt, 'der Punkt selbst ist genau');
});
test('Umgebung: ohne Standort sagt die App das und fragt nichts', async () => {
  for (const [p, genau] of [[null, 0], [HIER, 5000]]) {
    ortung(p, genau);
    const { a, anfragen } = baue({ antwort: PREISE3, orte: VERZ });
    a.aktualisiere(); await warte(); versatz = 61000; const vorher = anfragen.n;
    await druecke(a, 'In meiner Nähe'); await warte();
    assert.equal(anfragen.n, vorher); assert.match(meldung.textContent, /Standort ist nicht verfügbar/);
    assert.doesNotMatch(text(a.el), /wird bestimmt/);
  }
});
test('Umgebung: im Ausland und ohne Verzeichnis gibt es eine klare Meldung', async () => {
  for (const [orte, wort] of [[VERZ, /keine Tankstelle bekannt/], [[], /Verzeichnis der Tankstellen fehlt/]]) {
    ortung({ lat: 41, lon: 2 });
    const { a, anfragen } = baue({ schluessel: null, stationen: [], orte });
    a.aktualisiere(); await warte();
    await druecke(a, 'In meiner Nähe'); await warte();
    assert.match(meldung.textContent, wort); assert.equal(anfragen.n, 0);
  }
});
test('Umgebung: ist die Minute noch nicht um, kommt die Liste von selbst, außer man geht vorher weg', async () => {
  for (const weg of [false, true]) {
    ortung();
    const { a, anfragen } = baue({ antwort: PREISE3, orte: VERZ, umkreis: [{ ...ROH(5), lat: 50.15 }] });
    a.aktualisiere(); await warte(); const vorher = anfragen.n, echt = globalThis.setTimeout, spaeter = [];
    globalThis.setTimeout = (f, ms, ...r) => (ms > 20000 ? (spaeter.push([f, ms]), 0) : echt(f, ms, ...r));
    try { await druecke(a, 'In meiner Nähe'); await warte(); } finally { globalThis.setTimeout = echt; }
    assert.equal(anfragen.n, vorher); assert.equal(spaeter.length, 1);
    assert.ok(spaeter[0][1] > 55000 && spaeter[0][1] <= 61000);
    assert.match(text(a.el), /kommt gleich von selbst/);
    if (weg) a.verlassen();
    versatz = 61000; ortung(null); spaeter[0][0](); await warte();
    assert.equal(anfragen.n, vorher + (weg ? 0 : 1));
    if (weg) continue;
    assert.equal(reihen(a).length, 1); assert.doesNotMatch(text(a.el), /kommt gleich von selbst/);
  }
});
test('Umgebung: eine andere Suche ersetzt eine wartende', async () => {
  ortung();
  const { a, anfragen } = baue({ antwort: PREISE3, orte: VERZ, umkreis: [{ ...ROH(5), lat: 50.15 }] });
  a.aktualisiere(); await warte(); const echt = globalThis.setTimeout, spaeter = [];
  globalThis.setTimeout = (f, ms, ...r) => (ms > 20000 ? (spaeter.push(f), 0) : echt(f, ms, ...r));
  try { await druecke(a, 'In meiner Nähe'); await warte(); } finally { globalThis.setTimeout = echt; }
  versatz = 61000;
  const feld = a.el.alle(e => e.tagName === 'input' && e.attrs.name === 'ort')[0];
  feld.value = 'Mittel'; await feld.feuere('input'); await druecke(a, 'Mitteldorf'); await warte();
  const n = anfragen.n; versatz = 130000; spaeter[0](); await warte();
  assert.equal(anfragen.n, n); assert.doesNotMatch(text(a.el), /kommt gleich von selbst/);
});
test('Umgebung: kommt der Standort erst nach dem Verlassen an, wird er verworfen', async () => {
  let gut;
  Object.defineProperty(globalThis.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition(f) { gut = f; } } });
  const { a } = baue({ schluessel: null, stationen: [], orte: VERZ });
  a.aktualisiere(); await warte(); await druecke(a, 'Karte');
  const lauf = druecke(a, 'In meiner Nähe'); await warte();
  assert.match(text(a.el), /wird bestimmt/);
  a.verlassen(); gut({ coords: { latitude: HIER.lat, longitude: HIER.lon, accuracy: 20 } }); await lauf; await warte();
  a.aktualisiere(); await warte();
  assert.equal(ich(a).hidden, true); assert.doesNotMatch(text(a.el), /wird bestimmt/);
});
test('Umgebung: erst zehn Zeilen, der Rest auf Wunsch', async () => {
  ortung();
  const { a } = baue({ schluessel: null, stationen: [], orte: Array.from({ length: 12 }, (_, i) => ({ name: `T${i}`, ort: 'Dorf', lat: 50.12 + i / 1000, lon: 7.81 })) });
  a.aktualisiere(); await warte();
  await druecke(a, 'In meiner Nähe'); await warte();
  assert.equal(reihen(a).length, 10);
  await druecke(a, 'Alle 12 zeigen');
  assert.equal(reihen(a).length, 12); assert.equal(knopfMit(a.el, 'Alle 12 zeigen'), undefined);
});
test('Umgebung: scheitert eine andere Suche, verspricht die App nichts mehr', async () => {
  ortung();
  const { a } = baue({ antwort: PREISE3, orte: VERZ });
  a.aktualisiere(); await warte(); const echt = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms, ...r) => (ms > 20000 ? 0 : echt(f, ms, ...r));
  try { await druecke(a, 'In meiner Nähe'); await warte(); } finally { globalThis.setTimeout = echt; }
  const feld = a.el.alle(e => e.tagName === 'input' && e.attrs.name === 'ort')[0];
  feld.value = 'Mittel'; await feld.feuere('input'); await druecke(a, 'Mitteldorf'); await warte();
  assert.doesNotMatch(text(a.el), /kommt gleich von selbst/);
});
test('Umgebung: das Ergebnis nimmt niemandem das Eingabefeld weg und kommt danach', async () => {
  let gut;
  Object.defineProperty(globalThis.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition(f) { gut = f; } } });
  const { a } = baue({ schluessel: null, stationen: [], orte: VERZ });
  a.aktualisiere(); await warte();
  const lauf = druecke(a, 'In meiner Nähe'); await warte();
  const feld = a.el.alle(e => e.name === 'ort')[0], alt = Object.getOwnPropertyDescriptor(globalThis.document, 'activeElement');
  Object.defineProperty(globalThis.document, 'activeElement', { value: feld, configurable: true }); a.el.contains = e => e === feld;
  const echt = globalThis.setTimeout, spaeter = [];
  globalThis.setTimeout = (f, ms, ...r) => (ms === 1000 ? (spaeter.push(f), 0) : echt(f, ms, ...r));
  gut({ coords: { latitude: HIER.lat, longitude: HIER.lon, accuracy: 20 } }); await lauf; await warte();
  globalThis.setTimeout = echt;
  assert.equal(a.el.alle(e => e.name === 'ort')[0], feld); assert.equal(spaeter.length, 1);
  if (alt) Object.defineProperty(globalThis.document, 'activeElement', alt); else delete globalThis.document.activeElement;
  a.el.contains = () => false; spaeter[0]();
  assert.equal(reihen(a).length, 2);
});
test('Umgebung: nach zehn Minuten ist der Punkt nicht mehr aktuell und verschwindet', async () => {
  ortung();
  const { a } = baue({ schluessel: null, stationen: [], orte: VERZ });
  a.aktualisiere(); await warte(); await druecke(a, 'Karte'); await druecke(a, 'In meiner Nähe'); await warte();
  assert.equal(ich(a).hidden, false);
  const E = Date.now; Date.now = () => E() + 11 * 60000; a.aktualisiere(); await warte(); Date.now = E;
  assert.equal(ich(a).hidden, true); assert.doesNotMatch(text(a.el), /blaue Punkt/);
});
const spaeter = (t, minuten) => { const E = Date.now, um = minuten * 60000; Date.now = () => E() + um; versatz = um; t.after(() => { Date.now = E; }); };
const zaehleOrtung = (p = HIER) => { ortung(p); const g = navigator.geolocation, frage = g.getCurrentPosition, w = { n: 0 }; g.getCurrentPosition = (...x) => { w.n++; frage(...x); }; return w; };
test('Von selbst: beim Öffnen steht die Umgebung in der Liste, unter den Favoriten und ohne Sprung dorthin', async t => {
  const w = zaehleOrtung(), { a, anfragen, preise } = baue({ stationen: [1], antwort: PREISE3, orte: VERZ, umkreis: [{ ...ROH(1), lat: 50.14 }, { ...ROH(5), lat: 50.15 }] });
  let sprung = 0; a.el.querySelector = () => ({ scrollIntoView() { sprung++; } });
  a.vonSelbst(); a.aktualisiere(); await warte();
  assert.equal(w.n, 1); assert.equal(anfragen.n, 1, 'die Favoriten kommen aus derselben Antwort');
  assert.match(anfragen.adressen[0], /list\.php/);
  assert.equal(reihen(a).length, 2); assert.equal(sprung, 0);
  assert.ok(preise.stand());
  const t1 = glatt(a.el);
  assert.ok(t1.indexOf('Stand ') < t1.indexOf('Tankstellen im Umkreis') && t1.indexOf('Tankstellen im Umkreis') < t1.indexOf('Beste Tankstelle'), t1);
  // Was frisch ist, bleibt stehen. Nach fünf Minuten kommt es beim Öffnen neu.
  a.vonSelbst(); await warte(); assert.equal(w.n, 1);
  spaeter(t, 5); a.vonSelbst(); await warte();
  assert.equal(w.n, 2); assert.equal(anfragen.n, 2);
});
test('Von selbst: eine laufende Suche wird nicht noch einmal gestartet, und ihre Zeile steht im Umkreis', async () => {
  let gut, n = 0;
  Object.defineProperty(globalThis.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition(f) { n++; gut = f; } } });
  const { a } = baue({ schluessel: null, stationen: [], orte: VERZ });
  a.vonSelbst(); a.vonSelbst(); a.aktualisiere(); await warte();
  assert.equal(n, 1);
  assert.match(text(a.el.alle(e => e.attrs.id === 'umkreis')[0]), /wird bestimmt/);
  assert.equal(a.el.alle(e => e.attrs.role === 'status').length, 1);
  gut({ coords: { latitude: HIER.lat, longitude: HIER.lon, accuracy: 20 } }); await warte();
  assert.equal(reihen(a).length, 2); assert.doesNotMatch(text(a.el), /wird bestimmt/);
});
test('Von selbst: auf Start läuft die Suche ungesehen und ohne Meldung, beim Wechsel zu Preise ist sie da', async () => {
  ortung();
  const { a } = baue({ schluessel: null, stationen: [], orte: VERZ });
  a.el.hidden = true; const davor = a.el.children;
  a.vonSelbst(); await warte();
  assert.equal(a.el.children, davor, 'unsichtbar wird nicht gezeichnet');
  a.verlassen('start');
  a.el.hidden = false; a.vonSelbst(); a.aktualisiere(); await warte();
  assert.equal(reihen(a).length, 2);
  await druecke(a, 'Karte'); assert.equal(ich(a).hidden, false, 'zwischen Start und Preise bleibt der Standort');
  a.verlassen('tanken'); a.aktualisiere(); await warte();
  assert.equal(ich(a).hidden, true, 'sonst wird er verworfen');
  ortung(null); meldung.textContent = '';
  const b = baue({ schluessel: null, stationen: [], orte: VERZ }).a;
  b.el.hidden = true; b.vonSelbst(); await warte();
  assert.equal(meldung.textContent, '');
  b.el.hidden = false; b.vonSelbst(); await warte();
  assert.match(meldung.textContent, /Standort ist nicht verfügbar/);
});
test('Von selbst: ohne Standort kommen die Favoriten wie bisher', async () => {
  ortung(null);
  const { a, anfragen } = baue({ antwort: PREISE3, orte: VERZ });
  a.vonSelbst(); a.aktualisiere(); await warte();
  assert.equal(anfragen.n, 1); assert.match(anfragen.adressen[0], /prices\.php/);
});
test('Von selbst: ist die Minute noch nicht um, kommt die Liste danach, auch dann ohne Sprung', async () => {
  ortung();
  const { a, anfragen } = baue({ antwort: PREISE3, orte: VERZ, umkreis: [{ ...ROH(5), lat: 50.15 }] });
  let sprung = 0; a.el.querySelector = () => ({ scrollIntoView() { sprung++; } });
  a.aktualisiere(); await warte(); const echt = globalThis.setTimeout, wartend = [];
  globalThis.setTimeout = (f, ms, ...r) => (ms > 20000 ? (wartend.push(f), 0) : echt(f, ms, ...r));
  try { a.vonSelbst(); await warte(); } finally { globalThis.setTimeout = echt; }
  assert.match(text(a.el.alle(e => e.attrs.id === 'umkreis')[0]), /kommt gleich von selbst/);
  versatz = 61000; wartend[0](); await warte();
  assert.equal(reihen(a).length, 1); assert.equal(sprung, 0); assert.equal(anfragen.n, 2);
});
test('Von selbst: neben der Strecke nicht', async () => {
  const w = zaehleOrtung(), { a } = baue({ antwort: PREISE3, orte: VERZ });
  a.aktualisiere(); await warte(); await druecke(a, 'Strecke');
  a.vonSelbst(); await warte();
  assert.equal(w.n, 0);
});
test('Von selbst: liegt ein Favorit außerhalb der Umgebung, kommen zuerst die Favoriten, die Umgebung eine Minute später', async () => {
  ortung();
  const { a, anfragen, preise } = baue({ stationen: [1], antwort: PREISE3, orte: VERZ, umkreis: [{ ...ROH(1), lat: 50.14 }, { ...ROH(5), lat: 50.15 }] });
  preise.waehle({ ...ST(2), ort: 'Frankfurt', lat: 50.08, lon: 8.54 });
  const echt = globalThis.setTimeout, wartend = [];
  globalThis.setTimeout = (f, ms, ...r) => (ms > 20000 ? (wartend.push(f), 0) : echt(f, ms, ...r));
  try { a.vonSelbst(); a.aktualisiere(); await warte(); } finally { globalThis.setTimeout = echt; }
  assert.equal(anfragen.n, 1); assert.match(anfragen.adressen[0], /prices\.php/);
  assert.ok(preise.stand()?.preise[ST(2).id], 'auch der ferne Favorit hat seinen Preis');
  assert.match(text(a.el.alle(e => e.attrs.id === 'umkreis')[0]), /kommt gleich von selbst/);
  versatz = 61000; wartend[0](); await warte();
  assert.equal(anfragen.n, 2); assert.match(anfragen.adressen[1], /list\.php/);
  assert.equal(reihen(a).length, 2);
});
test('Preise: hat die Umgebung die Minute verbraucht, sagt „Aktualisieren“ die Wartezeit und nicht „keine Minute alt“', async t => {
  ortung();
  const { a } = baue({ stationen: [1], antwort: PREISE3, orte: VERZ, umkreis: [{ ...ROH(5), lat: 50.15 }] });
  a.aktualisiere(); await warte();
  spaeter(t, 2); await druecke(a, 'In meiner Nähe'); await warte();
  meldung.textContent = ''; await druecke(a, 'Aktualisieren'); await warte();
  assert.match(meldung.textContent, /eine Anfrage je Minute\. Noch \d+ Sekunden/); assert.doesNotMatch(meldung.textContent, /keine Minute alt/);
});
test('Umgebung: „Hier suchen“ behält die angetippte Tankstelle', async () => {
  const { a } = baue({ antwort: PREISE3, orte: VERZ, umkreis: [ROH(4)] });
  a.aktualisiere(); await warte(); await druecke(a, 'Karte'); await warte(); versatz = 61000;
  await a.el.alle(e => /^stift/.test(e.className ?? ''))[0].feuere('click');
  await druecke(a, 'Hier suchen'); await warte();
  assert.match(text(a.el.alle(e => e.className === 'kartenwahl')[0]), /Station 1/);
});
after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref(); });
test('Preise: gleichnamige Orte stehen einzeln in der Ortssuche, gefragt wird um den gewählten', async () => {
  const orte = [{ name: 'Station', ort: 'Friedberg', lat: 48.35, lon: 10.98 }, { name: 'Station', ort: 'Augsburg', lat: 48.37, lon: 10.9 }, { name: 'Station', ort: 'Friedberg', lat: 50.33, lon: 8.75 }, { name: 'Station', ort: 'Frankfurt am Main', lat: 50.11, lon: 8.68 }];
  const { a, anfragen } = baue({ stationen: [], orte });
  a.aktualisiere(); await warte();
  const feld = a.el.alle(e => e.name === 'ort')[0]; feld.value = 'friedb'; await feld.feuere('input');
  assert.deepEqual(knoepfe(a).map(e => text(e).trim()).filter(t => t.startsWith('Friedberg')), ['Friedberg (bei Augsburg)', 'Friedberg (bei Frankfurt am Main)']);
  await druecke(a, 'Friedberg (bei Frankfurt am Main)'); await warte();
  assert.match(anfragen.adressen.at(-1), /lat=50\.330&lng=8\.750/);
});

const tafelZeilen = a => a.el.alle(e => e.className === 'tafel-zeile').map(glatt);
test('Rabatt: die Tafel zeigt groß den Preis an der Säule und klein den mit Rabatt, der Vergleich rechnet ihn mit', async () => {
  const { a, preise } = baue({ antwort: PREISE3 });
  preise.aendere(ST(1).id, { rabatt: 3 }); preise.aendere(ST(3).id, { rabatt: 5 });
  a.aktualisiere(); await warte();
  const [eins, zwei, drei] = tafelZeilen(a);
  assert.match(eins, /am günstigsten .*1,699 mit Rabatt .*1,669$/);
  assert.match(zwei, /\+0,40 € bei 40 l/); assert.doesNotMatch(zwei, /Rabatt/);
  assert.match(drei, /geschlossen/); assert.doesNotMatch(drei, /Rabatt/);
});
test('Rabatt: halbe Cent zählen, gleichauf sind beide am günstigsten, ohne Rabatt steht nichts da', async () => {
  const { a, preise } = baue({ antwort: PREISE3 });
  preise.aendere(ST(1).id, { rabatt: 1.5 });
  a.aktualisiere(); await warte();
  assert.match(tafelZeilen(a)[0], /\+0,20 € bei 40 l .*mit Rabatt .*1,684$/);
  preise.aendere(ST(1).id, { rabatt: 2 }); a.aktualisiere();
  assert.deepEqual(tafelZeilen(a).map(z => /am günstigsten/.test(z)), [true, true, false]);
  preise.aendere(ST(1).id, { rabatt: null }); a.aktualisiere();
  assert.doesNotMatch(tafelZeilen(a).join(), /Rabatt/);
});
test('Rabatt: im Umkreis gilt er nur für die gewählte Tankstelle und ordnet die Liste', async () => {
  const { a, preise } = baue({ stationen: [1], antwort: PREISE3, orte: [{ name: 'Nah', ort: 'Musterstadt', lat: 50.12, lon: 7.8 }], umkreis: [{ ...ROH(4), e10: 1.68 }, { ...ROH(5), e10: 1.6 }, { ...ROH(6), id: ST(1).id, name: 'Station 1', e10: 1.7 }] });
  preise.aendere(ST(1).id, { rabatt: 4 });
  a.aktualisiere(); await warte();
  versatz = 61000; const feld = a.el.alle(e => e.name === 'ort')[0]; feld.value = 'must'; await feld.feuere('input'); await druecke(a, 'Musterstadt'); await warte();
  const l = a.el.alle(e => e.className === 'umkreis')[0].children.map(glatt);
  assert.deepEqual(l.map(z => z.match(/Station (\d)/)[1]), ['5', '1', '4']);
  assert.match(l[1], /1,700 mit Rabatt .*1,660/); assert.doesNotMatch(l[0] + l[2], /Rabatt/);
});
test('Rabatt: auf der Karte steht der Abzug am Schild, hervorgehoben ist die mit Rabatt günstigste', async () => {
  const { a, preise } = baue({ antwort: PREISE3 });
  preise.aendere(ST(1).id, { rabatt: 3 }); preise.aendere(ST(2).id, { rabatt: 0.5 }); preise.aendere(ST(3).id, { rabatt: 3 });
  a.aktualisiere(); await warte();
  await druecke(a, 'Karte'); await warte();
  const stift = n => a.el.alle(e => /^stift/.test(e.className ?? '')).find(x => new RegExp(`Station ${n}`).test(x.attrs['aria-label'])), marke = n => stift(n).alle(e => e.className === 'abzug').map(text);
  assert.deepEqual([1, 2, 3].map(n => /guenstig/.test(stift(n).className)), [true, false, false]);
  assert.match(stift(1).attrs['aria-label'], /1,699 €, mit Rabatt 1,669 €, am günstigsten/);
  assert.deepEqual([1, 2, 3].map(marke), [['−3 ct'], ['−0,5 ct'], []]);
  assert.ok(stift(1).alle(e => e.className === 'abzug')[0].attrs['aria-hidden']);
  await stift(1).feuere('click');
  assert.match(glatt(a.el.alle(e => e.className === 'kartenwahl')[0]), /1,699 mit Rabatt .*1,669/);
});
test('Rabatt: bei „Beste Tankstelle“ steht, dass er schon abgezogen ist', async () => {
  const { a, preise } = baue({ antwort: PREISE3 });
  preise.aendere(ST(1).id, { rabatt: 3 });
  a.aktualisiere(); await warte();
  const alt = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { geolocation: { getCurrentPosition: ja => ja({ coords: { latitude: 50.1, longitude: 7.8, accuracy: 10 } }) } }, configurable: true });
  await druecke(a, 'Berechnen'); await warte();
  if (alt) Object.defineProperty(globalThis, 'navigator', alt);
  const l = a.el.alle(e => e.className === 'beste')[0].children.map(glatt);
  assert.match(l.find(z => /Station 1/.test(z)), /Rabatt schon abgezogen/);
  assert.doesNotMatch(l.find(z => /Shell Station 2/.test(z)), /Rabatt/);
});
