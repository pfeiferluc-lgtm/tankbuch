import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq, match, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { abgleichen } from '../docs/js/abgleich.js';
import { befuelle } from '../docs/js/excel/befuellen.js';
import { oeffne } from '../docs/js/excel/mappe.js';
import { schreibeTankdaten } from '../docs/js/kern/modell.js';
import { erzeugeSpeicher } from '../docs/js/speicher.js';
import { FAHRDATEN, T1, T2, T3, geloescht, tank } from './beispiel.mjs';
import { dropboxAttrappe, gedaechtnisAblage } from './hilfe/attrappen.mjs';

const VORLAGE = new Uint8Array(readFileSync(new URL('../docs/vorlage/Tankbuch.xlsx', import.meta.url)));
const TD = '/tankdaten.json', XL = '/Tankbuch.xlsx', FD = '/fahrdaten.json';
const ids = l => l.map(e => e.id).sort();
const fern = d => ids(d.json(TD).eintraege);
const spaeter = (e, mehr = {}) => ({ ...e, geaendert: '2026-12-31T00:00:00.000Z', ...mehr });

function aufbau({ dateien = {}, echt = false, speicher = erzeugeSpeicher(gedaechtnisAblage()) } = {}) {
  const dropbox = dropboxAttrappe(dateien), gefuellt = [];
  const teile = {
    speicher, dropbox, ladeVorlage: async () => VORLAGE,
    befuelle: echt ? befuelle : async (bytes, zustand) => { gefuellt.push(zustand); return new TextEncoder().encode('xlsx' + gefuellt.length); },
  };
  return { speicher, dropbox, gefuellt, gleich: () => abgleichen(teile), teile };
}

test('ohne Netz gespeichert, später verbunden: kommt genau einmal an', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  dropbox.netz = false;
  await speicher.sichere(T1);
  deepEq(await gleich(), { daten: 'wartet', excel: 'ausstehend', offen: 1, text: 'wartet auf Netz' });
  dropbox.netz = true;
  deepEq(await gleich(), { daten: 'gesichert', excel: 'aktuell', offen: 0, text: 'gesichert' });
  await gleich();
  deepEq(dropbox.json(TD).eintraege, [T1]);
  eq(dropbox.hochgeladen.filter(p => p === TD).length, 1);
});

test('zweimal sichere() mit derselben id ergibt einen Eintrag', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  await Promise.all([speicher.sichere(T1), speicher.sichere(T1)]);
  eq((await speicher.alleEintraege()).length, 1);
  await gleich();
  deepEq(fern(dropbox), ['t1']);
});

test('Einträge eines anderen Geräts kommen auf dieses Gerät', async () => {
  const { speicher, dropbox, gleich } = aufbau({ dateien: { [TD]: schreibeTankdaten([T1, T2]) } });
  eq((await gleich()).daten, 'gesichert');
  deepEq(ids(await speicher.alleEintraege()), ['t1', 't2']);
  eq(dropbox.hochgeladen.includes(TD), false);
});

test('Konflikt beim Hochladen: neu laden, zusammenführen, beide Einträge da', async () => {
  const { speicher, dropbox, gleich } = aufbau({ dateien: { [TD]: schreibeTankdaten([T1]) } });
  await speicher.sichere(T2);
  let einmal = true;
  dropbox.vorSchreiben = p => { if (p === TD && einmal) { einmal = false; dropbox.lege(TD, schreibeTankdaten([T1, T3])); } };
  eq((await gleich()).daten, 'gesichert');
  deepEq(fern(dropbox), ['t1', 't2', 't3']);
  deepEq(ids(await speicher.alleEintraege()), ['t1', 't2', 't3']);
});

test('tankdaten.json entsteht während des ersten Hochladens: nichts wird überschrieben', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  await speicher.sichere(T2);
  let einmal = true;
  dropbox.vorSchreiben = p => { if (p === TD && einmal) { einmal = false; dropbox.lege(TD, schreibeTankdaten([T1])); } };
  await gleich();
  deepEq(fern(dropbox), ['t1', 't2']);
});

test('fünf Konflikte hintereinander: wartet, nichts verloren', async () => {
  const { speicher, dropbox, gleich } = aufbau({ dateien: { [TD]: schreibeTankdaten([T1]) } });
  await speicher.sichere(T2);
  let n = 0;
  dropbox.vorSchreiben = p => { if (p === TD) { n++; dropbox.lege(TD, schreibeTankdaten([T1])); } };
  const s = await gleich();
  deepEq([s.daten, s.offen, n], ['wartet', 1, 5]);
  deepEq(ids(await speicher.alleEintraege()), ['t1', 't2']);
  dropbox.vorSchreiben = null;
  await gleich();
  deepEq(fern(dropbox), ['t1', 't2']);
});

for (const [name, inhalt] of [['kein JSON', '{'], ['fremdes Format', '{"format":"tankbuch-2","eintraege":[]}'], ['leer', ''], ['kaputter Eintrag', '{"format":"tankbuch-1","eintraege":[{"id":1}]}']]) {
  test(`tankdaten.json unlesbar (${name}): wird nicht überschrieben, Status fehler, Eintrag bleibt offen`, async () => {
    const { speicher, dropbox, gleich } = aufbau({ dateien: { [TD]: inhalt } });
    await speicher.sichere(T1);
    const s = await gleich();
    deepEq([s.daten, s.excel, s.offen], ['fehler', 'ausstehend', 1]);
    match(s.text, /tankdaten\.json/);
    eq(dropbox.text(TD), inhalt);
    deepEq(dropbox.hochgeladen, []);
  });
}

test('Änderung während des Hochladens bleibt offen und kommt im nächsten Durchgang an', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  await speicher.sichere(T1);
  let einmal = true;
  dropbox.vorSchreiben = async p => { if (p === TD && einmal) { einmal = false; await speicher.sichere(spaeter(T1, { liter: 41 })); await speicher.sichere(T2); } };
  eq((await gleich()).offen, 2);
  eq(dropbox.json(TD).eintraege[0].liter, 40);
  eq((await gleich()).offen, 0);
  deepEq(dropbox.json(TD).eintraege.map(e => [e.id, e.liter]), [['t1', 41], ['t2', 20]]);
});

test('Löschen gewinnt gegen ältere Änderung und bleibt gelöscht', async () => {
  const { speicher, dropbox, gleich } = aufbau({ dateien: { [TD]: schreibeTankdaten([T1]) } });
  await speicher.sichere(spaeter(geloescht(T1)));
  await gleich();
  eq(dropbox.json(TD).eintraege[0].geloescht, true);
  dropbox.lege(TD, schreibeTankdaten([T1]));            // ein altes Gerät schreibt den alten Stand zurück
  await gleich();
  eq(dropbox.json(TD).eintraege[0].geloescht, true);
  eq((await speicher.alleEintraege())[0].geloescht, true);
});

test('jüngere Änderung aus der Dropbox ersetzt die offene ältere auf dem Gerät', async () => {
  const { speicher, dropbox, gleich } = aufbau({ dateien: { [TD]: schreibeTankdaten([spaeter(T1, { liter: 44 })]) } });
  await speicher.sichere(T1);
  eq((await gleich()).offen, 0);
  eq((await speicher.alleEintraege())[0].liter, 44);
  eq(dropbox.json(TD).eintraege[0].liter, 44);
});

test('tankdaten.json in der Dropbox gelöscht: wird aus dem Gerät wiederhergestellt', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  await speicher.sichere(T1);
  await gleich();
  await dropbox.loesche(TD);
  await gleich();
  deepEq(fern(dropbox), ['t1']);
});

test('Excel fehlt: Vorlage wird angelegt', async () => {
  const { speicher, dropbox, gleich } = aufbau({ echt: true });
  await speicher.sichere(T1);
  deepEq(await gleich(), { daten: 'gesichert', excel: 'aktuell', offen: 0, text: 'gesichert' });
  const m = await oeffne(dropbox.lager.get(XL).bytes);
  ok(m.laenge('tb_datum') >= 1000);
});

test('Excel kaputt, voll oder umgebaut: Daten gesichert, excel ausstehend, Datei unberührt', async () => {
  const kaputt = new Uint8Array([1, 2, 3]);
  const a = aufbau({ echt: true, dateien: { [XL]: kaputt } });
  await a.speicher.sichere(T1);
  const s = await a.gleich();
  deepEq([s.daten, s.excel, s.offen], ['gesichert', 'ausstehend', 0]);
  match(s.text, /^Excel noch nicht aktualisiert/);
  deepEq(a.dropbox.lager.get(XL).bytes, kaputt);
  deepEq(fern(a.dropbox), ['t1']);

  const b = aufbau({ echt: true, dateien: { [XL]: VORLAGE } });
  for (let i = 0; i < 1001; i++) await b.speicher.sichere(tank('2026-12-03', '18:00', 20000 + i));
  const t = await b.gleich();
  deepEq([t.daten, t.excel, t.offen], ['gesichert', 'ausstehend', 0]);
  match(t.text, /kein Platz/);
  deepEq(b.dropbox.lager.get(XL).bytes, VORLAGE);
});

test('Excel gesperrt oder Netz fällt dazwischen aus: Daten gesichert, später nachgeholt', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  await speicher.sichere(T1);
  dropbox.gesperrt.add(XL);
  const s = await gleich();
  deepEq([s.daten, s.excel, s.text], ['gesichert', 'ausstehend', 'Excel noch nicht aktualisiert. Datei gesperrt']);
  dropbox.gesperrt.clear();
  dropbox.vorSchreiben = p => { if (p === XL) dropbox.netz = false; };
  const t = await gleich();
  deepEq([t.daten, t.excel, t.offen], ['gesichert', 'ausstehend', 0]);
  match(t.text, /^Excel noch nicht aktualisiert/);
  dropbox.netz = true; dropbox.vorSchreiben = null;
  eq((await gleich()).excel, 'aktuell');
});

test('Excel während des Füllens geändert: neu laden und noch einmal füllen', async () => {
  const { speicher, dropbox, gleich, gefuellt } = aufbau({ dateien: { [XL]: 'alt' } });
  await speicher.sichere(T1);
  let einmal = true;
  dropbox.vorSchreiben = p => { if (p === XL && einmal) { einmal = false; dropbox.lege(XL, 'vom Mac'); } };
  eq((await gleich()).excel, 'aktuell');
  eq(gefuellt.length, 2);
});

test('Excel unverändert: kein zweites Hochladen; am Mac gespeichert: wird neu gefüllt', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  await speicher.sichere(T1);
  const n = () => dropbox.hochgeladen.filter(p => p === XL).length;
  await gleich();
  await gleich();
  eq(n(), 1);
  dropbox.lege(XL, 'in Excel gespeichert');
  await gleich();
  eq(n(), 2);
  await dropbox.loesche(XL);
  await gleich();
  eq(n(), 3);
});

test('fahrdaten.json wird gelesen und nie geschrieben', async () => {
  const text = JSON.stringify(FAHRDATEN);
  const { speicher, dropbox, gleich, gefuellt } = aufbau({ dateien: { [FD]: text } });
  await speicher.sichere(T1);
  await gleich();
  eq(dropbox.text(FD), text);
  eq(dropbox.hochgeladen.includes(FD), false);
  eq(gefuellt[0].fahrdaten.staende.length, 5);
  deepEq(await speicher.hole('fahrdaten'), FAHRDATEN);
  dropbox.lege(FD, JSON.stringify({ ...FAHRDATEN, staende: FAHRDATEN.staende.slice(1) }));
  await gleich();
  eq(gefuellt[1].fahrdaten.staende.length, 4);
});

test('fahrdaten.json unlesbar: Tankdaten gesichert, Excel bleibt wie es ist, letzter Stand auf dem Gerät bleibt', async () => {
  const { speicher, dropbox, gleich } = aufbau({ dateien: { [FD]: JSON.stringify(FAHRDATEN) } });
  await speicher.sichere(T1);
  await gleich();
  dropbox.lege(FD, '{');
  await speicher.sichere(T2);
  const s = await gleich();
  deepEq([s.daten, s.excel, s.offen], ['gesichert', 'ausstehend', 0]);
  match(s.text, /fahrdaten\.json/);
  eq(dropbox.text(XL), 'xlsx1');
  deepEq(await speicher.hole('fahrdaten'), FAHRDATEN);
});

test('abgelaufene Anmeldung: neu-verbinden, Einträge bleiben', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  await speicher.sichere(T1);
  dropbox.angemeldet = false;
  deepEq(await gleich(), { daten: 'neu-verbinden', excel: 'ausstehend', offen: 1, text: 'mit Dropbox verbinden' });
  eq((await speicher.alleEintraege()).length, 1);
  dropbox.verbunden = () => true;                        // Ablauf fällt erst bei der Anfrage auf
  eq((await gleich()).daten, 'neu-verbinden');
});

test('nie zwei Durchgänge gleichzeitig, ein Aufruf dazwischen gibt genau einen weiteren', async () => {
  const { speicher, dropbox, gleich } = aufbau();
  let laeuft = 0, hoechstens = 0, durchgaenge = 0;
  const lade = dropbox.lade;
  dropbox.lade = async p => {
    if (p === TD) durchgaenge++;
    hoechstens = Math.max(hoechstens, ++laeuft);
    await new Promise(r => setTimeout(r, 2));
    laeuft--;
    return lade(p);
  };
  await speicher.sichere(T1);
  const erster = gleich();
  await speicher.sichere(T2);
  const alle = await Promise.all([erster, gleich(), gleich(), gleich()]);
  deepEq([hoechstens, durchgaenge], [1, 2]);
  ok(alle.every(s => s.offen === 0));
  deepEq(fern(dropbox), ['t1', 't2']);
});

test('ein unerwarteter Fehler blockiert den nächsten Abgleich nicht', async () => {
  const { speicher, dropbox, gleich, teile } = aufbau();
  await speicher.sichere(T1);
  const gut = teile.befuelle;
  teile.befuelle = () => { throw new TypeError('unerwartet'); };
  const s = await gleich();
  deepEq([s.daten, s.excel], ['gesichert', 'ausstehend']);
  teile.befuelle = gut;
  eq((await gleich()).excel, 'aktuell');
  const lade = dropbox.lade;
  dropbox.lade = () => { throw new TypeError('unerwartet'); };
  eq((await gleich()).daten, 'fehler');
  dropbox.lade = lade;
  eq((await gleich()).daten, 'gesichert');
});
