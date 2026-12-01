import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meldung } from './hilfe/dom.mjs';
import { erzeugePreise } from '../docs/js/preise.js';
import { lesePaket } from '../docs/js/kern/widget.js';
import { abschnittPreise } from '../docs/js/ansicht/preisschluessel.js';
import { abschnittWidget } from '../docs/js/ansicht/widget.js';

const KEY = '12345678-1234-4234-8234-123456789012', SKRIPT = '// Variables used by Scriptable.\nlet x = 1;\n';
const ST = n => ({ id: `0000000${n}-0000-4000-8000-000000000000`, name: `${['ARAL', 'Shell', 'bft'][n - 1]} Musterstadt ${n}`, marke: ['ARAL', 'Shell', ''][n - 1], strasse: 'Weg 1', ort: 'Musterstadt', lat: 50.1 + n / 100, lon: 7.8 });
const text = e => (e.children ?? []).map(c => (typeof c === 'object' && c ? text(c) : String(c))).join(' ') + (e.textContent && !(e.children ?? []).length ? e.textContent : '');
const warte = () => new Promise(r => setTimeout(r, 5));
function baue({ stationen = [1, 2, 3], antwort = { ok: true, text: async () => SKRIPT }, klemmt = false } = {}) {
  const m = new Map(), merke = { hole: k => m.get(k) ?? null, setze: (k, v) => (v === null ? m.delete(k) : m.set(k, v)) };
  const preise = erzeugePreise({ merke, fetch: async () => { throw new Error('kein Netz'); } });
  preise.setzeSchluessel(KEY);
  for (const n of stationen) preise.waehle(ST(n));
  const app = { preise, eingerichtet: () => false, zeichne() {} }, kopiert = [], geholt = [];
  const netz = { antwort };
  const w = abschnittWidget(app, { hole: async u => { geholt.push(u); if (netz.antwort === null) throw new Error('offline'); return netz.antwort; }, kopiere: async t => { if (klemmt) throw new Error('NotAllowed'); kopiert.push(t); } });
  const finde = (tag, t) => w.el.alle(e => e.tagName === tag && text(e) === t)[0];
  const href = () => finde('a', 'An Widget übergeben').attrs.href;
  const paket = () => lesePaket(new URL(href()).searchParams.get('daten'));
  return { w, preise, app, kopiert, geholt, netz, finde, href, paket, felder: () => w.el.alle(e => e.tagName === 'input') };
}

test('Widget: die Übergabe enthält Spritart und Auswahl, aber weder Schlüssel noch Straße', () => {
  const { href, paket } = baue();
  assert.match(href(), /^scriptable:\/\/\/run\/Tankbuch\?daten=/);
  assert.equal(paket().sorte, 'e10');
  assert.deepEqual(paket().tankstellen.map(s => s.id), [1, 2, 3].map(n => ST(n).id));
  assert.doesNotMatch(decodeURIComponent(href()), /12345678|Weg 1|alarm|rabatt/i);
});
test('Widget: der Kurzname ist vorgeschlagen, wird gespeichert und geht in die Übergabe ein', async () => {
  const { w, preise, paket, felder } = baue();
  const f = felder()[0];
  assert.equal(f.value, paket().tankstellen[0].name);
  assert.ok(f.value);
  f.value = '  Aral Süd ';
  await f.feuere('change');
  assert.equal(preise.einstellungen().tankstellen[0].kurz, 'Aral Süd');
  assert.equal(paket().tankstellen[0].name, 'Aral Süd');
  assert.equal(felder()[0].value, 'Aral Süd');
  assert.equal(paket().tankstellen[1].name, 'Shell');
  assert.match(text(w.el), /Namen im Widget/);
});
test('Widget: bei mehr als drei Tankstellen gelten die ersten drei, und das steht da', () => {
  const vier = baue({ stationen: [1, 2, 3, 1] }), satz = /Das Widget zeigt die drei, die du zuerst ausgewählt hast\./;
  assert.doesNotMatch(text(vier.w.el), satz, 'doppelt zählt nicht');
  vier.preise.waehle({ ...ST(3), id: 'die-vierte-00' }); vier.w.zeige();
  assert.equal(vier.felder().length, 3); assert.match(text(vier.w.el), satz);
  assert.deepEqual(vier.paket().tankstellen.map(s => s.id), [1, 2, 3].map(n => ST(n).id));
});
test('Widget: ein geleerter Kurzname fällt auf den Vorschlag zurück', async () => {
  const { paket, felder } = baue(), vorschlag = paket().tankstellen[0].name, f = felder()[0];
  f.value = 'X'; await f.feuere('change');
  const g = felder()[0];
  g.value = '   '; await g.feuere('change');
  assert.equal(paket().tankstellen[0].name, vorschlag);
  assert.equal(felder()[0].value, vorschlag);
});
test('Widget: der Vorschlag wird nicht als eigener Name gespeichert', async () => {
  const { preise, felder } = baue(), f = felder()[0];
  await f.feuere('change');
  assert.equal(preise.einstellungen().tankstellen[0].kurz ?? null, null);
});
test('Widget: ohne ausgewählte Tankstellen geht „Nähe“ trotzdem, der Weg zur Auswahl steht dabei', () => {
  const { w, paket, felder } = baue({ stationen: [] });
  assert.deepEqual(paket().tankstellen, []);
  assert.equal(felder().length, 0);
  assert.match(text(w.el), /unter „Preise“ Tankstellen aus/);
  assert.doesNotMatch(text(w.el), /Namen im Widget/);
});
test('Widget: „Skript kopieren“ legt genau das Skript in die Zwischenablage', async () => {
  const { finde, kopiert, geholt } = baue();
  await warte();
  assert.deepEqual(geholt, ['widget/tankbuch.js']);
  await finde('button', 'Skript kopieren').feuere('click');
  assert.deepEqual(kopiert, [SKRIPT]);
  assert.match(meldung.textContent, /kopiert/);
});
test('Widget: ist das Skript noch nicht da, wird nichts kopiert und neu geladen', async () => {
  const { finde, kopiert, geholt, netz } = baue({ antwort: null });
  await warte();
  await finde('button', 'Skript kopieren').feuere('click');
  assert.deepEqual(kopiert, []);
  assert.match(meldung.textContent, /noch einmal/);
  netz.antwort = { ok: true, text: async () => SKRIPT };
  await finde('button', 'Skript kopieren').feuere('click'); await warte();
  await finde('button', 'Skript kopieren').feuere('click');
  assert.deepEqual(kopiert, [SKRIPT]);
  assert.ok(geholt.length >= 2);
});
test('Widget: eine Fehlerseite wird nie als Skript kopiert', async () => {
  for (const antwort of [{ ok: false, text: async () => SKRIPT }, { ok: true, text: async () => '<!doctype html>' }]) {
    const { finde, kopiert } = baue({ antwort });
    await warte();
    await finde('button', 'Skript kopieren').feuere('click');
    assert.deepEqual(kopiert, []);
  }
});
test('Widget: lässt sich nicht kopieren, erscheint das Skript zum Markieren', async () => {
  const { w, finde } = baue({ klemmt: true });
  await warte();
  const feld = () => w.el.alle(e => e.tagName === 'textarea')[0];
  assert.equal(feld().hidden, true);
  await finde('button', 'Skript kopieren').feuere('click');
  assert.equal(feld().hidden, false);
  assert.equal(feld().value, SKRIPT);
  assert.match(meldung.textContent, /von Hand/);
});
test('Widget: nach einer Änderung erinnert die App ans erneute Übergeben', async () => {
  const { w, preise, finde, app, href } = baue();
  const mahnung = () => !w.el.alle(e => e.className === 'achtung' && /Seit der letzten Übergabe/.test(text(e)))[0].hidden;
  assert.equal(mahnung(), false, 'vor der ersten Übergabe keine Mahnung');
  await finde('a', 'An Widget übergeben').feuere('click');
  assert.equal(mahnung(), false);
  const spritpreise = abschnittPreise(app, () => w.zeige());
  await spritpreise.alle(e => e.tagName === 'button' && text(e) === 'Diesel')[0].feuere('click');
  assert.equal(mahnung(), true);
  assert.match(decodeURIComponent(href()), /"sorte":"diesel"/);
  await finde('a', 'An Widget übergeben').feuere('click');
  assert.equal(mahnung(), false);
  preise.entferne(ST(2).id); w.zeige();
  assert.equal(mahnung(), true);
});
test('Widget: die Anleitung ist offen, bis einmal übergeben wurde', async () => {
  const { w, finde, app } = baue(), offen = x => x.el.alle(e => e.tagName === 'details')[0].open;
  assert.equal(offen(w), true);
  await finde('a', 'An Widget übergeben').feuere('click');
  assert.equal(offen(w), true, 'sie klappt nicht unter dem Finger zu');
  assert.equal(offen(abschnittWidget(app, { hole: async () => ({ ok: false }), kopiere: async () => {} })), false);
});
test('Widget: die Anleitung nennt Scriptable, den Namen, die Parameter und den Weg ins Auto', () => {
  const { w } = baue(), t = text(w.el), ziele = w.el.alle(e => e.tagName === 'a').map(e => e.attrs.href);
  for (const x of ['Scriptable', '„Tankbuch“', '„Favoriten“', '„Nähe“', '„Test“', 'CarPlay', 'iOS 26']) assert.ok(t.includes(x), x);
  assert.ok(ziele.includes('https://apps.apple.com/de/app/scriptable/id1405459188'));
  assert.ok(ziele.includes('scriptable:///add'));
});
test('Widget: der Name der Übergabe bleibt auf dem Gerät und geht nicht in die geteilte Preisauswahl', async () => {
  const { preise, finde } = baue();
  await finde('a', 'An Widget übergeben').feuere('click');
  let geschrieben = '';
  await preise.teile({ verbunden: () => true, lade: async () => null, schreibe: async (_, b) => { geschrieben = new TextDecoder().decode(b); } });
  assert.deepEqual(Object.keys(JSON.parse(geschrieben)), ['format', 'sorte', 'tankstellen']);
});
test('Widget: beim Tippen bleibt der Link derselbe, sonst bricht Safari den Sprung zu Scriptable ab', async () => {
  const { finde } = baue(), a = finde('a', 'An Widget übergeben');
  await a.feuere('click');
  assert.equal(finde('a', 'An Widget übergeben'), a);
});
test('Widget: im Feld steht der Name so, wie er ins Widget geht, auch wenn er lang ist', () => {
  const { preise, w, paket, felder } = baue({ stationen: [] });
  preise.waehle({ ...ST(3), name: 'Mustermann Energiehandel Musterstadt', marke: '' }); w.zeige();
  assert.equal(felder()[0].value, paket().tankstellen[0].name);
});
test('Widget: schon beim Tippen des Namens ist der Link aktuell, auch ohne das Feld zu verlassen', async () => {
  const { paket, felder } = baue(), f = felder()[0];
  f.value = 'Aral Nord'; await f.feuere('input');
  assert.equal(paket().tankstellen[0].name, 'Aral Nord');
  assert.equal(f.value, 'Aral Nord');
  f.value = ''; await f.feuere('input');
  assert.equal(f.value, '', 'das leere Feld füllt sich nicht unter den Fingern');
});
test('Widget: ein eigener Name steht beim nächsten Öffnen wieder im Feld', async () => {
  const { w, felder } = baue(), f = felder()[0];
  f.value = 'Aral Nord'; await f.feuere('change');
  w.zeige();
  assert.equal(felder()[0].value, 'Aral Nord');
});
