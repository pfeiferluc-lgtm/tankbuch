// Logik der Eingabeformulare, ohne Browser. Die Kennung entsteht beim Öffnen: Doppeltes Tippen auf „Speichern“ ergibt denselben Eintrag.
import { PFLICHT, pruefe, sortiert } from '../kern/modell.js';
import { ergaenze, fmt, leseZahl, runde } from '../kern/zahl.js';
import { datumKurz, datumLang } from './dom.js';

const DREI = ['liter', 'preis', 'gesamt'], STELLEN = { liter: 2, preis: 3, gesamt: 2, km: 0 };
const zwei = n => String(n).padStart(2, '0');
export const heute = d => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
const uhrzeit = d => `${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
export const naechsteId = () => crypto.randomUUID();

const LEER = { km: '', liter: '', preis: '', gesamt: '', eigen: [], berechnet: null, tankstelle: '', ort: '', vorgeschlagen: false, voll: true, luecke: false, bearbeitet: false, alt: null };
export const neuesFormular = jetzt => ({ ...LEER, id: naechsteId(), art: 'tank', datum: heute(jetzt), zeit: uhrzeit(jetzt) });
export const neuerStand = jetzt => ({ ...LEER, id: naechsteId(), art: 'stand', datum: heute(jetzt), zeit: '' });

export function alsFormular(e) {
  const f = { ...LEER, id: e.id, art: e.art, datum: e.datum, zeit: e.zeit ?? '', km: fmt(e.km, 0), bearbeitet: true, alt: e.geaendert };
  if (e.art === 'tank') Object.assign(f, { liter: fmt(e.liter, 2), preis: fmt(e.preis, 3), gesamt: fmt(e.gesamt, 2), eigen: [...DREI], tankstelle: e.tankstelle, ort: e.ort, voll: e.voll, luecke: e.luecke });
  return f;
}

const wert = (f, feld) => leseZahl(f[feld], feld);
function rechne(f, gerade) {
  const dritter = f.eigen.length === 2 ? DREI.find(x => !f.eigen.includes(x)) : null;
  const ohne = f.berechnet ? { ...f, [f.berechnet]: '', berechnet: null } : f;
  if (!dritter || dritter === gerade) return ohne;
  const [a, b] = f.eigen;
  const neu = ergaenze({ liter: null, preis: null, gesamt: null, [a]: wert(f, a), [b]: wert(f, b) })[dritter];
  return neu > 0 ? { ...ohne, [dritter]: fmt(neu, STELLEN[dritter]), berechnet: dritter } : ohne;
}

// Aus zwei eingetippten Werten wird der dritte. Das Feld, in dem gerade getippt wird, bleibt unangetastet.
export function setze(f, feld, text) {
  if (!DREI.includes(feld)) return { ...f, [feld]: text };
  const eigen = f.eigen.filter(x => x !== feld);
  if (text.trim()) eigen.push(feld);
  return rechne({ ...f, [feld]: text, eigen, berechnet: f.berechnet === feld ? null : f.berechnet }, feld);
}
// Beim Verlassen eines Feldes: dritten Wert ergänzen, Zahlen einheitlich schreiben.
export function fertig(f) {
  const neu = { ...rechne(f, null) };
  for (const [feld, stellen] of Object.entries(STELLEN)) { const x = wert(neu, feld); if (x !== null) neu[feld] = fmt(x, stellen); }
  return neu;
}

// Auch bei nachgehender Uhr ist die neue Fassung jünger als die alte.
export function stempel(jetzt, alt) {
  const t = alt ? Math.max(jetzt.getTime(), Date.parse(alt) + 1) : jetzt.getTime();
  return new Date(t).toISOString();
}
const sauber = t => t.replace(/\s+/g, ' ').trim();
export function alsEintrag(f, jetzt) {
  const km = wert(f, 'km'), gerundet = feld => { const x = wert(f, feld); return x === null ? null : runde(x, STELLEN[feld]); };
  const kopf = { id: f.id, art: f.art, datum: f.datum }, fuss = { geaendert: stempel(jetzt, f.alt), geloescht: false };
  if (f.art === 'stand') return { ...kopf, km, ...fuss };
  return { ...kopf, zeit: f.zeit, km, liter: gerundet('liter'), preis: gerundet('preis'), gesamt: gerundet('gesamt'), tankstelle: sauber(f.tankstelle), ort: sauber(f.ort), voll: f.voll, luecke: f.luecke, ...fuss };
}

export function meldungen(f, eintraege, o, jetzt) {
  const m = pruefe(alsEintrag(f, jetzt), eintraege, o);
  const sperren = m.sperren.map(s => {
    const feld = Object.keys(STELLEN).find(x => s === `${PFLICHT[x]} fehlt.` && f[x].trim() && wert(f, x) === null);
    return feld ? `${PFLICHT[feld]} ist keine gültige Zahl.` : s;
  });
  if (f.datum > heute(jetzt)) sperren.push('Das Datum liegt in der Zukunft.');
  return { ...m, sperren };
}

const leerText = t => !t.trim();
export const unberuehrt = f => [f.km, f.liter, f.preis, f.gesamt].every(leerText) && (f.vorgeschlagen || (leerText(f.tankstelle) && leerText(f.ort))) && f.voll && !f.luecke;
// Ein Vorschlag vom Standort gilt nur für ein Formular von heute, in dem noch nichts steht. Von Hand Eingetragenes bleibt immer.
export function pruefeVorschlag(f, vorauswahl, heuteText) {
  const leer = leerText(f.tankstelle) && leerText(f.ort), neu = !f.bearbeitet && f.datum === heuteText ? vorauswahl : null;
  if (f.vorgeschlagen ? f.datum === heuteText && !unberuehrt(f) : !(leer && neu)) return f;
  return { ...f, tankstelle: neu?.name ?? '', ort: neu?.ort ?? '', vorgeschlagen: Boolean(neu) };
}
// „Hier tanken“: nur die Tankstelle ändert sich. Für heute zählt sie wie ein Vorschlag vom Standort, in einem älteren Eintrag wie von Hand.
export const setzeStelle = (f, { name, ort }, jetzt) => ({ ...f, tankstelle: name, ort, vorgeschlagen: f.datum === heute(jetzt) });
export function wannText({ datum, zeit }, jetzt) {
  const tag = d => heute(new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() - d));
  const wort = !datum ? 'Datum fehlt' : datum === tag(0) ? 'Heute' : datum === tag(1) ? 'Gestern' : datum.slice(0, 4) === tag(0).slice(0, 4) ? datumKurz(datum) : datumLang(datum);
  return zeit ? `${wort}, ${zeit}` : wort;
}
export function entwurfLaden(text, eintraege, jetzt) {
  const neu = neuesFormular(jetzt);
  let f = null;
  try { f = JSON.parse(text); } catch { /* unlesbar: neues Formular */ }
  const passt = f && Object.keys(neu).every(k => (k === 'berechnet' ? f[k] === null || DREI.includes(f[k]) : k === 'eigen' ? Array.isArray(f[k]) && f[k].every(x => DREI.includes(x)) : typeof f[k] === typeof neu[k]));
  return !passt || f.art !== 'tank' || f.bearbeitet || unberuehrt(f) || eintraege.some(e => e.id === f.id) ? neu : f;
}

export function zuletztGenutzt(eintraege, anzahl) {
  const aus = new Map();
  for (const e of sortiert(eintraege).reverse()) if (e.art === 'tank') {
    const k = JSON.stringify([e.tankstelle, e.ort]);
    if (!aus.has(k)) aus.set(k, { name: e.tankstelle, ort: e.ort });
  }
  return [...aus.values()].slice(0, anzahl);
}
