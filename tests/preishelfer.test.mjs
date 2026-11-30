import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { einDurchgang } from '../werkzeuge/helfer/tankbuch-helfer.mjs';

const T = [{ id: 'a', name: 'Shell Musterstadt', marke: 'Shell', ort: 'Musterstadt', lat: 50, lon: 8, alarm: 1.70 }];
function aufbau(t, { schluessel = 'k', preise = { format: 'tankbuch-preise-1', sorte: 'e10', tankstellen: T } } = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'tankbuch-preis-'));
  t.after(() => fs.rmSync(wurzel, { recursive: true, force: true }));
  const ordner = path.join(wurzel, 'Ordner'), ablage = path.join(wurzel, 'Ablage'), m = path.join(ordner, 'Mitteilungen');
  fs.mkdirSync(m, { recursive: true });
  fs.writeFileSync(path.join(m, 'geraet-aaaa1111.json'), JSON.stringify({ endpoint: 'https://x/y', keys: { p256dh: 'p', auth: 'a' } }));
  if (preise) fs.writeFileSync(path.join(m, 'preise.json'), typeof preise === 'string' ? preise : JSON.stringify(preise));
  const w = { m, ablage, gesendet: [], rufe: [], e10: 1.75, push: 201 };
  w.lauf = (tag, uhr) => einDurchgang({ ordner, ablage, jetzt: new Date(`${tag}T${uhr}:00`), stichtag: '2026-12-01', sende: async (abo, x) => { if (w.push < 300) w.gesendet.push(JSON.parse(x)); return w.push; },
    preisSchluessel: schluessel, holePreise: async url => { w.rufe.push(url); if (w.e10 instanceof Error) throw w.e10; return { ok: true, prices: { a: { status: 'open', e5: 1.8, e10: w.e10, diesel: 1.6 } } }; } });
  w.verlauf = () => JSON.parse(fs.readFileSync(path.join(m, 'preisverlauf.json'), 'utf8')).werte;
  w.alarme = () => w.gesendet.filter(x => x.ziel === 'preise');
  return w;
}
test('Preisalarm kommt einmal am Tag und nennt weder Tankstelle noch Preis', async t => {
  const w = aufbau(t);
  await w.lauf('2027-01-10', '10:00');
  assert.deepEqual(w.alarme(), []);
  w.e10 = 1.699;
  for (const u of ['10:15', '10:30']) await w.lauf('2027-01-10', u);
  assert.deepEqual(w.alarme(), [{ text: 'Preisalarm: Dein Wunschpreis ist erreicht', ziel: 'preise' }]);
  await w.lauf('2027-01-11', '10:00');
  assert.equal(w.alarme().length, 2);
});
test('nicht zugestellter Alarm wird wiederholt', async t => {
  const w = aufbau(t);
  w.e10 = 1.6; w.push = 500;
  await w.lauf('2027-01-10', '10:00');
  w.push = 201;
  await w.lauf('2027-01-10', '10:15');
  assert.equal(w.alarme().length, 1);
});
test('Verlauf wächst stündlich', async t => {
  const w = aufbau(t);
  for (const u of ['10:00', '10:15', '11:00']) await w.lauf('2027-01-10', u);
  assert.deepEqual(w.verlauf().map(x => x.slice(1)), [['a', 1.8, 1.75, 1.6], ['a', 1.8, 1.75, 1.6]]);
});
test('ohne Schlüssel, ohne Auswahl oder mit kaputter Datei keine Abfrage', async t => {
  for (const o of [{ schluessel: null }, { preise: null }, { preise: '{kaputt' }, { preise: { format: 'tankbuch-preise-1', sorte: 'e10', tankstellen: [] } }, { preise: { format: 'tankbuch-preise-1', sorte: 'toString', tankstellen: T } }]) {
    const w = aufbau(t, o);
    await w.lauf('2027-01-10', '10:00');
    assert.equal(w.rufe.length, 0);
    assert.equal(fs.existsSync(path.join(w.m, 'preisverlauf.json')), false);
  }
});
test('ein Fehler bei den Preisen hält die Erinnerung nicht auf, der Schlüssel steht nicht im Protokoll', async t => {
  const w = aufbau(t, { schluessel: 'geheim-123' });
  w.e10 = new Error('https://x/?apikey=geheim-123');
  const { protokoll } = await w.lauf('2027-02-01', '08:00');
  assert.ok(w.gesendet.some(x => x.ziel === 'monatsstand'));
  assert.doesNotMatch(protokoll.join(), /geheim-123/);
  assert.match(protokoll.join(), /Preise/);
});
test('ein gerade nicht lesbarer Preisverlauf wird nicht überschrieben, der Alarm kommt trotzdem', async t => {
  const w = aufbau(t), datei = path.join(w.m, 'preisverlauf.json');
  await w.lauf('2027-01-10', '10:00');
  const vorher = fs.readFileSync(datei, 'utf8');
  fs.chmodSync(datei, 0o200); w.e10 = 1.6;
  const { protokoll } = await w.lauf('2027-01-10', '11:00');
  fs.chmodSync(datei, 0o600);
  assert.equal(fs.readFileSync(datei, 'utf8'), vorher);
  assert.match(protokoll.join(' '), /preisverlauf\.json ist nicht lesbar \(EACCES\)/);
  assert.equal(w.alarme().length, 1);
});
