import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feiertag, leseDetail, satz, sondertage, zeilen } from '../docs/js/kern/oeffnung.js';
import { PreisFehler } from '../docs/js/kern/preise.js';

const am = (j, m, t, h = 12, min = 0) => new Date(j, m - 1, t, h, min);
const Z = (text, von, bis) => ({ text, von, bis });
const D = (zeiten, mehr = {}) => ({ name: 'Aral', marke: 'ARAL', strasse: 'Weg 1', ort: 'Ort', lat: 50, lon: 8, zeiten, sonder: [], rund: false, offen: true, e5: null, e10: null, diesel: 1.5, ...mehr });
const WOCHE = D([Z('Mo-Fr', '06:00', '22:00'), Z('Samstag', '07:00', '22:30'), Z('Sonntag, Feiertag', '08:00', '21:00')]);
// 2026: Montag ist der 7. Dezember.
const MO = h => am(2026, 12, 7, h), SA = h => am(2026, 12, 12, h), SO = h => am(2026, 12, 13, h);

test('Einzelabruf lesen: Preise, Zeiten, Sondertage', () => {
  const d = leseDetail({ ok: true, status: 'ok', station: { id: 'x', name: 'ARAL Nord', brand: 'ARAL', street: 'WEG', houseNumber: '4', place: 'MUSTERSTADT', lat: 50.1, lng: 8.2, wholeDay: false, isOpen: true, e5: 1.8, e10: false, diesel: 1.5,
    openingTimes: [{ text: 'Mo-Fr', start: '06:00:00', end: '22:30:00' }, { text: 'Samstag', start: 5, end: null }], overrides: ['24.12.2026, 06:00:00 - 24.12.2026, 14:00:00: geöffnet', 7] } });
  assert.deepEqual(d, { name: 'ARAL Nord', marke: 'ARAL', strasse: 'WEG 4', ort: 'Musterstadt', lat: 50.1, lon: 8.2, zeiten: [Z('Mo-Fr', '06:00', '22:30'), Z('Samstag', null, null)], sonder: ['24.12.2026, 06:00:00 - 24.12.2026, 14:00:00: geöffnet'], rund: false, offen: true, e5: 1.8, e10: null, diesel: 1.5 });
});
test('Einzelabruf lesen: ohne Zeiten und Sondertage, Fehler des Dienstes', () => {
  const d = leseDetail({ ok: true, station: { name: 'A', brand: 'A', lat: 1, lng: 2, isOpen: false, wholeDay: true } });
  assert.deepEqual([d.zeiten, d.sonder, d.rund, d.offen], [[], [], true, false]);
  assert.throws(() => leseDetail({ ok: false, message: 'Key existiert nicht' }), e => e instanceof PreisFehler && /Key existiert nicht/.test(e.message));
  for (const j of [null, {}, { ok: true }, { ok: true, station: { name: 'A' } }]) assert.throws(() => leseDetail(j), PreisFehler);
});

test('Feiertage irgendwo in Deutschland', () => {
  for (const [j, m, t] of [[2026, 1, 1], [2026, 1, 6], [2026, 3, 8], [2026, 4, 3], [2026, 4, 5], [2026, 4, 6], [2026, 5, 1], [2026, 5, 14], [2026, 5, 24], [2026, 5, 25], [2026, 6, 4], [2026, 8, 8], [2026, 8, 15], [2026, 9, 20], [2026, 10, 3], [2026, 10, 31], [2026, 11, 1], [2026, 11, 18], [2026, 12, 25], [2026, 12, 26],
    [2027, 3, 26], [2027, 3, 28], [2027, 3, 29], [2027, 5, 6], [2027, 5, 16], [2027, 5, 17], [2027, 5, 27], [2027, 11, 17], [2028, 4, 14], [2028, 11, 22], [2024, 3, 31]])
    assert.equal(feiertag(am(j, m, t, 23, 59)), true, `${t}.${m}.${j}`);
  for (const [j, m, t] of [[2026, 12, 2], [2026, 12, 24], [2026, 12, 31], [2026, 11, 25], [2026, 11, 11], [2026, 5, 15], [2026, 2, 28], [2027, 1, 2], [2027, 3, 27]])
    assert.equal(feiertag(am(j, m, t)), false, `${t}.${m}.${j}`);
});

test('Wortlaute: wer ist heute gemeint', () => {
  const tage = text => [7, 8, 9, 10, 11, 12, 13].map(t => (zeilen(D([Z(text, '06:00', '22:00')]), am(2026, 12, t))[0].heute ? 1 : 0)).join('');
  for (const [text, soll] of Object.entries({ 'Mo-Fr': '1111100', 'Mo - Fr': '1111100', 'Mo–Sa': '1111110', 'Montag bis Freitag': '1111100', Samstag: '0000010', Sonnabend: '0000010', samstags: '0000010', 'Sonntag, Feiertag': '0000001', 'Sonntag und Feiertag': '0000001', 'Sonn- und Feiertag': '0000001', 'Sonn- und Feiertage': '0000001', 'Sa, So': '0000011', 'Sa-Mo': '1000011', 'Mo, Mi-Fr': '1011100', täglich: '1111111', Täglich: '1111111',
    'täglich ausser Sonn- und Feiertagen': '1111110', 'täglich außer Sonntag': '1111110', 'täglich ausser Samstag': '1111101', Feiertag: '0000000', 'nach Vereinbarung': '0000000', Werktag: '0000000', '': '0000000', 'Mo-': '0000000', 'Mo-Xx': '0000000', 'täglich ausser': '0000000' }))
    assert.equal(tage(text), soll, text);
});
test('Zeilen: Wortlaut und Uhrzeit, unvollständige nur im Wortlaut', () => {
  assert.deepEqual(zeilen(D([Z('Mo-Fr', '06:00', '22:30'), Z('Samstag', '07:15', '24:00'), Z('Sonntag', null, null)]), MO(12)), [
    { text: 'Mo-Fr', zeit: '6 bis 22:30 Uhr', heute: true }, { text: 'Samstag', zeit: '7:15 bis 24 Uhr', heute: false }, { text: 'Sonntag', zeit: '', heute: false }]);
});
test('Zeilen: an Feiertagen und bei Sondertagen ist keine Zeile die heutige', () => {
  assert.ok(zeilen(WOCHE, am(2026, 12, 25)).every(z => !z.heute));
  assert.ok(zeilen({ ...WOCHE, sonder: ['Sonderöffnung'] }, MO(12)).every(z => !z.heute));
});
test('Sondertage: abgelaufene fallen weg, unklare bleiben', () => {
  const alt = '13.04.2017, 15:00:00 - 13.11.2017, 15:00:00: geschlossen', heute = '07.12.2026, 06:00:00 - 07.12.2026, 14:00:00: geöffnet', bald = '24.12.2026, 06:00:00 - 26.12.2026, 14:00:00: geschlossen', offen = 'Umbau im Dezember';
  assert.deepEqual(sondertage(D([], { sonder: [alt, heute, bald, offen] }), MO(23)), [heute, bald, offen]);
});

test('Satz: geöffnet bis', () => {
  assert.equal(satz(WOCHE, true, MO(12)), 'Geöffnet bis 22 Uhr');
  assert.equal(satz(WOCHE, true, SA(12)), 'Geöffnet bis 22:30 Uhr');
  assert.equal(satz(D([], { rund: true }), true, MO(3)), 'Rund um die Uhr geöffnet');
  assert.equal(satz(D([], { rund: true }), true, am(2026, 12, 25)), 'Rund um die Uhr geöffnet');
});
test('Satz: geschlossen, öffnet', () => {
  assert.equal(satz(WOCHE, false, MO(5)), 'Geschlossen, öffnet um 6 Uhr');
  assert.equal(satz(WOCHE, false, MO(23)), 'Geschlossen, öffnet morgen um 6 Uhr');
  assert.equal(satz(WOCHE, false, SA(23)), 'Geschlossen, öffnet morgen um 8 Uhr');
  const ohneSonntag = D([Z('täglich ausser Sonn- und Feiertagen', '06:30', '20:00')]);
  assert.equal(satz(ohneSonntag, false, SA(21)), 'Geschlossen, öffnet am Montag um 6:30 Uhr');
  assert.equal(satz(ohneSonntag, false, SO(12)), 'Geschlossen, öffnet morgen um 6:30 Uhr');
  const pause = D([Z('Mo-Fr', '06:00', '12:00'), Z('Mo-Fr', '13:00', '18:00')]);
  assert.equal(satz(pause, false, am(2026, 12, 7, 12, 30)), 'Geschlossen, öffnet um 13 Uhr');
  assert.equal(satz(pause, true, MO(11)), 'Geöffnet bis 12 Uhr');
});
test('Satz: über Mitternacht', () => {
  const nacht = D([Z('täglich', '06:00', '02:00')]);
  assert.equal(satz(nacht, true, am(2026, 12, 8, 1)), 'Geöffnet bis 2 Uhr');
  assert.equal(satz(nacht, true, MO(20)), 'Geöffnet bis 2 Uhr');
  assert.equal(satz(nacht, false, MO(3)), 'Geschlossen, öffnet um 6 Uhr');
  const bisMitternacht = D([Z('täglich', '06:00', '00:00')]);
  assert.equal(satz(bisMitternacht, true, MO(23)), 'Geöffnet bis 24 Uhr');
  assert.equal(satz(D([Z('täglich', '06:00', '23:59')]), true, MO(23)), 'Geöffnet bis 24 Uhr');
  assert.equal(satz(bisMitternacht, false, am(2026, 12, 8, 0, 30)), 'Geschlossen, öffnet um 6 Uhr');
  const freitags = D([Z('Mo-Do', '06:00', '22:00'), Z('Freitag', '06:00', '03:00'), Z('Samstag', '10:00', '20:00')]);
  assert.equal(satz(freitags, true, am(2026, 12, 12, 1)), 'Geöffnet bis 3 Uhr');
  assert.equal(satz(freitags, false, am(2026, 12, 12, 4)), 'Geschlossen, öffnet um 10 Uhr');
});
test('Satz: durchgehend über mehrere Tage', () => {
  const D24 = D([Z('täglich', '00:00', '24:00')]);
  assert.equal(satz(D24, true, MO(12)), 'Geöffnet');
  const woche = D([Z('Mo-Fr', '00:00', '24:00'), Z('Samstag', '00:00', '22:00')]);
  assert.equal(satz(woche, true, MO(12)), 'Geöffnet');
  assert.equal(satz(woche, true, SA(12)), 'Geöffnet bis 22 Uhr');
  assert.equal(satz(woche, true, am(2026, 12, 11, 23)), 'Geöffnet bis morgen um 22 Uhr');
  assert.equal(satz(woche, false, SO(12)), 'Geschlossen, öffnet morgen um 0 Uhr');
});
test('Satz: Feiertag, Sondertag, unlesbarer Wortlaut und Widerspruch ergeben nur das Wort', () => {
  const nur = (d, offen, jetzt) => assert.equal(satz(d, offen, jetzt), offen ? 'Geöffnet' : 'Geschlossen');
  nur(WOCHE, true, am(2026, 12, 25));
  nur(WOCHE, false, am(2026, 12, 24, 23));
  nur(WOCHE, false, am(2026, 12, 25, 5));
  nur({ ...WOCHE, sonder: ['07.12.2026, 06:00:00 - 07.12.2026, 14:00:00: geöffnet'] }, true, MO(12));
  nur(D([Z('nach Vereinbarung', '06:00', '22:00')]), true, MO(12));
  nur(D([Z('Mo-Fr', '06:00', '22:00'), Z('nach Vereinbarung', '22:00', '23:00')]), true, MO(12));
  nur(D([Z('Mo-Fr', '06:00', null)]), true, MO(12));
  nur(D([Z('Mo-Fr', '06:00', '06:00')]), true, MO(12));
  nur(D([Z('Mo-Fr', '25:00', '26:00')]), true, MO(12));
  nur(D([]), true, MO(12));
  nur(WOCHE, true, MO(23));
  nur(WOCHE, false, MO(12));
  nur(D([], { rund: true }), false, MO(12));
  nur(D([Z('täglich', '06:00', '02:00')]), true, am(2026, 12, 26, 1));
  nur(D([Z('täglich', '06:00', '02:00')]), true, am(2026, 12, 27, 1));
  nur(D([Z('täglich', '06:00', '02:00')]), true, am(2026, 12, 31, 20));
  nur(D([], { rund: true, sonder: ['Umbau'] }), true, MO(12));
});
test('Satz: ohne Auskunft des Dienstes steht nichts da, nur „Rund um die Uhr“ gilt immer', () => {
  assert.equal(satz(WOCHE, null, MO(12)), '');
  assert.equal(satz(D([], { rund: true }), null, MO(12)), 'Rund um die Uhr geöffnet');
});
