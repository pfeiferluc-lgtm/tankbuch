// Was eine Tankstelle annimmt und ob sie einen Tankautomaten hat: aus OpenStreetMap und aus eigenen Angaben. Ohne DOM und ohne Netz.
import { markeVon } from './marken.js';
import { entfernung } from './preise.js';

export const PUNKTE = { bar: 'Bargeld', girocard: 'Girocard', kredit: 'Kreditkarte', kontaktlos: 'kontaktlos', tankkarte: 'Tankkarte', app: 'App' };
const ALLE = [...Object.keys(PUNKTE), 'automat'];
export const KARTEN = ['dkv', 'uta', 'fuel_cards', 'routex', 'euroshell', 'esso_card', 'e100', 'aris', 'logpay', 'eurowag', 'westfalen', 'avia_card', 'total_card'];
const GENAU = 5, GLEICHE_MARKE = 150, ANDERE = 60, UNTERSCHIED = 30, NACHBAR = 250;

// ------------------------------ OpenStreetMap
const jaNein = x => ({ yes: true, only: true, no: false })[x] ?? null;
// Ein allgemeiner Eintrag und seine Einzelfälle: Widersprechen sie sich, gilt die Angabe als unbekannt.
function einig(...werte) {
  const w = werte.filter(x => x !== null);
  return w.length && w.every(x => x === w[0]) ? w[0] : null;
}
export function ausOsm(tags) {
  const z = art => jaNein(tags['payment:' + art]);
  const visa = z('visa'), master = z('mastercard');
  // Eine einzelne Karte, die nicht geht, sagt nichts über die anderen.
  const einzeln = visa === true || master === true ? true : visa === false && master === false ? false : null;
  const kredit = z('credit_cards');
  const karte = KARTEN.some(k => k !== 'fuel_cards' && z(k) === true) ? true : null;
  const automat = jaNein(tags.automated);
  return {
    bar: z('cash'),
    girocard: einig(z('girocard'), z('debit_cards')),
    kredit: kredit === true && (visa === false || master === false) ? null : einig(kredit, einzeln),
    kontaktlos: z('contactless'),
    tankkarte: einig(z('fuel_cards'), karte),
    app: z('app'),
    automat,
    rund: automat === true && tags.opening_hours?.trim() === '24/7',
  };
}

// ------------------------------ Zuordnen
const meter = (a, b) => entfernung(a, b) * 1000;
export const alsPunkt = s => ({ lat: s.lat, lon: s.lon, marke: markeVon(s.marke, s.name).art });
const gleicheMarke = (a, b) => a.marke === b.marke && a.marke !== 'frei';
// { treffer } ist die eine gemeinte Tankstelle, { zweifel: true } heißt: mehrere kommen gleich gut infrage.
function suche(liste, p) {
  const nah = liste.map(x => ({ x, m: Math.abs(x.lat - p.lat) > 0.002 ? Infinity : meter(x, p) })).filter(y => y.m <= GLEICHE_MARKE).sort((a, b) => a.m - b.m);
  for (const kreis of [nah.filter(y => y.m <= GENAU), nah.filter(y => gleicheMarke(y.x, p)), nah.filter(y => y.m <= ANDERE)]) {
    if (!kreis.length) continue;
    return kreis.length > 1 && kreis[1].m - kreis[0].m < UNTERSCHIED ? { zweifel: true } : { treffer: kreis[0].x };
  }
  return {};
}
export const ordneZu = (liste, station) => suche(liste, alsPunkt(station)).treffer ?? null;

// Gehört eine eigene Angabe zu dieser Tankstelle? Mit Kennung entscheidet die Kennung, sonst die Lage.
// Das Verzeichnis und OpenStreetMap sind Schiedsrichter: Sehen sie dort zwei Tankstellen, bleiben die Angaben getrennt.
export function gehoertZu(e, station, verzeichnisse) {
  if (e.id && station.id) return e.id === station.id;
  const p = alsPunkt(station), m = meter(e, p);
  if (m > GLEICHE_MARKE || (m > ANDERE && !gleicheMarke(e, p))) return false;
  if (m < 1) return true;
  return verzeichnisse.every(liste => {
    const a = suche(liste, e), b = suche(liste, p);
    if (a.zweifel || b.zweifel) return false;
    return !a.treffer || !b.treffer || a.treffer === b.treffer;
  });
}

// ------------------------------ Datei
const FORMAT = 'angaben-1', WERTE = [null, true, false], STELLEN = 1e5, GROESSTER = 2 * 3 ** ALLE.length;
const hatAngabe = x => ALLE.some(k => x[k] !== null);
// Tankstellen ohne Angabe bleiben nur, wenn sie eine falsche Zuordnung verhindern: neben einer mit Angaben oder neben einer gleichen Marke.
export function packeAngaben(liste, stand) {
  const nachLat = liste.map((x, i) => ({ x, i })).sort((a, b) => a.x.lat - b.x.lat), behalten = new Set();
  nachLat.forEach((a, n) => {
    if (hatAngabe(a.x)) behalten.add(a.i);
    for (let k = n + 1; k < nachLat.length && nachLat[k].x.lat - a.x.lat < 0.003; k++) {
      const b = nachLat[k];
      if (meter(a.x, b.x) <= NACHBAR && (hatAngabe(a.x) || hatAngabe(b.x) || gleicheMarke(a.x, b.x))) behalten.add(a.i).add(b.i);
    }
  });
  const bleibt = liste.filter((_, i) => behalten.has(i)), marken = [...new Set(bleibt.map(x => x.marke))];
  return { format: FORMAT, stand, marken, liste: bleibt.map(x => [Math.round(x.lat * STELLEN), Math.round(x.lon * STELLEN), marken.indexOf(x.marke),
    [...ALLE].reverse().reduce((n, k) => n * 3 + WERTE.indexOf(x[k]), 0) * 2 + (x.rund ? 1 : 0)]) };
}
export function leseAngaben(j) {
  if (j?.format !== FORMAT || !Array.isArray(j.marken) || !Array.isArray(j.liste)) return [];
  return j.liste.filter(z => Array.isArray(z) && z.every(Number.isInteger) && j.marken[z[2]] !== undefined && z[3] >= 0 && z[3] < GROESSTER).map(([lat, lon, m, code]) => {
    const aus = { lat: lat / STELLEN, lon: lon / STELLEN, marke: j.marken[m], rund: code % 2 === 1 };
    let n = Math.floor(code / 2);
    for (const k of ALLE) { aus[k] = WERTE[n % 3]; n = Math.floor(n / 3); }
    return aus;
  });
}

// ------------------------------ eigene Angaben
const EIGEN = 'tankbuch-angaben-1', ZEIT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
export const nurGueltige = werte => Object.fromEntries(ALLE.filter(k => typeof werte?.[k] === 'boolean').map(k => [k, werte[k]]));
export const eigeneDatei = liste => ({ format: EIGEN, liste });
// null heißt: Die Datei ist unlesbar und darf nicht überschrieben werden. Einzelne kaputte Einträge werden übergangen.
export function leseEigene(j) {
  if (j?.format !== EIGEN || !Array.isArray(j.liste)) return null;
  return j.liste.filter(e => Number.isFinite(e?.lat) && Number.isFinite(e.lon) && ZEIT.test(e.geaendert) && !Number.isNaN(Date.parse(e.geaendert)))
    .map(e => ({ ...e, marke: typeof e.marke === 'string' ? e.marke : 'frei', werte: nurGueltige(e.werte) }));
}
// Je Tankstelle die neuere Fassung. Eine geleerte Angabe bleibt als Eintrag stehen, damit die alte nicht wiederkommt.
export function fuehreZusammen(a, b) {
  const alle = new Map(), punkt = e => `${e.lat.toFixed(5)},${e.lon.toFixed(5)}`;
  for (const e of [...a, ...b]) {
    const k = `${punkt(e)},${e.id ?? ''}`, alt = alle.get(k);
    if (!alt || e.geaendert > alt.geaendert) alle.set(k, e);
  }
  const l = [...alle.values()];
  // Bekam ein Eintrag später seine Kennung, ist die Fassung ohne sie überholt.
  return l.filter(e => e.id || !l.some(x => x.id && punkt(x) === punkt(e) && x.geaendert > e.geaendert));
}
export function vereine(osm, eigen) {
  const aus = Object.fromEntries(ALLE.map(k => [k,
    typeof eigen?.[k] === 'boolean' ? { wert: eigen[k], quelle: 'eigen' }
      : typeof osm?.[k] === 'boolean' ? { wert: osm[k], quelle: 'osm' } : { wert: null, quelle: null }]));
  return { ...aus, rund: aus.automat.wert === true && osm?.rund === true };
}
