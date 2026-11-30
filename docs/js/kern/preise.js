// Spritpreise auswerten: Antworten von Tankerkönig (Daten der MTS-K), Verlauf, Empfehlung, Alarm.
export class PreisFehler extends Error {}
export const FORMAT_PREISE = 'tankbuch-preise-1';
export const SORTEN = { e5: 'Super E5', e10: 'Super E10', diesel: 'Diesel' };
const ARTEN = Object.keys(SORTEN), STELLE = { e5: 2, e10: 3, diesel: 4 };
const STRASSE = 1.3, TAGE_NOETIG = 5, BEHALTEN = 28 * 864e5, STUNDE = 36e5, LOHNT = 0.01, ORTE = 12;
const betrag = x => (typeof x === 'number' && x > 0 ? x : null);
const mittel = l => l.reduce((a, x) => a + x, 0) / l.length;
const titel = t => (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, v, b) => v + b.toUpperCase()) : t);

function pruefe(j) {
  if (j?.ok === true) return j;
  throw new PreisFehler(typeof j?.message === 'string' ? `Der Preisdienst meldet: ${j.message}.` : 'Unerwartete Antwort vom Preisdienst.');
}
export function leseUmkreis(j) {
  const l = pruefe(j).stations;
  if (!Array.isArray(l) || l.some(s => typeof s?.id !== 'string' || !Number.isFinite(s.lat) || !Number.isFinite(s.lng))) throw new PreisFehler('Unerwartete Antwort vom Preisdienst.');
  return l.map(s => ({ id: s.id, name: String(s.name ?? '').trim(), marke: String(s.brand ?? '').trim(), strasse: [s.street, s.houseNumber].map(x => String(x ?? '').trim()).filter(Boolean).join(' '), ort: titel(String(s.place ?? '').trim()), lat: s.lat, lon: s.lng, offen: s.isOpen === true, e5: betrag(s.e5), e10: betrag(s.e10), diesel: betrag(s.diesel) }));
}
export function lesePreise(j) {
  const p = pruefe(j).prices;
  if (!p || typeof p !== 'object') throw new PreisFehler('Unerwartete Antwort vom Preisdienst.');
  return Object.fromEntries(Object.entries(p).map(([id, x]) => [id, { offen: x?.status === 'open', ...Object.fromEntries(ARTEN.map(a => [a, betrag(x?.[a])])) }]));
}
export function entfernung(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371;
}
// Was die Füllung wirklich kostet: Sprit samt Hin- und Rückweg. Straße = Luftlinie × 1,3 (geschätzt), Rabatt in Cent je Liter.
export function rechne({ stationen, pos, sorte, verbrauch, liter }) {
  const l = stationen.filter(s => s.offen && s[sorte]).map(s => {
    const km = entfernung(pos, s) * STRASSE, preis = s[sorte] - (s.rabatt ?? 0) / 100;
    return { ...s, km, preis, kosten: (liter + 2 * km * verbrauch / 100) * preis, ersparnis: 0, gegen: null };
  }).sort((a, b) => a.kosten - b.kosten);
  const naechste = [...l].sort((a, b) => a.km - b.km)[0], gegen = naechste === l[0] ? l[1] : naechste;
  if (gegen) { l[0].ersparnis = gegen.kosten - l[0].kosten; l[0].gegen = gegen.name; }
  return l;
}

// Verlauf: je Tankstelle und Stunde [Zeit in ms, Kennung, E5, E10, Diesel].
export function leseVerlauf(j) {
  if (j?.format !== FORMAT_PREISE || !Array.isArray(j.werte)) return [];
  return j.werte.filter(x => Array.isArray(x) && Number.isFinite(x[0]) && typeof x[1] === 'string');
}
export function ergaenzeVerlauf(verlauf, preise, jetzt) {
  const ms = jetzt.getTime(), stunde = Math.floor(ms / STUNDE);
  const neu = Object.entries(preise).filter(([id, p]) => p.offen && ARTEN.some(a => p[a]) && !verlauf.some(x => x[1] === id && Math.floor(x[0] / STUNDE) === stunde)).map(([id, p]) => [ms, id, p.e5, p.e10, p.diesel]);
  return neu.length ? [...verlauf.filter(x => ms - x[0] <= BEHALTEN), ...neu] : verlauf;
}
// Vergleicht den üblichen Preis dieser Stunde mit den übrigen Stunden des Tages.
export function empfehlung(verlauf, id, sorte, jetzt, aktuell) {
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
export const faelligeAlarme = (tankstellen, preise, sorte, gemeldet, heute) => tankstellen.filter(t => t.alarm > 0 && preise[t.id]?.offen && preise[t.id][sorte] && preise[t.id][sorte] <= t.alarm && gemeldet[t.id] !== heute);

export function orteZu(liste, text) {
  const t = text.trim().toLowerCase(), orte = new Map();
  if (t.length < 2) return [];
  for (const s of liste) if (s.ort?.toLowerCase().includes(t)) orte.set(s.ort, [...(orte.get(s.ort) ?? []), s]);
  const vorn = o => (o.toLowerCase().startsWith(t) ? 0 : 1);
  return [...orte].sort(([a], [b]) => vorn(a) - vorn(b) || a.localeCompare(b, 'de')).slice(0, ORTE).map(([ort, l]) => ({ ort, lat: mittel(l.map(s => s.lat)), lon: mittel(l.map(s => s.lon)) }));
}
