// Zahlen der Startseite, der Verbrauch einer Füllung beim Eintippen und die Monate des Verlaufs.
import { jahresreihe, letzterStand, monatsreihe } from './fahrdaten.js';
import { pruefe, sortiert } from './modell.js';
import { tankzeilen, zusammenfassung } from './tanken.js';
import { ersterTag, monat, monatsname, plusTage } from './zahl.js';

const KURVE = 12, BALKEN = 8;
const vorMonat = m => monat(plusTage(ersterTag(m), -1));
const bekannt = x => Number.isFinite(x) && x > 0;

export function startwerte(zustand, heute) {
  const zeilen = tankzeilen(zustand.eintraege), gemessen = zeilen.filter(z => z.verbrauch !== null);
  const kosten = m => { const l = zeilen.filter(z => monat(z.datum) === m); return l.length ? zusammenfassung(l).kosten : null; };
  const m = monat(heute), monate = [m];
  while (monate.length < BALKEN) monate.unshift(vorMonat(monate[0]));
  const jetzt = kosten(m), davor = kosten(vorMonat(m)), s = letzterStand(zustand);
  const jahr = jahresreihe(zustand).find(j => j.jahr === heute.slice(0, 4));
  return {
    verbrauch: gemessen.length ? { wert: gemessen.at(-1).verbrauch, schnitt: zusammenfassung(zeilen).verbrauch, reihe: gemessen.slice(-KURVE).map(({ datum, verbrauch }) => ({ datum, wert: verbrauch })) } : null,
    monat: { name: monatsname(m), kosten: jetzt, vormonat: davor, vorname: monatsname(vorMonat(m)), unterschied: jetzt === null || davor === null ? null : jetzt - davor, balken: monate.map(x => ({ name: monatsname(x), kosten: kosten(x) ?? 0 })) },
    stand: s && { ...s, kmJahr: jahr?.km > 0 && jahr.kennzeichen !== 'unvollständig' ? jahr.km : null },
  };
}

// Nur, was auch nach dem Speichern so gerechnet würde: Passt der Kilometerstand nicht zu den Nachbarn, gibt es keinen Wert.
export function fuellung(zustand, eintrag) {
  if (!eintrag.datum || !eintrag.zeit || !bekannt(eintrag.km) || !bekannt(eintrag.liter)) return null;
  const andere = zustand.eintraege.filter(e => e.id !== eintrag.id);
  const { sperren } = pruefe(eintrag, andere, { stichtag: zustand.stichtag, cupraStand: null });
  if (sperren.some(s => !s.endsWith(' fehlt.'))) return null;
  const verbrauch = tankzeilen([...andere, { ...eintrag, gesamt: eintrag.gesamt ?? 0 }]).find(z => z.id === eintrag.id)?.verbrauch ?? null;
  if (verbrauch === null) return null;
  const schnitt = zusammenfassung(tankzeilen(andere)).verbrauch;
  return { verbrauch, schnitt, unterschied: schnitt === null ? null : verbrauch - schnitt };
}

export function monatskacheln(zustand) {
  const gefahren = new Map(monatsreihe(zustand).map(m => [m.monat, m.km])), monate = new Map();
  for (const e of sortiert(zustand.eintraege).reverse()) monate.set(monat(e.datum), [...(monate.get(monat(e.datum)) ?? []), e]);
  return [...monate].map(([m, eintraege]) => {
    const getankt = eintraege.filter(e => e.art === 'tank'), summe = feld => (getankt.length ? getankt.reduce((s, e) => s + e[feld], 0) : null);
    return { monat: m, name: `${monatsname(m)} ${m.slice(0, 4)}`, kosten: summe('gesamt'), liter: summe('liter'), km: gefahren.get(m) ?? null, eintraege };
  });
}
