import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT_WIDGET, kurzname, leseArt, lesePaket, link, packe, plane, gedeckt, standText, suchpunktFlach, flach, zeilenFavoriten, zeilenNaehe } from '../docs/js/kern/widget.js';

const ID = n => `0000000${n}-0000-4000-8000-000000000000`;
const ST = (n, mehr = {}) => ({ id: ID(n), name: `Station ${n}`, marke: ['ARAL', 'Shell', 'JET'][n - 1] ?? '', ort: 'Musterstadt', lat: 50 + n / 100, lon: 7.8, ...mehr });
const MIN = 60000;

test('der Parameter entscheidet, was das Widget zeigt', () => {
  for (const t of ['Nähe', 'nähe', ' Naehe ', 'nahe', 'In der Nähe', 'Umgebung', 'Nähe']) assert.equal(leseArt(t), 'naehe', t);
  for (const t of ['Favoriten', '', null, undefined, 'irgendwas', 7]) assert.equal(leseArt(t), 'favoriten', String(t));
  for (const t of ['Test', 'test ']) assert.equal(leseArt(t), 'test', t);
});

test('die Übergabe enthält Spritart und Tankstellen, aber keinen Schlüssel, Alarm oder Rabatt', () => {
  const p = JSON.parse(packe({ sorte: 'diesel', liter: 40, schluessel: 'geheim', tankstellen: [ST(1, { alarm: 1.5, rabatt: 2, strasse: 'Weg 1', kurz: 'Um die Ecke' })] }));
  assert.deepEqual(p, { format: FORMAT_WIDGET, sorte: 'diesel', tankstellen: [{ id: ID(1), name: 'Um die Ecke', ort: 'Musterstadt', lat: 50.01, lon: 7.8 }] });
});
test('ohne eigenen Kurznamen steht die Marke oder der gekürzte Name in der Übergabe', () => {
  const p = JSON.parse(packe({ sorte: 'e10', tankstellen: [ST(2), ST(4, { name: 'SB und Getränkemarkt Beispiel', marke: 'Freie Tankstelle' }), ST(3, { kurz: '   ' })] }));
  assert.deepEqual(p.tankstellen.map(t => t.name), ['Shell', 'Beispiel', 'JET']);
});
test('der Link startet das Skript Tankbuch und lässt sich wieder lesen', () => {
  const l = link({ sorte: 'diesel', tankstellen: [ST(1, { kurz: 'Öl & Co + 1/2 #3' }), ST(2)] });
  assert.ok(l.startsWith('scriptable:///run/Tankbuch?daten='));
  const p = lesePaket(decodeURIComponent(l.split('daten=')[1]));
  assert.equal(p.sorte, 'diesel');
  assert.deepEqual(p.tankstellen.map(t => t.name), ['Öl & Co + 1/2 #3', 'Shell']);
  assert.doesNotMatch(l, /[ "#]|&/);
});
test('ein fremdes oder beschädigtes Paket wird abgelehnt', () => {
  const gut = JSON.parse(packe({ sorte: 'diesel', tankstellen: [ST(1)] }));
  assert.ok(lesePaket(JSON.stringify(gut)));
  const mit = x => JSON.stringify({ ...gut, ...x }), tank = x => mit({ tankstellen: [{ ...gut.tankstellen[0], ...x }] });
  for (const t of ['', 'x', 'null', '[]', undefined, mit({ format: 'anders' }), mit({ sorte: 'toString' }), mit({ sorte: 'lpg' }), mit({ tankstellen: 'x' }), mit({ tankstellen: [null] }), mit({ tankstellen: [1, 2, 3, 4].map(n => ({ ...gut.tankstellen[0], id: ID(n) })) }),
    tank({ id: 'x&y=1' }), tank({ id: 5 }), tank({ name: '' }), tank({ name: 3 }), tank({ lat: '50' }), tank({ lat: 91 }), tank({ lon: 181 }), tank({ lat: null })]) assert.equal(lesePaket(t), null, String(t));
});
test('zu lange Namen werden gekürzt, fremde Felder fallen weg', () => {
  const gut = JSON.parse(packe({ sorte: 'diesel', tankstellen: [ST(1)] }));
  const p = lesePaket(JSON.stringify({ ...gut, mehr: 1, tankstellen: [{ ...gut.tankstellen[0], name: 'x'.repeat(200), ort: 'y'.repeat(200), mehr: 2 }] }));
  assert.deepEqual(Object.keys(p), ['sorte', 'tankstellen']);
  assert.deepEqual(Object.keys(p.tankstellen[0]), ['id', 'name', 'ort', 'lat', 'lon']);
  assert.ok(p.tankstellen[0].name.length <= 40 && p.tankstellen[0].ort.length <= 40);
});
test('ohne gewählte Tankstelle ist die Übergabe leer, aber lesbar', () => {
  assert.deepEqual(lesePaket(packe({ sorte: 'e5', tankstellen: [] })), { sorte: 'e5', tankstellen: [] });
});

test('Kurzname: Marke, sonst der Name ohne Füllwörter', () => {
  assert.equal(kurzname({ marke: 'Shell', name: 'Shell Musterstadt Hauptstr. 1' }), 'Shell');
  assert.equal(kurzname({ marke: '', name: 'Eni Servicestation' }), 'Agip');
  assert.equal(kurzname({ marke: 'Freie Tankstelle', name: 'Freie Tankstelle Mustermann GmbH & Co. KG' }), 'Mustermann');
  assert.equal(kurzname({ marke: '', name: 'Tankstelle' }), 'Tankstelle');
  assert.equal(kurzname({ marke: '', name: 'SB-Tankstelle und Getränkemarkt Mustermann' }), 'Mustermann');
  assert.equal(kurzname({ marke: '', name: 'MUSTERMANN TANKSTELLE' }), 'Mustermann');
  assert.equal(kurzname({ marke: '', name: '' }), 'Tankstelle');
});

const PREISE = { [ID(1)]: { offen: true, diesel: 1.609, e5: null, e10: 1.699 }, [ID(2)]: { offen: true, diesel: 1.599, e5: 1.7, e10: null }, [ID(3)]: { offen: false, diesel: null, e5: null, e10: null } };
const PAKET = sorte => lesePaket(packe({ sorte, tankstellen: [ST(1), ST(2), ST(3)] }));
test('Favoriten: günstigste oben und markiert, geschlossene unten', () => {
  const z = zeilenFavoriten(PAKET('diesel'), PREISE);
  assert.deepEqual(z.map(x => [x.name, x.preis, x.zustand, x.guenstig]), [['Shell', 1.599, 'offen', true], ['Aral', 1.609, 'offen', false], ['JET', null, 'zu', false]]);
  assert.deepEqual(z.map(x => x.zusatz), ['Musterstadt', 'Musterstadt', 'Musterstadt']);
  assert.deepEqual(z[0].ziel, { lat: 50.02, lon: 7.8 });
});
test('Favoriten: ohne Preis dieser Sorte oder ohne Antwort steht kein Preis da', () => {
  assert.deepEqual(zeilenFavoriten(PAKET('e10'), PREISE).map(x => [x.name, x.zustand]), [['Aral', 'offen'], ['Shell', 'ohne'], ['JET', 'zu']]);
  assert.deepEqual(zeilenFavoriten(PAKET('diesel'), {}).map(x => [x.name, x.zustand, x.preis]), [['Aral', 'ohne', null], ['Shell', 'ohne', null], ['JET', 'ohne', null]]);
});
test('Favoriten: bei nur einer geöffneten oder lauter gleichen Preisen ist nichts markiert', () => {
  assert.ok(zeilenFavoriten(PAKET('e10'), PREISE).every(x => !x.guenstig));
  const gleich = { [ID(1)]: { offen: true, diesel: 1.6 }, [ID(2)]: { offen: true, diesel: 1.6 }, [ID(3)]: { offen: true, diesel: 1.6 } };
  const z = zeilenFavoriten(PAKET('diesel'), gleich);
  assert.ok(z.every(x => !x.guenstig));
  assert.deepEqual(z.map(x => x.name), ['Aral', 'Shell', 'JET']);
});
test('Favoriten: ein Preis einer geschlossenen Tankstelle wird nicht gezeigt', () => {
  const z = zeilenFavoriten(PAKET('diesel'), { ...PREISE, [ID(3)]: { offen: false, diesel: 1.1 } });
  assert.deepEqual([z[2].name, z[2].preis, z[2].zustand], ['JET', null, 'zu']);
});

const UM = (n, km, mehr = {}) => ({ ...ST(1, { id: ID(n), name: `Nr ${n}`, marke: '', lat: 50 + km / 111.195, lon: 8, offen: true, diesel: 1.6, e5: 1.8, e10: 1.7 }), ...mehr });
test('Nähe: die drei nächsten geöffneten mit Preis, höchstens 10 km weit', () => {
  const l = [UM(1, 4), UM(2, 1), UM(3, 0.5, { offen: false }), UM(4, 2, { diesel: null }), UM(5, 3, { diesel: 1.55 }), UM(6, 9.9), UM(7, 10.5)];
  const z = zeilenNaehe(l, { lat: 50, lon: 8 }, 'diesel');
  assert.deepEqual(z.map(x => [x.name, x.zusatz, x.preis, x.guenstig]), [['Nr 2', '1,0 km', 1.6, false], ['Nr 5', '3,0 km', 1.55, true], ['Nr 1', '4,0 km', 1.6, false]]);
  assert.deepEqual(zeilenNaehe([UM(7, 10.5)], { lat: 50, lon: 8 }, 'diesel'), []);
});
test('Nähe: ohne Standort in der Reihenfolge der letzten Suche und ohne Kilometer', () => {
  const z = zeilenNaehe([UM(1, 4), UM(2, 1), UM(3, 2), UM(4, 3)], null, 'diesel');
  assert.deepEqual(z.map(x => [x.name, x.zusatz]), [['Nr 1', 'Musterstadt'], ['Nr 2', 'Musterstadt'], ['Nr 3', 'Musterstadt']]);
});
test('Nähe: unter 10 m Entfernung bleibt die Anzeige lesbar', () => {
  assert.equal(zeilenNaehe([UM(1, 0)], { lat: 50, lon: 8 }, 'diesel')[0].zusatz, '0,0 km');
});

test('das Verzeichnis wird auf Punkte geschrumpft, der Suchpunkt ist die nächste Tankstelle', () => {
  const f = flach({ format: 'tankstellen-1', namen: ['A'], orte: ['B'], liste: [[500000, 80000, 0, 0], [501000, 80000, 0, 0], [510000, 80000, 0, 0]] });
  assert.deepEqual(f, [500000, 80000, 501000, 80000, 510000, 80000]);
  assert.deepEqual(suchpunktFlach(f, { lat: 50.09, lon: 8.01 }), { lat: 50.1, lon: 8 });
  assert.equal(suchpunktFlach(f, { lat: 52, lon: 8 }), null);
  assert.equal(suchpunktFlach([], { lat: 50, lon: 8 }), null);
  assert.deepEqual(flach({ format: 'anders' }), []);
  assert.deepEqual(flach(null), []);
});
test('der Suchpunkt ist derselbe wie in der App', async () => {
  const { suchpunkt } = await import('../docs/js/kern/umgebung.js'), { entpacke } = await import('../docs/js/tankstellen.js');
  const { readFileSync } = await import('node:fs');
  const j = JSON.parse(readFileSync(new URL('../docs/daten/tankstellen.json', import.meta.url), 'utf8')), liste = entpacke(j), f = flach(j);
  for (const pos of [{ lat: 50.11, lon: 8.68 }, { lat: 52.52, lon: 13.4 }, { lat: 48.14, lon: 11.58 }, { lat: 54.3, lon: 10.1 }]) {
    const a = suchpunkt(liste, pos), b = suchpunktFlach(f, pos);
    assert.deepEqual([b.lat, b.lon], [a.lat, a.lon]);
  }
});

const J = 1_800_000_000_000;
test('Takt: ohne Werte wird geladen, frische Werte bleiben fünf Minuten', () => {
  assert.deepEqual(plane({ art: 'favoriten', jetzt: J, stand: null, anfrage: null, wartet: null }), { laden: true, warten: false, wieder: J + 10 * MIN });
  assert.deepEqual(plane({ art: 'favoriten', jetzt: J, stand: J - 4 * MIN, anfrage: null, wartet: null }), { laden: false, warten: false, wieder: J + 6 * MIN });
  assert.equal(plane({ art: 'favoriten', jetzt: J, stand: J - 5 * MIN, anfrage: null, wartet: null }).laden, true);
});
test('Takt: höchstens eine Anfrage je Minute, danach kommt das Widget von selbst wieder', () => {
  assert.deepEqual(plane({ art: 'naehe', jetzt: J, stand: null, anfrage: J - 10000, wartet: null }), { laden: false, warten: true, wieder: J + 55000 });
  assert.equal(plane({ art: 'naehe', jetzt: J, stand: null, anfrage: J - MIN, wartet: null }).laden, true);
});
test('Takt: wer warten musste, kommt vor dem anderen Widget dran', () => {
  const wartet = { art: 'naehe', zeit: J - 2 * MIN };
  assert.deepEqual(plane({ art: 'favoriten', jetzt: J, stand: J - 10 * MIN, anfrage: J - 2 * MIN, wartet }), { laden: false, warten: false, wieder: J + 2 * MIN });
  assert.equal(plane({ art: 'naehe', jetzt: J, stand: J - 20 * MIN, anfrage: J - 2 * MIN, wartet }).laden, true);
  assert.equal(plane({ art: 'favoriten', jetzt: J, stand: J - 31 * MIN, anfrage: J - 2 * MIN, wartet }).laden, true, 'eigene Werte zu alt');
  assert.equal(plane({ art: 'favoriten', jetzt: J, stand: null, anfrage: J - 2 * MIN, wartet }).laden, true, 'noch keine Werte');
  assert.equal(plane({ art: 'favoriten', jetzt: J, stand: J - 10 * MIN, anfrage: J - 2 * MIN, wartet: { art: 'naehe', zeit: J - 21 * MIN } }).laden, true, 'das andere Widget gibt es nicht mehr');
});
test('Takt: eine Zeit aus der Zukunft sperrt nichts', () => {
  assert.equal(plane({ art: 'naehe', jetzt: J, stand: J + 5 * MIN, anfrage: J + 5 * MIN, wartet: { art: 'favoriten', zeit: J + 5 * MIN } }).laden, true);
});

const T = (t, m, h, min) => new Date(2026, m - 1, t, h, min).getTime();
test('Standzeile: frisch, nicht mehr aktuell, von gestern, zu alt', () => {
  assert.deepEqual(standText(T(30, 11, 14, 2), T(30, 11, 14, 30)), { text: 'Stand 14:02', alt: false, zuAlt: false });
  assert.deepEqual(standText(T(30, 11, 14, 2), T(30, 11, 14, 33)), { text: 'Preise von 14:02', alt: true, zuAlt: false });
  assert.deepEqual(standText(T(30, 11, 23, 5), T(1, 12, 7, 0)), { text: 'Preise von gestern 23:05', alt: true, zuAlt: false });
  assert.deepEqual(standText(T(30, 11, 14, 2), T(1, 12, 2, 3)), { text: 'Keine aktuellen Preise', alt: true, zuAlt: true });
  assert.deepEqual(standText(null, T(1, 12, 2, 3)), { text: 'Keine aktuellen Preise', alt: true, zuAlt: true });
});
test('Standzeile: eine Zeit aus der Zukunft gilt als zu alt', () => {
  assert.equal(standText(T(30, 11, 14, 40), T(30, 11, 14, 2)).zuAlt, true);
});
test('die Suche gilt nur, solange der Standort höchstens 5 km von ihrer Mitte weg ist', () => {
  assert.equal(gedeckt({ lat: 50, lon: 8 }, { lat: 50 + 4.9 / 111.195, lon: 8 }), true);
  assert.equal(gedeckt({ lat: 50, lon: 8 }, { lat: 50 + 5.1 / 111.195, lon: 8 }), false);
  assert.equal(gedeckt({ lat: 50, lon: 8 }, null), true);
});
