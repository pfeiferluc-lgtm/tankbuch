// Rechnen für das Widget in Scriptable: Übergabe, Zeilen, Suchpunkt, Takt. Ohne DOM, ohne Netz, ohne Schlüssel.
import { markeVon } from './marken.js';
import { entfernung, SORTEN } from './preise.js';
import { fmt } from './zahl.js';

export const FORMAT_WIDGET = 'tankbuch-widget-1';
const SKRIPT = 'scriptable:///run/Tankbuch?daten=', HOECHSTENS = 3, LAENGE = 40, KM = 10, SUCHKREIS = 15, WEITESTENS = 25;
const MINUTE = 60000, FRISCH = 5 * MINUTE, WIEDER = 10 * MINUTE, VERZUG = 5000, GEDULD = 20 * MINUTE, VERTRETBAR = 30 * MINUTE, AKTUELL = 30 * MINUTE, VERFALL = 12 * 60 * MINUTE;
const FUELLWORT = /^(sb|und|u\.?|&|der|die|das|am|im|freie[rs]?|(sb-)?tankstellen?|tankstation|tank|station|servicestation|service|shop|getränkemarkt|markt|autohaus|waschanlage|inh\.?|inhaber|gmbh|mbh|co\.?|kg|ohg|ag|e\.?\s?k\.?)$/i;

export function leseArt(parameter) {
  const t = typeof parameter === 'string' ? parameter.normalize('NFC').trim().toLowerCase() : '';
  return t === 'test' ? 'test' : /^(in der )?(nähe|naehe|nahe|umgebung)$/.test(t) ? 'naehe' : 'favoriten';
}

const gross = t => (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, v, b) => v + b.toUpperCase()) : t);
export function kurzname({ marke, name }) {
  const m = markeVon(marke, name);
  if (m.art !== 'frei') return m.text;
  const t = gross((name ?? '').trim()), rest = t.split(/\s+/).filter(w => !FUELLWORT.test(w)).join(' ').replace(/[\s&,.-]+$/, '');
  return (rest || t || 'Tankstelle').slice(0, LAENGE);
}

// Der Schlüssel, Alarme und Rabatte gehören nicht in die Übergabe.
export const packe = ({ sorte, tankstellen }) => JSON.stringify({ format: FORMAT_WIDGET, sorte, tankstellen: tankstellen.slice(0, HOECHSTENS).map(s => ({ id: s.id, name: s.kurz?.trim().slice(0, LAENGE) || kurzname(s), ort: (s.ort ?? '').slice(0, LAENGE), lat: s.lat, lon: s.lon })) });
export const link = einstellungen => SKRIPT + encodeURIComponent(packe(einstellungen));
const zahl = (x, grenze) => typeof x === 'number' && Math.abs(x) <= grenze;
// Den Link kann jeder bauen: Es zählt nur, was genau passt.
export function lesePaket(text) {
  let j;
  try { j = JSON.parse(text); } catch { return null; }
  if (j?.format !== FORMAT_WIDGET || !Object.hasOwn(SORTEN, j.sorte) || !Array.isArray(j.tankstellen) || j.tankstellen.length > HOECHSTENS) return null;
  const gut = s => typeof s?.id === 'string' && /^[0-9a-z-]{8,64}$/i.test(s.id) && typeof s.name === 'string' && s.name.trim() && typeof s.ort === 'string' && zahl(s.lat, 90) && zahl(s.lon, 180);
  if (!j.tankstellen.every(gut)) return null;
  return { sorte: j.sorte, tankstellen: j.tankstellen.map(({ id, name, ort, lat, lon }) => ({ id, name: name.trim().slice(0, LAENGE), ort: ort.slice(0, LAENGE), lat, lon })) };
}

function markiere(zeilen) {
  const preise = zeilen.map(z => z.preis).filter(p => p !== null), min = Math.min(...preise);
  return zeilen.map(z => ({ ...z, guenstig: z.preis === min && preise.some(p => p !== min) }));
}
export function zeilenFavoriten({ sorte, tankstellen }, preise) {
  const rang = { offen: 0, ohne: 1, zu: 2 };
  const l = tankstellen.map(s => {
    const p = preise[s.id], zustand = !p ? 'ohne' : !p.offen ? 'zu' : p[sorte] ? 'offen' : 'ohne';
    return { name: s.name, zusatz: s.ort, preis: zustand === 'offen' ? p[sorte] : null, zustand, ziel: { lat: s.lat, lon: s.lon } };
  });
  return markiere(l.sort((a, b) => rang[a.zustand] - rang[b.zustand] || (a.preis ?? 0) - (b.preis ?? 0)));
}
// Ohne Standort gilt die Reihenfolge der Antwort: nach Entfernung vom Suchpunkt.
export function zeilenNaehe(stationen, pos, sorte) {
  const l = stationen.filter(s => s.offen && s[sorte]).map(s => ({ s, weg: pos ? entfernung(pos, s) : 0 })).filter(x => x.weg <= KM);
  return markiere(l.sort((a, b) => a.weg - b.weg).slice(0, HOECHSTENS).map(({ s, weg }) => ({ name: kurzname(s), zusatz: pos ? `${fmt(weg, 1)} km` : s.ort, preis: s[sorte], zustand: 'offen', ziel: { lat: s.lat, lon: s.lon } })));
}

// Widgets haben wenig Speicher: Vom Verzeichnis bleiben nur die Punkte (Grad × 10.000), hintereinander.
export const flach = j => (j?.format === 'tankstellen-1' && Array.isArray(j.liste) ? j.liste.flatMap(([lat, lon]) => [lat, lon]) : []);
export function suchpunktFlach(punkte, pos) {
  let beste = null, weg = WEITESTENS;
  for (let i = 0; i + 1 < punkte.length; i += 2) {
    const p = { lat: punkte[i] / 1e4, lon: punkte[i + 1] / 1e4 }, w = entfernung(pos, p);
    if (w <= weg && (!beste || w < weg)) { beste = p; weg = w; }
  }
  return beste;
}
// Gesucht wird 15 km um die Mitte, gezeigt 10 km um das iPhone.
export const gedeckt = (mitte, pos) => !pos || entfernung(mitte, pos) <= SUCHKREIS - KM;

const vergangen = (zeit, jetzt) => (zeit === null || zeit > jetzt ? Infinity : jetzt - zeit);
// Höchstens eine Anfrage je Minute über alle Widgets. Wer warten musste, kommt vor dem anderen dran.
export function plane({ art, jetzt, stand, anfrage, wartet }) {
  const alter = vergangen(stand, jetzt), her = vergangen(anfrage, jetzt);
  if (alter < FRISCH) return { laden: false, warten: false, wieder: stand + WIEDER };
  if (her < MINUTE) return { laden: false, warten: true, wieder: anfrage + MINUTE + VERZUG };
  if (wartet && wartet.art !== art && vergangen(wartet.zeit, jetzt) < GEDULD && alter < VERTRETBAR) return { laden: false, warten: false, wieder: jetzt + 2 * MINUTE };
  return { laden: true, warten: false, wieder: jetzt + WIEDER };
}

const zwei = n => String(n).padStart(2, '0');
export function standText(zeit, jetzt) {
  const alter = vergangen(zeit, jetzt);
  if (alter > VERFALL) return { text: 'Keine aktuellen Preise', alt: true, zuAlt: true };
  const d = new Date(zeit), uhr = `${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  if (alter <= AKTUELL) return { text: `Stand ${uhr}`, alt: false, zuAlt: false };
  return { text: `Preise von ${d.toDateString() === new Date(jetzt).toDateString() ? '' : 'gestern '}${uhr}`, alt: true, zuAlt: false };
}

export function leseSchluessel(text) {
  const t = String(text ?? '').trim().toLowerCase();
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(t) ? t : null;
}
