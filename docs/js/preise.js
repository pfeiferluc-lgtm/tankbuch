// Live-Preise von Tankerkönig. Der persönliche Schlüssel bleibt auf dem Gerät, höchstens eine Anfrage je Minute.
import { FORMAT_PREISE, lesePreise, leseUmkreis, leseVerlauf, PreisFehler, SORTEN } from './kern/preise.js';
import { leseOrt } from './kern/preisliste.js';
export { PreisFehler };
export class Geduld extends PreisFehler { constructor(s) { super(`Der Preisdienst erlaubt eine Anfrage je Minute. Noch ${s} Sekunden.`); this.sekunden = s; } }

const DIENST = 'https://creativecommons.tankerkoenig.de/json/', MINUTE = 60000, HOECHSTENS = 3, WEITESTENS = 25;
const K = { wahl: 'tankbuch-preise', stand: 'tankbuch-preise-stand', schluessel: 'tankbuch-preise-schluessel', anfrage: 'tankbuch-preise-anfrage', geteilt: 'tankbuch-preise-geteilt', ort: 'tankbuch-preise-ort' };
const DATEI = '/Mitteilungen/preise.json', VERLAUF = '/Mitteilungen/preisverlauf.json';

export function erzeugePreise({ fetch, merke, jetzt = Date.now }) {
  const lies = k => { try { return JSON.parse(merke.hole(k)); } catch { return null; } };
  const einstellungen = () => { const e = lies(K.wahl); return Object.hasOwn(SORTEN, e?.sorte ?? '') && Array.isArray(e.tankstellen) ? e : { sorte: 'e10', liter: 40, tankstellen: [] }; };
  const stelle = x => merke.setze(K.wahl, JSON.stringify({ ...einstellungen(), ...x }));
  const schluessel = () => merke.hole(K.schluessel), stand = () => lies(K.stand);
  const rest = () => Math.ceil((Number(merke.hole(K.anfrage) ?? 0) + MINUTE - jetzt()) / 1000);

  async function frage(weg) {
    merke.setze(K.anfrage, String(jetzt()));
    let r;
    try { r = await fetch(`${DIENST}${weg}&apikey=${schluessel()}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) }); } catch { throw new PreisFehler('Keine Verbindung zum Preisdienst.'); }
    if (!r.ok) throw new PreisFehler(`Der Preisdienst ist gerade nicht erreichbar (${r.status}).`);
    try { return await r.json(); } catch { throw new PreisFehler('Unerwartete Antwort vom Preisdienst.'); }
  }
  return {
    einstellungen, stelle, schluessel, stand,
    setzeSchluessel(t) {
      const s = t.trim().toLowerCase();
      if (s && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)) throw new PreisFehler('Das ist kein gültiger Schlüssel. Er besteht aus fünf Gruppen mit Bindestrichen.');
      merke.setze(K.schluessel, s || null);
      // Mit dem Schlüssel gilt nur noch Tankerkönig: Vom Übergang bleibt nichts.
      if (s) merke.setze(K.ort, null);
    },
    // Ort der öffentlichen Preisliste, solange der Schlüssel fehlt. Er bleibt auf dem Gerät.
    ort() { const o = lies(K.ort); return typeof o?.plz === 'string' && typeof o.ort === 'string' ? leseOrt(`${o.plz} ${o.ort}`) : null; },
    setzeOrt(t) {
      const o = t === null ? null : leseOrt(t);
      if (t !== null && !o) throw new PreisFehler('Bitte Postleitzahl und Ort eingeben, zum Beispiel 10115 Berlin.');
      merke.setze(K.ort, o && JSON.stringify(o));
    },
    waehle({ id, name, marke, ort, strasse, lat, lon }) {
      const { tankstellen } = einstellungen();
      if (tankstellen.some(t => t.id === id)) return;
      if (tankstellen.length >= HOECHSTENS) throw new PreisFehler('Es sind schon drei Tankstellen ausgewählt. Bitte zuerst eine entfernen.');
      stelle({ tankstellen: [...tankstellen, { id, name, marke, ort, strasse, lat, lon }] });
    },
    entferne: id => stelle({ tankstellen: einstellungen().tankstellen.filter(t => t.id !== id) }),
    aendere: (id, x) => stelle({ tankstellen: einstellungen().tankstellen.map(t => (t.id === id ? { ...t, ...x } : t)) }),
    async aktualisiere() {
      const ids = einstellungen().tankstellen.map(t => encodeURIComponent(t.id));
      if (!schluessel() || !ids.length || rest() > 0) return stand();
      const neu = { zeit: jetzt(), ids: einstellungen().tankstellen.map(t => t.id), preise: lesePreise(await frage(`prices.php?ids=${ids.join(',')}`)) };
      merke.setze(K.stand, JSON.stringify(neu));
      return neu;
    },
    // Der Mittelpunkt ist immer ein Ort aus der Liste, nie der Standort des Geräts.
    async umkreis({ lat, lon }, km) {
      if (!schluessel()) throw new PreisFehler('Der Schlüssel für die Preise fehlt noch.');
      if (rest() > 0) throw new Geduld(rest());
      return leseUmkreis(await frage(`list.php?lat=${lat.toFixed(3)}&lng=${lon.toFixed(3)}&rad=${Math.min(km, WEITESTENS)}&sort=dist&type=all`));
    },
    // Für Alarm und Verlauf braucht der Mac-Helfer die Auswahl, ohne Schlüssel.
    async teile(dropbox) {
      const { sorte, tankstellen } = einstellungen(), inhalt = JSON.stringify({ format: FORMAT_PREISE, sorte, tankstellen });
      if (!dropbox.verbunden() || merke.hole(K.geteilt) === inhalt) return;
      const alt = await dropbox.lade(DATEI);
      await dropbox.schreibe(DATEI, new TextEncoder().encode(inhalt), alt?.rev ?? null);
      merke.setze(K.geteilt, inhalt);
    },
    async verlauf(dropbox) {
      if (!dropbox.verbunden()) return [];
      const d = await dropbox.lade(VERLAUF);
      try { return d ? leseVerlauf(JSON.parse(new TextDecoder().decode(d.bytes))) : []; } catch { return []; }
    },
  };
}
