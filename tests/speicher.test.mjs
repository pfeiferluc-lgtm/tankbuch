import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idbAblage } from '../docs/js/speicher.js';

// WebKit verliert die Verbindung nach langer Zeit im Hintergrund, ohne „close“ zu melden.
test('eine verlorene Verbindung wird neu geöffnet', async () => {
  let geoeffnet = 0;
  const idb = { open() { const r = {}, nr = ++geoeffnet; queueMicrotask(() => { r.result = { close() {}, transaction() { if (nr === 1) throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); const t = { objectStore: () => ({ getAll: () => ({ result: ['da'] }) }) }; queueMicrotask(() => t.oncomplete()); return t; } }; r.onsuccess(); }); return r; } };
  assert.deepEqual(await idbAblage(idb).alle('eintraege'), ['da']);
  assert.equal(geoeffnet, 2);
});
