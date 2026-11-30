import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import './hilfe/dom.mjs';
import { erzeugePreise } from '../docs/js/preise.js';
import { ansichtPreise } from '../docs/js/ansicht/preise.js';
import { abschnittPreise } from '../docs/js/ansicht/preisschluessel.js';

let takt; let versatz = 0;
globalThis.setInterval = f => { takt = f; return 0; };
globalThis.document.visibilityState = 'visible';
const ST = n => ({ id: `0000000${n}-0000-4000-8000-000000000000`, name: `Station ${n}`, marke: ['ARAL', 'Shell', 'JET'][n - 1], strasse: 'Weg 1', ort: 'Musterstadt', lat: 50.1 + n / 100, lon: 7.8 });
const text = e => (e.children ?? []).map(c => (typeof c === 'object' && c ? text(c) : String(c))).join(' ') + (e.textContent && !(e.children ?? []).length ? e.textContent : '');
function baue({ schluessel = '12345678-1234-4234-8234-123456789012', stationen = [1, 2, 3], antwort = {}, orte = [], umkreis = [] } = {}) {
  versatz = 0;
  const anfragen = { n: 0, aus: false, adressen: [] }, m = new Map(), merke = { hole: k => m.get(k) ?? null, setze: (k, v) => (v === null ? m.delete(k) : m.set(k, v)) };
  const preise = erzeugePreise({ merke, jetzt: () => Date.now() + versatz, fetch: async u => { anfragen.n++; anfragen.adressen.push(String(u)); if (anfragen.aus) throw new Error('offline'); return { ok: true, status: 200, json: async () => ({ ok: true, prices: antwort, stations: umkreis }) }; } });
  if (schluessel) preise.setzeSchluessel(schluessel);
  for (const n of stationen) preise.waehle(ST(n));
  const speicher = { hole: async () => null, setze: async () => {} };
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
  const andere = new Set(readdirSync(ort).filter(f => !/^preis|^dom/.test(f)).flatMap(f => [...klassen(f)]));
  assert.deepEqual([...klassen('preise.js')].filter(k => andere.has(k) && !gemeinsam.has(k)), []);
});
test('Preise: die Quelle steht immer dabei', async () => {
  const { a } = baue({ stationen: [] });
  a.aktualisiere(); await warte();
  assert.match(text(a.el), /Tankerkönig \(CC BY 4\.0\)/);
});
const PREISE3 = { [ST(1).id]: { status: 'open', e5: 1.759, e10: 1.699, diesel: 1.609 }, [ST(2).id]: { status: 'open', e5: 1.739, e10: 1.679, diesel: 1.629 }, [ST(3).id]: { status: 'closed' } };
const druecke = (a, wort) => a.el.alle(e => e.tagName === 'button' && text(e).trim() === wort)[0].feuere('click');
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
after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref(); });
