// Baut docs/daten/angaben.json aus OpenStreetMap (Overpass), je Bundesland: was Tankstellen annehmen und ob es einen Tankautomaten gibt.
// Aufruf: node werkzeuge/angaben-holen.mjs holen ORDNER | bauen ORDNER [STAND]
// © OpenStreetMap-Mitwirkende, Lizenz ODbL.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ausOsm, KARTEN, packeAngaben } from '../docs/js/kern/angaben.js';
import { markeVon } from '../docs/js/kern/marken.js';
import { abfrage, frage, LAENDER, leseCsv } from './tankstellen-holen.mjs';

const QUELLE = '© OpenStreetMap-Mitwirkende, Lizenz ODbL 1.0';
const ARTEN = ['cash', 'girocard', 'debit_cards', 'credit_cards', 'visa', 'mastercard', 'contactless', 'app', ...KARTEN];
export const SPALTEN = ['name', 'brand', 'operator', 'access', 'disused', 'abandoned', 'automated', 'opening_hours', ...ARTEN.map(a => `payment:${a}`)];
export const anfrage = land => abfrage('tankstellen', land, SPALTEN);
export const lies = text => leseCsv('tankstellen', text, SPALTEN);

export function baue(zeilen, stand) {
  const offen = zeilen.filter(({ lat, lon, tags: t }) => Number.isFinite(lat) && Number.isFinite(lon) && !['private', 'no'].includes(t.access) && t.disused !== 'yes' && t.abandoned !== 'yes');
  const { format, ...rest } = packeAngaben(offen.map(({ lat, lon, tags: t }) => ({ lat, lon, marke: markeVon(t.brand, t.name || t.operator).art, ...ausOsm(t) })), stand);
  return JSON.stringify({ format, quelle: QUELLE, ...rest });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [was, ordner, stand] = process.argv.slice(2), datei = l => join(ordner, `angaben-${l}.json`);
  if (was === 'holen') {
    mkdirSync(ordner, { recursive: true });
    for (const l of LAENDER) {
      if (existsSync(datei(l))) continue;
      const e = await frage(anfrage(l), lies);
      writeFileSync(datei(l), JSON.stringify(e));
      console.log(`${l}: ${e.length}`);
    }
  } else if (was === 'bauen') {
    const text = baue(LAENDER.flatMap(l => JSON.parse(readFileSync(datei(l), 'utf8'))), stand ?? new Date().toISOString().slice(0, 10));
    writeFileSync(new URL('../docs/daten/angaben.json', import.meta.url), text + '\n');
    console.log(`${JSON.parse(text).liste.length} Tankstellen, ${Math.round(text.length / 1024)} KB`);
  } else console.log('holen ORDNER | bauen ORDNER [STAND]');
}
