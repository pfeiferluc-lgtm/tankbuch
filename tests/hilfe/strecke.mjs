// Gegenstück zum Entschlüsseln: kodiert Punkte [lat, lon] wie der Streckendienst.
export function kodiere(punkte) {
  let lat = 0, lon = 0, aus = '';
  const zahl = d => { let v = d < 0 ? ~(d << 1) : d << 1, t = ''; while (v >= 0x20) { t += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return t + String.fromCharCode(v + 63); };
  for (const [a, b] of punkte) { const x = Math.round(a * 1e5), y = Math.round(b * 1e5); aus += zahl(x - lat) + zahl(y - lon); lat = x; lon = y; }
  return aus;
}
export const antwort = (...wege) => ({ code: 'Ok', routes: wege.map(({ punkte, namen = '' }) => ({ legs: [{ summary: namen, steps: (Array.isArray(punkte[0][0]) ? punkte : [punkte]).map(p => ({ geometry: kodiere(p) })) }] })) });
// Gerade nach Norden: 1 km je Schritt.
export const GRAD = 180 / Math.PI / 6371;
export const gerade = (km, lat = 50, lon = 10) => Array.from({ length: km + 1 }, (_, i) => [lat + i * GRAD, lon]);
