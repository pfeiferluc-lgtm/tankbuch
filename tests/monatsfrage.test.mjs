import { test } from 'node:test';
import assert from 'node:assert/strict';
import './hilfe/dom.mjs';
import { ansichtTanken } from '../docs/js/ansicht/tanken.js';

const Echt = Date, FEST = new Echt(2027, 0, 3, 10).getTime();
test('Monatsabfrage: ein zweiter Stand ersetzt den eben gespeicherten nicht', async t => {
  globalThis.Date = class extends Echt { constructor(...a) { if (a.length) super(...a); else super(FEST); } static now() { return FEST; } };
  t.after(() => { globalThis.Date = Echt; });
  const lager = new Map();
  const app = { merke: { hole: () => null, setze() {} }, zustand: { eintraege: [], fahrdaten: { staende: [], zeitraeume: [] }, stichtag: '2026-12-01' }, eingerichtet: () => false, dropbox: { verbunden: () => false }, tankstellen: async () => [], einstellungen() {},
    async sichere(e) { lager.set(e.id, e); app.zustand = { ...app.zustand, eintraege: [...lager.values()] }; a.aktualisiere(); } };
  const a = ansichtTanken(app);
  a.aktualisiere();
  const form = () => a.el.children[1].alle(e => e.tagName === 'form')[0], feld = n => form().alle(e => e.tagName === 'input' && e.name === n)[0];
  const trage = async (datum, km) => { feld('datum').value = datum; await feld('datum').feuere('input'); await feld('datum').feuere('change'); feld('km').value = km; await feld('km').feuere('input'); await form().feuere('submit'); };
  await trage('2026-12-01', '14690');
  assert.equal(feld('km').value, '');
  await trage('2027-01-03', '16550');
  assert.deepEqual([...lager.values()].map(e => [e.datum, e.km]), [['2026-12-01', 14690], ['2027-01-03', 16550]]);
  setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref();
});
