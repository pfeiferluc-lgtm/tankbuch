// Geld und Liter je Monat, je Jahr und insgesamt. „verbraucht“ ist gerechnet: gefahrene Kilometer mal Verbrauch des Monats,
// ohne Volltankung im Monat mal Gesamtschnitt.
import { monatsreihe } from './fahrdaten.js';
import { tankstatistik, tankzeilen, zusammenfassung } from './tanken.js';
import { naechsterMonat } from './zahl.js';

const FELDER = ['kosten', 'liter', 'verbraucht'];
function summiert(zeitraum, zeilen) {
  const aus = { zeitraum };
  for (const f of FELDER) {
    const werte = zeilen.map(z => z[f]).filter(x => x !== null);
    aus[f] = werte.length ? werte.reduce((s, x) => s + x, 0) : null;
  }
  return aus;
}

export function ausgaben(zustand) {
  const { eintraege, stichtag } = zustand;
  const getankt = new Map(tankstatistik(tankzeilen(eintraege), 'monat').map(t => [t.zeitraum, t]));
  const gefahren = new Map(monatsreihe(zustand).map(m => [m.monat, m]));
  const schnitt = zusammenfassung(tankzeilen(eintraege.filter(e => e.datum >= stichtag))).verbrauch;
  const alle = [...getankt.keys(), ...gefahren.keys()].sort(), monate = [];
  for (let m = alle[0]; m && m <= alle.at(-1); m = naechsterMonat(m)) {
    const t = getankt.get(m), g = gefahren.get(m), satz = g?.verbrauch ?? (m < stichtag.slice(0, 7) ? null : schnitt);
    monate.push({ zeitraum: m, kosten: t?.kosten ?? null, liter: t?.liter ?? null, verbraucht: (g?.km ?? null) === null || satz === null ? null : g.km * satz / 100 });
  }
  const jahre = [...new Set(monate.map(m => m.zeitraum.slice(0, 4)))].map(j => summiert(j, monate.filter(m => m.zeitraum.startsWith(j))));
  return { monate, jahre, gesamt: summiert('gesamt', monate) };
}
