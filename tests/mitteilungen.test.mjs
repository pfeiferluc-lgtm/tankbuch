import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropboxAttrappe } from './hilfe/attrappen.mjs';
import { erzeugeMitteilungen } from '../docs/js/mitteilungen.js';

const SCHLUESSEL = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
const ANDERER = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
const bytes = t => new Uint8Array(Buffer.from(t, 'base64url'));
const HELFER = { '/Mitteilungen/schluessel.json': JSON.stringify({ format: 'tankbuch-push-1', publicKey: SCHLUESSEL }), '/Mitteilungen/helfer.json': JSON.stringify({ gesehen: '2027-02-01T07:00:00.000Z' }) };

function aufbau({ dateien = HELFER, erlaubnis = 'default', antwort = 'granted', faehig = true } = {}) {
  const lager = new Map(), merke = { hole: k => lager.get(k) ?? null, setze: (k, v) => { if (v === null) lager.delete(k); else lager.set(k, v); } };
  const w = { dropbox: dropboxAttrappe(dateien), lager, merke, abo: null, spur: [], nr: 0 };
  const neuesAbo = schluessel => ({ options: { applicationServerKey: schluessel.buffer }, toJSON: () => ({ endpoint: 'https://web.push.apple.com/' + w.nr, expirationTime: null, keys: { p256dh: 'p' + w.nr, auth: 'a' } }), unsubscribe: async () => { w.spur.push('unsubscribe'); w.abo = null; return true; } });
  w.lege = (schluessel = SCHLUESSEL) => { w.nr++; w.abo = neuesAbo(bytes(schluessel)); };
  const pushManager = { getSubscription: async () => w.abo, subscribe: async o => { w.spur.push('subscribe'); assert.equal(o.userVisibleOnly, true); w.lege(Buffer.from(o.applicationServerKey).toString('base64url')); return w.abo; } };
  const Notification = { permission: erlaubnis, requestPermission: async () => { w.spur.push('frage'); Notification.permission = antwort; return antwort; } };
  w.umgebung = { navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', serviceWorker: { ready: Promise.resolve({ pushManager }) } }, Notification, PushManager: faehig ? class {} : undefined };
  w.m = erzeugeMitteilungen({ dropbox: w.dropbox, merke, umgebung: w.umgebung, jetzt: () => new Date('2027-02-01T09:00:00Z') });
  w.geraet = () => [...w.dropbox.lager.keys()].filter(p => p.startsWith('/Mitteilungen/geraet-'));
  return w;
}

test('Zustand: nicht möglich, nicht verbunden, kein Helfer, aus, gesperrt', async () => {
  assert.equal((await aufbau({ faehig: false }).m.zustand()).art, 'nicht-moeglich');
  const getrennt = aufbau();
  getrennt.dropbox.angemeldet = false;
  assert.equal((await getrennt.m.zustand()).art, 'nicht-verbunden');
  assert.equal((await aufbau({ dateien: {} }).m.zustand()).art, 'kein-helfer');
  assert.equal((await aufbau({ dateien: { '/Mitteilungen/schluessel.json': 'kaputt' } }).m.zustand()).art, 'kein-helfer');
  assert.equal((await aufbau().m.zustand()).art, 'aus');
  assert.equal((await aufbau({ erlaubnis: 'denied' }).m.zustand()).art, 'gesperrt');
  const ohneNetz = aufbau();
  ohneNetz.dropbox.netz = false;
  assert.equal((await ohneNetz.m.zustand()).art, 'kein-netz');
});
test('Einschalten: fragt zuerst um Erlaubnis, legt die Zustelladresse nur im eigenen Ordner ab', async () => {
  const w = aufbau();
  assert.equal((await w.m.einschalten()).art, 'an');
  assert.deepEqual(w.spur, ['frage', 'subscribe']);
  assert.equal(w.geraet().length, 1);
  assert.match(w.geraet()[0], /^\/Mitteilungen\/geraet-[a-z0-9]{8,}\.json$/);
  const j = w.dropbox.json(w.geraet()[0]);
  assert.deepEqual(Object.keys(j).sort(), ['endpoint', 'erstellt', 'geraet', 'keys']);
  assert.equal(j.geraet, 'iPhone');
  const z = await w.m.zustand();
  assert.deepEqual([z.art, z.gesehen.toISOString()], ['an', '2027-02-01T07:00:00.000Z']);
});
test('Einschalten abgelehnt: nichts wird abgelegt', async () => {
  const w = aufbau({ antwort: 'denied' });
  assert.equal((await w.m.einschalten()).art, 'gesperrt');
  assert.deepEqual([w.spur, w.geraet()], [['frage'], []]);
});
test('Einschalten ohne Netz: die Anmeldung wird zurückgenommen, der Fehler gemeldet', async () => {
  const w = aufbau();
  w.dropbox.vorSchreiben = () => { w.dropbox.netz = false; };
  await assert.rejects(w.m.einschalten(), /Netz|Verbindung/i);
  assert.equal(w.abo, null);
  w.dropbox.vorSchreiben = null;
  w.dropbox.netz = true;
  assert.equal((await w.m.zustand()).art, 'aus');
  assert.equal((await w.m.einschalten()).art, 'an');
  assert.equal(w.geraet().length, 1);
});
test('Ausschalten: Zustelladresse und Testwunsch verschwinden', async () => {
  const w = aufbau();
  await w.m.einschalten();
  await w.m.teste();
  assert.equal((await w.m.ausschalten()).art, 'aus');
  assert.deepEqual([...w.dropbox.lager.keys()].sort(), ['/Mitteilungen/helfer.json', '/Mitteilungen/schluessel.json']);
  assert.equal(w.abo, null);
});
test('aus, wenn die Zustelladresse entfernt wurde, der Schlüssel des Helfers neu ist oder das iPhone die Anmeldung verworfen hat', async () => {
  for (const stoere of [w => w.dropbox.lager.delete(w.geraet()[0]), w => w.lege(ANDERER), w => { w.abo = null; }]) {
    const w = aufbau();
    await w.m.einschalten();
    stoere(w);
    assert.equal((await w.m.zustand()).art, 'aus');
    assert.equal((await w.m.einschalten()).art, 'an');
    assert.equal(w.geraet().length, 1);
  }
});
test('Testmitteilung: Wunsch liegt im Ordner, ein zweiter Tipp schadet nicht', async () => {
  const w = aufbau();
  await w.m.einschalten();
  await w.m.teste();
  await w.m.teste();
  const id = /geraet-(\w+)\.json/.exec(w.geraet()[0])[1];
  assert.ok(w.dropbox.lager.has(`/Mitteilungen/test-${id}.json`));
});
test('vergiss (beim Trennen der Dropbox): schaltet ab, auch ohne Netz, und meldet keinen Fehler', async () => {
  for (const netz of [true, false]) {
    const w = aufbau();
    await w.m.einschalten();
    assert.equal(w.m.eingeschaltet(), true);
    w.dropbox.netz = netz;
    await w.m.vergiss();
    assert.deepEqual([w.abo, w.m.eingeschaltet(), w.geraet().length], [null, false, netz ? 0 : 1]);
  }
});
