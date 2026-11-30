// Einträge (Tankvorgang, Monatsstand): sortieren, prüfen, zusammenführen, lesen und schreiben.
import { ergaenze, fmt } from './zahl.js';

export const FORMAT = 'tankbuch-1', FORMAT_FAHRDATEN = 'fahrdaten-1';
export class FormatFehler extends Error {}

const vergleiche = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const nachReihe = (a, b) => vergleiche(a.datum, b.datum) || a.km - b.km || vergleiche(a.zeit || '', b.zeit || '') || vergleiche(a.id, b.id);

export const sortiert = eintraege => eintraege.filter(e => !e.geloescht).sort(nachReihe);

// Monatsstände haben keine Uhrzeit: Sie werden nur mit Einträgen anderer Tage verglichen.
function liegtVor(a, b) {
  if (a.datum !== b.datum) return a.datum < b.datum;
  return a.art === 'tank' && b.art === 'tank' && a.zeit < b.zeit;
}

export const PFLICHT = { datum: 'Datum', zeit: 'Uhrzeit', km: 'Kilometerstand', liter: 'Liter', preis: 'Preis je Liter', gesamt: 'Gesamtpreis', tankstelle: 'Tankstelle', ort: 'Ort' };
const fehlt = w => w === null || w === undefined || w === 0 || String(w).trim() === '';
const km = x => fmt(x, 0) + ' km';

// Was schon ausgefüllt ist, wird geprüft, auch wenn anderes noch fehlt (Hinweise beim Tippen).
export function pruefe(neu, eintraege, { stichtag, cupraStand }) {
  const sperren = [], hinweise = [], felder = neu.art === 'tank' ? Object.keys(PFLICHT) : ['datum', 'km'];
  for (const f of felder) if (fehlt(neu[f])) sperren.push(`${PFLICHT[f]} fehlt.`);
  if (neu.art === 'tank') {
    if (!fehlt(neu.preis) && (neu.preis < 0.8 || neu.preis > 3)) hinweise.push('Der Literpreis ist ungewöhnlich.');
    if (neu.liter > 70) hinweise.push('Mehr als 70 Liter getankt.');
    if (ergaenze(neu).hinweis) hinweise.push('Liter mal Literpreis ergibt nicht den Gesamtpreis.');
  }
  if (['datum', 'zeit', 'km'].some(f => felder.includes(f) && fehlt(neu[f]))) return { sperren, hinweise, rueckfrage: null };

  const andere = sortiert(eintraege.filter(e => e.id !== neu.id));
  const davor = andere.filter(e => liegtVor(e, neu)).at(-1), danach = andere.find(e => liegtVor(neu, e));
  const gleichVerboten = e => e.art === 'tank' && neu.art === 'tank';
  if (davor && (neu.km < davor.km || (neu.km === davor.km && gleichVerboten(davor)))) sperren.push(`Der Kilometerstand muss über ${km(davor.km)} liegen (Eintrag davor).`);
  else if (danach && (neu.km > danach.km || (neu.km === danach.km && gleichVerboten(danach)))) sperren.push(`Der Kilometerstand muss unter ${km(danach.km)} liegen (Eintrag danach).`);
  else if (neu.art === 'tank' && andere.some(e => e.art === 'tank' && e.km === neu.km)) sperren.push('Mit diesem Kilometerstand gibt es schon einen Tankvorgang.');
  if (davor && neu.km - davor.km > 1500) hinweise.push('Mehr als 1.500 km seit dem letzten Eintrag.');

  const ersterAbStichtag = neu.datum >= stichtag && !andere.some(e => e.datum >= stichtag && nachReihe(e, neu) < 0);
  const rueckfrage = ersterAbStichtag && cupraStand !== null && neu.km < cupraStand
    ? `Der letzte Stand aus der Cupra-App war ${km(cupraStand)}. Trotzdem speichern?` : null;
  return { sperren, hinweise, rueckfrage };
}

const geordnet = o => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => vergleiche(a, b))));
export const gleich = (a, b) => geordnet(a) === geordnet(b);
function juenger(a, b) {
  if (a.geaendert !== b.geaendert) return a.geaendert > b.geaendert ? a : b;
  if (a.geloescht !== b.geloescht) return a.geloescht ? a : b;
  return geordnet(a) >= geordnet(b) ? a : b;
}
export function fuehreZusammen(a, b) {
  const aus = new Map();
  for (const e of [...a, ...b]) aus.set(e.id, aus.has(e.id) ? juenger(aus.get(e.id), e) : e);
  return [...aus.values()].sort((x, y) => vergleiche(x.id, y.id));
}

function lese(text, format) {
  let j;
  try { j = JSON.parse(text); } catch { throw new FormatFehler('Die Datei ist nicht lesbar.'); }
  if (!j || j.format !== format) throw new FormatFehler('Die Datei hat ein unbekanntes Format.');
  return j;
}
const gueltig = e => e && typeof e.id === 'string' && (e.art === 'tank' || e.art === 'stand') && /^\d{4}-\d\d-\d\d$/.test(e.datum) &&
  Number.isFinite(e.km) && typeof e.geaendert === 'string' && typeof e.geloescht === 'boolean';
export function leseTankdaten(text) {
  const j = lese(text, FORMAT);
  if (!Array.isArray(j.eintraege) || !j.eintraege.every(gueltig)) throw new FormatFehler('Die Datei enthält unlesbare Einträge.');
  return j.eintraege;
}
export const schreibeTankdaten = eintraege => JSON.stringify({ format: FORMAT, eintraege: [...eintraege].sort(nachReihe) }, null, 1);
export function leseFahrdaten(text) {
  const j = lese(text, FORMAT_FAHRDATEN);
  if (!Array.isArray(j.staende) || !Array.isArray(j.zeitraeume)) throw new FormatFehler('Die Fahrdaten sind unvollständig.');
  return j;
}
