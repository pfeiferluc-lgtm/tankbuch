// Diagramme als SVG-Text. Eine Achse, dünne Säulen, Werte beim Antippen.
import { fmt, tage } from '../kern/zahl.js';

const B = 340, H = 156, LINKS = 42, RECHTS = 4, OBEN = 8, UNTEN = 20;
const KLASSE = { gemessen: 'gemessen', 'geschätzt': 'geschaetzt', 'unvollständig': 'unvollstaendig', cupra: 'unvollstaendig' };
export const maskiert = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = x => String(Math.round(x * 100) / 100);
let nr = 0;

export function achse(hoechster) {
  if (!(hoechster > 0)) return { bis: 1, schritt: 1, stellen: 0 };
  const potenz = 10 ** Math.floor(Math.log10(hoechster / 4));
  const schritt = [1, 2, 2.5, 5, 10].map(f => f * potenz).find(s => hoechster / s <= 4 + 1e-9);
  const stellen = Math.max(0, ...[0, 1, 2, 3].filter(k => k === 0 || Math.abs(schritt * 10 ** (k - 1) - Math.round(schritt * 10 ** (k - 1))) > 1e-9));
  return { bis: Number((Math.ceil(hoechster / schritt - 1e-9) * schritt).toFixed(6)), schritt: Number(schritt.toFixed(6)), stellen };
}

const rahmen = (titel, inhalt) => `<svg class="diagramm" viewBox="0 0 ${B} ${H}" role="img" aria-label="${maskiert(titel)}">${inhalt}</svg>`;
const linieY = (y, text) => `<line class="gitter" x1="${LINKS}" x2="${B - RECHTS}" y1="${n(y)}" y2="${n(y)}"/><text class="skala" x="${LINKS - 6}" y="${n(y + 3.5)}" text-anchor="end">${text}</text>`;

export function saeulen({ werte, stellen, einheit, titel, gewaehlt = null }) {
  const id = 'schraffur-' + ++nr, a = achse(Math.max(0, ...werte.map(w => w.wert ?? 0)));
  const unten = H - UNTEN, hoehe = unten - OBEN, y = x => unten - x / a.bis * hoehe, platz = (B - LINKS - RECHTS) / Math.max(1, werte.length), breite = Math.min(22, platz * 0.64);
  let aus = `<defs><pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="schraffur-grund" width="5" height="5"/><rect class="schraffur-strich" width="2.2" height="5"/></pattern></defs>`;
  for (let s = 0; s <= a.bis / a.schritt + 1e-9; s++) aus += linieY(y(s * a.schritt), fmt(s * a.schritt, a.stellen));
  werte.forEach((w, i) => {
    const mitte = LINKS + platz * (i + 0.5), l = mitte - breite / 2, text = w.wert === null ? 'keine Daten' : `${fmt(w.wert, stellen)} ${einheit}${w.art === 'gemessen' ? '' : `, ${w.art === 'cupra' ? 'laut Cupra' : w.art}`}`;
    if (w.wert > 0) {
      const o = y(w.wert), r = Math.min(4, unten - o, breite / 2);
      aus += `<path class="saeule ${KLASSE[w.art] ?? 'gemessen'}"${w.art === 'geschätzt' ? ` fill="url(#${id})"` : ''} d="M${n(l)} ${n(unten)}V${n(o + r)}Q${n(l)} ${n(o)} ${n(l + r)} ${n(o)}H${n(l + breite - r)}Q${n(l + breite)} ${n(o)} ${n(l + breite)} ${n(o + r)}V${n(unten)}Z"/>`;
    }
    if (w.kurz) aus += `<text class="skala${w.schluessel === gewaehlt ? ' gewaehlt' : ''}" x="${n(mitte)}" y="${H - 5}" text-anchor="middle">${maskiert(w.kurz)}</text>`;
    aus += `<rect class="treffer" data-schluessel="${maskiert(w.schluessel)}" data-text="${maskiert(`${w.name}: ${text}`)}" x="${n(mitte - platz / 2)}" y="0" width="${n(platz)}" height="${H}"><title>${maskiert(`${w.name}: ${text}`)}</title></rect>`;
  });
  return rahmen(titel, aus);
}

const kurzDatum = d => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}`;
export function linie({ werte, stellen, einheit, titel }) {
  if (!werte.length) return rahmen(titel, '');
  const alle = werte.map(w => w.wert), tief = Math.min(...alle), hoch = Math.max(...alle), spanne = achse(Math.max(hoch - tief, hoch * 0.02));
  const von = Math.floor(tief / spanne.schritt + 1e-9) * spanne.schritt, stufen = Math.max(1, Math.ceil((hoch - von) / spanne.schritt - 1e-9));
  const unten = H - UNTEN, hoehe = unten - OBEN, y = x => unten - (x - von) / (stufen * spanne.schritt) * hoehe;
  const weite = tage(werte[0].datum, werte.at(-1).datum), x = w => LINKS + 8 + (weite ? tage(werte[0].datum, w.datum) / weite : 0.5) * (B - LINKS - RECHTS - 16);
  let aus = '';
  for (let s = 0; s <= stufen; s++) aus += linieY(y(von + s * spanne.schritt), fmt(von + s * spanne.schritt, spanne.stellen));
  aus += `<polyline class="linie" points="${werte.map(w => `${n(x(w))},${n(y(w.wert))}`).join(' ')}"/>`;
  const radius = werte.length > 40 ? 0 : 4;
  werte.forEach((w, i) => {
    const text = maskiert(`${kurzDatum(w.datum)}, ${w.name}: ${fmt(w.wert, stellen)} ${einheit}`);
    if (radius || i === werte.length - 1) aus += `<circle class="punkt" cx="${n(x(w))}" cy="${n(y(w.wert))}" r="4"/>`;
    const links = i ? (x(werte[i - 1]) + x(w)) / 2 : 0, rechts = i < werte.length - 1 ? (x(werte[i + 1]) + x(w)) / 2 : B;
    aus += `<rect class="treffer" data-text="${text}" x="${n(links)}" y="0" width="${n(Math.max(0, rechts - links))}" height="${H}"><title>${text}</title></rect>`;
  });
  aus += `<text class="skala" x="${LINKS}" y="${H - 5}">${kurzDatum(werte[0].datum)}</text>`;
  if (weite) aus += `<text class="skala" x="${B - RECHTS}" y="${H - 5}" text-anchor="end">${kurzDatum(werte.at(-1).datum)}</text>`;
  return rahmen(titel, aus);
}
