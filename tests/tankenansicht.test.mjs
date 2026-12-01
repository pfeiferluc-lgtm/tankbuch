import './hilfe/dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ansichtTanken } from '../docs/js/ansicht/tanken.js';
import { tank } from './beispiel.mjs';

process.on('beforeExit', () => process.exit(process.exitCode ?? 0));
const Echt = Date;
let FEST;
const am = (t, ...d) => { FEST = new Echt(...d).getTime(); globalThis.Date = class extends Echt { constructor(...a) { if (a.length) super(...a); else super(FEST); } static now() { return FEST; } }; t.after(() => { globalThis.Date = Echt; }); };
const ort = { standort: null, gefragt: 0, darf: 'granted' };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  permissions: { query: async () => ({ state: ort.darf }) },
  geolocation: { getCurrentPosition(gut, schlecht) { ort.gefragt++; if (ort.standort) gut({ coords: { latitude: ort.standort[0], longitude: ort.standort[1], accuracy: 10 } }); else schlecht({ code: 2 }); } },
} });
const STATIONEN = [{ name: 'Aral', ort: 'Beispielstadt', lat: 50, lon: 8 }, { name: 'JET', ort: 'Neudorf', lat: 51, lon: 9 }];

function bau(eintraege = [], entwurf = null) {
  Object.assign(ort, { standort: null, gefragt: 0, darf: 'granted' });
  const merke = new Map(entwurf ? [['tankbuch-entwurf', JSON.stringify(entwurf)]] : []);
  const app = { merke: { hole: k => merke.get(k) ?? null, setze: (k, v) => (v === null ? merke.delete(k) : merke.set(k, v)) }, gesichert: [], tankstellen: async () => STATIONEN,
    zustand: { eintraege, fahrdaten: { staende: [], zeitraeume: [] }, stichtag: '2026-12-01' },
    async sichere(e) { app.gesichert.push(e); app.zustand = { ...app.zustand, eintraege: [...app.zustand.eintraege, e] }; a.aktualisiere(); } };
  const a = ansichtTanken(app);
  a.aktualisiere();
  const feld = n => a.el.alle(e => e.tagName === 'input' && e.name === n)[0];
  const klasse = k => a.el.alle(e => String(e.className).split(' ').includes(k));
  const tippe = async o => { for (const [n, v] of Object.entries(o)) { feld(n).value = v; await feld(n).feuere('input'); } };
  const text = e => e.text().replace(/\s+/g, ' ').trim();
  const sende = () => a.el.alle(e => e.tagName === 'form')[0].feuere('submit');
  const zeile = n => text(klasse('zeile').find(z => z.alle(e => e.name === n).length));
  return { a, app, feld, klasse, tippe, text, sende, zeile, merke, kopf: a.kopf, wann: () => klasse('wann')[0], ruhe: () => new Promise(f => setTimeout(f, 5)) };
}
const DAVOR = tank('2027-09-20', '08:00', 41250, { id: 'v', liter: 40, preis: 1.6, gesamt: 64, tankstelle: 'Aral', ort: 'Beispielstadt' });
const ERSTER = (km, mehr = {}) => tank('2027-09-01', '08:00', km, { ...mehr, id: 'u', tankstelle: 'Aral', ort: 'Beispielstadt' });

test('Tanken: vier Felder, das ausgerechnete sagt es', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { klasse, tippe, zeile } = bau();
  assert.equal(klasse('zeile').length, 4);
  await tippe({ liter: '40', preis: '1,5' });
  assert.match(zeile('gesamt'), /Gesamtpreis ausgerechnet/);
  assert.doesNotMatch(zeile('preis'), /ausgerechnet/);
  await tippe({ liter: '', gesamt: '60' });
  assert.match(zeile('liter'), /ausgerechnet/);
  assert.doesNotMatch(zeile('gesamt'), /ausgerechnet/);
});
test('Tanken: unter dem Kilometerstand stehen die gefahrenen Kilometer', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { tippe, zeile } = bau([DAVOR]);
  assert.match(zeile('km'), /zuletzt 41\.250 km/);
  await tippe({ km: '41903' });
  assert.match(zeile('km'), /653 km gefahren/);
  await tippe({ km: '412' });
  assert.match(zeile('km'), /zuletzt 41\.250 km/);
});
test('Tanken: Verbrauchskachel nur, wenn auch gespeichert gerechnet würde', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { feld, klasse, tippe, text } = bau([ERSTER(40600), DAVOR]), kachel = () => klasse('fuellung')[0];
  assert.equal(kachel().hidden, true);
  await tippe({ km: '41903' });
  assert.equal(kachel().hidden, true);
  await tippe({ liter: '38,51' });
  assert.equal(kachel().hidden, false);
  assert.match(text(kachel()), /Diese Füllung/);
  assert.match(text(kachel()), /5,9/);
  assert.match(text(kachel()), /0,3 weniger als sonst/);
  feld('voll').checked = false;
  await feld('voll').feuere('change');
  assert.equal(kachel().hidden, true);
  feld('voll').checked = true;
  await feld('voll').feuere('change');
  assert.equal(kachel().hidden, false);
  await tippe({ km: '41200' });
  assert.equal(kachel().hidden, true);
});
test('Tanken: ohne Schnitt steht nur der Verbrauch da, gleich viel heißt „wie sonst“', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const eins = bau([DAVOR]);
  await eins.tippe({ km: '41903', liter: '38,51' });
  assert.match(eins.text(eins.klasse('fuellung')[0]), /Liter auf 100 km/);
  assert.doesNotMatch(eins.text(eins.klasse('fuellung')[0]), /als sonst|wie sonst/);
  const gleich = bau([ERSTER(40597, { liter: 38.51 }), { ...DAVOR, liter: 38.51 }]);
  await gleich.tippe({ km: '41903', liter: '38,51' });
  assert.match(gleich.text(gleich.klasse('fuellung')[0]), /wie sonst/);
});
test('Tanken: „Speichern“ steht in der festen Leiste und im Formular', t => {
  am(t, 2027, 9, 5, 17, 30);
  const { a, klasse, text } = bau(), form = a.el.alle(e => e.tagName === 'form')[0], leiste = klasse('fuss')[0];
  assert.ok(form.contains(leiste));
  assert.equal(text(leiste), 'Speichern');
  assert.equal(leiste.alle(e => e.tagName === 'button')[0].type || leiste.alle(e => e.tagName === 'button')[0].attrs.type, 'submit');
});
test('Tanken: Datum und Uhrzeit sind zugeklappt und stehen im Kopf', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { kopf, wann, text, feld, tippe } = bau();
  assert.equal(wann().hidden, true);
  assert.match(text(kopf), /Heute, 17:30/);
  await kopf.feuere('click');
  assert.equal(wann().hidden, false);
  await tippe({ datum: '2027-10-04', zeit: '08:15' });
  assert.match(text(kopf), /Gestern, 08:15/);
  await tippe({ datum: '2027-09-12' });
  assert.match(text(kopf), /12\.09\., 08:15/);
  await tippe({ datum: '2026-12-12' });
  assert.match(text(kopf), /12\.12\.2026, 08:15/);
  await kopf.feuere('click');
  assert.equal(wann().hidden, true);
  assert.equal(feld('datum').value, '2026-12-12');
});
test('Tanken: eine Meldung zum Datum klappt es auf', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const zukunft = bau([], { ...entwurf(), datum: '2027-10-06' });
  assert.equal(zukunft.wann().hidden, false);
  const ohne = bau();
  await ohne.tippe({ zeit: '', km: '41000', liter: '40', preis: '1,5', tankstelle: 'Aral', ort: 'Beispielstadt' });
  assert.equal(ohne.wann().hidden, true);
  await ohne.sende();
  assert.deepEqual(ohne.app.gesichert, []);
  assert.equal(ohne.wann().hidden, false);
  assert.match(ohne.text(ohne.klasse('meldungen')[0]), /Uhrzeit fehlt/);
});
const entwurf = () => ({ km: '41903', liter: '', preis: '', gesamt: '', eigen: [], berechnet: null, tankstelle: '', ort: '', vorgeschlagen: false, voll: true, luecke: false, bearbeitet: false, alt: null, id: 'e', art: 'tank', datum: '2027-10-05', zeit: '17:00' });

test('Tanken: das Auswahlfeld zeigt, welche Tankstelle gewählt ist', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { klasse, feld } = bau([DAVOR]), chip = () => klasse('auswahl')[0].children[0];
  assert.equal(chip().attrs['aria-pressed'], 'false');
  await chip().feuere('click');
  assert.equal(feld('tankstelle').value, 'Aral');
  assert.equal(chip().attrs['aria-pressed'], 'true');
});
test('Tanken: gespeichert wird wie bisher, danach ist das Formular leer und zugeklappt', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { app, kopf, wann, tippe, sende, feld, klasse } = bau();
  await kopf.feuere('click');
  await tippe({ datum: '2027-10-04', zeit: '08:15', km: '41903', liter: '40', preis: '1,5', tankstelle: 'Aral', ort: 'Beispielstadt' });
  await sende();
  assert.deepEqual(app.gesichert.map(e => [e.datum, e.zeit, e.km, e.liter, e.preis, e.gesamt, e.tankstelle, e.ort, e.voll, e.luecke]), [['2027-10-04', '08:15', 41903, 40, 1.5, 60, 'Aral', 'Beispielstadt', true, false]]);
  assert.deepEqual([feld('km').value, feld('datum').value, feld('zeit').value, wann().hidden, klasse('fuellung')[0].hidden], ['', '2027-10-05', '17:30', true, true]);
});
test('Tanken: das offene Datum überlebt den Abgleich, das unbenutzte Formular bekommt sonst die neue Uhrzeit', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { a, kopf, feld, tippe, wann } = bau();
  document.activeElement = null;
  FEST += 60000;
  a.aktualisiere();
  assert.equal(feld('zeit').value, '17:31');
  await kopf.feuere('click');
  await tippe({ datum: '2027-10-04' });
  a.aktualisiere();
  assert.equal(feld('datum').value, '2027-10-04');
  a.verlassen();
  assert.equal(wann().hidden, true);
  a.aktualisiere();
  assert.equal(feld('datum').value, '2027-10-05');
});

test('Tanken: gesucht wird erst beim Öffnen', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { a, ruhe, feld } = bau();
  ort.standort = [50.0005, 8.0005];
  await ruhe();
  assert.equal(ort.gefragt, 0);
  a.geoeffnet();
  await ruhe();
  assert.equal(ort.gefragt, 1);
  assert.equal(feld('tankstelle').value, 'Aral');
});
test('Hier tanken: die Tankstelle bleibt, auch wenn die Suche nichts findet, und räumt einer anderen den Platz', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { a, ruhe, feld, merke } = bau();
  a.setzeTankstelle({ name: 'Shell', ort: 'Waldheim' });
  a.geoeffnet();
  await ruhe();
  assert.deepEqual([feld('tankstelle').value, feld('ort').value], ['Shell', 'Waldheim']);
  assert.equal(merke.size, 0, 'ohne Eingaben ist das noch kein Entwurf');
  FEST += 6 * 60000;
  a.aktualisiere();
  assert.deepEqual([feld('tankstelle').value, feld('zeit').value], ['Shell', '17:36']);
  ort.standort = [51.0003, 9.0003];
  a.geoeffnet();
  await ruhe();
  assert.deepEqual([feld('tankstelle').value, feld('ort').value], ['JET', 'Neudorf']);
});
test('Hier tanken: nach zwei Stunden gilt es nicht mehr', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { a, ruhe, feld } = bau();
  a.setzeTankstelle({ name: 'Shell', ort: 'Waldheim' });
  a.geoeffnet();
  await ruhe();
  FEST += 121 * 60000;
  a.geoeffnet();
  await ruhe();
  assert.equal(feld('tankstelle').value, '');
});
test('Hier tanken: ein angefangener Entwurf behält alles andere, nach dem Speichern ist der Wunsch verbraucht', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { a, app, ruhe, feld, tippe, sende } = bau([], { ...entwurf(), liter: '40', preis: '1,5', gesamt: '60,00', eigen: ['liter', 'preis'], berechnet: 'gesamt', tankstelle: 'Alt', ort: 'Altdorf' });
  a.setzeTankstelle({ name: 'Shell', ort: 'Waldheim' });
  a.geoeffnet();
  await ruhe();
  assert.deepEqual(['km', 'liter', 'preis', 'gesamt', 'tankstelle', 'ort', 'zeit'].map(n => feld(n).value), ['41903', '40', '1,5', '60,00', 'Shell', 'Waldheim', '17:00']);
  await sende();
  assert.equal(app.gesichert[0].tankstelle, 'Shell');
  FEST += 6 * 60000;
  a.geoeffnet();
  await ruhe();
  assert.equal(feld('tankstelle').value, '');
});
test('Hier tanken: im Entwurf von gestern bleibt die gewählte Tankstelle stehen', async t => {
  am(t, 2027, 9, 5, 17, 30);
  const { a, ruhe, feld } = bau([], { ...entwurf(), datum: '2027-10-04' });
  a.setzeTankstelle({ name: 'Shell', ort: 'Waldheim' });
  ort.standort = [50.0005, 8.0005];
  a.geoeffnet();
  await ruhe();
  assert.deepEqual([feld('tankstelle').value, feld('datum').value], ['Shell', '2027-10-04']);
});
test('Tanken: Tastatur hebt die Leiste an, Zoom nicht', t => {
  am(t, 2027, 9, 5, 17, 30);
  const hoert = [], gesetzt = {}, klassen = new Set();
  globalThis.visualViewport = { height: 800, offsetTop: 0, scale: 1, addEventListener: (n, f) => hoert.push(f) };
  document.documentElement = { clientHeight: 800, style: { setProperty: (k, v) => { gesetzt[k] = v; } }, classList: { toggle: (k, an) => (an ? klassen.add(k) : klassen.delete(k)) } };
  t.after(() => { delete globalThis.visualViewport; delete document.documentElement; });
  bau();
  const melde = o => { Object.assign(visualViewport, o); hoert.forEach(f => f()); };
  melde({ height: 480 });
  assert.deepEqual([gesetzt['--tastatur'], klassen.has('tastatur')], ['320px', true]);
  melde({ height: 480, offsetTop: 100 });
  assert.equal(gesetzt['--tastatur'], '220px');
  melde({ height: 800, offsetTop: 24 });
  assert.deepEqual([gesetzt['--tastatur'], klassen.has('tastatur')], ['0px', false]);
  melde({ height: 400, offsetTop: 0, scale: 2 });
  assert.equal(gesetzt['--tastatur'], '0px');
});
