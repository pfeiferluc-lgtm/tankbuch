// Streckenrechnung: Antwort des Streckendienstes lesen, Suchpunkte setzen, Tankstellen entlang der Linie. Ohne DOM und ohne Netz.
import { entfernung, orteZu } from './preise.js';

// Ein Kreis von 25 km um die Mitte deckt 45 km Strecke samt 10 km zu beiden Seiten ab.
// shortcut: auf sehr kurvigen Strecken können am Rand einzelne Tankstellen fehlen, dann enger setzen.
const STUECK = 45, DICHT = 0.03, UEBER = 10, NACHBARN = 10, GEGEND = 40;
const GRAD = Math.PI / 180, ERDE = 6371;
const unerwartet = () => new Error('Unerwartete Antwort vom Streckendienst.');

// Linien kommen gepackt: Unterschiede von Punkt zu Punkt mit fünf Nachkommastellen, je Zeichen fünf Bit.
function entpacke(text) {
  const aus = [];
  let i = 0, lat = 0, lon = 0;
  const zahl = () => {
    let wert = 0, stelle = 0, b;
    do { b = text.charCodeAt(i++) - 63; wert |= (b & 0x1f) << stelle; stelle += 5; } while (b >= 0x20);
    return wert & 1 ? ~(wert >> 1) : wert >> 1;
  };
  while (i < text.length) { lat += zahl(); lon += zahl(); aus.push({ lat: lat / 1e5, lon: lon / 1e5 }); }
  if (i > text.length || aus.some(p => Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180)) throw unerwartet();
  return aus;
}
function linie(roh) {
  const aus = [{ ...roh[0], km: 0 }], weg = p => entfernung(aus.at(-1), p), dazu = p => aus.push({ ...p, km: aus.at(-1).km + weg(p) });
  for (const p of roh) if (weg(p) >= DICHT) dazu(p);
  if (aus.length < 2 || weg(roh.at(-1)) > 0) dazu(roh.at(-1));
  return aus;
}
export function leseStrecken(j) {
  if (['NoRoute', 'NoSegment'].includes(j?.code)) throw new Error('Zwischen diesen Orten wurde keine Strecke gefunden.');
  if (j?.code !== 'Ok' || !Array.isArray(j.routes) || !j.routes.length) throw unerwartet();
  return j.routes.map((r, i) => {
    const bein = r?.legs?.[0], stuecke = bein?.steps;
    if (!Array.isArray(stuecke) || stuecke.some(s => typeof s?.geometry !== 'string')) throw unerwartet();
    const roh = stuecke.flatMap(s => entpacke(s.geometry));
    if (!roh.length) throw unerwartet();
    const punkte = linie(roh);
    return { name: typeof bein.summary === 'string' && bein.summary ? `Über ${bein.summary.replace(', ', ' und ')}` : `Strecke ${i + 1}`, km: punkte.at(-1).km, punkte };
  });
}

const stelle = (punkte, km) => { const i = punkte.findIndex(p => p.km >= km); return Math.max(1, i < 0 ? punkte.length - 1 : i); };
export const bisZu = (punkte, bis) => punkte.slice(0, stelle(punkte, bis) + 1);
// Die Mitten hängen nur von der Strecke ab, nicht vom Abschnitt: Mehr Abschnitt hängt nur welche an.
export function suchpunkte(punkte, bis) {
  const laenge = punkte.at(-1).km;
  return Array.from({ length: Math.max(1, Math.ceil(Math.min(bis, laenge) / STUECK)) }, (_, k) => {
    const km = Math.min(STUECK * (k + 0.5), laenge), i = stelle(punkte, km), a = punkte[i - 1], b = punkte[i], t = (km - a.km) / (b.km - a.km || 1);
    return { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
  });
}
// Je Tankstelle die nächste Stelle der Linie, gerechnet in der Ebene um die Tankstelle.
export function entlang(punkte, stationen, abstand, bis) {
  const teil = bisZu(punkte, bis + UEBER);
  return stationen.map(s => {
    const ky = GRAD * ERDE, kx = ky * Math.cos(s.lat * GRAD);
    let naechste = Infinity, nach = 0, ax = (teil[0].lon - s.lon) * kx, ay = (teil[0].lat - s.lat) * ky;
    for (let i = 1; i < teil.length; i++) {
      const bx = (teil[i].lon - s.lon) * kx, by = (teil[i].lat - s.lat) * ky, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2)) : 0, x = ax + t * dx, y = ay + t * dy, d2 = x * x + y * y;
      if (d2 < naechste) { naechste = d2; nach = teil[i - 1].km + t * (teil[i].km - teil[i - 1].km); }
      ax = bx; ay = by;
    }
    return { ...s, nach, neben: Math.sqrt(naechste) };
  }).filter(s => s.neben <= abstand && s.nach <= bis);
}

const mitte = l => ({ lat: l.reduce((a, s) => a + s.lat, 0) / l.length, lon: l.reduce((a, s) => a + s.lon, 0) / l.length });
const gruppen = l => l.reduce((g, s) => {
  const nah = g.filter(x => x.some(y => entfernung(s, y) <= NACHBARN));
  return [...g.filter(x => !nah.includes(x)), [...nah.flat(), s]];
}, []);
// orteZu fasst gleichnamige Orte zusammen und träfe mit der Mitte keinen davon.
export function zielorte(liste, text) {
  return orteZu(liste, text).flatMap(o => {
    const g = gruppen(liste.filter(s => s.ort === o.ort));
    if (g.length < 2) return { ...o, bei: '' };
    // Ein Nachbar zählt für den Ort, dem er näher liegt, und steht nur einmal da: Sonst hießen zwei gleich.
    const mitten = g.map(mitte), vergeben = new Set();
    return mitten.map(m => {
      const zahl = new Map();
      for (const s of liste) {
        const weg = s.ort && s.ort !== o.ort ? entfernung(m, s) : Infinity;
        if (weg <= GEGEND && mitten.every(x => entfernung(x, s) >= weg)) zahl.set(s.ort, (zahl.get(s.ort) ?? 0) + 1);
      }
      const bei = [...zahl].sort((a, b) => b[1] - a[1]).map(([name]) => name).find(name => !vergeben.has(name)) ?? '';
      vergeben.add(bei);
      return { ort: o.ort, bei, ...m };
    });
  });
}
