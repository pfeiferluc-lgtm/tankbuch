import test from 'node:test';
import assert from 'node:assert/strict';
import { erzeugePreise } from '../docs/js/preise.js';
import { erzeugePreislauf } from '../docs/js/preislauf.js';

const A = { id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Aral A', marke: 'ARAL', ort: 'Beispielstadt', strasse: '', lat: 50, lon: 8 };
const SCHLUESSEL = '00000000-0000-4000-8000-00000000000a';
function aufbau({ verbunden = true, verlauf = [['x']], verlaufFehler = null, gemerkt = {}, antwort = null } = {}) {
  let zeit = Date.UTC(2027, 9, 5, 15, 30);
  const merk = new Map(), kasten = new Map(Object.entries(gemerkt)), anfragen = [], zaehler = { verlauf: 0, logos: 0, teile: 0 };
  const preise = erzeugePreise({ merke: { hole: k => merk.get(k) ?? null, setze: (k, v) => (v === null ? merk.delete(k) : merk.set(k, v)) }, jetzt: () => zeit,
    fetch: async url => { anfragen.push(url); if (antwort instanceof Error) throw antwort; return { ok: true, json: async () => ({ ok: true, prices: { [A.id]: { status: 'open', e5: 1.7, e10: 1.64, diesel: 1.559 } } }) }; } });
  preise.setzeSchluessel(SCHLUESSEL);
  preise.waehle(A);
  preise.teile = async () => { zaehler.teile++; };
  preise.verlauf = async () => { zaehler.verlauf++; if (verlaufFehler) throw verlaufFehler; return verlauf; };
  const dropbox = { verbunden: () => verbunden, lade: async () => { zaehler.logos++; return null; } };
  const speicher = { hole: async k => kasten.get(k) ?? null, setze: async (k, v) => { kasten.set(k, v); } };
  const lauf = erzeugePreislauf({ preise, dropbox, speicher, jetzt: () => zeit });
  return { lauf, preise, kasten, anfragen, zaehler, weiter: ms => { zeit += ms; } };
}
const MIN = 60000;

test('Verlauf ist unbekannt, solange nie einer geladen wurde', async () => {
  const { lauf } = aufbau({ verbunden: false });
  assert.equal(lauf.verlauf(), null);
  await lauf.ladeDropbox();
  assert.equal(lauf.verlauf(), null);
  assert.equal(lauf.lage().rat.art, 'fehlt');
});
test('ohne Dropbox bleibt der gemerkte Verlauf', async () => {
  const { lauf, zaehler } = aufbau({ verbunden: false, gemerkt: { preisverlauf: [[1, 'a']] } });
  await lauf.ladeDropbox();
  assert.deepEqual(lauf.verlauf(), [[1, 'a']]);
  assert.equal(zaehler.verlauf, 0);
});
test('ein Ladefehler überschreibt den gemerkten Verlauf nicht', async () => {
  const { lauf, kasten } = aufbau({ verlaufFehler: new Error('Netz'), gemerkt: { preisverlauf: [[1, 'a']] } });
  await lauf.ladeDropbox();
  assert.deepEqual(lauf.verlauf(), [[1, 'a']]);
  assert.deepEqual(kasten.get('preisverlauf'), [[1, 'a']]);
});
test('eine beschädigte Verlaufsdatei (leere Liste) ersetzt keinen gemerkten Verlauf', async () => {
  const { lauf } = aufbau({ verlauf: [], gemerkt: { preisverlauf: [[1, 'a']] } });
  await lauf.ladeDropbox();
  assert.deepEqual(lauf.verlauf(), [[1, 'a']]);
  const neu = aufbau({ verlauf: [] });
  await neu.lauf.ladeDropbox();
  assert.deepEqual(neu.lauf.verlauf(), []);
});
test('geladener Verlauf liegt danach auf dem Gerät', async () => {
  const { lauf, kasten } = aufbau({ verlauf: [[2, 'b']] });
  await lauf.ladeDropbox();
  assert.deepEqual(kasten.get('preisverlauf'), [[2, 'b']]);
});
test('Dropbox wird höchstens alle fünf Minuten gefragt, nach neu() sofort', async () => {
  const { lauf, zaehler, weiter } = aufbau();
  await lauf.ladeDropbox(); await lauf.ladeDropbox();
  assert.equal(zaehler.verlauf, 1);
  weiter(5 * MIN); await lauf.ladeDropbox();
  assert.equal(zaehler.verlauf, 2);
  lauf.neu(); await lauf.ladeDropbox();
  assert.equal(zaehler.verlauf, 3);
});
test('voller Gerätespeicher stört nicht', async () => {
  const { lauf, kasten } = aufbau({ verlauf: [[2, 'b']] });
  kasten.set = () => { throw new Error('voll'); };
  await lauf.ladeDropbox();
  assert.deepEqual(lauf.verlauf(), [[2, 'b']]);
});

test('fällig nach fünf Minuten oder wenn eine gewählte Tankstelle noch keinen Preis hat', async () => {
  const { lauf, preise, weiter } = aufbau();
  assert.equal(lauf.faellig(), true);
  await lauf.aktualisiere();
  assert.equal(lauf.faellig(), false);
  weiter(5 * MIN - 1); assert.equal(lauf.faellig(), false);
  weiter(1); assert.equal(lauf.faellig(), true);
  await lauf.aktualisiere();
  preise.waehle({ ...A, id: 'neu' });
  assert.equal(lauf.faellig(), true);
});
test('zweimal in einer Minute ist eine Anfrage, auch gleichzeitig', async () => {
  const { lauf, anfragen, weiter } = aufbau();
  await Promise.all([lauf.aktualisiere(), lauf.aktualisiere()]);
  weiter(30000);
  assert.equal(await lauf.aktualisiere(), false);
  assert.equal(anfragen.length, 1);
  weiter(31000);
  assert.equal(await lauf.aktualisiere(), true);
  assert.equal(anfragen.length, 2);
});
test('eine Umgebungssuche geht vor: Bringt sie die Preise mit, folgt keine zweite Anfrage', async () => {
  const { lauf, preise, anfragen } = aufbau();
  let fertig, n = 0;
  lauf.beobachte(() => { n++; });
  const suche = lauf.erst(new Promise(r => { fertig = r; })), warten = lauf.aktualisiere();
  await null;
  assert.equal(anfragen.length, 0);
  preise.umkreis({ lat: 50, lon: 8 }, 15).catch(() => {});
  fertig(); await suche;
  assert.equal(await warten, false);
  assert.equal(anfragen.length, 1);
  assert.ok(n >= 1, 'Start und Preise erfahren davon');
});
test('kommt bei der Umgebungssuche nichts heraus, folgt die Abfrage der Auswahl', async () => {
  const { lauf, anfragen } = aufbau();
  let fertig;
  lauf.erst(new Promise(r => { fertig = r; }));
  const warten = lauf.aktualisiere();
  fertig();
  assert.equal(await warten, true);
  assert.equal(anfragen.length, 1);
});
test('scheitert die Umgebungssuche unerwartet, kommen die Preise trotzdem', async t => {
  t.mock.method(console, 'error', () => {});
  const { lauf, anfragen } = aufbau();
  const suche = lauf.erst(Promise.reject(new Error('kaputt'))), warten = lauf.aktualisiere();
  await suche;
  assert.equal(await warten, true);
  assert.equal(anfragen.length, 1);
});
test('ohne Schlüssel geht nichts hinaus und nichts ist fällig', async () => {
  const { lauf, preise, anfragen } = aufbau();
  preise.setzeSchluessel('');
  assert.equal(lauf.faellig(), false);
  await lauf.aktualisiere();
  assert.equal(anfragen.length, 0);
  assert.equal(lauf.lage().art, 'schluessel');
});
test('Fehler bleibt stehen, bis neue Preise da sind', async () => {
  const x = aufbau({ antwort: new Error('weg') });
  await x.lauf.aktualisiere();
  assert.match(x.lauf.fehler(), /Keine Verbindung/);
  const gut = aufbau();
  await gut.lauf.aktualisiere();
  assert.equal(gut.lauf.fehler(), '');
});
test('lage() rechnet mit der eingestellten oder der verlangten Sorte', async () => {
  const { lauf, preise } = aufbau();
  await lauf.aktualisiere();
  assert.equal(lauf.lage().beste.preis, 1.64);
  assert.equal(lauf.lage('diesel').beste.preis, 1.559);
  preise.stelle({ sorte: 'diesel' });
  assert.equal(lauf.lage().beste.preis, 1.559);
});
test('wer zusieht, erfährt jede Änderung, und kann wieder gehen', async () => {
  const { lauf, weiter } = aufbau();
  let n = 0;
  const weg = lauf.beobachte(() => { n++; });
  await lauf.aktualisiere();
  assert.ok(n >= 1);
  weg(); const vorher = n; weiter(2 * MIN);
  await lauf.aktualisiere();
  assert.equal(n, vorher);
});
