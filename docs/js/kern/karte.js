// Kartenrechnung: Web-Mercator, Kacheln, Ausschnitt. Ohne DOM und ohne Netz.
import { entfernung } from './preise.js';

export const KACHEL = 256, ZOOM = { min: 6, max: 18 };
const DEUTSCHLAND = { lat: 51.16, lon: 10.45, z: 6 }, EINZELN = 14, RAND = 48, KNOEPFE = 60, NAH = { x: 92, y: 46 };
const grenze = (x, min, max) => Math.min(Math.max(x, min), max);

// Weltpunkt in Pixeln bei Zoom z (z darf gebrochen sein).
export function zuWelt({ lat, lon }, z) {
  const g = KACHEL * 2 ** z, s = Math.sin(grenze(lat, -85.05, 85.05) * Math.PI / 180);
  return { x: (lon + 180) / 360 * g, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * g };
}
export function vonWelt({ x, y }, z) {
  const g = KACHEL * 2 ** z;
  return { lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / g))) * 180 / Math.PI, lon: x / g * 360 - 180 };
}
// Kacheln gibt es nur in ganzen Stufen: dazwischen werden sie vergrößert oder verkleinert.
export function kacheln(mitte, zoom, breite, hoehe) {
  const z = Math.round(zoom), n = 2 ** z, groesse = KACHEL * 2 ** (zoom - z), m = zuWelt(mitte, zoom), links = m.x - breite / 2, oben = m.y - hoehe / 2, aus = [];
  for (let y = Math.floor(oben / groesse); y * groesse < oben + hoehe; y++)
    for (let x = Math.floor(links / groesse); x * groesse < links + breite; x++)
      if (x >= 0 && x < n && y >= 0 && y < n) aus.push({ z, x, y, links: x * groesse - links, oben: y * groesse - oben, groesse });
  return aus;
}
export function passe(punkte, breite, hoehe) {
  if (!punkte.length) return { ...DEUTSCHLAND };
  const w = punkte.map(p => zuWelt(p, 0)), xs = w.map(p => p.x), ys = w.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const stufe = (laenge, platz) => (laenge > 0 ? Math.floor(Math.log2(Math.max(platz - 2 * RAND, KACHEL / 8) / laenge)) : EINZELN);
  const z = grenze(Math.min(stufe(x1 - x0, breite), stufe(y1 - y0, hoehe - KNOEPFE), EINZELN), ZOOM.min, ZOOM.max);
  // Oben liegen Knöpfe auf der Karte, und die Schilder ragen nach oben.
  return { ...vonWelt({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 - KNOEPFE / 2 / 2 ** z }, 0), z };
}
// Der kleinste Rang gewinnt; wer ein wichtigeres Schild überdecken würde, wird zum Punkt.
export function entzerre(schilder) {
  const frei = [], klein = new Set();
  for (const s of [...schilder].sort((a, b) => a.rang - b.rang))
    if (frei.some(f => Math.abs(f.x - s.x) < NAH.x && Math.abs(f.y - s.y) < NAH.y)) klein.add(s); else frei.push(s);
  return schilder.map(s => ({ ...s, klein: klein.has(s) }));
}
export const naechste = (liste, punkt) => liste.reduce((a, b) => (a && entfernung(punkt, a) <= entfernung(punkt, b) ? a : b), null);
// Halbe sichtbare Kantenlänge in Kilometern, so weit sucht „Hier suchen“.
export function spannweite(mitte, z, breite, hoehe) {
  const kmJePixel = 40075.017 * Math.cos(mitte.lat * Math.PI / 180) / (KACHEL * 2 ** z);
  return grenze(Math.ceil(Math.min(breite, hoehe) / 2 * kmJePixel), 3, 25);
}
