// Gemeinsamer, erfundener Testdatensatz (Werte und erwartete Ergebnisse stehen im Bauplan).
export const STICHTAG = '2026-12-01';

const ZEIT = '2026-11-29T12:00:00.000Z';
let nr = 0;
export const tank = (datum, zeit, km, mehr = {}) => ({
  id: 'x' + ++nr, art: 'tank', datum, zeit, km, liter: 30, preis: 1.7, gesamt: 51, tankstelle: 'Muster', ort: 'Musterstadt',
  voll: true, luecke: false, geaendert: ZEIT, geloescht: false, ...mehr,
});
export const stand = (datum, km, mehr = {}) => ({ id: 'x' + ++nr, art: 'stand', datum, km, geaendert: ZEIT, geloescht: false, ...mehr });
export const geloescht = e => ({ ...e, geloescht: true });

const A = { tankstelle: 'A', ort: 'Adorf' }, B = { tankstelle: 'B', ort: 'Bstadt' };
export const S1 = stand('2026-12-01', 14690, { id: 's1' });
export const T1 = tank('2026-12-03', '18:00', 14800, { id: 't1', liter: 40, preis: 1.7, gesamt: 68, ...A });
export const T2 = tank('2026-12-10', '08:00', 15200, { id: 't2', liter: 20, preis: 1.8, gesamt: 36, voll: false, ...B });
export const T3 = tank('2026-12-14', '19:30', 15500, { id: 't3', liter: 29, preis: 1.7, gesamt: 49.3, ...A });
export const T4 = tank('2026-12-22', '12:00', 15900, { id: 't4', liter: 25, preis: 1.72, gesamt: 43, luecke: true, ...A });
export const T5 = tank('2026-12-29', '17:15', 16400, { id: 't5', liter: 36, preis: 1.76, gesamt: 63.36, ...B });
export const S2 = stand('2027-01-01', 16490, { id: 's2' });
export const T6 = tank('2027-01-09', '12:00', 16990, { id: 't6', liter: 41.3, preis: 1.75, gesamt: 72.28, ...A });
export const EINTRAEGE = [T6, S1, T3, T1, S2, T2, T5, T4];   // absichtlich unsortiert

const st = (datum, km) => ({ datum, km, quelle: 'Portal', ignoriert: false });
const zr = (von, bis, km, verbrauch) => ({ von, bis, km, verbrauch, quelle: 'Portal' });
export const FAHRDATEN = {
  format: 'fahrdaten-1',
  staende: [st('2026-09-28', 11900), st('2026-10-02', 12100), st('2026-10-25', 13020), st('2026-11-06', 13500), st('2026-11-28', 14600)],
  zeitraeume: [zr('2026-08-01', '2026-08-31', 1100, 6.4), zr('2026-10-01', '2026-10-15', 500, 6), zr('2026-10-16', '2026-10-31', 750, 6.8),
    zr('2026-10-10', '2026-10-12', 90, 9.9)],
};
export const LEERE_FAHRDATEN = { format: 'fahrdaten-1', staende: [], zeitraeume: [] };
export const BEISPIEL = { eintraege: EINTRAEGE, fahrdaten: FAHRDATEN, stichtag: STICHTAG };
export const LEER = { eintraege: [], fahrdaten: LEERE_FAHRDATEN, stichtag: STICHTAG };
export const nah = (ist, soll, grenze = 1e-9) => {
  if (typeof ist !== 'number' || Math.abs(ist - soll) > grenze) throw new Error(`erwartet ${soll}, ist ${ist}`);
};
