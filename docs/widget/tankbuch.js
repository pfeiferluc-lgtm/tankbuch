// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: gas-pump;

// Tankbuch-Widget für Scriptable. Das Skript muss „Tankbuch“ heißen.
// Preise: Tankerkönig (Daten der MTS-K), CC BY 4.0. Verzeichnis: © OpenStreetMap-Mitwirkende.
// Der Standort verlässt das iPhone nicht und wird nicht gespeichert. Der Schlüssel liegt im Schlüsselbund.
// Die Datei entsteht aus werkzeuge/widget-huelle.js und docs/js/kern: node werkzeuge/widget-bauen.mjs
const M_zahl = (() => {
// Zahlen und Datumsangaben lesen, ausgeben und rechnen. Datum ist immer 'JJJJ-MM-TT', Zeit 'HH:MM' (Ortszeit).
// Tage werden über UTC-Mitternacht gerechnet, damit die Zeitumstellung nichts verschiebt.
const TAG_MS = 864e5;
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const zwei = n => String(n).padStart(2, '0');

function leseZahl(text, art) {
  const t = String(text ?? '').replace(/[\s  ]/g, '').replace(/(km|€\/l|€|l)$/i, '');
  if (art === 'km') return /^(\d+|\d{1,3}(\.\d{3})+)$/.test(t) ? Number(t.replaceAll('.', '')) : null;
  if (/^\d{0,3}(\.\d{3})*,\d+$/.test(t) || /^\d*,\d+$/.test(t)) return Number(t.replaceAll('.', '').replace(',', '.'));
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

function runde(x, stellen) {
  const s = Math.abs(x).toPrecision(15);
  if (s.includes('e')) return Number(x.toFixed(stellen));
  return Math.sign(x) * Number(Math.round(Number(s + 'e' + stellen)) + 'e-' + stellen);
}

const formate = new Map();
function fmt(x, stellen) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '';
  if (!formate.has(stellen)) formate.set(stellen, new Intl.NumberFormat('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen }));
  return formate.get(stellen).format(runde(x, stellen));
}

const ms = datum => Date.parse(datum + 'T00:00:00Z');
const tage = (von, bis) => Math.round((ms(bis) - ms(von)) / TAG_MS);
const plusTage = (datum, n) => new Date(ms(datum) + n * TAG_MS).toISOString().slice(0, 10);
const monat = datum => datum.slice(0, 7);
const ersterTag = m => m + '-01';
function naechsterMonat(m) {
  const [j, n] = m.split('-').map(Number);
  return n === 12 ? `${j + 1}-01` : `${j}-${zwei(n + 1)}`;
}
const tageImMonat = m => tage(ersterTag(m), ersterTag(naechsterMonat(m)));
const monatsname = m => MONATE[Number(m.slice(5, 7)) - 1];

const excelDatum = datum => tage('1899-12-30', datum);
function excelZeit(zeit) {
  const [h, m] = zeit.split(':').map(Number);
  return (h * 60 + m) / 1440;
}

// Aus zwei der drei Werte wird der dritte berechnet. Sind alle drei da, meldet hinweis eine Abweichung von mehr als 2 Cent.
function ergaenze({ liter, preis, gesamt }) {
  const da = x => x !== null && x > 0;
  if (da(liter) && da(preis) && gesamt === null) return { liter, preis, gesamt: runde(liter * preis, 2), hinweis: false };
  if (da(liter) && da(gesamt) && preis === null) return { liter, preis: runde(gesamt / liter, 3), gesamt, hinweis: false };
  if (da(preis) && da(gesamt) && liter === null) return { liter: runde(gesamt / preis, 2), preis, gesamt, hinweis: false };
  const hinweis = da(liter) && da(preis) && da(gesamt) && runde(Math.abs(runde(liter * preis, 2) - gesamt), 2) > 0.02;
  return { liter, preis, gesamt, hinweis };
}
return { leseZahl, runde, fmt, tage, plusTage, monat, ersterTag, naechsterMonat, tageImMonat, monatsname, excelDatum, excelZeit, ergaenze };
})();
const M_preise = (() => {
// Spritpreise auswerten: Antworten von Tankerkönig (Daten der MTS-K), Verlauf, Empfehlung, Alarm.
class PreisFehler extends Error {}
const FORMAT_PREISE = 'tankbuch-preise-1';
const SORTEN = { e5: 'Super E5', e10: 'Super E10', diesel: 'Diesel' };
const ARTEN = Object.keys(SORTEN), STELLE = { e5: 2, e10: 3, diesel: 4 };
const STRASSE = 1.3, TAGE_NOETIG = 5, BEHALTEN = 28 * 864e5, STUNDE = 36e5, LOHNT = 0.01, ORTE = 12;
const betrag = x => (typeof x === 'number' && x > 0 ? x : null);
const mittel = l => l.reduce((a, x) => a + x, 0) / l.length;
const titel = t => (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, v, b) => v + b.toUpperCase()) : t);

function pruefe(j) {
  if (j?.ok === true) return j;
  throw new PreisFehler(typeof j?.message === 'string' ? `Der Preisdienst meldet: ${j.message}.` : 'Unerwartete Antwort vom Preisdienst.');
}
function leseUmkreis(j) {
  const l = pruefe(j).stations;
  if (!Array.isArray(l) || l.some(s => typeof s?.id !== 'string' || !Number.isFinite(s.lat) || !Number.isFinite(s.lng))) throw new PreisFehler('Unerwartete Antwort vom Preisdienst.');
  return l.map(s => ({ id: s.id, name: String(s.name ?? '').trim(), marke: String(s.brand ?? '').trim(), strasse: [s.street, s.houseNumber].map(x => String(x ?? '').trim()).filter(Boolean).join(' '), ort: titel(String(s.place ?? '').trim()), lat: s.lat, lon: s.lng, offen: s.isOpen === true, e5: betrag(s.e5), e10: betrag(s.e10), diesel: betrag(s.diesel) }));
}
function lesePreise(j) {
  const p = pruefe(j).prices;
  if (!p || typeof p !== 'object') throw new PreisFehler('Unerwartete Antwort vom Preisdienst.');
  return Object.fromEntries(Object.entries(p).map(([id, x]) => [id, { offen: x?.status === 'open', ...Object.fromEntries(ARTEN.map(a => [a, betrag(x?.[a])])) }]));
}
function entfernung(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371;
}
// Was die Füllung wirklich kostet: Sprit samt Hin- und Rückweg. Straße = Luftlinie × 1,3 (geschätzt), Rabatt in Cent je Liter.
function rechne({ stationen, pos, sorte, verbrauch, liter }) {
  const l = stationen.filter(s => s.offen && s[sorte]).map(s => {
    const km = entfernung(pos, s) * STRASSE, preis = s[sorte] - (s.rabatt ?? 0) / 100;
    return { ...s, km, preis, kosten: (liter + 2 * km * verbrauch / 100) * preis, ersparnis: 0, gegen: null };
  }).sort((a, b) => a.kosten - b.kosten);
  const naechste = [...l].sort((a, b) => a.km - b.km)[0], gegen = naechste === l[0] ? l[1] : naechste;
  if (gegen) { l[0].ersparnis = gegen.kosten - l[0].kosten; l[0].gegen = gegen.name; }
  return l;
}

// Verlauf: je Tankstelle und Stunde [Zeit in ms, Kennung, E5, E10, Diesel].
function leseVerlauf(j) {
  if (j?.format !== FORMAT_PREISE || !Array.isArray(j.werte)) return [];
  return j.werte.filter(x => Array.isArray(x) && Number.isFinite(x[0]) && typeof x[1] === 'string');
}
function ergaenzeVerlauf(verlauf, preise, jetzt) {
  const ms = jetzt.getTime(), stunde = Math.floor(ms / STUNDE);
  const neu = Object.entries(preise).filter(([id, p]) => p.offen && ARTEN.some(a => p[a]) && !verlauf.some(x => x[1] === id && Math.floor(x[0] / STUNDE) === stunde)).map(([id, p]) => [ms, id, p.e5, p.e10, p.diesel]);
  return neu.length ? [...verlauf.filter(x => ms - x[0] <= BEHALTEN), ...neu] : verlauf;
}
// Vergleicht den üblichen Preis dieser Stunde mit den übrigen Stunden des Tages.
function empfehlung(verlauf, id, sorte, jetzt, aktuell) {
  const tage = new Set(), stunden = new Map();
  for (const x of verlauf) {
    if (x[1] !== id || !x[STELLE[sorte]]) continue;
    const d = new Date(x[0]);
    tage.add(d.toDateString());
    stunden.set(d.getHours(), [...(stunden.get(d.getHours()) ?? []), x[STELLE[sorte]]]);
  }
  if (tage.size < TAGE_NOETIG) return { art: 'zu-wenig', tage: tage.size, noetig: TAGE_NOETIG };
  if (!stunden.has(jetzt.getHours())) return { art: 'unklar' };
  const basis = mittel(stunden.get(jetzt.getHours()));
  const [beste] = [...stunden].filter(([s]) => s > jetzt.getHours()).map(([stunde, l]) => ({ stunde, wert: mittel(l) })).sort((a, b) => a.wert - b.wert || a.stunde - b.stunde);
  return beste && basis - beste.wert >= LOHNT ? { art: 'warten', stunde: beste.stunde, preis: aktuell + beste.wert - basis } : { art: 'jetzt' };
}
const faelligeAlarme = (tankstellen, preise, sorte, gemeldet, heute) => tankstellen.filter(t => t.alarm > 0 && preise[t.id]?.offen && preise[t.id][sorte] && preise[t.id][sorte] <= t.alarm && gemeldet[t.id] !== heute);

function orteZu(liste, text) {
  const t = text.trim().toLowerCase(), orte = new Map();
  if (t.length < 2) return [];
  for (const s of liste) if (s.ort?.toLowerCase().includes(t)) orte.set(s.ort, [...(orte.get(s.ort) ?? []), s]);
  const vorn = o => (o.toLowerCase().startsWith(t) ? 0 : 1);
  return [...orte].sort(([a], [b]) => vorn(a) - vorn(b) || a.localeCompare(b, 'de')).slice(0, ORTE).map(([ort, l]) => ({ ort, lat: mittel(l.map(s => s.lat)), lon: mittel(l.map(s => s.lon)) }));
}
return { PreisFehler, FORMAT_PREISE, SORTEN, leseUmkreis, lesePreise, entfernung, rechne, leseVerlauf, ergaenzeVerlauf, empfehlung, faelligeAlarme, orteZu };
})();
const M_marken = (() => {
// Marken erkennen. Die Logos liegen nur in der eigenen Dropbox (Logos/logos.json), ohne Logo steht ein Schild in Markenfarbe.
const MARKEN = [
  ['aral', 'Aral', /\baral\b/, '#0a3d91', '#fff'], ['shell', 'Shell', /\bshell\b/, '#fbce07', '#b5121b'], ['esso', 'Esso', /\besso\b/, '#fff', '#d5001c'],
  ['agip', 'Agip', /\b(agip|eni)\b/, '#ffd400', '#111'], ['total', 'Total', /\btotal/, '#fff', '#e2001a'], ['jet', 'JET', /\bjet\b/, '#ffd800', '#003b8e'],
  ['orlen', 'Orlen', /\borlen\b/, '#e4002b', '#fff', 'orlen-neu'], ['orlen', 'star', /\bstar\b/, '#e4002b', '#fff'], ['avia', 'Avia', /\bavia\b/, '#e30613', '#fff'], ['hem', 'HEM', /\bhem\b/, '#fff', '#e2001a'],
  ['omv', 'OMV', /\bomv\b/, '#00235a', '#9fe54b'], ['raiffeisen', 'Raiffeisen', /\braiffeisen/, '#00633a', '#ffe500'], ['bft', 'bft', /\bbft\b/, '#0055a5', '#fff'],
  ['westfalen', 'Westfalen', /\bwestfalen\b/, '#e2001a', '#fff'], ['q1', 'Q1', /\bq1\b/, '#e2001a', '#fff'], ['oil', 'OIL!', /\boil!/, '#fff', '#e2001a'],
  ['tamoil', 'Tamoil', /\btamoil\b/, '#0a3d91', '#fff'], ['classic', 'Classic', /\bclassic\b/, '#0b6b3a', '#fff'], ['sprint', 'Sprint', /\bsprint\b/, '#e2001a', '#fff'],
  ['globus', 'Globus', /\bglobus\b/, '#f08a00', '#fff'], ['bell', 'Bell', /\bbell oil\b/, '#0055a5', '#fff'],
  ['frei', 'Calpam', /\bcalpam\b/, '#4f656b', '#fff', 'calpam'],
].map(([art, text, muster, grund, schrift, logo = art]) => ({ art, text, muster, grund, schrift, logo }));

function markeVon(marke, name) {
  for (const t of [marke, name]) { const m = MARKEN.find(x => x.muster.test((t ?? '').toLowerCase())); if (m) return m; }
  return { art: 'frei', text: marke?.trim() || 'Frei', grund: '#4f656b', schrift: '#fff' };
}
function logosLesen(j) {
  if (j?.format !== 'tankbuch-logos-1' || !j.logos) return {};
  return Object.fromEntries(MARKEN.map(m => [m.logo, j.logos[m.logo]]).filter(([, d]) => typeof d === 'string' && /^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(d)));
}
return { markeVon, logosLesen };
})();
const M_widget = (() => {
// Rechnen für das Widget in Scriptable: Übergabe, Zeilen, Suchpunkt, Takt. Ohne DOM, ohne Netz, ohne Schlüssel.
const { markeVon } = M_marken;
const { entfernung, SORTEN } = M_preise;
const { fmt } = M_zahl;

const FORMAT_WIDGET = 'tankbuch-widget-1';
const SKRIPT = 'scriptable:///run/Tankbuch?daten=', HOECHSTENS = 3, LAENGE = 40, KM = 10, SUCHKREIS = 15, WEITESTENS = 25;
const MINUTE = 60000, FRISCH = 5 * MINUTE, WIEDER = 10 * MINUTE, VERZUG = 5000, GEDULD = 20 * MINUTE, VERTRETBAR = 30 * MINUTE, AKTUELL = 30 * MINUTE, VERFALL = 12 * 60 * MINUTE;
const FUELLWORT = /^(sb|und|u\.?|&|der|die|das|am|im|freie[rs]?|(sb-)?tankstellen?|tankstation|tank|station|servicestation|service|shop|getränkemarkt|markt|autohaus|waschanlage|inh\.?|inhaber|gmbh|mbh|co\.?|kg|ohg|ag|e\.?\s?k\.?)$/i;

function leseArt(parameter) {
  const t = typeof parameter === 'string' ? parameter.normalize('NFC').trim().toLowerCase() : '';
  return t === 'test' ? 'test' : /^(in der )?(nähe|naehe|nahe|umgebung)$/.test(t) ? 'naehe' : 'favoriten';
}

const gross = t => (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, v, b) => v + b.toUpperCase()) : t);
function kurzname({ marke, name }) {
  const m = markeVon(marke, name);
  if (m.art !== 'frei') return m.text;
  const t = gross((name ?? '').trim()), rest = t.split(/\s+/).filter(w => !FUELLWORT.test(w)).join(' ').replace(/[\s&,.-]+$/, '');
  return (rest || t || 'Tankstelle').slice(0, LAENGE);
}

// Der Schlüssel, Alarme und Rabatte gehören nicht in die Übergabe.
const packe = ({ sorte, tankstellen }) => JSON.stringify({ format: FORMAT_WIDGET, sorte, tankstellen: tankstellen.slice(0, HOECHSTENS).map(s => ({ id: s.id, name: s.kurz?.trim().slice(0, LAENGE) || kurzname(s), ort: (s.ort ?? '').slice(0, LAENGE), lat: s.lat, lon: s.lon })) });
const link = einstellungen => SKRIPT + encodeURIComponent(packe(einstellungen));
const zahl = (x, grenze) => typeof x === 'number' && Math.abs(x) <= grenze;
// Den Link kann jeder bauen: Es zählt nur, was genau passt.
function lesePaket(text) {
  let j;
  try { j = JSON.parse(text); } catch { return null; }
  if (j?.format !== FORMAT_WIDGET || !Object.hasOwn(SORTEN, j.sorte) || !Array.isArray(j.tankstellen) || j.tankstellen.length > HOECHSTENS) return null;
  const gut = s => typeof s?.id === 'string' && /^[0-9a-z-]{8,64}$/i.test(s.id) && typeof s.name === 'string' && s.name.trim() && typeof s.ort === 'string' && zahl(s.lat, 90) && zahl(s.lon, 180);
  if (!j.tankstellen.every(gut)) return null;
  return { sorte: j.sorte, tankstellen: j.tankstellen.map(({ id, name, ort, lat, lon }) => ({ id, name: name.trim().slice(0, LAENGE), ort: ort.slice(0, LAENGE), lat, lon })) };
}

function markiere(zeilen) {
  const preise = zeilen.map(z => z.preis).filter(p => p !== null), min = Math.min(...preise);
  return zeilen.map(z => ({ ...z, guenstig: z.preis === min && preise.some(p => p !== min) }));
}
function zeilenFavoriten({ sorte, tankstellen }, preise) {
  const rang = { offen: 0, ohne: 1, zu: 2 };
  const l = tankstellen.map(s => {
    const p = preise[s.id], zustand = !p ? 'ohne' : !p.offen ? 'zu' : p[sorte] ? 'offen' : 'ohne';
    return { name: s.name, zusatz: s.ort, preis: zustand === 'offen' ? p[sorte] : null, zustand, ziel: { lat: s.lat, lon: s.lon } };
  });
  return markiere(l.sort((a, b) => rang[a.zustand] - rang[b.zustand] || (a.preis ?? 0) - (b.preis ?? 0)));
}
// Ohne Standort gilt die Reihenfolge der Antwort: nach Entfernung vom Suchpunkt.
function zeilenNaehe(stationen, pos, sorte) {
  const l = stationen.filter(s => s.offen && s[sorte]).map(s => ({ s, weg: pos ? entfernung(pos, s) : 0 })).filter(x => x.weg <= KM);
  return markiere(l.sort((a, b) => a.weg - b.weg).slice(0, HOECHSTENS).map(({ s, weg }) => ({ name: kurzname(s), zusatz: pos ? `${fmt(weg, 1)} km` : s.ort, preis: s[sorte], zustand: 'offen', ziel: { lat: s.lat, lon: s.lon } })));
}

// Widgets haben wenig Speicher: Vom Verzeichnis bleiben nur die Punkte (Grad × 10.000), hintereinander.
const flach = j => (j?.format === 'tankstellen-1' && Array.isArray(j.liste) ? j.liste.flatMap(([lat, lon]) => [lat, lon]) : []);
function suchpunktFlach(punkte, pos) {
  let beste = null, weg = WEITESTENS;
  for (let i = 0; i + 1 < punkte.length; i += 2) {
    const p = { lat: punkte[i] / 1e4, lon: punkte[i + 1] / 1e4 }, w = entfernung(pos, p);
    if (w <= weg && (!beste || w < weg)) { beste = p; weg = w; }
  }
  return beste;
}
// Gesucht wird 15 km um die Mitte, gezeigt 10 km um das iPhone.
const gedeckt = (mitte, pos) => !pos || entfernung(mitte, pos) <= SUCHKREIS - KM;

const vergangen = (zeit, jetzt) => (zeit === null || zeit > jetzt ? Infinity : jetzt - zeit);
// Höchstens eine Anfrage je Minute über alle Widgets. Wer warten musste, kommt vor dem anderen dran.
function plane({ art, jetzt, stand, anfrage, wartet }) {
  const alter = vergangen(stand, jetzt), her = vergangen(anfrage, jetzt);
  if (alter < FRISCH) return { laden: false, warten: false, wieder: stand + WIEDER };
  if (her < MINUTE) return { laden: false, warten: true, wieder: anfrage + MINUTE + VERZUG };
  if (wartet && wartet.art !== art && vergangen(wartet.zeit, jetzt) < GEDULD && alter < VERTRETBAR) return { laden: false, warten: false, wieder: jetzt + 2 * MINUTE };
  return { laden: true, warten: false, wieder: jetzt + WIEDER };
}

const zwei = n => String(n).padStart(2, '0');
function standText(zeit, jetzt) {
  const alter = vergangen(zeit, jetzt);
  if (alter > VERFALL) return { text: 'Keine aktuellen Preise', alt: true, zuAlt: true };
  const d = new Date(zeit), uhr = `${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  if (alter <= AKTUELL) return { text: `Stand ${uhr}`, alt: false, zuAlt: false };
  return { text: `Preise von ${d.toDateString() === new Date(jetzt).toDateString() ? '' : 'gestern '}${uhr}`, alt: true, zuAlt: false };
}

function leseSchluessel(text) {
  const t = String(text ?? '').trim().toLowerCase();
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(t) ? t : null;
}
return { FORMAT_WIDGET, leseArt, kurzname, packe, link, lesePaket, zeilenFavoriten, zeilenNaehe, flach, suchpunktFlach, gedeckt, plane, standText, leseSchluessel };
})();
const { lesePreise, leseUmkreis, PreisFehler, SORTEN } = M_preise, { fmt } = M_zahl;
const { flach, FORMAT_WIDGET, gedeckt, leseArt, lesePaket, leseSchluessel, plane, standText, suchpunktFlach, zeilenFavoriten, zeilenNaehe } = M_widget;
const ADRESSE = 'https://pfeiferluc-lgtm.github.io/tankbuch/', DIENST = 'https://creativecommons.tankerkoenig.de/json/';
const SCHLUESSEL = 'tankbuch-tankerkoenig', PROBE = 'tankbuch-probe', MINUTE = 60000, UNGENAU = 3000;
const ARTEN = { favoriten: 'Favoriten', naehe: 'In der Nähe' };
const jetzt = () => Date.now();

// Ablage: eigener Ordner, nicht in der iCloud. Ein Fehler beim Lesen oder Schreiben darf das Widget nicht aufhalten.
const fm = FileManager.local(), ordner = fm.joinPath(fm.libraryDirectory(), 'tankbuch-widget');
const pfad = name => fm.joinPath(ordner, `${name}.json`);
function lies(name) { try { return fm.fileExists(pfad(name)) ? JSON.parse(fm.readString(pfad(name))) : null; } catch { return null; } }
function schreib(name, inhalt) {
  try { if (!fm.fileExists(ordner)) fm.createDirectory(ordner, true); fm.writeString(pfad(name), JSON.stringify(inhalt)); } catch { /* dann ohne Gedächtnis */ }
}
function loesche(name) { try { if (fm.fileExists(pfad(name))) fm.remove(pfad(name)); } catch { /* bleibt liegen */ } }
function schluessel() { try { return Keychain.contains(SCHLUESSEL) ? Keychain.get(SCHLUESSEL) : null; } catch { return null; } }
const liesZeit = x => (Number.isFinite(x?.zeit) ? x.zeit : null);
// lesePaket gibt die Angaben ohne Format zurück, und so liegen sie auch in der Ablage.
const liesPaket = () => { const p = lies('paket'); return p && lesePaket(JSON.stringify({ format: FORMAT_WIDGET, ...p })); };

async function hole(adresse) {
  const r = new Request(adresse);
  r.timeoutInterval = 12;
  let t;
  try { t = await r.loadString(); } catch { throw new PreisFehler('Keine Verbindung zum Netz.'); }
  if (r.response?.statusCode !== 200) throw new PreisFehler(`Der Dienst ist gerade nicht erreichbar (${r.response?.statusCode ?? '?'}).`);
  return t;
}
const entziffere = t => { try { return JSON.parse(t); } catch { throw new PreisFehler('Unerwartete Antwort vom Dienst.'); } };
async function frage(weg) {
  const s = schluessel();
  if (!s) throw new PreisFehler('Öffne das Skript in Scriptable und gib deinen Schlüssel ein.');
  schreib('anfrage', { zeit: jetzt() });
  return entziffere(await hole(`${DIENST}${weg}&apikey=${s}`));
}
async function punkte(neu = false) {
  const alt = lies('punkte');
  if (!neu && Array.isArray(alt) && alt.length) return alt;
  const p = flach(entziffere(await hole(`${ADRESSE}daten/tankstellen.json`)));
  if (p.length) schreib('punkte', p);
  return p;
}
// Jeder Fehler (keine Erlaubnis, gesperrt, zu ungenau, Frist vorbei) ergibt null.
async function standort(frist) {
  try {
    Location.setAccuracyToHundredMeters();
    const p = await new Promise(fertig => {
      const uhr = Timer.schedule(frist, false, () => fertig(null)), aus = x => { uhr.invalidate(); fertig(x); };
      Location.current().then(aus, () => aus(null));
    });
    return p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && (p.horizontalAccuracy ?? 0) <= UNGENAU ? { lat: p.latitude, lon: p.longitude } : null;
  } catch { return null; }
}

function planen(art, stand) {
  const w = lies('wartet'), wartet = liesZeit(w) === null ? null : w;
  const p = plane({ art, jetzt: jetzt(), stand, anfrage: liesZeit(lies('anfrage')), wartet });
  if (p.warten) schreib('wartet', { art, zeit: jetzt() });
  else if (p.laden && wartet?.art === art) loesche('wartet');
  return p;
}
// Lädt, wenn es Zeit ist, und behält sonst die letzten Werte samt Uhrzeit.
async function aktuell(art, alt, lade) {
  const plan = planen(art, liesZeit(alt));
  let werte = alt, fehler = null;
  if (plan.laden) try { werte = { zeit: jetzt(), ...(await lade()) }; schreib(art, werte); } catch (e) { fehler = e; }
  return { werte, stand: standText(liesZeit(werte), jetzt()), fehler, wieder: plan.wieder };
}
const grund = e => (e instanceof PreisFehler ? e.message : 'Gerade sind keine Preise da.');

async function favoriten(paket) {
  if (!paket.tankstellen.length) return hinweis('Wähle im Tankbuch unter „Preise“ deine Tankstellen aus und übergib sie ans Widget.');
  const ids = paket.tankstellen.map(s => s.id), alt = lies('favoriten');
  const passt = alt?.preise && typeof alt.preise === 'object' && ids.every(id => id in alt.preise);
  const { werte, stand, fehler, wieder } = await aktuell('favoriten', passt ? alt : null, async () => {
    const p = lesePreise(await frage(`prices.php?ids=${ids.join(',')}`));
    return { preise: Object.fromEntries(ids.map(id => [id, p[id] ?? null])) };
  });
  if (stand.zuAlt) return hinweis(fehler ? grund(fehler) : 'Die Preise kommen gleich.', wieder);
  return tafel({ sorte: paket.sorte, art: 'favoriten', zeilen: zeilenFavoriten(paket, werte.preise), stand, wieder });
}

async function naehe(paket, frist) {
  const pos = await standort(frist), alt = lies('naehe');
  const passt = alt && Array.isArray(alt.stationen) && Number.isFinite(alt.mitte?.lat) && Number.isFinite(alt.mitte?.lon) && gedeckt(alt.mitte, pos);
  const { werte, stand, fehler, wieder } = await aktuell('naehe', passt ? alt : null, async () => {
    if (!pos) throw new PreisFehler('Der Standort ist nicht verfügbar. Erlaube ihn Scriptable unter Einstellungen, Ortungsdienste.');
    const mitte = suchpunktFlach(await punkte(), pos);
    if (!mitte) throw new PreisFehler('Im Umkreis von 25 km ist keine Tankstelle bekannt.');
    // Nach draußen geht nur die nächste Tankstelle aus dem Verzeichnis, immer mit 15 km Umkreis.
    const l = leseUmkreis(await frage(`list.php?lat=${mitte.lat.toFixed(3)}&lng=${mitte.lon.toFixed(3)}&rad=15&sort=dist&type=all`));
    return { mitte, stationen: l.map(({ name, marke, ort, lat, lon, offen, e5, e10, diesel }) => ({ name, marke, ort, lat, lon, offen, e5, e10, diesel })) };
  });
  if (stand.zuAlt) return hinweis(fehler ? grund(fehler) : 'Die Preise kommen gleich.', wieder);
  const zeilen = zeilenNaehe(werte.stationen, pos, paket.sorte);
  return zeilen.length ? tafel({ sorte: paket.sorte, art: 'naehe', zeilen, stand, wieder }) : hinweis('Im Umkreis von 10 km ist gerade keine geöffnete Tankstelle mit Preis.', wieder);
}

// Zeigt, was an diesem Ort erreichbar ist, zum Beispiel im Auto bei gesperrtem iPhone. Ohne Koordinaten und ohne Schlüssel.
async function probe(frist) {
  const klappt = async fn => { try { return Boolean(await fn()); } catch { return false; } };
  const l = [['Netz', await klappt(() => hole(`${ADRESSE}manifest.webmanifest`))], ['Ort', await klappt(() => standort(frist))], ['Schlüsselbund', await klappt(() => Keychain.get(PROBE) === 'ja')], ['Datei', await klappt(() => lies('probe')?.ok === true)]];
  const w = blatt(jetzt() + 5 * MINUTE), zwei = n => String(n).padStart(2, '0'), d = new Date(jetzt());
  schrift(w, 'Tankbuch-Test', Font.boldSystemFont(13), FARBE.text);
  for (const [was, gut] of l) {
    w.addSpacer(null);
    const z = w.addStack();
    schrift(z, was, Font.systemFont(14), FARBE.text);
    z.addSpacer(null);
    schrift(z, gut ? '✓' : '✗', Font.boldSystemFont(14), gut ? FARBE.gut : FARBE.achtung);
  }
  w.addSpacer(null);
  schrift(w, `Zuletzt ${[d.getHours(), d.getMinutes(), d.getSeconds()].map(zwei).join(':')}`, Font.systemFont(11), FARBE.leise);
  return w;
}

// Aussehen: hell dunkle Schrift, dunkel wie die Preistafel der App. CarPlay blendet den Grund aus, die Schrift bleibt lesbar.
const farbe = (hell, dunkel) => Color.dynamic(new Color(hell), new Color(dunkel));
const FARBE = { grund: farbe('#fafcfc', '#0c3640'), text: farbe('#12262c', '#eaf6f4'), leise: farbe('#4f656b', '#a9c9cd'), gut: farbe('#0a5563', '#f2c879'), achtung: farbe('#9a3412', '#f2c879') };
function schrift(wo, text, font, textColor) { return Object.assign(wo.addText(text), { font, textColor, lineLimit: 1, minimumScaleFactor: 0.7 }); }
function blatt(wieder) {
  const w = new ListWidget();
  w.backgroundColor = FARBE.grund;
  w.setPadding(12, 12, 10, 12);
  w.refreshAfterDate = new Date(wieder);
  return w;
}
function hinweis(text, wieder = jetzt() + 10 * MINUTE) {
  const w = blatt(wieder);
  schrift(w, 'Tankbuch', Font.boldSystemFont(13), FARBE.text);
  w.addSpacer(null);
  Object.assign(schrift(w, text, Font.systemFont(13), FARBE.text), { lineLimit: 6 });
  w.addSpacer(null);
  return w;
}
function preis(wo, z) {
  const p = wo.addStack(), laut = z.guenstig ? FARBE.gut : FARBE.text;
  p.size = new Size(60, 0);
  p.topAlignContent();
  p.addSpacer(null);
  if (z.preis === null) { schrift(p, z.zustand === 'zu' ? 'zu' : '–', Font.systemFont(15), FARBE.leise); return; }
  // Die günstigste ist nicht nur an der Farbe zu erkennen.
  if (z.guenstig) { schrift(p, '●', Font.systemFont(7), laut); p.addSpacer(2); }
  const t = fmt(z.preis, 3);
  schrift(p, t.slice(0, -1), new Font('DINAlternate-Bold', 20), laut);
  schrift(p, t.slice(-1), new Font('DINAlternate-Bold', 12), laut);
}
function tafel({ sorte, art, zeilen, stand, wieder }) {
  const w = blatt(wieder), kopf = w.addStack();
  kopf.centerAlignContent();
  schrift(kopf, SORTEN[sorte], Font.boldSystemFont(13), FARBE.text);
  kopf.addSpacer(null);
  schrift(kopf, ARTEN[art], Font.systemFont(11), FARBE.leise);
  for (const z of zeilen) {
    w.addSpacer(null);
    const r = w.addStack(), wer = r.addStack();
    r.centerAlignContent();
    wer.layoutVertically();
    schrift(wer, z.name, Font.semiboldSystemFont(13), FARBE.text);
    if (z.zusatz) schrift(wer, z.zusatz, Font.systemFont(11), FARBE.leise);
    r.addSpacer(null);
    preis(r, z);
  }
  w.addSpacer(null);
  schrift(w, stand.text, Font.systemFont(11), stand.alt ? FARBE.achtung : FARBE.leise);
  w.url = `https://maps.apple.com/?daddr=${zeilen[0].ziel.lat},${zeilen[0].ziel.lon}&dirflg=d`;
  return w;
}
async function widget(art, frist = 8000) {
  try {
    if (art === 'test') return await probe(frist);
    const paket = liesPaket();
    if (!paket) return hinweis('Tippe im Tankbuch unter Einstellungen bei „Widget und CarPlay“ auf „An Widget übergeben“.');
    return await (art === 'naehe' ? naehe(paket, frist) : favoriten(paket));
  } catch (e) { return hinweis(grund(e)); }
}

async function fenster(titel, text, aktionen, abbruch = 'Abbrechen') {
  const a = new Alert();
  a.title = titel;
  a.message = text;
  for (const t of aktionen) if (/löschen/i.test(t)) a.addDestructiveAction(t); else a.addAction(t);
  a.addCancelAction(abbruch);
  return aktionen[await a.presentAlert()] ?? null;
}
async function gibSchluesselEin() {
  const a = new Alert();
  a.title = 'Schlüssel von Tankerkönig';
  a.message = 'Er bleibt im Schlüsselbund dieses iPhones und geht nur an Tankerkönig.';
  a.addSecureTextField('Schlüssel', '');
  a.addAction('Speichern');
  a.addCancelAction('Abbrechen');
  if (await a.presentAlert() !== 0) return;
  const s = leseSchluessel(a.textFieldValue(0));
  if (!s) { await fenster('Nicht gespeichert', 'Das ist kein gültiger Schlüssel. Er besteht aus fünf Gruppen mit Bindestrichen.', [], 'OK'); return; }
  Keychain.set(SCHLUESSEL, s);
}
async function uebernimm(text) {
  const p = lesePaket(text);
  if (!p) { await fenster('Nicht übernommen', 'Die Übergabe war unvollständig. Tippe im Tankbuch noch einmal auf „An Widget übergeben“.', [], 'OK'); return; }
  if (await fenster('Ins Widget übernehmen?', [SORTEN[p.sorte], ...p.tankstellen.map(s => s.name)].join('\n'), ['Übernehmen']) === null) return;
  schreib('paket', p);
  if (!schluessel()) await gibSchluesselEin();
  try { await punkte(true); } catch { /* das Widget holt es nach */ }
}
async function programm() {
  // Für den Autotest: ein belangloser Eintrag im Schlüsselbund und eine Datei.
  try { Keychain.set(PROBE, 'ja'); } catch { /* der Test zeigt es */ }
  schreib('probe', { ok: true });
  const daten = args.queryParameters?.daten;
  if (typeof daten === 'string' && daten) await uebernimm(daten);
  for (;;) {
    const p = liesPaket(), s = schluessel();
    const wahl = await fenster('Tankbuch-Widget', `${p ? `${SORTEN[p.sorte]}, ${p.tankstellen.length} ${p.tankstellen.length === 1 ? 'Tankstelle' : 'Tankstellen'}` : 'Noch nichts übergeben'}\n${s ? 'Schlüssel eingegeben' : 'Schlüssel fehlt noch'}\n\nPreise: Tankerkönig (MTS-K), CC BY 4.0\nVerzeichnis: © OpenStreetMap-Mitwirkende`,
      ['Vorschau Favoriten', 'Vorschau In der Nähe', s ? 'Schlüssel ändern' : 'Schlüssel eingeben', 'Autotest', ...(s ? ['Schlüssel löschen'] : [])], 'Schließen');
    if (wahl === null) return;
    if (wahl === 'Vorschau Favoriten') await (await widget('favoriten')).presentSmall();
    else if (wahl === 'Vorschau In der Nähe') await (await widget('naehe', MINUTE)).presentSmall();
    else if (wahl === 'Autotest') await (await widget('test', MINUTE)).presentSmall();
    else if (wahl !== 'Schlüssel löschen') await gibSchluesselEin();
    else if (await fenster('Schlüssel löschen?', 'Das Widget zeigt dann keine Preise mehr.', ['Löschen']) !== null) { Keychain.remove(SCHLUESSEL); for (const n of ['favoriten', 'naehe', 'wartet']) loesche(n); }
  }
}

if (config.runsInWidget) Script.setWidget(await widget(leseArt(args.widgetParameter)));
else await programm();
Script.complete();
