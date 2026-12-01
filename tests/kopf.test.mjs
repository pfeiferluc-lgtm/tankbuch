import test from 'node:test';
import assert from 'node:assert/strict';
import { statusKopf } from '../docs/js/kopf.js';

const st = (daten, excel = 'ausstehend') => ({ daten, excel, text: '' });
test('Kopf: Text steht nur da, wenn etwas zu tun ist', () => {
  assert.deepEqual(statusKopf(st('gesichert', 'aktuell'), 0), { art: 'gut', kurz: '' });
  assert.deepEqual(statusKopf(null, 0), { art: 'arbeitet', kurz: '' });
  assert.deepEqual(statusKopf(null, 2), { art: 'arbeitet', kurz: '' });
  assert.deepEqual(statusKopf(st('wartet'), 0), { art: 'achtung', kurz: '' });
  assert.deepEqual(statusKopf(st('wartet'), 2), { art: 'achtung', kurz: '2 offen' });
  assert.deepEqual(statusKopf(st('neu-verbinden'), 0), { art: 'achtung', kurz: 'verbinden' });
  assert.deepEqual(statusKopf(st('neu-verbinden'), 3), { art: 'achtung', kurz: '3 offen' });
  assert.deepEqual(statusKopf(st('gesichert', 'ausstehend'), 0), { art: 'achtung', kurz: 'Excel offen' });
  assert.deepEqual(statusKopf(st('fehler'), 1), { art: 'schlecht', kurz: 'Fehler' });
});
