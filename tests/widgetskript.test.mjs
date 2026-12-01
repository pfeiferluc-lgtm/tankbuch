import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packe } from '../docs/js/kern/widget.js';
import { starteSkript, texte } from './hilfe/scriptable.mjs';

const datei = new URL('../docs/widget/tankbuch.js', import.meta.url), quelle = () => readFileSync(datei, 'utf8');
const ID = n => `0000000${n}-0000-4000-8000-000000000000`, KEY = '12345678-1234-4234-8234-123456789012', MIN = 60000;
const ST = n => ({ id: ID(n), name: `Station ${n}`, marke: ['ARAL', 'Shell', 'JET'][n - 1], ort: 'Musterstadt', lat: 50 + n / 100, lon: 7.8 });
const PAKET = packe({ sorte: 'diesel', tankstellen: [ST(1), ST(2), ST(3)] });
const JETZT = new Date(2026, 10, 30, 14, 32, 5).getTime();
const PREISE = { ok: true, prices: { [ID(1)]: { status: 'open', e5: 1.759, e10: 1.699, diesel: 1.609 }, [ID(2)]: { status: 'open', e5: 1.739, e10: 1.679, diesel: 1.599 }, [ID(3)]: { status: 'closed' } } };
const UM = (n, km, mehr) => ({ id: ID(n), name: `Nr ${n}`, brand: '', street: 'Weg', houseNumber: '1', place: 'Musterdorf', lat: 50.1 + km / 111.195, lng: 8, isOpen: true, diesel: 1.6, e5: 1.8, e10: 1.7, dist: km, ...mehr });
const UMKREIS = { ok: true, stations: [UM(4, 0), UM(5, 1, { diesel: 1.549 }), UM(6, 2), UM(7, 3)] };
const VERZEICHNIS = { format: 'tankstellen-1', namen: ['A'], orte: ['B'], liste: [[501000, 80000, 0, 0], [520000, 80000, 0, 0]] };
const DA = { lat: 50.1034567, lon: 8.0012345 };
const netz = (mehr = {}) => async url => {
  const j = url.includes('prices.php') ? mehr.preise ?? PREISE : url.includes('list.php') ? mehr.umkreis ?? UMKREIS : url.endsWith('daten/tankstellen.json') ? VERZEICHNIS : {};
  if (mehr.aus?.test(url)) throw new Error('offline');
  return { status: mehr.status ?? 200, text: typeof j === 'string' ? j : JSON.stringify(j) };
};
const bereit = (mehr = {}) => ({ bund: new Map([['tankbuch-tankerkoenig', KEY]]), dateien: new Map([['/lib/tankbuch-widget', null], ['/lib/tankbuch-widget/paket.json', JSON.stringify(JSON.parse(PAKET))]]), jetzt: JETZT, netz: netz(), ...mehr });
const starte = o => starteSkript(quelle(), o);
const zeile = w => texte(w).join(' ');

test('das Skript ist auf dem Stand seiner Quellen (sonst: node werkzeuge/widget-bauen.mjs)', async () => {
  const { baue } = await import('../werkzeuge/widget-bauen.mjs');
  assert.equal(quelle(), baue());
});
test('das Skript braucht keine Module, kein fetch und enthält keinen Schlüssel', () => {
  const t = quelle();
  assert.doesNotMatch(t, /^\s*(import|export)\b/m);
  assert.doesNotMatch(t, /\bfetch\(|\bsetTimeout\(|\beval\(|importModule|[0-9a-f]{8}-[0-9a-f]{4}-/);
  assert.ok(t.startsWith('// Variables used by Scriptable.'));
  assert.ok(t.length < 40000, `${t.length} Zeichen`);
});

test('Favoriten: eine Anfrage, günstigste oben, Stand und Route', async () => {
  const s = await starte(bereit({ parameter: 'Favoriten' }));
  assert.deepEqual(s.anfragen, [`https://creativecommons.tankerkoenig.de/json/prices.php?ids=${ID(1)},${ID(2)},${ID(3)}&apikey=${KEY}`]);
  assert.equal(zeile(s.widget), 'Diesel Favoriten Shell Musterstadt ● 1,59 9 Aral Musterstadt 1,60 9 JET Musterstadt zu Stand 14:32');
  assert.equal(s.widget.url, 'https://maps.apple.com/?daddr=50.02,7.8&dirflg=d');
  assert.equal(s.widget.refreshAfterDate.getTime(), JETZT + 10 * MIN);
  assert.equal(s.fertig, 1);
  assert.equal(s.ortsfragen, 0, 'Favoriten brauchen keinen Standort');
});
test('Favoriten: frische Preise werden wiederverwendet, alte neu geladen', async () => {
  const a = await starte(bereit());
  const b = await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 4 * MIN }));
  assert.equal(b.anfragen.length, 0);
  assert.match(zeile(b.widget), /1,59 9 .* Stand 14:32$/);
  const c = await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 11 * MIN }));
  assert.equal(c.anfragen.length, 1);
  assert.match(zeile(c.widget), /Stand 14:43$/);
});
test('Favoriten: ohne Netz bleiben die letzten Preise mit ihrer Uhrzeit, nach zwölf Stunden nicht mehr', async () => {
  const a = await starte(bereit());
  const b = await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 60 * MIN, netz: netz({ aus: /./ }) }));
  assert.match(zeile(b.widget), /1,59 9 .* Preise von 14:32$/);
  const c = await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 13 * 60 * MIN, netz: netz({ aus: /./ }) }));
  assert.doesNotMatch(zeile(c.widget), /1,59/);
  assert.match(zeile(c.widget), /Keine Verbindung/);
});
test('Favoriten: bei gesperrtem iPhone (Schlüsselbund zu) bleiben die letzten Preise stehen', async () => {
  const a = await starte(bereit());
  const b = await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 20 * MIN, gesperrt: true }));
  assert.equal(b.anfragen.length, 0);
  assert.match(zeile(b.widget), /1,59 9 .* Stand 14:32$/);
});
test('Favoriten: ein Schlüsselbund, der den Eintrag kennt, aber nicht hergibt, zählt wie gesperrt', async () => {
  const a = await starte(bereit()), bund = new Map(a.bund);
  bund.get = () => { throw new Error('errSecInteractionNotAllowed'); };
  const b = await starte(bereit({ dateien: a.dateien, bund, jetzt: JETZT + 20 * MIN }));
  assert.equal(b.anfragen.length, 0);
  assert.match(zeile(b.widget), /1,59 9 .* Stand 14:32$/);
});
test('Favoriten: eine unbekannte Tankstelle löst nicht bei jedem Laden eine neue Anfrage aus', async () => {
  const preise = { ok: true, prices: { [ID(1)]: PREISE.prices[ID(1)], [ID(2)]: PREISE.prices[ID(2)] } };
  const a = await starte(bereit({ netz: netz({ preise }) }));
  assert.match(zeile(a.widget), /JET Musterstadt –/);
  assert.equal((await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 2 * MIN }))).anfragen.length, 0);
});
test('Favoriten: ohne Schlüssel oder Übergabe steht da, was zu tun ist', async () => {
  const a = await starte(bereit({ bund: new Map() }));
  assert.match(zeile(a.widget), /Öffne das Skript in Scriptable und gib deinen Schlüssel ein/);
  assert.equal(a.anfragen.length, 0);
  const b = await starte(bereit({ dateien: new Map() }));
  assert.match(zeile(b.widget), /An Widget übergeben/);
  const c = await starte(bereit({ dateien: new Map([['/lib/tankbuch-widget/paket.json', packe({ sorte: 'diesel', tankstellen: [] })]]) }));
  assert.match(zeile(c.widget), /Wähle im Tankbuch/);
  for (const s of [a, b, c]) assert.ok(s.widget.refreshAfterDate.getTime() > JETZT);
});
test('Favoriten: ein falscher Schlüssel oder eine Störung wird benannt, der Schlüssel steht in keinem Text', async () => {
  const a = await starte(bereit({ netz: netz({ preise: { ok: false, message: 'apikey nicht angegeben, falsch, oder im falschen Format' } }) }));
  assert.match(zeile(a.widget), /Der Preisdienst meldet: apikey/);
  const b = await starte(bereit({ netz: netz({ status: 503 }) }));
  assert.match(zeile(b.widget), /nicht erreichbar \(503\)/);
  const c = await starte(bereit({ netz: netz({ preise: '<html>' }) }));
  assert.match(zeile(c.widget), /Unerwartete Antwort/);
  for (const s of [a, b, c]) assert.ok(!zeile(s.widget).includes(KEY) && ![...s.dateien.values()].some(x => x?.includes(KEY)));
});
test('nach einer fehlgeschlagenen Anfrage folgt die nächste erst nach einer Minute', async () => {
  const a = await starte(bereit({ netz: netz({ aus: /./ }) }));
  const b = await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 20000 }));
  assert.equal(b.anfragen.length, 0);
  assert.equal(b.widget.refreshAfterDate.getTime(), JETZT + 65000);
});

test('Nähe: drei nächste mit Kilometern, der Standort steht in keiner Adresse und in keiner Datei', async () => {
  const s = await starte(bereit({ parameter: 'Nähe', ort: DA }));
  assert.equal(zeile(s.widget), 'Diesel In der Nähe Nr 4 0,4 km 1,60 0 Nr 5 0,6 km ● 1,54 9 Nr 6 1,6 km 1,60 0 Stand 14:32');
  assert.deepEqual(s.anfragen, ['https://pfeiferluc-lgtm.github.io/tankbuch/daten/tankstellen.json', `https://creativecommons.tankerkoenig.de/json/list.php?lat=50.100&lng=8.000&rad=15&sort=dist&type=all&apikey=${KEY}`]);
  const alles = [...s.anfragen, ...[...s.dateien.values()].filter(Boolean), ...s.bund.values()].join('\n');
  assert.doesNotMatch(alles, /50\.103|8\.001|1034567|0012345/);
  assert.equal(s.widget.url, 'https://maps.apple.com/?daddr=50.1,8&dirflg=d');
});
test('Nähe: das Verzeichnis wird nur einmal geladen', async () => {
  const a = await starte(bereit({ parameter: 'Nähe', ort: DA }));
  const b = await starte(bereit({ parameter: 'Nähe', ort: DA, dateien: a.dateien, jetzt: JETZT + 11 * MIN }));
  assert.equal(b.anfragen.length, 1);
  assert.match(b.anfragen[0], /list\.php/);
});
test('Nähe: ohne Standort bleiben die letzten Tankstellen ohne Kilometer stehen, ohne Anfrage', async () => {
  const a = await starte(bereit({ parameter: 'Nähe', ort: DA }));
  const b = await starte(bereit({ parameter: 'Nähe', ort: null, dateien: a.dateien, jetzt: JETZT + 20 * MIN }));
  assert.equal(b.anfragen.length, 0);
  assert.equal(zeile(b.widget), 'Diesel In der Nähe Nr 4 Musterdorf 1,60 0 Nr 5 Musterdorf ● 1,54 9 Nr 6 Musterdorf 1,60 0 Stand 14:32');
  const c = await starte(bereit({ parameter: 'Nähe', ort: null }));
  assert.match(zeile(c.widget), /Standort/);
});
test('Nähe: ein Standort, der nie kommt oder zu ungenau ist, hält das Widget nicht auf', async () => {
  const a = await starte(bereit({ parameter: 'Nähe', ort: 'haengt' }));
  assert.match(zeile(a.widget), /Standort/);
  const b = await starte(bereit({ parameter: 'Nähe', ort: { ...DA, genau: 5000 } }));
  assert.match(zeile(b.widget), /Standort/);
});
test('Nähe: weit weg von der letzten Suche gelten die alten Tankstellen nicht mehr', async () => {
  const a = await starte(bereit({ parameter: 'Nähe', ort: DA }));
  const b = await starte(bereit({ parameter: 'Nähe', ort: { lat: 52, lon: 8 }, dateien: a.dateien, jetzt: JETZT + 2 * MIN, netz: netz({ umkreis: { ok: true, stations: [UM(8, 0, { lat: 52, name: 'Weit' })] } }) }));
  assert.match(b.anfragen[0], /lat=52\.000/);
  assert.match(zeile(b.widget), /Weit 0,0 km/);
});
test('Nähe: nichts geöffnet, nichts im Verzeichnis', async () => {
  const a = await starte(bereit({ parameter: 'Nähe', ort: DA, netz: netz({ umkreis: { ok: true, stations: [UM(4, 0, { isOpen: false })] } }) }));
  assert.match(zeile(a.widget), /keine geöffnete Tankstelle/);
  const b = await starte(bereit({ parameter: 'Nähe', ort: { lat: 47, lon: 2 } }));
  assert.match(zeile(b.widget), /keine Tankstelle bekannt/);
  assert.ok(!b.anfragen.some(u => u.includes('list.php')));
});

test('zwei Widgets teilen sich die Minute, das wartende kommt als Nächstes dran', async () => {
  const a = await starte(bereit());
  const b = await starte(bereit({ parameter: 'Nähe', ort: DA, dateien: a.dateien, jetzt: JETZT + 2000 }));
  assert.ok(!b.anfragen.some(u => u.includes('tankerkoenig')));
  assert.equal(b.widget.refreshAfterDate.getTime(), JETZT + 65000);
  const c = await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 10 * MIN }));
  assert.equal(c.anfragen.length, 0, 'Favoriten lassen dem wartenden Widget den Vortritt');
  const d = await starte(bereit({ parameter: 'Nähe', ort: DA, dateien: a.dateien, jetzt: JETZT + 10 * MIN + 1000 }));
  assert.equal(d.anfragen.filter(u => u.includes('list.php')).length, 1);
  const e = await starte(bereit({ dateien: a.dateien, jetzt: JETZT + 12 * MIN }));
  assert.equal(e.anfragen.length, 1);
});
test('beschädigte oder schreibgeschützte Dateien legen das Widget nicht lahm', async () => {
  const kaputt = new Map(bereit().dateien);
  for (const n of ['favoriten', 'naehe', 'anfrage', 'wartet', 'punkte']) kaputt.set(`/lib/tankbuch-widget/${n}.json`, '{"zeit":"x","preise":3,"stationen":5}');
  assert.match(zeile((await starte(bereit({ dateien: new Map(kaputt) }))).widget), /1,59 9/);
  assert.match(zeile((await starte(bereit({ dateien: new Map(kaputt).set('/lib/tankbuch-widget/favoriten.json', '{') }))).widget), /1,59 9/);
  assert.match(zeile((await starte(bereit({ dateien: new Map(kaputt), parameter: 'Nähe', ort: DA }))).widget), /Nr 4/);
  assert.match(zeile((await starte(bereit({ nurLesen: true }))).widget), /1,59 9/);
});

test('Test: zeigt, was im Auto erreichbar ist, ohne Ort, Schlüssel oder Preisdienst', async () => {
  const bund = new Map([['tankbuch-probe', 'ja']]), dateien = new Map([['/lib/tankbuch-widget/probe.json', '{"ok":true}']]);
  const a = await starte({ parameter: 'Test', bund, dateien, ort: DA, netz: netz(), jetzt: JETZT });
  assert.equal(zeile(a.widget), 'Tankbuch-Test Netz ✓ Ort ✓ Schlüsselbund ✓ Datei ✓ Zuletzt 14:32:05');
  assert.deepEqual(a.anfragen, ['https://pfeiferluc-lgtm.github.io/tankbuch/manifest.webmanifest']);
  const b = await starte({ parameter: 'Test', bund, dateien, ort: null, netz: netz({ aus: /./ }), gesperrt: true, jetzt: JETZT });
  assert.equal(zeile(b.widget), 'Tankbuch-Test Netz ✗ Ort ✗ Schlüsselbund ✗ Datei ✓ Zuletzt 14:32:05');
  assert.equal(b.widget.refreshAfterDate.getTime(), JETZT + 5 * MIN);
});

const imProgramm = (mehr = {}) => starte({ imWidget: false, jetzt: JETZT, netz: netz(), bund: new Map(), dateien: new Map(), ...mehr });
test('Übergabe: erst nach der Bestätigung gespeichert, danach wird der Schlüssel verdeckt abgefragt', async () => {
  const s = await imProgramm({ daten: PAKET, antworten: ['Übernehmen', { text: ` ${KEY.toUpperCase()} ` }] });
  assert.match(s.meldungen[0].text, /Diesel[\s\S]*Aral[\s\S]*Shell[\s\S]*JET/);
  assert.equal(s.meldungen[1].felder, 1);
  assert.equal(s.bund.get('tankbuch-tankerkoenig'), KEY);
  assert.equal(JSON.parse(s.dateien.get('/lib/tankbuch-widget/paket.json')).tankstellen.length, 3);
  assert.ok(s.dateien.get('/lib/tankbuch-widget/punkte.json').startsWith('[501000,80000'));
  assert.ok(![...s.dateien.values()].some(x => x?.includes(KEY)));
  const nein = await imProgramm({ daten: PAKET, antworten: [null] });
  assert.ok(!nein.dateien.has('/lib/tankbuch-widget/paket.json'));
});
test('Übergabe: was im Programm übernommen wurde, zeigt danach das Widget, auch nach einer zweiten Übergabe', async () => {
  const a = await imProgramm({ daten: PAKET, antworten: ['Übernehmen', { text: KEY }] });
  assert.match(a.meldungen.at(-1).text, /Diesel, 3 Tankstellen/, 'das Menü bestätigt die Übergabe');
  const b = await starte(bereit({ bund: a.bund, dateien: a.dateien }));
  assert.match(zeile(b.widget), /^Diesel Favoriten Shell .* 1,59 9 .* Stand 14:32$/);
  const c = await imProgramm({ bund: a.bund, dateien: a.dateien, daten: packe({ sorte: 'e10', tankstellen: [ST(1)] }), antworten: ['Übernehmen'] });
  assert.match(c.meldungen.at(-1).text, /E10, 1 Tankstelle\n/);
  assert.match(zeile((await starte(bereit({ bund: a.bund, dateien: a.dateien, jetzt: JETZT + 11 * MIN }))).widget), /Favoriten Aral .* 1,69 9 /);
});
test('Übergabe: die Datei der ersten Fassung (ohne Formatangabe) gilt weiter, eine fremde nicht', async () => {
  const { format, ...ohne } = JSON.parse(PAKET), mit = inhalt => new Map([['/lib/tankbuch-widget', null], ['/lib/tankbuch-widget/paket.json', JSON.stringify(inhalt)]]);
  assert.match(zeile((await starte(bereit({ dateien: mit(ohne) }))).widget), /1,59 9/);
  for (const fremd of [{ ...ohne, format: 'anders' }, { sorte: 'diesel' }, 'x', 3, [], null]) assert.match(zeile((await starte(bereit({ dateien: mit(fremd) }))).widget), /An Widget übergeben/, JSON.stringify(fremd));
});
test('Übergabe: ein unbrauchbares Paket ändert nichts', async () => {
  const dateien = new Map([['/lib/tankbuch-widget/paket.json', PAKET]]);
  const s = await imProgramm({ daten: '{"format":"anders"}', dateien });
  assert.match(s.meldungen[0].text, /An Widget übergeben/);
  assert.equal(dateien.get('/lib/tankbuch-widget/paket.json'), PAKET);
});
test('Übergabe: ohne Netz gilt sie trotzdem', async () => {
  const s = await imProgramm({ daten: PAKET, antworten: ['Übernehmen'], netz: netz({ aus: /./ }) });
  assert.ok(s.dateien.has('/lib/tankbuch-widget/paket.json'));
});
test('Schlüssel: ein ungültiger wird abgelehnt, Löschen entfernt auch die gemerkten Preise', async () => {
  const a = await imProgramm({ antworten: ['Schlüssel eingeben', { text: 'abc' }] });
  assert.ok(!a.bund.has('tankbuch-tankerkoenig'));
  assert.match(a.meldungen[2].text, /kein gültiger Schlüssel/);
  const vorher = await starte(bereit());
  const b = await imProgramm({ bund: vorher.bund, dateien: vorher.dateien, antworten: ['Schlüssel löschen', 'Löschen'] });
  assert.ok(!b.bund.has('tankbuch-tankerkoenig'));
  assert.ok(!b.dateien.has('/lib/tankbuch-widget/favoriten.json') && b.dateien.has('/lib/tankbuch-widget/paket.json'));
});
test('Menü: Vorschau beider Arten, Autotest, Herkunft der Preise', async () => {
  const b = bereit();
  const s = await imProgramm({ bund: b.bund, dateien: b.dateien, ort: DA, antworten: ['Vorschau Favoriten', 'Vorschau In der Nähe', 'Autotest'] });
  assert.equal(s.vorschau.length, 3);
  assert.match(zeile(s.vorschau[0]), /Favoriten/);
  assert.match(zeile(s.vorschau[2]), /Netz ✓ Ort ✓ Schlüsselbund ✓ Datei ✓/);
  assert.match(s.meldungen[0].text, /Tankerkönig/);
  assert.equal(s.widget, null);
  assert.equal(s.fertig, 1);
});
