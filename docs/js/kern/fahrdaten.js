// Kilometer je Monat und Jahr. Vor dem Stichtag zählt nur Cupra, ab dem Stichtag zählen nur die Einträge der App.
import { sortiert } from './modell.js';
import { tankzeilen, zusammenfassung } from './tanken.js';
import { ersterTag, monat, naechsterMonat, plusTage, tage, tageImMonat } from './zahl.js';

export const LUECKE_TAGE = 45, GENAU_TAGE = 3, PROGNOSE_TAGE = 30;
const nachStand = (a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.km - b.km);

const cupraStaende = ({ fahrdaten, stichtag }) =>
  fahrdaten.staende.filter(s => !s.ignoriert && s.datum < stichtag).map(({ datum, km }) => ({ datum, km, app: false })).sort(nachStand);
const appStaende = ({ eintraege, stichtag }) =>
  sortiert(eintraege).filter(e => e.datum >= stichtag).map(({ datum, km }) => ({ datum, km, app: true }));

export const letzterCupraStand = fahrdaten => cupraStaende({ fahrdaten, stichtag: '9999' }).at(-1)?.km ?? null;

export function letzterStand(zustand) {
  const s = appStaende(zustand).at(-1) ?? cupraStaende(zustand).at(-1);
  return s ? { datum: s.datum, km: s.km } : null;
}

// Ist der erste App-Stand kleiner als der letzte Cupra-Stand, entstehen zwei Abschnitte, über deren Grenze nie gerechnet wird.
function abschnitte(zustand) {
  const cupra = cupraStaende(zustand), app = appStaende(zustand);
  const bruch = cupra.length && app.length && app[0].km < cupra.at(-1).km;
  return (bruch ? [cupra, app] : [[...cupra, ...app]]).filter(a => a.length);
}

// Kilometerstand am Beginn eines Tages: abgelesen oder zwischen zwei Ständen gerechnet, sonst null.
function grenze(teile, tag) {
  for (const [abschnitt, staende] of teile.entries()) {
    const genau = staende.find(s => s.datum === tag);
    if (genau) return { km: genau.km, datum: tag, abschnitt, abstand: 0, uebergang: false };
    const danach = staende.findIndex(s => s.datum > tag);
    if (danach < 1) continue;
    const a = staende[danach - 1], b = staende[danach], weite = tage(a.datum, b.datum), hin = tage(a.datum, tag);
    if (weite > LUECKE_TAGE) return null;
    return { km: a.km + (b.km - a.km) * hin / weite, datum: tag, abschnitt, abstand: Math.min(hin, weite - hin), uebergang: a.app !== b.app };
  }
  return null;
}
const alsGrenze = (stand, abschnitt) => ({ km: stand.km, datum: stand.datum, abschnitt, abstand: 0, uebergang: false });

const letzterTag = m => plusTage(ersterTag(naechsterMonat(m)), -1);
const vorMonat = m => monat(plusTage(ersterTag(m), -1));

function direkteStrecken({ fahrdaten, stichtag }) {
  const aus = new Map();
  for (const z of fahrdaten.zeitraeume) {
    const m = monat(z.von);
    if (z.km !== null && z.von === ersterTag(m) && z.bis === letzterTag(m) && z.bis < stichtag && !aus.has(m)) aus.set(m, z.km);
  }
  return aus;
}

function cupraVerbraeuche({ fahrdaten, stichtag }) {
  const jeMonat = new Map();
  for (const z of fahrdaten.zeitraeume) {
    if (z.verbrauch === null || z.bis >= stichtag || monat(z.von) !== monat(z.bis)) continue;
    jeMonat.set(monat(z.von), [...(jeMonat.get(monat(z.von)) ?? []), z]);
  }
  return new Map([...jeMonat].map(([m, alle]) => {
    const gewaehlt = [];
    for (const z of alle.sort((a, b) => tage(b.von, b.bis) - tage(a.von, a.bis) || (a.von < b.von ? -1 : 1)))
      if (gewaehlt.every(g => z.bis < g.von || z.von > g.bis)) gewaehlt.push(z);
    if (gewaehlt.length === 1) return [m, gewaehlt[0].verbrauch];
    const mitKm = gewaehlt.filter(z => z.km > 0), km = mitKm.reduce((s, z) => s + z.km, 0);
    return [m, km ? mitKm.reduce((s, z) => s + z.km * z.verbrauch, 0) / km : null];
  }));
}

const appVerbrauch = (zeilen, m) => zusammenfassung(zeilen.filter(z => monat(z.datum) === m)).verbrauch;

export function monatsreihe(zustand) {
  const { stichtag } = zustand;
  const teile = abschnitte(zustand), direkt = direkteStrecken(zustand), cupra = cupraVerbraeuche(zustand);
  const zeilen = tankzeilen(zustand.eintraege.filter(e => e.datum >= stichtag));
  const erster = teile.at(0)?.at(0), letzter = teile.at(-1)?.at(-1);
  const letzterMonat = letzter && (letzter.datum === ersterTag(monat(letzter.datum)) ? vorMonat(monat(letzter.datum)) : monat(letzter.datum));
  const mitDaten = [...direkt.keys(), ...cupra.keys()];
  if (erster && monat(erster.datum) <= letzterMonat) mitDaten.push(monat(erster.datum), letzterMonat);
  if (!mitDaten.length) return [];
  mitDaten.sort();

  const aus = [];
  for (let m = mitDaten[0]; m <= mitDaten.at(-1); m = naechsterMonat(m)) {
    const ab = ersterTag(m), bis = ersterTag(naechsterMonat(m)), amEnde = m === letzterMonat && letzter.datum < bis;
    const amAnfang = erster && erster.datum > ab && monat(erster.datum) === m;
    const a = amAnfang ? alsGrenze(erster, 0) : grenze(teile, ab);
    let e = amEnde ? alsGrenze(letzter, teile.length - 1) : grenze(teile, bis);
    if (a && e && a.abschnitt !== e.abschnitt) e = null;
    const ausStaenden = a && e, strecke = direkt.get(m) ?? null;
    const km = ausStaenden ? e.km - a.km : strecke;
    const anzahl = ausStaenden ? tage(a.datum, e.datum) : km !== null ? tageImMonat(m) : null;
    const kennzeichen = km === null ? 'Lücke' : !ausStaenden ? '' : amEnde ? 'läuft' : amAnfang ? 'Teilmonat'
      : Math.max(a.abstand, e.abstand) > GENAU_TAGE ? 'geschätzt' : '';
    const cupraVerbrauch = cupra.get(m) ?? null;
    aus.push({
      monat: m, anfang: a?.km ?? null, ende: e?.km ?? null, direkt: strecke, km, tage: anzahl, proTag: km !== null && anzahl ? km / anzahl : null,
      verbrauch: m < monat(stichtag) ? cupraVerbrauch : appVerbrauch(zeilen, m), cupraVerbrauch,
      herkunft: ausStaenden && (a.uebergang || e.uebergang) ? 'Übergang' : m < monat(stichtag) ? 'Cupra' : 'App', kennzeichen,
    });
  }
  return aus;
}

const summe = werte => werte.reduce((s, x) => s + x, 0);
const vollerMonat = m => m.km !== null && (m.kennzeichen === '' || m.kennzeichen === 'geschätzt');

export function jahresreihe({ monate, ...zustand }) {
  monate ??= monatsreihe(zustand);
  const teile = abschnitte(zustand), erster = teile.at(0)?.at(0), letzter = teile.at(-1)?.at(-1);
  const aus = [];
  for (const jahr of [...new Set(monate.map(m => m.monat.slice(0, 4)))]) {
    const eigene = monate.filter(m => m.monat.startsWith(jahr)), neujahr = `${jahr}-01-01`, naechstes = `${+jahr + 1}-01-01`;
    const vorErstem = eigene.filter(m => m.direkt !== null && (!erster || m.monat < monat(erster.datum)));
    const zusatz = summe(vorErstem.map(m => m.direkt));
    const hatStaende = erster && erster.datum < naechstes && letzter.datum > neujahr;
    const beginntSpaeter = hatStaende && erster.datum > neujahr, laeuft = hatStaende && letzter.datum < naechstes;
    const a = !hatStaende ? null : beginntSpaeter ? alsGrenze(erster, 0) : grenze(teile, neujahr);
    const e = !hatStaende ? null : laeuft ? alsGrenze(letzter, teile.length - 1) : grenze(teile, naechstes);
    const bekannt = a && e && a.abschnitt === e.abschnitt, unvollstaendig = hatStaende && !bekannt;
    const lueckenlosDavor = vorErstem.length === (hatStaende ? +erster.datum.slice(5, 7) - 1 : 12) && (!hatStaende || erster.datum.endsWith('-01'));
    const kennzeichen = unvollstaendig ? 'unvollständig' : laeuft ? 'läuft' : (!hatStaende || beginntSpaeter) && !lueckenlosDavor ? 'Teiljahr'
      : bekannt && Math.max(a.abstand, e.abstand) > GENAU_TAGE ? 'geschätzt' : '';
    const km = unvollstaendig ? summe(eigene.map(m => m.km ?? 0)) : bekannt ? e.km - a.km + zusatz : zusatz || null;
    const anzahl = bekannt ? tage(a.datum, e.datum) : null;
    const prognose = laeuft && bekannt && anzahl >= PROGNOSE_TAGE ? (e.km - a.km) / anzahl * tage(neujahr, naechstes) : null;
    const volle = eigene.filter(vollerMonat).sort((x, y) => y.km - x.km), alsWert = m => (m ? { monat: m.monat, km: m.km } : null);
    const vorher = aus.at(-1), vollstaendig = k => k === '' || k === 'geschätzt';
    aus.push({
      jahr, anfang: bekannt ? a.km : null, ende: bekannt ? e.km : null, zusatz, tage: anzahl, km,
      schnittMonat: volle.length ? summe(volle.map(m => m.km)) / volle.length : null, staerkster: alsWert(volle.at(0)), schwaechster: alsWert(volle.at(-1)),
      vorjahr: vorher && vorher.jahr === String(+jahr - 1) && vollstaendig(vorher.kennzeichen) && vollstaendig(kennzeichen) ? km - vorher.km : null,
      prognose, prognoseArt: prognose !== null && beginntSpaeter ? 'hochgerechnet' : '', kennzeichen,
    });
  }
  return aus;
}
