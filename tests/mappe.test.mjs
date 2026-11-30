import { test, before } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq, ok, rejects, throws } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { entpacken, packen } from '../docs/js/excel/zip.js';
import { oeffne, MappeFehler } from '../docs/js/excel/mappe.js';

const ordner = mkdtempSync(join(tmpdir(), 'tankbuch-'));
const datei = (n, b) => { const p = join(ordner, n); if (b) writeFileSync(p, b); return p; };
const python = (skript, ...a) => execFileSync('python3', [new URL('./hilfe/' + skript, import.meta.url).pathname.replaceAll('%20', ' '), ...a], { encoding: 'utf8' });
const lies = (bytes, ...bereiche) => JSON.parse(python('lesen.py', datei('aus.xlsx', bytes), ...bereiche));
const spalte = r => r.map(x => x[0]);
const text = async (bytes, teil) => new TextDecoder().decode((await entpacken(bytes)).get(teil));
const art = a => e => e instanceof MappeFehler && e.art === a;
const V = {};
before(() => { for (const v of ['normal', 'umbenannt', 'excel']) { python('mappe-bauen.py', datei(v + '.xlsx'), v); V[v] = new Uint8Array(readFileSync(datei(v + '.xlsx'))); } });
async function geschrieben(bytes, werte) {
  const m = await oeffne(bytes);
  for (const [n, w] of Object.entries(werte)) m.schreibe(n, w);
  return m.speichere();
}

test('ZIP: auspacken und einpacken erhält Namen, Reihenfolge und Inhalt', async () => {
  const a = await entpacken(V.normal), b = await entpacken(await packen(a));
  deepEq([...b.keys()], [...a.keys()]);
  for (const [n, d] of a) deepEq([...b.get(n)], [...d], n);
  const leer = new Map([['a.txt', new Uint8Array()], ['ü/ö.txt', new TextEncoder().encode('äöü€😀')]]);
  deepEq(await entpacken(await packen(leer)), leer);
});

test('ZIP: keine ZIP-Datei, abgeschnitten oder verfälscht → kaputt', async () => {
  await rejects(entpacken(new TextEncoder().encode('kein zip')), art('kaputt'));
  await rejects(entpacken(new Uint8Array()), art('kaputt'));
  await rejects(entpacken(V.normal.slice(0, -40)), art('kaputt'));
  await rejects(entpacken(V.normal.slice(0, 3000)), art('kaputt'));
  const falsch = V.normal.slice();
  for (let i = 60; i < 90; i++) falsch[i] ^= 255;
  await rejects(entpacken(falsch), art('kaputt'));
  await rejects(oeffne(new TextEncoder().encode('kein zip')), art('kaputt'));
  await rejects(oeffne(await packen(new Map([['a.txt', new Uint8Array(3)]]))), art('kaputt'));
});

test('Werte stehen drin, alles andere bleibt byte-gleich', async () => {
  const neu = await geschrieben(V.normal, { p_wert: [46357, 2.5, null, 4], p_text: ['eins', null, 'drei'] });
  const l = lies(neu, 'Daten!B2:B7', 'Daten!C2:C7', 'Daten!E4:E4', 'Daten!D2:D2', 'Daten!B10:B10', 'Daten!B1:B1');
  eq(spalte(l['Daten!B2:B7'])[0], '2026-12-01T00:00:00');
  deepEq(spalte(l['Daten!C2:C7']), ['eins', null, 'drei', null, null, null]);
  eq(l['Daten!E4:E4'][0][0], 'Notiz daneben');
  eq(l['Daten!D2:D2'][0][0], '=B2*2');
  eq(l['Daten!B10:B10'][0][0], '=SUM(B2:B7)');
  eq(l['Daten!B1:B1'][0][0], 'Wert');
  eq(l.diagramme, 1);
  const a = await entpacken(V.normal), b = await entpacken(neu);
  deepEq([...b.keys()], [...a.keys()]);
  for (const [n, d] of a) if (!['xl/worksheets/sheet1.xml', 'xl/workbook.xml'].includes(n)) deepEq([...b.get(n)], [...d], n);
});

test('Excel rechnet beim Öffnen neu, auch wenn das Merkmal fehlte', async () => {
  for (const v of ['normal', 'excel']) {
    const wb = await text(await geschrieben(V[v], { p_wert: [1] }), 'xl/workbook.xml');
    eq(wb.match(/<calcPr\b[^>]*>/g).length, 1);
    ok(/<calcPr\b[^>]*fullCalcOnLoad="1"/.test(wb));
  }
  const teile = await entpacken(V.normal);
  teile.set('xl/workbook.xml', new TextEncoder().encode((await text(V.normal, 'xl/workbook.xml')).replace(/<calcPr[^>]*>/, '')));
  ok((await text(await geschrieben(await packen(teile), { p_wert: [1] }), 'xl/workbook.xml')).includes('</definedNames><calcPr fullCalcOnLoad="1"/>'));
});

test('Text mit Sonderzeichen kommt unverändert an', async () => {
  const w = ['Öl & Söhne <Süd> "A" \'B\' ß😀', '  vorn und hinten  ', '=1+1', 'a_b_x', 'Zeile 1\nZeile 2', '0815'];
  deepEq(spalte(lies(await geschrieben(V.normal, { p_text: w }), 'Daten!C2:C7')['Daten!C2:C7']), w);
  // openpyxl löst „_x005F_“ in Direkttexten nicht auf, Excel schon: deshalb Blick ins XML.
  ok((await text(await geschrieben(V.normal, { p_text: ['_x0041_ bleibt'] }), 'xl/worksheets/sheet1.xml')).includes('>_x005F_x0041_ bleibt<'));
  const steuer = await geschrieben(V.normal, { p_text: ['a\u0000b\u0007c\ud800d'] });
  eq(lies(steuer, 'Daten!C2:C2')['Daten!C2:C2'][0][0], 'abcd');
});

test('kürzere Liste leert die restlichen Zeilen', async () => {
  const voll = await geschrieben(V.normal, { p_wert: [1, 2, 3, 4, 5, 6], p_text: ['a', 'b', 'c', 'd', 'e', 'f'] });
  const l = lies(await geschrieben(voll, { p_wert: [9], p_text: [] }), 'Daten!C2:C7');
  deepEq(spalte(l['Daten!C2:C7']), [null, null, null, null, null, null]);
  eq((await text(await geschrieben(voll, { p_wert: [9] }), 'xl/worksheets/sheet1.xml')).match(/<c r="B[2-7]"[^>]*><v>/g).length, 1);
});

test('Stil einer Zelle bleibt', async () => {
  const l = lies(await geschrieben(V.normal, { p_wert: [46357] }), 'Daten!B2:B7');
  deepEq(spalte(l['Daten!B2:B7 Format']), Array(6).fill('dd.mm.yyyy'));
});

test('umbenanntes Blatt, eingefügte Spalte, zusätzliches Blatt: Bereich wird gefunden', async () => {
  const l = lies(await geschrieben(V.umbenannt, { p_wert: [46357], p_text: ['neu'] }), 'Liste & Co!C2:C2', 'Liste & Co!D2:D3', 'Eigenes!A1:A1');
  eq(l['Liste & Co!C2:C2'][0][0], '2026-12-01T00:00:00');
  deepEq(spalte(l['Liste & Co!D2:D3']), ['neu', null]);
  eq(l['Eigenes!A1:A1'][0][0], 'selbst angelegt');
});

test('leere und fehlende Zeilen, Zellen ohne Inhalt oder Adresse, wie Excel sie schreibt', async () => {
  const neu = await geschrieben(V.excel, { p_wert: [1, 2, 3, 4, 5, 6], p_text: ['a', 'b', 'c', 'd', 'e', 'f'], p_einzeln: [77] });
  const l = lies(neu, 'Daten!C2:C7', 'Daten!F20:F20', 'Daten!B10:B10');
  deepEq(spalte(l['Daten!C2:C7']), ['a', 'b', 'c', 'd', 'e', 'f']);
  eq(l['Daten!F20:F20'][0][0], 77);
  eq(l['Daten!B10:B10'][0][0], '=SUM(B2:B7)');
  const x = await text(neu, 'xl/worksheets/sheet1.xml');
  deepEq([...x.matchAll(/<row\b[^>]*\br="(\d+)"/g)].map(m => +m[1]), [1, 2, 3, 4, 5, 6, 7, 10, 20]);
  deepEq([...x.matchAll(/<c\b[^>]*\br="([A-Z]+)5"/g)].map(m => m[1]), ['B', 'C']);
  eq((x.match(/<c r="C3"/g) ?? []).length, 1);
});

test('Fehler: voll, bereich-fehlt, unbrauchbarer Wert', async () => {
  const m = await oeffne(V.normal);
  eq(m.laenge('p_wert'), 6); eq(m.laenge('p_einzeln'), 1);
  throws(() => m.schreibe('p_wert', Array(7).fill(1)), art('voll'));
  for (const n of ['gibtsnicht', 'p_kaputt', 'p_zwei_spalten', 'p_formel']) throws(() => m.schreibe(n, [1]), art('bereich-fehlt'), n);
  throws(() => m.schreibe('p_wert', [NaN]));
  throws(() => m.schreibe('p_wert', [{}]));
});

test('zweimal dasselbe schreiben ergibt denselben Inhalt', async () => {
  const w = { p_wert: [1, 2], p_text: ['a & b'] };
  const a = await geschrieben(V.excel, w), b = await geschrieben(a, w);
  for (const t of ['xl/worksheets/sheet1.xml', 'xl/workbook.xml']) eq(await text(a, t), await text(b, t));
});
