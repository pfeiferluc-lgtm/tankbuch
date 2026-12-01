import { test } from 'node:test';
import assert from 'node:assert/strict';
import { empfehlung, entfernung, lesePreise, leseUmkreis, leseVerlauf, ergaenzeVerlauf, orteZu, rechne, faelligeAlarme } from '../docs/js/kern/preise.js';
import { logosLesen, markeVon } from '../docs/js/kern/marken.js';
import { erzeugePreise, Geduld, PreisFehler } from '../docs/js/preise.js';

const UMKREIS = { ok: true, stations: [
  { id: 'a', name: 'Shell Musterstadt', brand: 'Shell', street: 'Weg', houseNumber: '2', place: 'MUSTERSTADT', lat: 50.1, lng: 7.8, diesel: 1.6, e5: 1.8, e10: 1.749, isOpen: true },
  { id: 'b', name: 'Freie', brand: '', street: 'Allee', houseNumber: '', place: 'Dorf', lat: 50.2, lng: 7.9, diesel: 1.5, e5: false, e10: null, isOpen: false }] };
const F = (id, x = {}) => ({ id, name: id, marke: '', ort: 'Ort', lat: 50, lon: 8, ...x });

test('Umkreis: fehlende Preise werden null, Hausnummer nur wenn vorhanden', () => {
  const [a, b] = leseUmkreis(UMKREIS);
  assert.deepEqual([a.marke, a.strasse, a.ort, a.lon, a.e10, a.offen], ['Shell', 'Weg 2', 'Musterstadt', 7.8, 1.749, true]);
  assert.deepEqual([b.e5, b.e10, b.diesel, b.strasse, b.offen], [null, null, 1.5, 'Allee', false]);
});
test('Antworten mit Fehler werfen den Text des Dienstes', () => {
  assert.throws(() => lesePreise({ ok: false, message: 'Key existiert nicht' }), /Key existiert nicht/);
  assert.throws(() => leseUmkreis(null), /Unerwartete Antwort/);
  assert.throws(() => leseUmkreis({ ok: true, stations: [{ id: 5 }] }), /Unerwartete Antwort/);
});
test('Preise: geschlossen und ohne Meldung', () => {
  const p = lesePreise({ ok: true, prices: { a: { status: 'open', e5: 1.8, e10: false, diesel: 1.6 }, b: { status: 'closed' }, c: { status: 'no prices' } } });
  assert.deepEqual(p.a, { offen: true, e5: 1.8, e10: null, diesel: 1.6 });
  assert.deepEqual(p.b, { offen: false, e5: null, e10: null, diesel: null });
  assert.equal(p.c.e5, null);
});
test('Entfernung in km', () => assert.ok(Math.abs(entfernung({ lat: 50, lon: 8 }, { lat: 50.09, lon: 8 }) - 10) < 0.05));
test('Beste Tankstelle: ein weiter Umweg frisst den Preisvorteil auf', () => {
  const nah = F('nah', { lat: 50.01, e10: 1.75, offen: true }), fern = F('fern', { lat: 50.4, e10: 1.70, offen: true }), zu = F('zu', { lat: 50, e10: 1.2, offen: false }), ohne = F('ohne', { e10: null, offen: true });
  const r = rechne({ stationen: [fern, nah, zu, ohne], pos: { lat: 50, lon: 8 }, sorte: 'e10', verbrauch: 7, liter: 40 });
  assert.deepEqual(r.map(x => x.id), ['nah', 'fern']);
  const km = entfernung({ lat: 50, lon: 8 }, nah) * 1.3 * 2;
  assert.ok(Math.abs(r[0].kosten - (40 + km * 0.07) * 1.75) < 0.01);
  assert.ok(r[0].ersparnis > 0 && Math.abs(r[0].ersparnis - (r[1].kosten - r[0].kosten)) < 1e-9);
});
test('Beste Tankstelle: der Rabatt in Cent je Liter zählt mit', () => {
  const r = rechne({ stationen: [F('x', { e5: 1.80, offen: true }), F('y', { e5: 1.82, offen: true, rabatt: 5 })], pos: { lat: 50, lon: 8 }, sorte: 'e5', verbrauch: 7, liter: 50 });
  assert.equal(r[0].id, 'y');
  assert.ok(Math.abs(r[0].preis - 1.77) < 1e-9);
});
test('Beste Tankstelle: mit nur einer Möglichkeit gibt es keine Ersparnis', () => assert.equal(rechne({ stationen: [F('x', { e5: 1.8, offen: true })], pos: { lat: 50, lon: 8 }, sorte: 'e5', verbrauch: 7, liter: 40 })[0].ersparnis, 0));

const stunde = (tag, st) => new Date(2027, 0, tag, st).getTime();
const tage = n => Array.from({ length: n }, (_, t) => [[7, 1.80], [12, 1.85], [18, 1.70], [21, 1.78]].map(([s, e10]) => [stunde(t + 1, s), 'a', null, e10, null])).flat();
test('Empfehlung: unter fünf Tagen Verlauf keine Aussage', () => assert.deepEqual(empfehlung(tage(4), 'a', 'e10', new Date(2027, 0, 5, 12), 1.85), { art: 'zu-wenig', tage: 4, noetig: 5 }));
test('Empfehlung: mittags warten bis zum Abend', () => {
  const r = empfehlung(tage(8), 'a', 'e10', new Date(2027, 0, 9, 12, 20), 1.86);
  assert.deepEqual([r.art, r.stunde, Math.round(r.preis * 1000)], ['warten', 18, 1710]);
});
test('Empfehlung: am Tiefpunkt jetzt tanken, auch spät abends', () => {
  assert.equal(empfehlung(tage(8), 'a', 'e10', new Date(2027, 0, 9, 18), 1.70).art, 'jetzt');
  assert.equal(empfehlung(tage(8), 'a', 'e10', new Date(2027, 0, 9, 21), 1.78).art, 'jetzt');
});
test('Empfehlung: für eine Stunde ohne Verlauf gibt es keine Aussage', () => assert.equal(empfehlung(tage(8), 'a', 'e10', new Date(2027, 0, 9, 9), 1.8).art, 'unklar'));
test('Verlauf: je Tankstelle und Stunde ein Wert, 28 Tage', () => {
  const p = { a: { offen: true, e5: 1.8, e10: 1.7, diesel: 1.6 }, b: { offen: false, e5: null, e10: null, diesel: null } };
  const v1 = ergaenzeVerlauf([], p, new Date(2027, 0, 1, 8, 5));
  assert.equal(v1.length, 1);
  assert.equal(ergaenzeVerlauf(v1, p, new Date(2027, 0, 1, 8, 50)), v1);
  assert.equal(ergaenzeVerlauf(v1, p, new Date(2027, 0, 1, 9, 1)).length, 2);
  assert.equal(ergaenzeVerlauf(v1, p, new Date(2027, 0, 30, 9, 1)).length, 1);
});
test('Verlauf: fremde oder kaputte Dateien ergeben einen leeren Verlauf', () => {
  for (const x of [null, {}, { format: 'x', werte: [[1, 'a']] }, { format: 'tankbuch-preise-1', werte: 'x' }]) assert.deepEqual(leseVerlauf(x), []);
  assert.deepEqual(leseVerlauf({ format: 'tankbuch-preise-1', werte: [[1, 'a', 1, 2, 3], ['x'], null] }), [[1, 'a', 1, 2, 3]]);
});
test('Alarm: ab der Grenze, je Tankstelle einmal am Tag, nur bei offener Tankstelle', () => {
  const t = [F('a', { alarm: 1.70 }), F('b', { alarm: 1.60 }), F('c', { alarm: 1.9 }), F('d')], p = { a: { offen: true, e10: 1.70 }, b: { offen: true, e10: 1.61 }, c: { offen: false, e10: 1.5 }, d: { offen: true, e10: 1 } };
  assert.deepEqual(faelligeAlarme(t, p, 'e10', {}, '2027-01-01').map(x => x.id), ['a']);
  assert.deepEqual(faelligeAlarme(t, p, 'e10', { a: '2027-01-01' }, '2027-01-01'), []);
  assert.equal(faelligeAlarme(t, p, 'e10', { a: '2027-01-01' }, '2027-01-02').length, 1);
});
test('Ortssuche: Anfang zählt vor Mitte, Mittelpunkt je Ort', () => {
  const l = [F('1', { ort: 'Bad Ems', lat: 50, lon: 7 }), F('2', { ort: 'Emsdorf', lat: 51, lon: 8 }), F('3', { ort: 'Emsdorf', lat: 52, lon: 9 })];
  assert.deepEqual(orteZu(l, 'ems'), [{ ort: 'Emsdorf', lat: 51.5, lon: 8.5 }, { ort: 'Bad Ems', lat: 50, lon: 7 }]);
  assert.deepEqual(orteZu(l, ' e '), []);
});

test('Marken werden aus Marke oder Name erkannt', () => {
  for (const [marke, name, art] of [['ARAL', '', 'aral'], ['Shell', '', 'shell'], ['AGIP ENI', '', 'agip'], ['ENI', '', 'agip'], ['TotalEnergies', '', 'total'], ['ESSO', '', 'esso'], ['JET', '', 'jet'], ['ORLEN', '', 'orlen'], ['star', '', 'orlen'], ['', 'AVIA Musterstadt', 'avia'], ['HEM', '', 'hem'], ['Raiffeisen', '', 'raiffeisen']]) assert.equal(markeVon(marke, name).art, art, marke + name);
  assert.deepEqual([markeVon('', 'Tankstelle Maier').art, markeVon('', 'Starkenburg Tank').art, markeVon('', '').text], ['frei', 'frei', 'Frei']);
  assert.equal(markeVon('Supermarkt-Tankstelle', '').text, 'Supermarkt-Tankstelle', 'die Auswahl der Marken zeigt den ganzen Namen');
});
test('Logos: nur Bilder als Daten, nur bekannte Marken', () => {
  const ok = 'data:image/png;base64,AAAA';
  assert.deepEqual(logosLesen({ format: 'tankbuch-logos-1', logos: { aral: ok, shell: 'https://x/y.png', esso: 'data:text/html;base64,AA', fremd: ok, orlen: ok, 'orlen-neu': ok } }), { aral: ok, orlen: ok, 'orlen-neu': ok });
  assert.deepEqual(logosLesen(null), {});
});

function dienst({ antwort = { ok: true, prices: { a: { status: 'open', e5: 1.8, e10: 1.7, diesel: 1.6 } } }, status = 200 } = {}) {
  const m = new Map(), w = { rufe: [], uhr: 1e12, antwort, status, netz: true };
  w.merke = { hole: k => m.get(k) ?? null, setze: (k, v) => (v === null ? m.delete(k) : m.set(k, v)) };
  w.p = erzeugePreise({ merke: w.merke, jetzt: () => w.uhr, fetch: async url => { w.rufe.push(String(url)); if (!w.netz) throw new TypeError('x'); return { ok: w.status < 400, status: w.status, json: async () => w.antwort }; } });
  return w;
}
const bereit = o => { const w = dienst(o); w.p.setzeSchluessel(' 00000000-0000-0000-0000-000000000002 '); w.p.waehle(F('a')); return w; };
test('ohne Schlüssel oder Auswahl keine Anfrage', async () => {
  const w = dienst();
  await w.p.aktualisiere();
  w.p.setzeSchluessel('00000000-0000-0000-0000-000000000002');
  await w.p.aktualisiere();
  assert.equal(w.rufe.length, 0);
});
test('ein Schlüssel in falscher Form wird nicht angenommen', () => { const w = dienst(); assert.throws(() => w.p.setzeSchluessel('abc'), PreisFehler); assert.equal(w.p.schluessel(), null); });
test('Abruf der gewählten Tankstellen, Stand bleibt nach Neustart', async () => {
  const w = bereit();
  await w.p.aktualisiere();
  assert.match(w.rufe[0], /^https:\/\/creativecommons\.tankerkoenig\.de\/json\/prices\.php\?ids=a&apikey=0{8}-/);
  assert.deepEqual([w.p.stand().zeit, w.p.stand().preise.a.e10], [1e12, 1.7]);
  assert.equal(erzeugePreise({ merke: w.merke, fetch: null }).stand().preise.a.e10, 1.7);
});
test('Umkreis: sind alle gewählten Tankstellen dabei, gelten ihre Preise von hier und es folgt keine zweite Anfrage', async () => {
  const w = bereit({ antwort: UMKREIS });
  w.p.waehle(F('b'));
  w.uhr += 5;
  await w.p.umkreis({ lat: 50, lon: 8 }, 15);
  assert.deepEqual(w.p.stand(), { zeit: 1e12 + 5, ids: ['a', 'b'], preise: { a: { offen: true, e5: 1.8, e10: 1.749, diesel: 1.6 }, b: { offen: false, e5: null, e10: null, diesel: null } } }, 'geschlossen heißt ohne Preis, wie bei der Abfrage der Auswahl');
});
test('Umkreis: fehlt eine gewählte Tankstelle oder ist keine gewählt, bleibt der Stand', async () => {
  const w = bereit({ antwort: UMKREIS });
  w.p.waehle(F('weit weg'));
  await w.p.umkreis({ lat: 50, lon: 8 }, 15);
  assert.equal(w.p.stand(), null);
  const x = bereit({ antwort: UMKREIS });
  x.p.entferne('a');
  await x.p.umkreis({ lat: 50, lon: 8 }, 15);
  assert.equal(x.p.stand(), null);
});
test('höchstens eine Anfrage je Minute', async () => {
  const w = bereit();
  await w.p.aktualisiere();
  w.uhr += 20000;
  await w.p.aktualisiere();
  assert.equal(w.rufe.length, 1);
  await assert.rejects(w.p.umkreis({ lat: 50, lon: 8 }, 5), e => e instanceof Geduld && e.sekunden === 40);
  w.uhr += 40000;
  await w.p.aktualisiere();
  assert.equal(w.rufe.length, 2);
});
test('nach einem Fehler bleibt der letzte Stand sichtbar', async () => {
  const w = bereit();
  await w.p.aktualisiere();
  for (const aendere of [() => { w.netz = false; }, () => { w.netz = true; w.status = 503; }, () => { w.status = 200; w.antwort = { ok: false, message: 'gesperrt' }; }]) {
    aendere(); w.uhr += 61000;
    await assert.rejects(w.p.aktualisiere(), PreisFehler);
    assert.equal(w.p.stand().preise.a.e10, 1.7);
  }
});
test('zehn Tankstellen, alle in einer Anfrage, die elfte nicht', async () => {
  const w = bereit(), ids = [...'abcdefghij'];
  for (const id of ids) w.p.waehle(F(id));
  assert.throws(() => w.p.waehle(F('k')), e => e instanceof PreisFehler && e.message === 'Es sind schon zehn Tankstellen ausgewählt. Bitte zuerst eine entfernen.');
  assert.deepEqual(w.p.einstellungen().tankstellen.map(x => x.id), ids);
  await w.p.aktualisiere();
  assert.equal(w.rufe.length, 1); assert.equal(new URL(w.rufe[0]).searchParams.get('ids'), ids.join(','));
});
test('keine Tankstelle doppelt, Reihenfolge bleibt', () => {
  const w = dienst();
  for (const id of ['a', 'b', 'a', 'c']) w.p.waehle(F(id, { e5: 1.5, offen: true }));
  assert.deepEqual(w.p.einstellungen().tankstellen.map(x => x.id), ['a', 'b', 'c']);
  assert.equal('e5' in w.p.einstellungen().tankstellen[0], false);
  w.p.entferne('b');
  w.p.aendere('c', { alarm: 1.699, rabatt: 2 });
  assert.deepEqual(w.p.einstellungen().tankstellen.map(x => [x.id, x.alarm ?? null]), [['a', null], ['c', 1.699]]);
});
test('Umkreis fragt nur den Ort ab und höchstens 25 km', async () => {
  const w = dienst({ antwort: UMKREIS });
  w.p.setzeSchluessel('00000000-0000-0000-0000-000000000002');
  assert.equal((await w.p.umkreis({ lat: 50.12345678, lon: 7.98765432 }, 99)).length, 2);
  assert.match(w.rufe[0], /list\.php\?lat=50\.123&lng=7\.988&rad=25&sort=dist&type=all&apikey=/);
});
test('unlesbare Einstellungen fallen auf den Anfangsstand zurück', () => {
  const w = dienst();
  w.merke.setze('tankbuch-preise', '{kaputt');
  assert.deepEqual(w.p.einstellungen(), { sorte: 'e10', liter: 40, tankstellen: [] });
});
test('die Auswahl kommt einmal in die Dropbox und nach einem Fehler beim nächsten Mal', async () => {
  const w = bereit(), dateien = new Map(); let geht = false, schreiben = 0;
  const dropbox = { verbunden: () => true, async lade(p) { return dateien.has(p) ? { bytes: dateien.get(p), rev: 'r' } : null; }, async schreibe(p, b) { schreiben++; if (!geht) throw new Error('kein Netz'); dateien.set(p, b); } };
  await assert.rejects(w.p.teile(dropbox));
  geht = true;
  await w.p.teile(dropbox); await w.p.teile(dropbox);
  assert.equal(schreiben, 2);
  const j = JSON.parse(new TextDecoder().decode(dateien.get('/Mitteilungen/preise.json')));
  assert.deepEqual([j.format, j.sorte, j.tankstellen.map(x => x.id), JSON.stringify(j).includes('00000000-')], ['tankbuch-preise-1', 'e10', ['a'], false]);
  w.p.stelle({ sorte: 'diesel' });
  await w.p.teile(dropbox);
  assert.equal(schreiben, 3);
});

const DETAIL = { ok: true, station: { id: 'a', name: 'Aral', brand: 'ARAL', street: 'Weg', houseNumber: '1', place: 'ORT', lat: 50, lng: 8, isOpen: true, wholeDay: false, e5: 1.8, e10: 1.7, diesel: 1.6, openingTimes: [{ text: 'Mo-Fr', start: '06:00:00', end: '22:00:00' }], overrides: [] } };
const WOCHE = 7 * 864e5;
test('Einzelabruf: eine Anfrage mit Kennung und Schlüssel, bleibt nach Neustart sieben Tage frisch', async () => {
  const w = bereit({ antwort: DETAIL });
  assert.equal(w.p.gemerkt('a b'), null);
  const x = await w.p.detail('a b');
  assert.deepEqual(w.rufe, ['https://creativecommons.tankerkoenig.de/json/detail.php?id=a%20b&apikey=00000000-0000-0000-0000-000000000002']);
  assert.deepEqual([x.zeit, x.detail.zeiten[0].bis, x.detail.e10], [1e12, '22:00', 1.7]);
  const neu = erzeugePreise({ merke: w.merke, fetch: null, jetzt: () => w.uhr });
  assert.deepEqual(neu.gemerkt('a b'), { ...x, frisch: true });
  w.uhr += WOCHE - 1;
  assert.equal(neu.gemerkt('a b').frisch, true);
  w.uhr += 1;
  assert.deepEqual([neu.gemerkt('a b').frisch, neu.gemerkt('a b').detail.name], [false, 'Aral']);
});
test('Einzelabruf und Preisabruf teilen sich die eine Anfrage je Minute', async () => {
  const w = bereit();
  assert.equal(w.p.rest(), 0);
  await w.p.aktualisiere();
  w.uhr += 20000;
  assert.equal(w.p.rest(), 40);
  await assert.rejects(w.p.detail('a'), e => e instanceof Geduld && e.sekunden === 40);
  assert.equal(w.rufe.length, 1);
  w.uhr += 40000; w.antwort = DETAIL;
  await w.p.detail('a');
  await w.p.aktualisiere();
  await assert.rejects(w.p.detail('b'), Geduld);
  assert.equal(w.rufe.length, 2);
});
test('Einzelabruf: ohne Schlüssel keine Anfrage, ein Fehler lässt den gemerkten Stand stehen', async () => {
  const ohne = dienst({ antwort: DETAIL });
  await assert.rejects(ohne.p.detail('a'), /Schlüssel/);
  assert.equal(ohne.rufe.length, 0);
  const w = bereit({ antwort: DETAIL });
  await w.p.detail('a');
  for (const aendere of [() => { w.netz = false; }, () => { w.netz = true; w.antwort = { ok: false, message: 'unbekannt' }; }, () => { w.antwort = { ok: true, station: {} }; }]) {
    aendere(); w.uhr += 61000;
    await assert.rejects(w.p.detail('a'), PreisFehler);
    assert.equal(w.p.gemerkt('a').detail.name, 'Aral');
  }
});
test('Einzelabruf: gemerkt werden höchstens dreißig, die ältesten fallen weg', async () => {
  const w = bereit({ antwort: DETAIL });
  for (let i = 0; i < 31; i++) { await w.p.detail('s' + i); w.uhr += 61000; }
  await w.p.detail('s1'); w.uhr += 61000;
  await w.p.detail('neu');
  const neu = erzeugePreise({ merke: w.merke, fetch: null, jetzt: () => w.uhr });
  assert.deepEqual(['s0', 's1', 's2', 's3', 'neu'].map(id => neu.gemerkt(id) !== null), [false, true, false, true, true]);
  assert.equal(Object.keys(JSON.parse(w.merke.hole('tankbuch-preise-detail'))).length, 30);
});
test('Einzelabruf: ein beschädigter Merker zählt als leer', async () => {
  for (const kaputt of ['{', '[]', 'null', '5', '{"a":null}', '{"a":{"zeit":"x","detail":{}}}', '{"a":{"zeit":5}}', '{"a":{"zeit":5,"detail":{"zeiten":"x","sonder":[]}}}', '{"a":{"zeit":5,"detail":{"zeiten":[null],"sonder":[]}}}', '{"a":{"zeit":5,"detail":{"zeiten":[],"sonder":[3]}}}']) {
    const w = bereit({ antwort: DETAIL });
    w.merke.setze('tankbuch-preise-detail', kaputt);
    assert.equal(w.p.gemerkt('a'), null, kaputt);
    assert.equal((await w.p.detail('a')).detail.name, 'Aral', kaputt);
    assert.equal(w.p.gemerkt('a').frisch, true, kaputt);
  }
});
test('Einzelabruf: bei vollem Speicher steht das Ergebnis trotzdem da', async () => {
  const w = bereit({ antwort: DETAIL }), setze = w.merke.setze;
  w.merke.setze = (k, v) => { if (k === 'tankbuch-preise-detail') throw new Error('QuotaExceededError'); setze(k, v); };
  assert.equal((await w.p.detail('a')).detail.name, 'Aral');
  assert.equal(w.p.gemerkt('a').detail.name, 'Aral');
});
test('Vorrang der offenen Tankstellenseite: keine anderen Anfragen', async () => {
  const w = bereit({ antwort: DETAIL });
  w.p.vorrang(true);
  assert.equal(await w.p.aktualisiere(), null);
  await assert.rejects(w.p.umkreis({ lat: 50, lon: 8 }, 5), e => e instanceof Geduld && e.sekunden > 0);
  assert.equal(w.rufe.length, 0);
  await w.p.detail('a');
  assert.equal(w.rufe.length, 1);
  w.p.vorrang(false);
  w.uhr += 61000; w.antwort = { ok: true, prices: {} };
  await w.p.aktualisiere();
  assert.equal(w.rufe.length, 2);
});
