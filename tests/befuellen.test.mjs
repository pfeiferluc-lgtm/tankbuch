import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq, ok, rejects } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { befuelle } from '../docs/js/excel/befuellen.js';
import { entpacken, MappeFehler } from '../docs/js/excel/zip.js';
import { BEISPIEL as B, LEER, tank, stand, geloescht, EINTRAEGE } from './beispiel.mjs';

const pfad = p => fileURLToPath(new URL(p, import.meta.url));
const VORLAGE = new Uint8Array(readFileSync(pfad('../docs/vorlage/Tankbuch.xlsx')));
const ordner = mkdtempSync(join(tmpdir(), 'tankbuch-'));
const JETZT = new Date(2027, 0, 9, 12, 30);
let nr = 0;
function lies(bytes) {
  const p = join(ordner, `b${++nr}.xlsx`);
  writeFileSync(p, bytes);
  return JSON.parse(execFileSync('python3', [pfad('./hilfe/namen.py'), p], { encoding: 'utf8', maxBuffer: 1e8 }));
}
const gefuellt = async (z, v = VORLAGE) => lies(await befuelle(v, z, JETZT));
const ohneLeere = r => r.filter(x => x !== null);
const tag = d => d + 'T00:00:00';

test('befüllte Vorlage: alle Bereiche enthalten die Beispielwerte', async () => {
  const { namen: n } = await gefuellt(B);
  deepEq(ohneLeere(n.tb_datum), ['2026-12-03', '2026-12-10', '2026-12-14', '2026-12-22', '2026-12-29', '2027-01-09'].map(tag));
  deepEq(ohneLeere(n.tb_zeit), ['18:00:00', '08:00:00', '19:30:00', '12:00:00', '17:15:00', '12:00:00']);
  deepEq(ohneLeere(n.tb_station), ['A', 'B', 'A', 'A', 'B', 'A']);
  deepEq(ohneLeere(n.tb_ort)[1], 'Bstadt');
  deepEq(ohneLeere(n.tb_km), [14800, 15200, 15500, 15900, 16400, 16990]);
  deepEq(ohneLeere(n.tb_liter), [40, 20, 29, 25, 36, 41.3]);
  deepEq(ohneLeere(n.tb_preis), [1.7, 1.8, 1.7, 1.72, 1.76, 1.75]);
  deepEq(ohneLeere(n.tb_gesamt), [68, 36, 49.3, 43, 63.36, 72.28]);
  deepEq(ohneLeere(n.tb_voll), ['ja', 'nein', 'ja', 'ja', 'ja', 'ja']);
  deepEq(n.tb_luecke.slice(0, 6), [null, null, null, 'ja', null, null]);
  deepEq(ohneLeere(n.ts_station), ['A', 'B']);
  deepEq(ohneLeere(n.ts_ort), ['Adorf', 'Bstadt']);
  deepEq(ohneLeere(n.fd_monat), ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01'].map(tag));
  deepEq(n.fd_anfang.slice(0, 6), [null, 11900, 12050, 13300, 14690, 16490]);
  deepEq(n.fd_ende.slice(0, 6), [null, 12050, 13300, 14690, 16490, 16990]);
  deepEq(n.fd_direkt.slice(0, 6), [1100, null, null, null, null, null]);
  deepEq(n.fd_tage.slice(0, 6), [31, 3, 31, 30, 31, 8]);
  deepEq(n.fd_cupra.slice(0, 6).map(x => x && Math.round(x * 1e9) / 1e9), [6.4, null, 6.48, null, null, null]);
  deepEq(ohneLeere(n.fd_herkunft), ['Cupra', 'Cupra', 'Cupra', 'Cupra', 'App', 'App']);
  deepEq(n.fd_kennzeichen.slice(0, 6), [null, 'Teilmonat', 'geschätzt', 'geschätzt', null, 'läuft']);
  deepEq(ohneLeere(n.fj_jahr), [2026, 2027]);
  deepEq(n.fj_anfang.slice(0, 2), [11900, 16490]);
  deepEq(n.fj_ende.slice(0, 2), [16490, 16990]);
  deepEq(n.fj_zusatz.slice(0, 2), [1100, null]);
  deepEq(n.fj_tage.slice(0, 2), [95, 8]);
  deepEq(n.fj_kennzeichen.slice(0, 2), ['Teiljahr', 'läuft']);
  deepEq(ohneLeere(n.ms_datum), [tag('2026-12-01'), tag('2027-01-01')]);
  deepEq(ohneLeere(n.ms_km), [14690, 16490]);
  deepEq(ohneLeere(n.cu_km), [11900, 12100, 13020, 13500, 14600]);
  deepEq(ohneLeere(n.cz_verbrauch), [6.4, 6, 9.9, 6.8]);
  deepEq(ohneLeere(n.cz_bis), ['2026-08-31', '2026-10-15', '2026-10-12', '2026-10-31'].map(tag));
  deepEq([n.ue_stand[0], n.ue_datum[0], n.ue_aktualisiert[0]], [16990, tag('2027-01-09'), '2027-01-09T12:30:00']);
  deepEq(n.stichtag[0], tag('2026-12-01'));
});

test('ignorierte Cupra-Stände und Werte nach dem Stichtag', async () => {
  const z = { ...B, fahrdaten: { ...B.fahrdaten, staende: [...B.fahrdaten.staende, { datum: '2026-10-20', km: 50000, quelle: 'Screenshot', ignoriert: true }] } };
  const { namen: n } = await gefuellt(z);
  eq(n.cu_ignoriert[n.cu_km.indexOf(50000)], 'ignoriert');
  eq(n.cu_quelle[n.cu_km.indexOf(50000)], 'Screenshot');
});

test('Formelzellen und Diagrammteile der Vorlage bleiben beim Befüllen unverändert', async () => {
  const neu = await befuelle(VORLAGE, B, JETZT), a = await entpacken(VORLAGE), b = await entpacken(neu);
  deepEq([...b.keys()], [...a.keys()]);
  for (const [n, d] of a) if (!/^xl\/(worksheets\/sheet\d+|workbook)\.xml$/.test(n)) ok(Buffer.compare(Buffer.from(d), Buffer.from(b.get(n))) === 0, n);
  const vorher = lies(VORLAGE), nachher = lies(neu);
  deepEq(nachher.formeln, vorher.formeln);
  eq(nachher.diagramme, 7);
  deepEq(nachher.namensliste, vorher.namensliste);
});

test('befüllen, ändern, wieder befüllen: gelöschte Einträge verschwinden', async () => {
  const einmal = await befuelle(VORLAGE, B, JETZT);
  const { namen: n } = lies(await befuelle(einmal, { ...B, eintraege: EINTRAEGE.map(e => (e.id === 't6' ? geloescht(e) : e)) }, JETZT));
  deepEq(ohneLeere(n.tb_km), [14800, 15200, 15500, 15900, 16400]);
  eq(n.ue_stand[0], 16490);
  deepEq(lies(await befuelle(einmal, B, JETZT)), lies(einmal));
});

const viele = n => Array.from({ length: n }, (_, i) => tank(`20${27 + Math.floor(i / 200)}-${String(1 + Math.floor((i % 200) / 17)).padStart(2, '0')}-${String(1 + (i % 17)).padStart(2, '0')}`, '08:00', 20000 + i * 100));
test('1.000 Tankvorgänge passen, 1.001 → voll', async () => {
  eq(ohneLeere((await gefuellt({ ...LEER, eintraege: viele(1000) })).namen.tb_km).length, 1000);
  await rejects(befuelle(VORLAGE, { ...LEER, eintraege: viele(1001) }), e => e instanceof MappeFehler && e.art === 'voll');
});

test('mehr als 100 Tankstellen: die häufigsten 100 stehen einzeln da', async () => {
  const z = { ...LEER, eintraege: viele(150).map((e, i) => ({ ...e, tankstelle: 'S' + (i % 120) })) };
  eq(ohneLeere((await gefuellt(z)).namen.ts_station).length, 100);
});

test('leerer Zustand ergibt eine gültige Datei', async () => {
  const { namen: n, diagramme } = await gefuellt(LEER);
  for (const [name, werte] of Object.entries(n)) if (/^(tb|ts|fd|fj|ms|cu|cz)_/.test(name) || /^ue_(stand|datum)/.test(name)) deepEq(ohneLeere(werte), [], name);
  eq(diagramme, 7);
});

test('keine Koordinaten, keine Fahrgestellnummer', async () => {
  const z = { ...B, eintraege: [...EINTRAEGE.map(e => ({ ...e, breite: 50.12345, laenge: 7.12345, vin: 'VSSZZZKM1PR012345' }))] };
  const { namen, zellen } = await gefuellt(z);
  for (const v of [...Object.values(namen).flat(), ...zellen]) if (typeof v === 'string' && !v.startsWith('=')) {
    ok(!/\d+[.,]\d{4,}/.test(v.replace(/\b\d\d\.\d\d\.\d{4}\b/g, '')), v);   // ein Datum ist keine Koordinate
    ok(!/\b[A-HJ-NPR-Z0-9]{17}\b/.test(v), v);
  }
});

test('Monatsstände vor dem Stichtag stehen in der Liste', async () => {
  const { namen: n } = await gefuellt({ ...LEER, eintraege: [stand('2026-11-30', 14600)] });
  deepEq(ohneLeere(n.ms_km), [14600]);
  deepEq(ohneLeere(n.fd_monat), []);
});

const VON_EXCEL = pfad('./hilfe/von-excel.xlsx');
test('erneutes Befüllen einer von Excel gespeicherten Datei', { skip: existsSync(VON_EXCEL) ? false : 'Datei entsteht bei der Excel-Prüfung' }, async () => {
  const bytes = new Uint8Array(readFileSync(VON_EXCEL)), vorher = lies(bytes), nachher = lies(await befuelle(bytes, { ...B, eintraege: EINTRAEGE.filter(e => e.id !== 't6') }, JETZT));
  deepEq(ohneLeere(nachher.namen.tb_km), [14800, 15200, 15500, 15900, 16400]);
  deepEq(nachher.formeln, vorher.formeln);
  eq(nachher.diagramme, vorher.diagramme);
  deepEq(nachher.blaetter, vorher.blaetter);
  ok(nachher.blaetter.includes('Meine Statistik') && nachher.blaetter.includes('Meine Notizen'));
  for (const t of ['Reifen gewechselt', 'Notiz neben den Daten', '=SUM(Tankbuch!I:I)']) ok([...nachher.zellen, ...Object.values(nachher.formeln)].includes(t), t);
});

// Echtes Excel wertet EXACT(Bereich; …) innerhalb von SUMPRODUCT(MAX(…)) nicht als Matrix aus und liefert 0.
test('die Vorlage enthält keine Formel, die nur der Nachrechner versteht', () => {
  deepEq(lies(VORLAGE).formeln && Object.values(lies(VORLAGE).formeln).flat().filter(f => /SUMPRODUCT\((MAX|MIN|IF)\(/.test(String(f))).slice(0, 3), []);
});

test('die Vorlage hat ein Blatt „Ausgaben“ mit Monat, Jahr und Gesamt', () => {
  const { namen, blaetter } = lies(VORLAGE);
  deepEq(blaetter.slice(0, 3), ['Übersicht', 'Ausgaben', 'Tankbuch']);
  for (const p of ['am', 'aj', 'ag']) for (const f of ['kosten', 'liter', 'verbraucht']) ok(namen[`aus_${p}_${f}`], `aus_${p}_${f}`);
  ok(namen.aus_am_zeitraum.length === 144 && namen.aus_aj_zeitraum.length === 15 && namen.aus_ag_kosten.length === 1);
});

test('Preisdiagramm beschriftet Tage, nicht mehrmals denselben Monat', async () => {
  const teile = await entpacken(VORLAGE), text = x => new TextDecoder().decode(x);
  const alle = [...(teile.entries?.() ?? Object.entries(teile))].filter(([n]) => /charts\/chart\d+\.xml$/.test(n)).map(([, b]) => text(b.daten ?? b));
  const preis = alle.filter(x => x.includes('Preis je Liter'));
  eq(preis.length, 1);
  ok(/numFmt formatCode="dd\.mm\.yy"/.test(preis[0]), preis[0].match(/numFmt formatCode="[^"]*"/g)?.join());
});

test('Excel erwähnt keine Cupra-Daten: Blatt ausgeblendet, kein sichtbarer Text', async () => {
  const { zellen } = lies(VORLAGE);
  deepEq(zellen.filter(z => typeof z === 'string' && !z.startsWith('=') && /Cupra-(App|Daten gelten)|gelten die Cupra/.test(z)), []);
  const teile = await entpacken(VORLAGE), b = [...(teile.entries?.() ?? Object.entries(teile))].find(([n]) => n === 'xl/workbook.xml')[1];
  ok(/<sheet name="Cupra-Daten"[^>]*state="hidden"/.test(new TextDecoder().decode(b.daten ?? b)));
});
