// Werte der Übersicht und die Frage, ob für den Monat noch ein Kilometerstand fehlt.
import { jahresreihe, letzterStand } from './fahrdaten.js';
import { sortiert } from './modell.js';
import { tankzeilen, zusammenfassung } from './tanken.js';
import { ersterTag, monat } from './zahl.js';

export function kennzahlen(zustand) {
  const s = letzterStand(zustand), jahr = s?.datum.slice(0, 4);
  const zeilen = tankzeilen(zustand.eintraege), alles = zusammenfassung(zeilen);
  const j = jahresreihe(zustand).find(x => x.jahr === jahr);
  return {
    stand: s?.km ?? null, standDatum: s?.datum ?? null, kmJahr: j?.km ?? null, prognose: j?.prognose ?? null, prognoseArt: j?.prognoseArt ?? '',
    verbrauch: alles.verbrauch, schnittpreis: alles.schnitt, kosten: zeilen.length ? alles.kosten : null,
    kostenJahr: zeilen.length ? zusammenfassung(zeilen.filter(z => z.datum.startsWith(jahr))).kosten : null, kosten100: alles.kosten100,
  };
}

// heute und stichtag sind JJJJ-MM-TT. Wird auch vom Mac-Helfer benutzt.
export function abfrageOffen(eintraege, heute, stichtag) {
  if (heute < stichtag) return null;
  const m = monat(heute);
  const erledigt = sortiert(eintraege).some(e => monat(e.datum) === m && (e.art === 'stand' || e.datum === ersterTag(m)));
  return erledigt ? null : m;
}
