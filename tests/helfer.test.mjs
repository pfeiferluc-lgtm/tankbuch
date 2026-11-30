import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stand, tank } from './beispiel.mjs';
import { schreibeTankdaten } from '../docs/js/kern/modell.js';
import { einDurchgang } from '../werkzeuge/helfer/tankbuch-helfer.mjs';
import { plist, sucheOrdner } from '../werkzeuge/helfer/einrichten.mjs';

const ABO = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, geraet: 'iPhone' };
const zeit = (tag, uhr) => new Date(`${tag}T${uhr}:00`);

function aufbau(t, { eintraege = [], geraete = ['aaaa1111'], roh = null } = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'tankbuch-helfer-'));
  t.after(() => fs.rmSync(wurzel, { recursive: true, force: true }));
  const ordner = path.join(wurzel, 'Apps', 'Tankbuch'), ablage = path.join(wurzel, 'Ablage'), m = path.join(ordner, 'Mitteilungen');
  fs.mkdirSync(ordner, { recursive: true });
  if (roh !== null) fs.writeFileSync(path.join(ordner, 'tankdaten.json'), roh);
  else if (eintraege) fs.writeFileSync(path.join(ordner, 'tankdaten.json'), schreibeTankdaten(eintraege));
  fs.writeFileSync(path.join(ordner, 'Tankbuch.xlsx'), 'Excel');
  if (geraete.length) { fs.mkdirSync(m); for (const g of geraete) fs.writeFileSync(path.join(m, `geraet-${g}.json`), JSON.stringify({ ...ABO, endpoint: ABO.endpoint + g })); }
  const gesendet = [], w = { wurzel, ordner, ablage, m, gesendet, antwort: 201 };
  w.lauf = (tag, uhr) => einDurchgang({ ordner, ablage, jetzt: zeit(tag, uhr), stichtag: '2026-12-01', sende: async (abo, text) => { if (w.antwort instanceof Error) throw w.antwort; const a = typeof w.antwort === 'function' ? w.antwort(abo) : w.antwort; if (a < 300) gesendet.push([abo.endpoint.slice(-8), JSON.parse(text)]); return a; } });
  w.texte = () => gesendet.map(([, x]) => x.text);
  w.gibt = n => fs.existsSync(path.join(m, n));
  w.json = n => JSON.parse(fs.readFileSync(path.join(m, n), 'utf8'));
  w.lege = (n, x) => fs.writeFileSync(path.join(m, n), JSON.stringify(x));
  return w;
}

test('sendet zur Zeit genau einmal, dann erst wieder zum nächsten Termin', async t => {
  const w = aufbau(t);
  await w.lauf('2027-02-01', '07:45');
  assert.deepEqual(w.gesendet, []);
  for (const u of ['08:00', '08:15', '17:45']) await w.lauf('2027-02-01', u);
  assert.deepEqual(w.gesendet, [['aaaa1111', { text: 'Kilometerstand für Februar eintragen', ziel: 'monatsstand' }]]);
  await w.lauf('2027-02-01', '18:00');
  await w.lauf('2027-02-02', '08:00');
  assert.equal(w.gesendet.length, 3);
});
test('nach dem Eintragen kommt keine weitere Mitteilung', async t => {
  const w = aufbau(t);
  await w.lauf('2027-02-01', '08:00');
  fs.writeFileSync(path.join(w.ordner, 'tankdaten.json'), schreibeTankdaten([stand('2027-02-01', 18000)]));
  await w.lauf('2027-02-01', '18:00');
  await w.lauf('2027-02-02', '08:00');
  assert.equal(w.gesendet.length, 1);
});
test('kein Netz: nicht als gesendet vermerkt, nächster Durchgang versucht es wieder', async t => {
  const w = aufbau(t);
  w.antwort = new TypeError('fetch failed');
  const { protokoll } = await w.lauf('2027-02-01', '08:00');
  assert.match(protokoll.join(), /nicht zugestellt/);
  w.antwort = 201;
  await w.lauf('2027-02-01', '08:15');
  await w.lauf('2027-02-01', '08:30');
  assert.equal(w.gesendet.length, 1);
});
test('404 und 410: Zustelladresse wird entfernt; 500: bleibt und wird wieder versucht', async t => {
  for (const a of [404, 410]) {
    const w = aufbau(t);
    w.antwort = a;
    await w.lauf('2027-02-01', '08:00');
    assert.equal(w.gibt('geraet-aaaa1111.json'), false);
  }
  const w = aufbau(t);
  w.antwort = 500;
  await w.lauf('2027-02-01', '08:00');
  assert.equal(w.gibt('geraet-aaaa1111.json'), true);
  w.antwort = 201;
  await w.lauf('2027-02-01', '08:15');
  assert.equal(w.gesendet.length, 1);
});
test('mehrere Geräte: Fehler bei einem hält die anderen nicht auf und führt nicht zu doppelten', async t => {
  const w = aufbau(t, { geraete: ['aaaa1111', 'bbbb2222', 'cccc3333'] });
  fs.writeFileSync(path.join(w.m, 'geraet-aaaa1111.json'), 'kaputt');
  w.antwort = abo => (abo.endpoint.endsWith('bbbb2222') ? 500 : 201);
  await w.lauf('2027-02-01', '08:00');
  w.antwort = 201;
  await w.lauf('2027-02-01', '08:15');
  assert.deepEqual(w.gesendet.map(([g]) => g), ['cccc3333', 'bbbb2222']);
  assert.equal(w.gibt('geraet-aaaa1111.json'), true);
});
test('tankdaten.json fehlt: es wird erinnert; unlesbar: es wird nicht gesendet und protokolliert', async t => {
  const fehlt = aufbau(t, { eintraege: null });
  await fehlt.lauf('2027-02-01', '08:00');
  assert.equal(fehlt.gesendet.length, 1);
  for (const roh of ['{"format":"tankb', '', '{"format":"anderes","eintraege":[]}']) {
    const w = aufbau(t, { roh });
    const { protokoll } = await w.lauf('2027-02-01', '08:00');
    assert.deepEqual(w.gesendet, []);
    assert.match(protokoll.join(), /tankdaten\.json/);
  }
});
test('Testwunsch: sofort gesendet und entfernt; Nutzlast enthält weder km noch Kosten noch Tankstelle', async t => {
  const w = aufbau(t, { eintraege: [tank('2027-01-20', '18:00', 18321, { liter: 31.41, preis: 1.759, gesamt: 55.25, tankstelle: 'Raiffeisen', ort: 'Musterdorf' })], geraete: ['aaaa1111', 'bbbb2222'] });
  w.lege('test-bbbb2222.json', {});
  await w.lauf('2027-01-25', '03:00');
  assert.deepEqual(w.gesendet.map(([g]) => g), ['bbbb2222']);
  assert.equal(w.gibt('test-bbbb2222.json'), false);
  await w.lauf('2027-02-01', '08:00');
  const alles = JSON.stringify(w.gesendet);
  for (const x of ['18321', '18.321', '31.41', '31,41', '1.759', '1,759', '55.25', '55,25', 'Raiffeisen', 'Musterdorf']) assert.ok(!alles.includes(x), x);
});
test('Testwunsch: auch bei unlesbarer tankdaten.json, bleibt ohne Netz liegen, ohne Gerät verschwindet er', async t => {
  const w = aufbau(t, { roh: 'kaputt' });
  w.lege('test-aaaa1111.json', {});
  w.lege('test-zzzz9999.json', {});
  w.antwort = new TypeError('fetch failed');
  await w.lauf('2027-01-25', '12:00');
  assert.equal(w.gibt('test-aaaa1111.json'), true);
  assert.equal(w.gibt('test-zzzz9999.json'), false);
  w.antwort = 201;
  await w.lauf('2027-01-25', '12:15');
  assert.equal(w.gibt('test-aaaa1111.json'), false);
  assert.equal(w.gesendet.length, 1);
});
test('Schlüssel: geheimer Teil nur in der Ablage mit Rechten 600, öffentlicher Teil im Ordner, bleibt gleich', async t => {
  const w = aufbau(t);
  await w.lauf('2027-01-25', '12:00');
  const datei = path.join(w.ablage, 'push-schluessel.json'), erst = w.json('schluessel.json');
  assert.equal(fs.statSync(datei).mode & 0o777, 0o600);
  assert.equal(erst.format, 'tankbuch-push-1');
  assert.equal(Buffer.from(erst.publicKey, 'base64url').length, 65);
  const geheim = JSON.parse(fs.readFileSync(datei, 'utf8')).d;
  for (const n of fs.readdirSync(w.m)) assert.ok(!fs.readFileSync(path.join(w.m, n), 'utf8').includes(geheim));
  fs.rmSync(path.join(w.m, 'schluessel.json'));
  await w.lauf('2027-01-25', '12:15');
  assert.deepEqual(w.json('schluessel.json'), erst);
});
test('unlesbarer Schlüssel in der Ablage: nichts überschreiben, nichts senden, protokollieren', async t => {
  const w = aufbau(t);
  fs.mkdirSync(w.ablage);
  fs.writeFileSync(path.join(w.ablage, 'push-schluessel.json'), '{"d":');
  const { protokoll } = await w.lauf('2027-02-01', '08:00');
  assert.deepEqual(w.gesendet, []);
  assert.match(protokoll.join(), /push-schluessel\.json/);
  assert.equal(fs.readFileSync(path.join(w.ablage, 'push-schluessel.json'), 'utf8'), '{"d":');
});
test('„zuletzt gesehen“ wird höchstens alle 6 Stunden geschrieben', async t => {
  const w = aufbau(t);
  await w.lauf('2027-01-25', '06:00');
  assert.equal(w.json('helfer.json').gesehen, zeit('2027-01-25', '06:00').toISOString());
  await w.lauf('2027-01-25', '11:59');
  assert.equal(w.json('helfer.json').gesehen, zeit('2027-01-25', '06:00').toISOString());
  await w.lauf('2027-01-25', '12:00');
  assert.equal(w.json('helfer.json').gesehen, zeit('2027-01-25', '12:00').toISOString());
});
test('außerhalb von Mitteilungen/ wird im Dropbox-Ordner nichts geschrieben', async t => {
  const w = aufbau(t, { geraete: [] });
  const bild = () => fs.readdirSync(w.ordner, { recursive: true }).filter(n => !n.startsWith('Mitteilungen')).sort().map(n => [n, fs.statSync(path.join(w.ordner, n)).mtimeMs, fs.readFileSync(path.join(w.ordner, n), 'utf8')]);
  const vorher = bild();
  await w.lauf('2027-02-01', '08:00');
  await w.lauf('2027-02-01', '18:00');
  assert.deepEqual(bild(), vorher);
  assert.deepEqual(fs.readdirSync(w.m).sort(), ['helfer.json', 'schluessel.json']);
});
test('Dropbox-Ordner fehlt: nichts anlegen, protokollieren', async t => {
  const w = aufbau(t);
  fs.rmSync(w.ordner, { recursive: true });
  const { protokoll } = await w.lauf('2027-02-01', '08:00');
  assert.match(protokoll.join(), /Ordner/);
  assert.equal(fs.existsSync(w.ordner), false);
  assert.deepEqual(w.gesendet, []);
});
test('Vermerk nicht schreibbar: lieber nicht senden als alle 15 Minuten', async t => {
  const w = aufbau(t);
  await w.lauf('2027-01-25', '12:00');
  fs.rmSync(path.join(w.ablage, 'gesendet.json'), { force: true });
  fs.mkdirSync(path.join(w.ablage, 'gesendet.json'));
  const { protokoll } = await w.lauf('2027-02-01', '08:00');
  assert.deepEqual(w.gesendet, []);
  assert.match(protokoll.join(), /gesendet\.json/);
});
test('in Konflikt stehende Kopien und fremde Dateien werden nicht beachtet', async t => {
  const w = aufbau(t);
  w.lege('geraet-aaaa1111 (in Konflikt stehende Kopie).json', { ...ABO, endpoint: ABO.endpoint + 'konflikt' });
  w.lege('notiz.json', ABO);
  await w.lauf('2027-02-01', '08:00');
  assert.equal(w.gesendet.length, 1);
});

test('Einrichten: Auftrag für launchd mit Sonderzeichen im Pfad', () => {
  const x = plist({ node: '/opt/homebrew/bin/node', programm: '/a/Mein & Ordner/<x>/tankbuch-helfer.mjs', protokoll: '/l/Tankbuch-Helfer.log' });
  assert.match(x, /<key>Label<\/key>\s*<string>de\.tankbuch\.helfer<\/string>/);
  assert.match(x, /<key>StartInterval<\/key>\s*<integer>900<\/integer>/);
  assert.match(x, /<key>RunAtLoad<\/key>\s*<true\/>/);
  // Sonst darf ein Hintergrunddienst neue Dateien aus der Dropbox (nur als Platzhalter da) nicht laden: Lesen scheitert mit EDEADLK.
  assert.match(x, /<key>MaterializeDatalessFiles<\/key>\s*<true\/>/);
  assert.ok(x.includes('/a/Mein &amp; Ordner/&lt;x&gt;/tankbuch-helfer.mjs'));
});
test('eine unlesbare Geräteanmeldung wird mit dem Grund gemeldet, nicht gelöscht', async t => {
  const w = aufbau(t, { geraete: [] });
  fs.mkdirSync(path.join(w.m, 'geraet-aaaa1111.json'), { recursive: true });
  const { protokoll } = await w.lauf('2027-02-01', '08:00');
  assert.match(protokoll.join(' '), /geraet-aaaa1111\.json ist nicht lesbar \(EISDIR\)/);
  assert.ok(w.gibt('geraet-aaaa1111.json'));
});
test('Einrichten: findet den Ordner mit tankdaten.json, bei keinem oder mehreren nichts', t => {
  const heim = fs.mkdtempSync(path.join(os.tmpdir(), 'tankbuch-heim-'));
  t.after(() => fs.rmSync(heim, { recursive: true, force: true }));
  const apps = path.join(heim, 'Library/CloudStorage/Dropbox/Apps');
  for (const n of ['Tankbuch', 'Anderes']) fs.mkdirSync(path.join(apps, n), { recursive: true });
  assert.equal(sucheOrdner(heim), null);
  fs.writeFileSync(path.join(apps, 'Tankbuch', 'tankdaten.json'), '{}');
  assert.equal(sucheOrdner(heim), path.join(apps, 'Tankbuch'));
  fs.writeFileSync(path.join(apps, 'Anderes', 'tankdaten.json'), '{}');
  assert.equal(sucheOrdner(heim), null);
});
