// Verbrauch und Kosten aus den Tankvorgängen. Alles ungerundet, gerundet wird erst beim Anzeigen.
import { sortiert } from './modell.js';

export function tankzeilen(eintraege) {
  let vorher = null, start = null, liter = 0, kosten = 0, ungueltig = false;
  return sortiert(eintraege.filter(e => e.art === 'tank')).map(t => {
    const zeile = { ...t, strecke: vorher ? t.km - vorher.km : null, abschnittKm: null, abschnittLiter: null, abschnittKosten: null, verbrauch: null, kosten100: null };
    vorher = t;
    liter += t.liter;
    kosten += t.gesamt;
    if (t.luecke) ungueltig = true;
    if (!t.voll) return zeile;
    const km = start === null ? 0 : t.km - start;
    if (km > 0 && !ungueltig) Object.assign(zeile, { abschnittKm: km, abschnittLiter: liter, abschnittKosten: kosten, verbrauch: liter / km * 100, kosten100: kosten / km * 100 });
    start = t.km;
    liter = kosten = 0;
    ungueltig = false;
    return zeile;
  });
}

const summe = (zeilen, feld) => zeilen.reduce((s, z) => s + (z[feld] ?? 0), 0);
function gruppiert(zeilen, schluessel) {
  const gruppen = new Map();
  for (const z of zeilen) {
    const k = schluessel(z);
    if (!gruppen.has(k)) gruppen.set(k, []);
    gruppen.get(k).push(z);
  }
  return [...gruppen];
}

// Auch für alle Zeilen zusammen nutzbar (Gesamtwerte der Übersicht).
export function zusammenfassung(zeilen) {
  const liter = summe(zeilen, 'liter'), kosten = summe(zeilen, 'gesamt'), km = summe(zeilen, 'abschnittKm');
  const preise = zeilen.map(z => z.preis);
  return {
    anzahl: zeilen.length, liter, kosten, schnitt: liter ? kosten / liter : null,
    min: preise.length ? Math.min(...preise) : null, max: preise.length ? Math.max(...preise) : null,
    verbrauch: km ? summe(zeilen, 'abschnittLiter') / km * 100 : null, kosten100: km ? summe(zeilen, 'abschnittKosten') / km * 100 : null,
  };
}

export function tankstatistik(zeilen, art) {
  const laenge = art === 'jahr' ? 4 : 7;
  return gruppiert(zeilen, z => z.datum.slice(0, laenge)).map(([zeitraum, gruppe]) => ({ zeitraum, ...zusammenfassung(gruppe) }));
}

export function jeTankstelle(zeilen) {
  return gruppiert(zeilen, z => JSON.stringify([z.tankstelle, z.ort])).map(([, gruppe]) => {
    const { anzahl, liter, schnitt } = zusammenfassung(gruppe);
    return { tankstelle: gruppe[0].tankstelle, ort: gruppe[0].ort, anzahl, liter, schnitt, zuletzt: gruppe.map(z => z.datum).sort().at(-1) };
  }).sort((a, b) => b.anzahl - a.anzahl || a.tankstelle.localeCompare(b.tankstelle, 'de') || a.ort.localeCompare(b.ort, 'de'));
}
