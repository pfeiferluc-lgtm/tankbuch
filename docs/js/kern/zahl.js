// Zahlen und Datumsangaben lesen, ausgeben und rechnen. Datum ist immer 'JJJJ-MM-TT', Zeit 'HH:MM' (Ortszeit).
// Tage werden über UTC-Mitternacht gerechnet, damit die Zeitumstellung nichts verschiebt.
const TAG_MS = 864e5;
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const zwei = n => String(n).padStart(2, '0');

export function leseZahl(text, art) {
  const t = String(text ?? '').replace(/[\s  ]/g, '').replace(/(km|€\/l|€|l)$/i, '');
  if (art === 'km') return /^(\d+|\d{1,3}(\.\d{3})+)$/.test(t) ? Number(t.replaceAll('.', '')) : null;
  if (/^\d{0,3}(\.\d{3})*,\d+$/.test(t) || /^\d*,\d+$/.test(t)) return Number(t.replaceAll('.', '').replace(',', '.'));
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

export function runde(x, stellen) {
  const s = Math.abs(x).toPrecision(15);
  if (s.includes('e')) return Number(x.toFixed(stellen));
  return Math.sign(x) * Number(Math.round(Number(s + 'e' + stellen)) + 'e-' + stellen);
}

const formate = new Map();
export function fmt(x, stellen) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '';
  if (!formate.has(stellen)) formate.set(stellen, new Intl.NumberFormat('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen }));
  return formate.get(stellen).format(runde(x, stellen));
}

const ms = datum => Date.parse(datum + 'T00:00:00Z');
export const tage = (von, bis) => Math.round((ms(bis) - ms(von)) / TAG_MS);
export const plusTage = (datum, n) => new Date(ms(datum) + n * TAG_MS).toISOString().slice(0, 10);
export const monat = datum => datum.slice(0, 7);
export const ersterTag = m => m + '-01';
export function naechsterMonat(m) {
  const [j, n] = m.split('-').map(Number);
  return n === 12 ? `${j + 1}-01` : `${j}-${zwei(n + 1)}`;
}
export const tageImMonat = m => tage(ersterTag(m), ersterTag(naechsterMonat(m)));
export const monatsname = m => MONATE[Number(m.slice(5, 7)) - 1];

export const excelDatum = datum => tage('1899-12-30', datum);
export function excelZeit(zeit) {
  const [h, m] = zeit.split(':').map(Number);
  return (h * 60 + m) / 1440;
}

// Aus zwei der drei Werte wird der dritte berechnet. Sind alle drei da, meldet hinweis eine Abweichung von mehr als 2 Cent.
export function ergaenze({ liter, preis, gesamt }) {
  const da = x => x !== null && x > 0;
  if (da(liter) && da(preis) && gesamt === null) return { liter, preis, gesamt: runde(liter * preis, 2), hinweis: false };
  if (da(liter) && da(gesamt) && preis === null) return { liter, preis: runde(gesamt / liter, 3), gesamt, hinweis: false };
  if (da(preis) && da(gesamt) && liter === null) return { liter: runde(gesamt / preis, 2), preis, gesamt, hinweis: false };
  const hinweis = da(liter) && da(preis) && da(gesamt) && runde(Math.abs(runde(liter * preis, 2) - gesamt), 2) > 0.02;
  return { liter, preis, gesamt, hinweis };
}
