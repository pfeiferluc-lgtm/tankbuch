// Baut docs/daten/tankstellen.json aus OpenStreetMap (Overpass), je Bundesland.
// Aufruf: node werkzeuge/tankstellen-holen.mjs zaehlen | holen ORDNER | bauen ORDNER
// © OpenStreetMap-Mitwirkende, Lizenz ODbL.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LAENDER = ['BW', 'BY', 'BE', 'BB', 'HB', 'HH', 'HE', 'MV', 'NI', 'NW', 'RP', 'SL', 'SN', 'ST', 'SH', 'TH'];
const SERVER = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const METER = 111195, DOPPELT = 100;

const sauber = t => (t ?? '').replace(/\s+/g, ' ').trim();
const abstand = (a, b) => Math.hypot((a.lat - b.lat) * METER, (a.lon - b.lon) * METER * Math.cos(a.lat * Math.PI / 180));

// Raster mit 0,1 Grad Kantenlänge, damit die Suche nach dem nächsten Ort schnell bleibt.
function naechsterOrt(orte) {
  const raster = new Map(), feld = (lat, lon) => `${Math.floor(lat * 10)}|${Math.floor(lon * 10)}`;
  for (const o of orte) { const k = feld(o.lat, o.lon); if (!raster.has(k)) raster.set(k, []); raster.get(k).push(o); }
  return p => {
    for (let r = 1; r <= 40; r++) {
      let bester = null, weite = Infinity;
      for (let i = -r; i <= r; i++) for (let k = -r; k <= r; k++) for (const o of raster.get(feld(p.lat + i / 10, p.lon + k / 10)) ?? []) { const m = abstand(p, o); if (m < weite) { weite = m; bester = o; } }
      if (bester && (weite <= r * 6500 || r > 5)) return bester.name;
    }
    return '';
  };
}

export function packe(elemente, orte, stand) {
  const ort = naechsterOrt(orte), namen = [], ortsnamen = [], nrName = new Map(), nrOrt = new Map(), nr = (wert, liste, karte) => { if (!karte.has(wert)) { karte.set(wert, liste.length); liste.push(wert); } return karte.get(wert); };
  const stationen = [], gleiche = new Map();
  for (const e of elemente) {
    const t = e.tags ?? {}, p = e.center ?? e, name = sauber(t.name) || sauber(t.brand) || sauber(t.operator);
    if (!name || ['private', 'no'].includes(t.access) || t.disused === 'yes' || t.abandoned === 'yes' || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
    const s = { name, ort: sauber(t['addr:city']) || ort(p), lat: p.lat, lon: p.lon };
    const vorher = gleiche.get(name) ?? [];
    if (vorher.some(v => abstand(v, s) < DOPPELT)) continue;
    gleiche.set(name, [...vorher, s]);
    stationen.push(s);
  }
  return { format: 'tankstellen-1', stand, namen, orte: ortsnamen, liste: stationen.map(s => [Math.round(s.lat * 1e4), Math.round(s.lon * 1e4), nr(s.name, namen, nrName), nr(s.ort, ortsnamen, nrOrt)]) };
}

// Nur die nötigen Spalten. Die letzte Zeile nennt die Anzahl, denn bei CSV bricht Overpass ohne Fehlermeldung ab.
const SPALTEN = { tankstellen: ['name', 'brand', 'operator', 'access', 'disused', 'abandoned', 'addr:city'], orte: ['name'] };
const FILTER = { tankstellen: 'nwr[amenity=fuel](area.a)', orte: 'node[place~"^(city|town|village)$"][name](area.a)' };
export const abfrage = (art, land, spalten = SPALTEN[art]) => `[out:csv(::lat,::lon,${spalten.map(x => (x.includes(':') ? `"${x}"` : x)).join(',')},::count;false;"\\t")][timeout:280];area["ISO3166-2"="DE-${land}"][admin_level=4]->.a;${FILTER[art]}->.x;.x out center qt;.x out count;`;
export function leseCsv(art, text, spalten = SPALTEN[art]) {
  const zeilen = text.split(/\r?\n/).filter(z => z.trim()).map(z => z.split('\t')), breite = spalten.length + 3, anzahl = zeilen.pop()?.at(-1);
  if (!zeilen.length || zeilen.some(z => z.length !== breite || z.at(-1)) || Number(anzahl) !== zeilen.length) throw new Error('Antwort unvollständig');
  const zahl = x => (x ? Number(x) : NaN);
  return zeilen.map(([lat, lon, ...f]) => ({ lat: zahl(lat), lon: zahl(lon), tags: Object.fromEntries(spalten.map((k, i) => [k, f[i]]).filter(([, w]) => w)) }));
}

export async function frage(text, lies = t => { const j = JSON.parse(t); if (j.remark) throw new Error(j.remark); return j.elements; }) {
  for (let versuch = 0; ; versuch++) {
    try {
      const r = await fetch(SERVER[versuch % SERVER.length], { method: 'POST', headers: { 'User-Agent': 'tankstellenliste/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: text }), signal: AbortSignal.timeout(300000) });
      if (!r.ok) throw new Error(`Overpass antwortet mit ${r.status}`);
      return lies(await r.text());
    } catch (e) {
      if (versuch >= 7) throw e;
      console.log(`  ${e.message}, neuer Versuch in ${10 * (versuch + 1)} s`);
      await new Promise(r => setTimeout(r, 10000 * (versuch + 1)));
    }
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [was, ordner] = process.argv.slice(2);
  if (was === 'zaehlen') {
    const art = 'area["ISO3166-1"="DE"][admin_level=2]->.a;';
    for (const [name, filter] of [['Tankstellen', 'nwr[amenity=fuel](area.a);'], ['Orte', 'node[place~"^(city|town|village)$"][name](area.a);']]) console.log(name, (await frage(`[out:json][timeout:280];${art}${filter}out count;`))[0].tags.total);
  } else if (was === 'holen') {
    mkdirSync(ordner, { recursive: true });
    for (const l of LAENDER) for (const art of ['tankstellen', 'orte']) {
      const datei = join(ordner, `${art}-${l}.json`);
      if (existsSync(datei)) continue;
      const e = await frage(abfrage(art, l), t => leseCsv(art, t));
      writeFileSync(datei, JSON.stringify(e));
      console.log(`${l} ${art}: ${e.length}`);
    }
  } else if (was === 'bauen') {
    const lies = art => LAENDER.flatMap(l => JSON.parse(readFileSync(join(ordner, `${art}-${l}.json`), 'utf8')));
    const orte = lies('orte').map(o => ({ name: sauber(o.tags.name), lat: o.lat, lon: o.lon }));
    const j = packe(lies('tankstellen'), orte, process.argv[4] ?? new Date().toISOString().slice(0, 10)), text = JSON.stringify(j);
    writeFileSync(new URL('../docs/daten/tankstellen.json', import.meta.url), text + '\n');
    console.log(`${j.liste.length} Tankstellen, ${j.namen.length} Namen, ${j.orte.length} Orte, ${Math.round(text.length / 1024)} KB`);
  } else console.log('zaehlen | holen ORDNER | bauen ORDNER');
}
