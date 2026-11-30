// Füllt die Vorlage, lässt echtes Excel rechnen und speichern und vergleicht jede Zahl mit dem Rechenkern.
// Aufruf: node werkzeuge/excel-vergleich.mjs [ORDNER] [--fall NAME]   (steuert Microsoft Excel auf diesem Mac)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { befuelle } from '../docs/js/excel/befuellen.js';
import { jahresreihe, monatsreihe } from '../docs/js/kern/fahrdaten.js';
import { ausgaben } from '../docs/js/kern/ausgaben.js';
import { kennzahlen } from '../docs/js/kern/kennzahlen.js';
import { jeTankstelle, tankstatistik, tankzeilen } from '../docs/js/kern/tanken.js';
import { plusTage } from '../docs/js/kern/zahl.js';
import { BEISPIEL, EINTRAEGE, FAHRDATEN, LEER, STICHTAG, stand, tank } from '../tests/beispiel.mjs';

const pfad = p => fileURLToPath(new URL(p, import.meta.url));
const ohne = (id, z = BEISPIEL) => ({ ...z, eintraege: z.eintraege.filter(e => e.id !== id) });
const nurStaende = (...p) => ({ ...LEER, eintraege: p.map(([d, km]) => stand(d, km)) });

// Wiederholbarer Zufall, damit ein Fehlschlag nachgestellt werden kann.
function zufall(saat) {
  const r = () => { saat = (saat * 1664525 + 1013904223) % 4294967296; return saat / 4294967296; };
  const eintraege = [];
  let tag = plusTage('2026-10-15', Math.floor(r() * 80)), km = 12000 + Math.floor(r() * 3000);
  const n = 5 + Math.floor(r() * 120);
  for (let i = 0; i < n; i++) {
    if (r() < 0.25) eintraege.push(stand(tag, km));
    else {
      const liter = Math.round((5 + r() * 45) * 100) / 100, preis = Math.round((1.5 + r() * 0.5) * 1000) / 1000;
      eintraege.push(tank(tag, '12:00', km, { liter, preis, gesamt: Math.round(liter * preis * 100) / 100, voll: r() > 0.2, luecke: r() < 0.08, tankstelle: 'S' + Math.floor(r() * 5), ort: 'O' + Math.floor(r() * 2) }));
    }
    const weiter = 1 + Math.floor(r() * (r() < 0.1 ? 70 : 20));
    tag = plusTage(tag, weiter);
    km += 1 + Math.floor(weiter * r() * 90);
  }
  return { ...LEER, eintraege, fahrdaten: r() < 0.6 ? FAHRDATEN : LEER.fahrdaten };
}

const tausend = Array.from({ length: 1000 }, (_, i) => tank(plusTage('2026-12-01', i * 4), '08:00', 15000 + i * 310, { liter: 20 + (i % 17), preis: 1.6 + (i % 30) / 100, gesamt: Math.round((20 + (i % 17)) * (1.6 + (i % 30) / 100) * 100) / 100, voll: i % 4 !== 1, luecke: i % 60 === 9, tankstelle: 'S' + (i % 120) }));
const FAELLE = {
  beispiel: BEISPIEL, leer: LEER, 'ohne-stand-dezember': ohne('s1'), 'nur-cupra': { ...BEISPIEL, eintraege: [] },
  bruch: { ...BEISPIEL, eintraege: [stand('2026-12-01', 14000), stand('2027-01-01', 15000), stand('2027-02-01', 16500)] },
  luecke: nurStaende(['2027-01-01', 20000], ['2027-02-20', 22000], ['2027-04-07', 25000]),
  prognose: { ...BEISPIEL, eintraege: EINTRAEGE.filter(e => e.datum <= '2026-12-14') },
  jahre: nurStaende(['2027-01-01', 20000], ['2027-02-01', 21000], ['2027-12-26', 31600], ['2028-01-10', 32200], ['2028-02-01', 34000], ['2029-01-01', 47000], ['2030-01-01', 59000], ['2030-03-01', 62000]),
  'vor-dem-stichtag': { ...BEISPIEL, eintraege: [...EINTRAEGE, tank('2026-11-20', '10:00', 14300, { liter: 33, gesamt: 56.1 })] },
  sonderzeichen: { ...BEISPIEL, eintraege: EINTRAEGE.map((e, i) => (e.art === 'tank' ? { ...e, tankstelle: ['Öl & Söhne <Süd>', '*', '=1+1', '>5', '_x0041_', 'ÖL & SÖHNE <SÜD>'][i % 6] } : e)) },
  tausend: { ...LEER, eintraege: tausend },
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(n => ['zufall-' + n, zufall(n * 7919)])),
};

const osa = (...zeilen) => execFileSync('osascript', zeilen.flatMap(z => ['-e', z]), { encoding: 'utf8' }).trim();
const warte = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export function durchExcel(datei, ...befehle) {
  const name = datei.split('/').at(-1);
  execFileSync('open', ['-g', '-a', 'Microsoft Excel', datei]);
  for (let i = 0; ; i++) {
    if (osa('tell application "Microsoft Excel" to get name of every workbook').split(', ').includes(name)) break;
    if (i > 60) throw new Error('Excel hat die Datei nicht geöffnet: ' + name);
    warte(500);
  }
  const ich = `workbook "${name}"`;
  return osa('tell application "Microsoft Excel"', 'set display alerts to false', 'calculate', ...befehle, `save ${ich}`, `close ${ich} saving no`, 'set display alerts to true', 'end tell');
}
const werteAus = datei => JSON.parse(execFileSync('python3', [pfad('../tests/hilfe/namen.py'), datei, 'werte'], { encoding: 'utf8', maxBuffer: 1e8 }));

function vergleiche(fall, zustand, ist) {
  const fehler = [];
  let anzahl = 0;
  const pruef = (wo, a, b) => {
    anzahl++;
    const l = x => (x === null || x === undefined || x === '' ? null : x);
    const x = l(a), y = l(b);
    if (!(x === y || (typeof x === 'number' && typeof y === 'number' && Math.abs(x - y) <= 1e-6))) fehler.push(`${fall} ${wo}: Excel ${JSON.stringify(x)}, App ${JSON.stringify(y)}`);
  };
  const n = ist.namen, d = x => (x ? x.slice(0, 10) : null);
  const spalte = (name, soll, um = x => x) => { for (let i = 0; i < n[name].length; i++) pruef(`${name}[${i}]`, um(n[name][i]), soll[i] ?? null); };
  const zeilen = tankzeilen(zustand.eintraege), monate = monatsreihe(zustand), jahre = jahresreihe({ ...zustand, monate }), k = kennzahlen(zustand);
  for (const f of ['strecke', 'verbrauch', 'kosten100', 'abschnittKm']) spalte('aus_tb_' + f, zeilen.map(z => z[f]));
  for (const [p, art, um] of [['sm', 'monat', x => d(x)?.slice(0, 7)], ['sj', 'jahr', x => (x ? String(x) : null)]]) {
    const soll = new Map(tankstatistik(zeilen, art).map(x => [x.zeitraum, x]));
    n[`aus_${p}_zeitraum`].forEach((z, i) => {
      const s = soll.get(um(z));
      for (const f of ['anzahl', 'liter', 'kosten', 'schnitt', 'min', 'max', 'verbrauch', 'kosten100']) pruef(`aus_${p}_${f} ${um(z)}`, n[`aus_${p}_${f}`][i], s ? s[f] : f === 'anzahl' && um(z) ? 0 : null);
      soll.delete(um(z));
    });
    pruef(`${p} fehlende Zeiträume`, soll.size, 0);
  }
  const geld = ausgaben(zustand);
  for (const [p, reihe, um] of [['am', geld.monate, x => d(x)?.slice(0, 7) ?? null], ['aj', geld.jahre, x => (x ? String(x) : null)]]) {
    spalte(`aus_${p}_zeitraum`, reihe.map(x => x.zeitraum), um);
    for (const f of ['kosten', 'liter', 'verbraucht']) spalte(`aus_${p}_${f}`, reihe.map(x => x[f]));
  }
  for (const f of ['kosten', 'liter', 'verbraucht']) pruef('gesamt ' + f, n['aus_ag_' + f][0], geld.gesamt[f]);
  const orte = jeTankstelle(zeilen).slice(0, 100);
  for (const f of ['anzahl', 'liter', 'schnitt']) spalte('aus_ts_' + f, orte.map(o => o[f]));
  spalte('aus_ts_zuletzt', orte.map(o => o.zuletzt), d);
  spalte('aus_fd_km', monate.map(m => m.km)); spalte('aus_fd_protag', monate.map(m => m.proTag)); spalte('aus_fd_verbrauch', monate.map(m => m.verbrauch));
  for (const [x, f] of [['km', 'km'], ['schnitt', 'schnittMonat'], ['vorjahr', 'vorjahr'], ['prognose', 'prognose']]) spalte('aus_fj_' + x, jahre.map(j => j[f]));
  spalte('aus_fj_stark', jahre.map(j => j.staerkster?.monat ?? null), x => d(x)?.slice(0, 7) ?? null);
  spalte('aus_fj_schwach', jahre.map(j => j.schwaechster?.monat ?? null), x => d(x)?.slice(0, 7) ?? null);
  spalte('aus_fj_starkkm', jahre.map(j => j.staerkster?.km ?? null)); spalte('aus_fj_schwachkm', jahre.map(j => j.schwaechster?.km ?? null));
  spalte('aus_fj_art', jahre.map(j => (j.kennzeichen === 'läuft' && j.prognose === null ? 'noch keine Prognose' : j.prognoseArt ? 'hochgerechnet auf 12 Monate' : null)));
  for (const f of ['kmJahr', 'prognose', 'verbrauch', 'schnittpreis', 'kosten', 'kostenJahr', 'kosten100']) pruef(f, n['aus_' + f][0], k[f]);
  pruef('stand', n.ue_stand[0], k.stand); pruef('standDatum', d(n.ue_datum[0]), k.standDatum);
  const texte = zeilen.map(z => z.tankstelle);
  spalte('tb_station', texte);
  // Fehlerwerte sind nur in den versteckten Diagrammspalten erlaubt (#N/A).
  const boese = Object.entries(n).filter(([, w]) => w.some(x => typeof x === 'string' && /^#/.test(x)));
  pruef('Fehlerwerte', boese.map(b => b[0]).join(' ') || null, null);
  return { anzahl, fehler };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const nur = process.argv.includes('--fall') ? process.argv[process.argv.indexOf('--fall') + 1] : null;
  const angegeben = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
  const ordner = angegeben ?? mkdtempSync(join(tmpdir(), 'tankbuch-excel-'));
  mkdirSync(ordner, { recursive: true });
  const vorlage = new Uint8Array(readFileSync(pfad('../docs/vorlage/Tankbuch.xlsx')));
  let abweichungen = 0, verglichen = 0;
  for (const [name, z] of Object.entries(FAELLE)) {
    if (nur && name !== nur) continue;
    const datei = join(ordner, `tankbuch-${name}.xlsx`);
    writeFileSync(datei, await befuelle(vorlage, { ...z, stichtag: STICHTAG }));
    durchExcel(datei);
    const { anzahl, fehler } = vergleiche(name, z, werteAus(datei));
    verglichen += anzahl; abweichungen += fehler.length;
    console.log(`${name}: ${anzahl} Werte, ${fehler.length} Abweichungen`);
    for (const f of fehler.slice(0, 12)) console.log('   ' + f);
  }
  console.log(`Zusammen: ${verglichen} Werte, ${abweichungen} Abweichungen`);
  if (!angegeben) rmSync(ordner, { recursive: true });
  process.exit(abweichungen ? 1 : 0);
}
