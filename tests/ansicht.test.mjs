import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq, match, ok, notStrictEqual as ne } from 'node:assert/strict';
import { alsEintrag, alsFormular, entwurfLaden, fertig, meldungen, naechsteId, neuerStand, neuesFormular, pruefeVorschlag, setze, setzeStelle, unberuehrt, wannText, zuletztGenutzt } from '../docs/js/ansicht/formular.js';
import { zeitraumDaten } from '../docs/js/ansicht/zeitraum.js';
import { achse, linie, saeulen } from '../docs/js/ansicht/diagramm.js';
import { jahresreihe, monatsreihe } from '../docs/js/kern/fahrdaten.js';
import { kennzahlen } from '../docs/js/kern/kennzahlen.js';
import { BEISPIEL as B, EINTRAEGE, LEER, STICHTAG, T1, T3, S1, geloescht, nah, stand, tank } from './beispiel.mjs';

const JETZT = new Date(2027, 0, 15, 9, 5);
const tippe = (f, o) => Object.entries(o).reduce((x, [k, v]) => setze(x, k, v), f);
const O = { stichtag: STICHTAG, cupraStand: 14600 };

test('Formular: Datum und Uhrzeit vorbelegt (Ortszeit), vollgetankt an, id steht beim Öffnen fest', () => {
  const f = neuesFormular(JETZT);
  deepEq([f.datum, f.zeit, f.voll, f.luecke], ['2027-01-15', '09:05', true, false]);
  eq(alsEintrag(f, JETZT).id, alsEintrag(setze(f, 'km', '17400'), new Date()).id);
  ne(neuesFormular(JETZT).id, f.id);
  match(naechsteId(), /^[0-9a-f-]{36}$/);
});

test('zwei von drei Werten ergeben den dritten, in jeder Reihenfolge', () => {
  const f = neuesFormular(JETZT);
  const a = tippe(f, { liter: '27,9', preis: '1,729' });
  deepEq([a.gesamt, a.berechnet], ['48,24', 'gesamt']);
  eq(setze(a, 'liter', '30').gesamt, '51,87');
  const b = tippe(f, { gesamt: '48,24', liter: '27,9' });
  deepEq([b.preis, b.berechnet], ['1,729', 'preis']);
  const c = tippe(f, { preis: '1,729', gesamt: '48,24' });
  deepEq([c.liter, c.berechnet], ['27,90', 'liter']);
  eq(tippe(f, { liter: '27,9' }).berechnet, null);
});

test('der berechnete Wert lässt sich überschreiben und leeren, ohne dass er sofort zurückkommt', () => {
  const a = tippe(neuesFormular(JETZT), { liter: '27,9', preis: '1,729' });
  const leer = setze(a, 'gesamt', '');
  deepEq([leer.gesamt, leer.berechnet], ['', null]);
  deepEq([fertig(leer).gesamt, fertig(leer).berechnet], ['48,24', 'gesamt']);
  const eigen = fertig(setze(a, 'gesamt', '50'));
  deepEq([eigen.gesamt, eigen.berechnet, alsEintrag(eigen, JETZT).gesamt], ['50,00', null, 50]);
  eq(setze(eigen, 'liter', '28').gesamt, '50,00');
  ok(meldungen(eigen, EINTRAEGE, O, JETZT).hinweise.some(h => /Gesamtpreis/.test(h)));
});

test('unlesbare Zahl im dritten Feld wird nicht überschrieben und beim Verlassen nicht verändert', () => {
  const f = tippe(neuesFormular(JETZT), { liter: '27,9', gesamt: 'abc', preis: '1,7' });
  eq(f.gesamt, 'abc');
  eq(fertig(f).gesamt, 'abc');
  const m = meldungen(f, EINTRAEGE, O, JETZT);
  ok(m.sperren.some(s => /Gesamtpreis.*Zahl/.test(s)), m.sperren.join());
});

test('fertig formatiert deutsch', () => {
  const f = fertig(tippe(neuesFormular(JETZT), { km: '18452', liter: '27.9', preis: '1.729' }));
  deepEq([f.km, f.liter, f.preis, f.gesamt], ['18.452', '27,90', '1,729', '48,24']);
});

test('Eintrag: gerundet, getrimmt, vollständig', () => {
  const f = { ...tippe(neuesFormular(JETZT), { km: '17.400', liter: '27,904', preis: '1,7291' }), tankstelle: '  Muster ', ort: ' Ort\n ', voll: false, luecke: true };
  const e = alsEintrag(f, JETZT);
  deepEq({ ...e, id: 0 }, { id: 0, art: 'tank', datum: '2027-01-15', zeit: '09:05', km: 17400, liter: 27.9, preis: 1.729, gesamt: 48.25, tankstelle: 'Muster', ort: 'Ort', voll: false, luecke: true,
    geaendert: JETZT.toISOString(), geloescht: false });
});

test('leeres Formular nennt alle Pflichtfelder, Datum in der Zukunft ist gesperrt', () => {
  const m = meldungen(neuesFormular(JETZT), EINTRAEGE, O, JETZT);
  for (const n of ['Kilometerstand', 'Liter', 'Preis je Liter', 'Gesamtpreis', 'Tankstelle', 'Ort']) ok(m.sperren.includes(`${n} fehlt.`), n);
  const morgen = { ...alsFormular(T1), id: 'neu', datum: '2027-01-16', km: '17400' };
  ok(meldungen(morgen, EINTRAEGE, O, JETZT).sperren.some(s => /Zukunft/.test(s)));
  ok(!meldungen({ ...morgen, datum: '2027-01-15' }, EINTRAEGE, O, JETZT).sperren.some(s => /Zukunft/.test(s)));
});

test('Rückfrage, wenn der erste Eintrag unter dem Cupra-Stand liegt', () => {
  const f = { ...tippe(neuesFormular(new Date(2026, 11, 2, 8)), { km: '14000', liter: '30', preis: '1,7' }), tankstelle: 'A', ort: 'B' };
  const m = meldungen(f, [], O, JETZT);
  deepEq(m.sperren, []);
  match(m.rueckfrage, /14\.600/);
});

test('Bearbeiten: Formular und zurück ergibt denselben Eintrag, nur jünger', () => {
  const f = alsFormular(T3);
  eq(f.bearbeitet, true);
  deepEq(alsEintrag(f, JETZT), { ...T3, geaendert: JETZT.toISOString() });
  deepEq(alsEintrag(alsFormular(S1), JETZT), { ...S1, geaendert: JETZT.toISOString() });
  const falscheUhr = new Date('2020-01-01T00:00:00Z');
  ok(alsEintrag(f, falscheUhr).geaendert > T3.geaendert, 'auch bei nachgehender Uhr gewinnt die neue Fassung');
});

test('Bearbeiten eines überschriebenen Gesamtpreises rechnet nicht ungefragt um', () => {
  const f = alsFormular({ ...T1, gesamt: 67.5 });
  eq(fertig(f).gesamt, '67,50');
  eq(setze(f, 'km', '14801').gesamt, '67,50');
  eq(setze(f, 'liter', '41').gesamt, '67,50');
});

test('Monatsstand: Datum heute, gleiche Regeln', () => {
  const f = setze(neuerStand(JETZT), 'km', '17.400');
  const e = alsEintrag(f, JETZT);
  deepEq({ ...e, id: 0 }, { id: 0, art: 'stand', datum: '2027-01-15', km: 17400, geaendert: JETZT.toISOString(), geloescht: false });
  ok(meldungen(setze(f, 'km', '16000'), EINTRAEGE, O, JETZT).sperren.length);
  deepEq(meldungen(f, EINTRAEGE, O, JETZT).sperren, []);
});

test('Entwurf: überlebt, wird nach dem Speichern verworfen, unbenutzt gilt die neue Uhrzeit', () => {
  const f = setze(neuesFormular(new Date(2027, 0, 15, 8, 0)), 'km', '17400');
  deepEq(entwurfLaden(JSON.stringify(f), [], JETZT), f);
  eq(entwurfLaden(JSON.stringify(neuesFormular(new Date(2027, 0, 14, 8))), [], JETZT).zeit, '09:05');
  const gespeichert = { ...alsEintrag(f, JETZT) };
  ne(entwurfLaden(JSON.stringify(f), [gespeichert], JETZT).id, f.id);
  for (const kaputt of [null, '', '{', 'null', '[]', '{"km":5}', JSON.stringify({ ...f, id: undefined }), JSON.stringify({ ...f, liter: 3 })])
    eq(entwurfLaden(kaputt, [], JETZT).km, '');
});

test('unberührt: erst eine Eingabe macht das Formular zum Entwurf', () => {
  const f = neuesFormular(JETZT);
  eq(unberuehrt(f), true);
  eq(unberuehrt({ ...f, tankstelle: 'A', ort: 'B', vorgeschlagen: true }), true);
  eq(unberuehrt(setze(f, 'km', '1')), false);
  eq(unberuehrt({ ...f, tankstelle: 'A' }), false);
});

test('zuletzt genutzte Tankstellen, jüngste zuerst, ohne gelöschte und Doppelte', () => {
  deepEq(zuletztGenutzt(EINTRAEGE, 5), [{ name: 'A', ort: 'Adorf' }, { name: 'B', ort: 'Bstadt' }]);
  deepEq(zuletztGenutzt([geloescht(T1)], 5), []);
  eq(zuletztGenutzt(Array.from({ length: 9 }, (_, i) => tank('2027-01-01', '08:00', i + 1, { tankstelle: 'S' + i })), 5).length, 5);
});

// ---------------------------------------------------------------- Zeiträume
test('Monat: Werte aus Tankstatistik und Fahrdaten', () => {
  const d = zeitraumDaten(B, 'monat', '2026-12'), w = d.werte;
  deepEq([d.schluessel, d.titel, d.davor, d.danach], ['2026-12', 'Dezember 2026', '2026-11', '2027-01']);
  eq(w.anzahl, 5); nah(w.kosten, 259.66); nah(w.verbrauch, 85 / 1200 * 100); nah(w.kosten100, (85.3 + 63.36) / 1200 * 100);
  eq(w.km, 16490 - 14690); eq(w.kennzeichen, ''); nah(w.proTag, 1800 / 31);
  deepEq(d.tankstellen.map(t => [t.tankstelle, t.anzahl]), [['A', 3], ['B', 2]]);
});

test('Monat: voreingestellt ist der letzte Monat mit Daten', () => {
  const d = zeitraumDaten(B, 'monat');
  deepEq([d.schluessel, d.danach, d.werte.km, d.werte.kennzeichen], ['2027-01', null, 500, 'läuft']);
  nah(d.werte.verbrauch, 7);
});

test('Monat vor dem Stichtag: Verbrauch laut Cupra getrennt ausgewiesen', () => {
  const m = monatsreihe(B).find(x => x.monat === '2026-10'), w = zeitraumDaten(B, 'monat', '2026-10').werte;
  eq(w.km, m.km); eq(w.kennzeichen, m.kennzeichen); eq(w.herkunft, 'Cupra');
  eq(w.verbrauch, null); eq(w.verbrauchCupra, m.cupraVerbrauch); eq(w.anzahl, 0); eq(w.kosten, null);
  eq(zeitraumDaten(B, 'monat', '2026-12').werte.verbrauchCupra, null);
});

test('Jahr: Werte, Vorjahr und Prognose aus der Jahresreihe', () => {
  for (const j of jahresreihe(B)) {
    const d = zeitraumDaten(B, 'jahr', j.jahr);
    deepEq([d.werte.km, d.werte.kennzeichen, d.werte.prognose, d.werte.vorjahr, d.werte.schnittMonat], [j.km, j.kennzeichen, j.prognose, j.vorjahr, j.schnittMonat]);
    deepEq(d.diagramme.km.map(x => x.schluessel), Array.from({ length: 12 }, (_, i) => `${j.jahr}-${String(i + 1).padStart(2, '0')}`));
  }
  const d = zeitraumDaten(B, 'jahr', '2026');
  deepEq([d.titel, d.davor, d.danach, d.werte.anzahl], ['2026', null, '2027', 5]);
});

test('Alle: dieselben Zahlen wie die Übersicht in Excel', () => {
  const k = kennzahlen(B), d = zeitraumDaten(B, 'alle'), w = d.werte;
  nah(w.verbrauch, k.verbrauch); nah(w.kosten100, k.kosten100); nah(w.schnitt, k.schnittpreis); nah(w.kosten, k.kosten);
  eq(w.km, jahresreihe(B).reduce((s, j) => s + (j.km ?? 0), 0));
  deepEq(d.diagramme.km.map(x => x.schluessel), ['2026', '2027']);
  deepEq([d.davor, d.danach], [null, null]);
  deepEq(zeitraumDaten({ ...B, eintraege: EINTRAEGE.filter(e => e.datum < '2027'), fahrdaten: LEER.fahrdaten }, 'alle').diagramme.km.length, 12, 'ein Jahr: Monate statt einer einzelnen Säule');
});

test('Diagrammreihen: geschätzt, unvollständig und Lücke bleiben unterscheidbar', () => {
  const z = { ...LEER, eintraege: [stand('2026-12-01', 1000), stand('2027-01-01', 2000), stand('2027-01-20', 2500), stand('2027-02-10', 3000), stand('2027-05-01', 5000), stand('2027-05-10', 5200)] };
  const km = zeitraumDaten(z, 'jahr', '2027').diagramme.km, art = m => km.find(x => x.schluessel === m);
  deepEq([art('2027-01').art, art('2027-03').art, art('2027-03').wert, art('2027-05').art, art('2027-09').wert], ['geschätzt', 'lücke', null, 'unvollständig', null]);
  eq(zeitraumDaten(z, 'monat', '2026-12').diagramme.km.at(-1).art, 'gemessen');
  const v = zeitraumDaten(B, 'jahr', '2026').diagramme.verbrauch;
  deepEq([v[9].art, v[11].art, v[0].wert], ['cupra', 'gemessen', null]);
});

test('Monat: die Diagramme zeigen die zwölf Monate bis zum gewählten', () => {
  const d = zeitraumDaten(B, 'monat', '2027-01');
  eq(d.diagramme.km.length, 12);
  eq(d.diagramme.km.at(-1).schluessel, '2027-01');
  eq(d.diagramme.preis.length, 6);
  deepEq(d.diagramme.preis[0], { datum: '2026-12-03', wert: 1.7, name: 'A' });
});

test('leere App: keine Zeiträume, keine Fehler', () => {
  for (const art of ['monat', 'jahr', 'alle']) {
    const d = zeitraumDaten(LEER, art);
    eq(d.leer, true);
  }
});

test('nur Tankvorgänge vor dem Stichtag: Monat und Jahr sind wählbar', () => {
  const z = { ...LEER, eintraege: [tank('2026-11-20', '10:00', 14300)] };
  const d = zeitraumDaten(z, 'monat');
  deepEq([d.schluessel, d.werte.anzahl, d.werte.km], ['2026-11', 1, null]);
  eq(zeitraumDaten(z, 'jahr').werte.km, null);
  eq(zeitraumDaten(z, 'alle').werte.km, null);
});

// ---------------------------------------------------------------- Diagramme
test('Achse: runde Schritte, höchstens vier Linien', () => {
  deepEq(achse(0), { bis: 1, schritt: 1, stellen: 0 });
  deepEq(achse(1800), { bis: 2000, schritt: 500, stellen: 0 });
  deepEq(achse(7.2), { bis: 8, schritt: 2, stellen: 0 });
  deepEq(achse(0.9), { bis: 1, schritt: 0.25, stellen: 2 });
  for (const x of [3, 11, 99, 100, 101, 259.66, 1499, 99999]) {
    const a = achse(x);
    ok(a.bis >= x && a.bis / a.schritt <= 5, JSON.stringify([x, a]));
  }
});

test('Säulen: Lücke ohne Säule, geschätzt schraffiert, Texte maskiert', () => {
  const s = saeulen({ werte: [{ schluessel: 'a', name: 'A&<', wert: 10, art: 'gemessen' }, { schluessel: 'b', name: 'B', wert: null, art: 'lücke' },
    { schluessel: 'c', name: 'C', wert: 5, art: 'geschätzt' }, { schluessel: 'd', name: 'D', wert: 0, art: 'gemessen' }], stellen: 0, einheit: 'km', titel: 'km & <je> Monat' });
  eq((s.match(/class="saeule /g) ?? []).length, 2);
  match(s, /class="saeule geschaetzt"[^>]*fill="url\(#/);
  match(s, /A&amp;&lt;/);
  match(s, /aria-label="km &amp; &lt;je&gt; Monat/);
  ok(!/NaN|undefined|Infinity/.test(s), s);
  ok(!/NaN/.test(saeulen({ werte: [], stellen: 0, einheit: '', titel: '' })));
});

test('Linie: ein Punkt, gleiche Tage und gleicher Preis ergeben kein NaN', () => {
  const p = (datum, wert) => ({ datum, wert, name: 'A' });
  for (const werte of [[], [p('2026-12-01', 1.7)], [p('2026-12-01', 1.7), p('2026-12-01', 1.7)], [p('2026-12-01', 1.7), p('2026-12-09', 1.8)]])
    ok(!/NaN|undefined|Infinity/.test(linie({ werte, stellen: 3, einheit: '€/l', titel: 'Preis' })), JSON.stringify(werte));
});

test('Linie je Monat: Lücken unterbrechen, laut Cupra ist hohl, Ausschnitt passend, gewählter Monat betont', () => {
  const m = (i, wert, art = 'gemessen') => ({ schluessel: `2027-${String(i).padStart(2, '0')}`, name: `Monat ${i}`, kurz: `M${i}`, wert, art });
  const werte = [m(1, 6.4, 'cupra'), m(2, 6.6), m(3, null, 'lücke'), m(4, 6.9), m(5, 6.8), m(6, null, 'lücke')];
  const s = linie({ werte, stellen: 1, einheit: 'l/100 km', titel: 'Verbrauch', gewaehlt: '2027-05' });
  eq((s.match(/<polyline class="linie"/g) ?? []).length, 2, 'zwei Stücke');
  deepEq([...s.matchAll(/points="([^"]*)"/g)].map(x => x[1].split(' ').length), [2, 2]);
  eq((s.match(/class="punkt unvollstaendig"/g) ?? []).length, 1);
  eq((s.match(/class="punkt"/g) ?? []).length, 3);
  match(s, /data-text="Monat 1: 6,4 l\/100 km, laut Cupra"/);
  match(s, /data-text="Monat 3: keine Daten"/);
  match(s, /class="skala gewaehlt"[^>]*>M5</);
  ok(!/>0<|>0,0</.test(s), 'die Achse beginnt nicht bei null');
  ok(!/NaN|undefined|Infinity/.test(s), s);
});
test('Linie je Monat: ein einzelner Wert zwischen Lücken ist ein Punkt, ohne Werte bleibt sie leer', () => {
  const m = (i, wert) => ({ schluessel: `2027-0${i}`, name: `Monat ${i}`, kurz: `M${i}`, wert, art: wert === null ? 'lücke' : 'gemessen' });
  const s = linie({ werte: [m(1, null), m(2, 6.6), m(3, null)], stellen: 1, einheit: 'l', titel: 'V' });
  eq((s.match(/polyline/g) ?? []).length, 0); eq((s.match(/class="punkt"/g) ?? []).length, 1);
  ok(!/NaN|undefined|Infinity/.test(s) && !/NaN|class="gitter"/.test(linie({ werte: [m(1, null)], stellen: 1, einheit: 'l', titel: 'V' })));
});
test('Linie je Monat: bei mehr als einem Jahr stehen nur Jahreszahlen an der Achse', () => {
  const reihe = n => Array.from({ length: n }, (_, i) => { const j = 2027 + Math.floor((i + 10) / 12), k = (i + 10) % 12 + 1; return { schluessel: `${j}-${String(k).padStart(2, '0')}`, name: 'x', kurz: 'Abc', wert: 6 + i % 3, art: 'gemessen' }; });
  const texte = s => [...s.matchAll(/class="skala" x="[^"]*" y="151"[^>]*>([^<]*)</g)].map(x => x[1]);
  deepEq(texte(linie({ werte: reihe(30), stellen: 1, einheit: 'l', titel: 'V' })), ['2028', '2029', '2030']);
  ok(texte(linie({ werte: reihe(300), stellen: 1, einheit: 'l', titel: 'V' })).length <= 9);
});
test('Alle: die Verbrauchskurve geht über die Monate, Säulen und Tabelle bleiben bei Jahren', () => {
  const d = zeitraumDaten(B, 'alle').diagramme;
  deepEq(d.kurve.map(x => x.schluessel), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
  deepEq(d.verbrauch.map(x => x.schluessel), ['2026', '2027']);
  const j = zeitraumDaten(B, 'jahr', '2026').diagramme;
  deepEq(j.kurve, j.verbrauch);
});

test('Hier tanken: setzt nur die Tankstelle und zählt als Vorschlag', () => {
  const S = { name: 'Shell', ort: 'Waldheim' }, B2 = { name: 'JET', ort: 'Neudorf' }, kurz = f => [f.tankstelle, f.ort, f.vorgeschlagen];
  const f = tippe(neuesFormular(JETZT), { km: '17400', liter: '30' }), g = setzeStelle(f, S, JETZT);
  deepEq(kurz(g), ['Shell', 'Waldheim', true]);
  deepEq({ ...g, tankstelle: '', ort: '', vorgeschlagen: false }, f);
  deepEq(kurz(pruefeVorschlag(g, B2, '2027-01-15')), ['Shell', 'Waldheim', true], 'der angefangene Eintrag behält sie');
  const leer = setzeStelle({ ...neuesFormular(JETZT), tankstelle: 'Von Hand', ort: 'Dort' }, S, JETZT);
  eq(unberuehrt(leer), true);
  deepEq(kurz(pruefeVorschlag(leer, B2, '2027-01-15')), ['JET', 'Neudorf', true], 'an einer anderen Tankstelle greift deren Vorschlag');
  const gestern = setzeStelle({ ...f, datum: '2027-01-14' }, S, JETZT);
  deepEq(kurz(pruefeVorschlag(gestern, B2, '2027-01-15')), ['Shell', 'Waldheim', false], 'im Eintrag von gestern bleibt sie stehen');
});
test('Formular: Datum und Uhrzeit in einem Satz', () => {
  const w = (datum, zeit) => wannText({ datum, zeit }, JETZT);
  deepEq([w('2027-01-15', '09:05'), w('2027-01-14', '09:05'), w('2027-01-13', '09:05'), w('2026-12-31', '09:05'), w('2027-01-15', ''), w('', '09:05'), w('', '')],
    ['Heute, 09:05', 'Gestern, 09:05', '13.01., 09:05', '31.12.2026, 09:05', 'Heute', 'Datum fehlt, 09:05', 'Datum fehlt']);
  eq(wannText({ datum: '2026-12-31', zeit: '23:50' }, new Date(2027, 0, 1, 0, 10)), 'Gestern, 23:50');
});
