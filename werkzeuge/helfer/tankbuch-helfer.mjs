// Helfer auf dem Mac: erinnert am Monatsersten per Mitteilung an den Kilometerstand. Läuft alle 15 Minuten kurz (launchd).
// Mit Preisschlüssel fragt er dabei die Preise der gewählten Tankstellen ab (Verlauf, Preisalarm).
// Liest tankdaten.json und den Ordner Mitteilungen/ und schreibt im Dropbox-Ordner nur in Mitteilungen/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STICHTAG } from '../../docs/konfig.js';
import { leseTankdaten } from '../../docs/js/kern/modell.js';
import { ergaenzeVerlauf, faelligeAlarme, FORMAT_PREISE, lesePreise, leseVerlauf, PreisFehler, SORTEN } from '../../docs/js/kern/preise.js';
import { neuerSchluessel, oeffentlich, versende } from './push.mjs';
import { faellig } from './termin.mjs';

export const ABLAGE = path.join(os.homedir(), 'Library/Application Support/Tankbuch-Helfer');
const FORMAT = 'tankbuch-push-1', GERAET = /^geraet-([a-z0-9]+)\.json$/, TEST = /^test-([a-z0-9]+)\.json$/, ZIEL = 'monatsstand';
const GESEHEN_ALLE = 6 * 36e5, MERKEN = 12;
const zwei = n => String(n).padStart(2, '0');
const alsOrtszeit = d => ({ datum: `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`, zeit: `${zwei(d.getHours())}:${zwei(d.getMinutes())}` });
const lies = datei => { try { return JSON.parse(fs.readFileSync(datei, 'utf8')); } catch { return null; } };
// Neue Dateien der Dropbox sind erst nur Platzhalter. Lässt sich einer nicht laden, steht der Grund dabei und nichts wird ersetzt.
const liesGenau = datei => {
  let text;
  try { text = fs.readFileSync(datei, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? { wert: null } : { wert: null, grund: e.errno === -11 ? 'EDEADLK' : e.code }; }
  try { return { wert: JSON.parse(text) }; } catch { return { wert: null }; }
};
const schreibe = (datei, x, optionen) => fs.writeFileSync(datei, JSON.stringify(x, null, 1) + '\n', optionen);

// Ein vorhandener, aber unlesbarer Schlüssel wird nie ersetzt: Sonst wären alle eingerichteten Geräte stumm.
export function ladeSchluessel(ablage) {
  const datei = path.join(ablage, 'push-schluessel.json');
  fs.mkdirSync(ablage, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(datei)) schreibe(datei, neuerSchluessel(), { mode: 0o600, flag: 'wx' });
  const jwk = lies(datei);
  if (!jwk?.d || !jwk.x || !jwk.y) throw new Error('push-schluessel.json ist nicht lesbar.');
  return jwk;
}

const PREISE = 'https://creativecommons.tankerkoenig.de/json/prices.php';
const holeJson = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new PreisFehler(`Antwort ${r.status}`); return r.json(); };

export async function einDurchgang({ ordner, ablage, jetzt, sende, stichtag = STICHTAG, preisSchluessel = null, holePreise = holeJson }) {
  const protokoll = [], sage = text => { protokoll.push(text); };
  if (!fs.existsSync(ordner)) { sage(`Der Ordner ${ordner} ist nicht da.`); return { protokoll }; }
  const m = path.join(ordner, 'Mitteilungen'), pfad = name => path.join(m, name), datei = path.join(ablage, 'gesendet.json');

  let gesendet, jwk;
  try {
    jwk = ladeSchluessel(ablage);
    // Zuerst prüfen, ob sich der Vermerk schreiben lässt: sonst käme dieselbe Mitteilung alle 15 Minuten.
    gesendet = lies(datei) ?? {};
    schreibe(datei, gesendet);
  } catch (e) { sage(`Die Ablage ist nicht nutzbar (${e.message}).`); return { protokoll }; }

  fs.mkdirSync(m, { recursive: true });
  const alt = lies(pfad('schluessel.json')), neu = { format: FORMAT, publicKey: oeffentlich(jwk) };
  if (alt?.format !== neu.format || alt.publicKey !== neu.publicKey) schreibe(pfad('schluessel.json'), neu);
  const gesehen = Date.parse(lies(pfad('helfer.json'))?.gesehen);
  if (!(Math.abs(jetzt - gesehen) < GESEHEN_ALLE)) schreibe(pfad('helfer.json'), { gesehen: jetzt.toISOString() });

  const namen = fs.readdirSync(m).sort(), geraete = new Map();
  for (const n of namen) {
    const id = GERAET.exec(n)?.[1];
    if (!id) continue;
    const { wert: abo, grund } = liesGenau(pfad(n));
    if (abo?.endpoint && abo.keys?.p256dh && abo.keys.auth) geraete.set(id, abo);
    else sage(`${n} ist nicht lesbar${grund ? ` (${grund})` : ''}.`);
  }
  // Ergebnis: zugestellt ja/nein. Abgelaufene Zustelladressen werden entfernt.
  async function stelleZu(id, text, ziel = ZIEL) {
    try {
      const antwort = await sende(geraete.get(id), JSON.stringify({ text, ziel }));
      if (antwort >= 200 && antwort < 300) return true;
      sage(`Mitteilung an geraet-${id} nicht zugestellt (${antwort}).`);
      if (antwort === 404 || antwort === 410) { fs.rmSync(pfad(`geraet-${id}.json`), { force: true }); geraete.delete(id); sage(`geraet-${id} ist abgelaufen und wurde entfernt.`); }
    } catch (e) { sage(`Mitteilung an geraet-${id} nicht zugestellt (${e.message}).`); }
    return false;
  }

  for (const n of namen) {
    const id = TEST.exec(n)?.[1];
    if (id && ((geraete.has(id) && await stelleZu(id, 'Testmitteilung')) || (!geraete.has(id) && !namen.includes(`geraet-${id}.json`)))) fs.rmSync(pfad(n), { force: true });
  }

  // Die Mitteilung nennt weder Tankstelle noch Preis. Ein Fehler hier hält die Erinnerung nicht auf.
  async function preise() {
    const wahl = lies(pfad('preise.json'));
    if (!preisSchluessel || wahl?.format !== FORMAT_PREISE || !Object.hasOwn(SORTEN, wahl.sorte) || !Array.isArray(wahl.tankstellen) || !wahl.tankstellen.length) return;
    const ids = wahl.tankstellen.map(x => encodeURIComponent(x.id)).join(',');
    const p = lesePreise(await holePreise(`${PREISE}?ids=${ids}&apikey=${preisSchluessel}`));
    const alt = liesGenau(pfad('preisverlauf.json')), vorher = leseVerlauf(alt.wert), nachher = ergaenzeVerlauf(vorher, p, jetzt);
    if (alt.grund) sage(`preisverlauf.json ist nicht lesbar (${alt.grund}).`);
    else if (nachher !== vorher) fs.writeFileSync(pfad('preisverlauf.json'), JSON.stringify({ format: FORMAT_PREISE, werte: nachher }));
    const vermerk = path.join(ablage, 'preisalarm.json'), gemeldet = lies(vermerk) ?? {}, { datum } = alsOrtszeit(jetzt), treffer = faelligeAlarme(wahl.tankstellen, p, wahl.sorte, gemeldet, datum);
    if (!treffer.length) return;
    let angekommen = false;
    for (const id of [...geraete.keys()]) angekommen = await stelleZu(id, 'Preisalarm: Dein Wunschpreis ist erreicht', 'preise') || angekommen;
    if (angekommen) schreibe(vermerk, { ...gemeldet, ...Object.fromEntries(treffer.map(x => [x.id, datum])) });
  }
  try { await preise(); } catch (e) { sage(`Preise nicht abgerufen (${e instanceof PreisFehler ? e.message : 'keine Verbindung'}).`); }

  let eintraege = [];
  const tankdaten = path.join(ordner, 'tankdaten.json');
  try { if (fs.existsSync(tankdaten)) eintraege = leseTankdaten(fs.readFileSync(tankdaten, 'utf8')); }
  catch (e) { sage(`tankdaten.json ist nicht lesbar (${e.message})`); return { protokoll }; }

  for (const id of [...geraete.keys()]) {
    const f = faellig({ jetzt: alsOrtszeit(jetzt), eintraege, stichtag, gesendet: gesendet[id] ?? [] });
    if (!f || !(await stelleZu(id, f.text))) continue;
    gesendet[id] = [...(gesendet[id] ?? []), f.schluessel].slice(-MERKEN);
    schreibe(datei, gesendet);
    sage(`Mitteilung ${f.schluessel} an geraet-${id} gesendet.`);
  }
  return { protokoll };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const einstellungen = lies(path.join(ABLAGE, 'einstellungen.json'));
  if (!einstellungen) { console.error('Der Helfer ist nicht eingerichtet (Tankbuch-Helfer einrichten.command).'); process.exit(1); }
  const { ordner, adresse, preisSchluessel } = einstellungen, letzter = path.join(ABLAGE, 'letzter-lauf.json'), jetzt = new Date();
  let protokoll;
  try { ({ protokoll } = await einDurchgang({ ordner, ablage: ABLAGE, jetzt, preisSchluessel, sende: (abo, text) => versende(abo, text, { jwk: ladeSchluessel(ABLAGE), adresse }) })); }
  catch (e) { protokoll = [`Fehler: ${e.message}`]; }
  // Dieselbe Meldung steht nur einmal im Protokoll.
  if (JSON.stringify(protokoll) !== JSON.stringify(lies(letzter)?.protokoll ?? [])) for (const t of protokoll) console.log(`${jetzt.toISOString()} ${t}`);
  schreibe(letzter, { zeit: jetzt.toISOString(), protokoll });
}
