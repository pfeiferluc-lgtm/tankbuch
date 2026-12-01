// Öffnungszeiten einer Tankstelle, wie Tankerkönig sie meldet. Was nicht eindeutig lesbar ist, wird nicht ausgelegt.
import { leseUmkreis, PreisFehler } from './preise.js';

const TAG = 1440, MORGENS = 360, TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const NAMEN = new Map([...TAGE.flatMap((t, i) => [[t.toLowerCase(), i], [t.toLowerCase() + 's', i], [t.slice(0, 2).toLowerCase(), i]]), ['sonnabend', 5], ['sonnabends', 5], ['sonn-', 6]]);
const FEST = ['1.1', '6.1', '8.3', '1.5', '8.8', '15.8', '20.9', '3.10', '31.10', '1.11', '25.12', '26.12'], NACH_OSTERN = [-2, 0, 1, 39, 49, 50, 60];
const plus = (d, tage) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + tage);
const wochentag = d => (d.getDay() + 6) % 7;

// ------------------------------ Feiertage irgendwo in Deutschland
function ostern(j) {
  const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return new Date(j, Math.floor(n / 31) - 1, n % 31 + 1);
}
export function feiertag(tag) {
  const j = tag.getFullYear(), gleich = d => d.getMonth() === tag.getMonth() && d.getDate() === tag.getDate(), o = ostern(j), vor = new Date(j, 10, 23);
  if (FEST.includes(`${tag.getDate()}.${tag.getMonth() + 1}`) || NACH_OSTERN.some(n => gleich(plus(o, n)))) return true;
  return gleich(plus(vor, -((vor.getDay() + 4) % 7 || 7)));   // Buß- und Bettag: Mittwoch vor dem 23.11.
}

// ------------------------------ Antwort von detail.php
export function leseDetail(j) {
  if (j?.ok === true && (!j.station || typeof j.station !== 'object')) throw new PreisFehler('Unerwartete Antwort vom Preisdienst.');
  const { offen, name, marke, strasse, ort, lat, lon, e5, e10, diesel } = leseUmkreis({ ...j, stations: [{ ...j?.station, id: 'x' }] })[0];
  const zeit = t => (/^\d\d:\d\d(:\d\d)?$/.test(t) ? t.slice(0, 5) : null), liste = x => (Array.isArray(x) ? x : []);
  return { name, marke, strasse, ort, lat, lon,
    zeiten: liste(j.station.openingTimes).filter(z => typeof z?.text === 'string').map(z => ({ text: z.text.trim(), von: zeit(z.start), bis: zeit(z.end) })),
    sonder: liste(j.station.overrides).filter(t => typeof t === 'string' && t.trim()), rund: j.station.wholeDay === true, offen, e5, e10, diesel };
}

// ------------------------------ Wortlaut
// Wochentage (0 Montag) und ob Feiertage genannt sind; null: nicht eindeutig.
function tageIn(text) {
  let t = text.toLowerCase().replaceAll('ß', 'ss').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  const alle = /^täglich( |$)/.test(t);
  if (alle) {
    t = t.slice(7).trim();
    if (!t) return new Set([0, 1, 2, 3, 4, 5, 6]);
    if (!t.startsWith('ausser ')) return null;
    t = t.slice(7);
  }
  const tage = new Set();
  for (const teil of t.replace(/ bis | - |- | -/g, m => (m === '- ' ? '- ' : '-')).split(/,| und /).map(x => x.trim())) {
    if (/^feiertag(e|en|s)?$/.test(teil)) continue;
    const [von, bis, rest] = teil === 'sonn-' ? [teil] : teil.split('-').map(x => x.trim()), a = NAMEN.get(von), b = bis === undefined ? a : NAMEN.get(bis);
    if (a === undefined || b === undefined || rest !== undefined) return null;
    for (let i = a; ; i = (i + 1) % 7) { tage.add(i); if (i === b) break; }
  }
  return alle ? new Set([0, 1, 2, 3, 4, 5, 6].filter(i => !tage.has(i))) : tage;
}
const minuten = t => { const [h, m] = (t ?? '').split(':').map(Number); return h <= 24 && m < 60 && h * 60 + m <= TAG ? (h === 23 && m === 59 ? TAG : h * 60 + m) : null; };
function spanne({ text, von, bis }) {
  const tage = tageIn(text), a = minuten(von), b = minuten(bis);
  return tage && a !== null && b !== null && a < TAG && a !== b ? { tage, von: a, bis: b > a ? b : b + TAG } : null;
}
const uhr = t => `${Number(t.slice(0, 2))}${t.slice(3) === '00' ? '' : t.slice(2)}`;
const uhrzeit = m => uhr(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);

// Sondertage, die noch nicht vorbei sind. Steht kein Datum darin, bleiben sie stehen.
export function sondertage({ sonder }, jetzt) {
  const heute = plus(jetzt, 0);
  return sonder.filter(t => { const tage = [...t.matchAll(/(\d\d)\.(\d\d)\.(\d{4})/g)].map(m => new Date(m[3], m[2] - 1, m[1])); return !tage.length || tage.some(d => d >= heute); });
}
export function zeilen(detail, jetzt) {
  const gilt = !feiertag(jetzt) && !sondertage(detail, jetzt).length;
  return detail.zeiten.map(z => ({ text: z.text, zeit: z.von && z.bis ? `${uhr(z.von)} bis ${uhr(z.bis)} Uhr` : '', heute: gilt && Boolean(tageIn(z.text)?.has(wochentag(jetzt))) }));
}

// Der Öffnungsstand als Satz. Ob offen ist, sagt der Dienst; bis wann, der Wortlaut, wenn er dazu passt.
export function satz(detail, offen, jetzt) {
  const frei = !sondertage(detail, jetzt).length;
  if (detail.rund && frei && offen !== false) return 'Rund um die Uhr geöffnet';
  if (offen === null || offen === undefined) return '';
  return (frei && !detail.rund && genauer(detail, offen, jetzt)) || (offen ? 'Geöffnet' : 'Geschlossen');
}
function genauer({ zeiten }, offen, jetzt) {
  const plan = zeiten.map(spanne), nun = jetzt.getHours() * 60 + jetzt.getMinutes();
  if (!plan.length || plan.includes(null)) return null;
  // Minuten ab heute 0 Uhr, von gestern bis in einer Woche, Aneinandergrenzendes zusammen.
  const alle = [];
  for (let t = -1; t < 8; t++) for (const s of plan) if (s.tage.has(wochentag(plus(jetzt, t)))) alle.push([t * TAG + s.von, t * TAG + s.bis]);
  const reihe = [];
  for (const [von, bis] of alle.sort((a, b) => a[0] - b[0])) if (reihe.length && von <= reihe.at(-1)[1]) reihe.at(-1)[1] = Math.max(reihe.at(-1)[1], bis); else reihe.push([von, bis]);
  const ruhig = (von, bis) => { for (let t = von; t <= bis; t++) if (feiertag(plus(jetzt, t))) return false; return true; };
  const jetzige = reihe.find(([von, bis]) => von <= nun && nun < bis);
  if (Boolean(jetzige) !== offen) return null;
  if (jetzige) {
    const ende = jetzige[1], tag = Math.floor((ende - 1) / TAG);
    if (ende - nun > TAG || !ruhig(Math.max(-1, Math.floor(jetzige[0] / TAG)), tag)) return null;
    return tag && ende - TAG > MORGENS ? `Geöffnet bis morgen um ${uhrzeit(ende - TAG)} Uhr` : `Geöffnet bis ${uhrzeit(ende - tag * TAG)} Uhr`;
  }
  const naechste = reihe.find(([von]) => von > nun), tag = naechste && Math.floor(naechste[0] / TAG);
  if (!naechste || tag > 6 || !ruhig(0, tag)) return null;
  return `Geschlossen, öffnet ${['', 'morgen '][tag] ?? `am ${TAGE[wochentag(plus(jetzt, tag))]} `}um ${uhrzeit(naechste[0] - tag * TAG)} Uhr`;
}
