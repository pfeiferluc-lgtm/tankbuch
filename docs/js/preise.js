// Live-Preise von Tankerkönig. Der persönliche Schlüssel bleibt auf dem Gerät, höchstens eine Anfrage je Minute.
import { leseDetail } from './kern/oeffnung.js';
import { FORMAT_PREISE, lesePreise, leseUmkreis, leseVerlauf, PreisFehler, SORTEN } from './kern/preise.js';
import { leseOrt } from './kern/preisliste.js';
export { PreisFehler };
export class Geduld extends PreisFehler { constructor(s) { super(`Der Preisdienst erlaubt eine Anfrage je Minute. Noch ${s} Sekunden.`); this.sekunden = s; } }

// Zehn Kennungen nimmt der Preisdienst in einer Anfrage.
const DIENST = 'https://creativecommons.tankerkoenig.de/json/', MINUTE = 60000, HOECHSTENS = 10, WEITESTENS = 25;
const K = { wahl: 'tankbuch-preise', stand: 'tankbuch-preise-stand', schluessel: 'tankbuch-preise-schluessel', anfrage: 'tankbuch-preise-anfrage', geteilt: 'tankbuch-preise-geteilt', ort: 'tankbuch-preise-ort', detail: 'tankbuch-preise-detail' };
const FRISCH = 7 * 864e5, GEMERKT = 30;
const DATEI = '/Mitteilungen/preise.json', VERLAUF = '/Mitteilungen/preisverlauf.json';

export function erzeugePreise({ fetch, merke, jetzt = Date.now }) {
  const lies = k => { try { return JSON.parse(merke.hole(k)); } catch { return null; } };
  const einstellungen = () => { const e = lies(K.wahl); return Object.hasOwn(SORTEN, e?.sorte ?? '') && Array.isArray(e.tankstellen) ? { ...e, tankstellen: e.tankstellen.filter(t => typeof t?.id === 'string') } : { sorte: 'e10', liter: 40, tankstellen: [] }; };
  const stelle = x => merke.setze(K.wahl, JSON.stringify({ ...einstellungen(), ...x }));
  const schluessel = () => merke.hole(K.schluessel), stand = () => { const s = lies(K.stand); return Number.isFinite(s?.zeit) && s.preise ? s : null; };
  const rest = () => Math.max(0, Math.ceil((Number(merke.hole(K.anfrage) ?? 0) + MINUTE - jetzt()) / 1000));
  // Einzelabrufe: auf dem Gerät und, falls dessen Speicher voll ist, bis zum Neuladen im Kopf.
  const imKopf = {}, echt = x => Number.isFinite(x?.zeit) && Array.isArray(x.detail?.zeiten) && x.detail.zeiten.every(z => typeof z?.text === 'string' && [z.von, z.bis].every(u => u === null || typeof u === 'string')) && Array.isArray(x.detail.sonder) && x.detail.sonder.every(t => typeof t === 'string');
  const details = () => ({ ...Object.fromEntries(Object.entries(lies(K.detail) ?? {}).filter(([, x]) => echt(x))), ...imKopf });
  let vorrang = false;

  async function frage(weg) {
    merke.setze(K.anfrage, String(jetzt()));
    let r;
    try { r = await fetch(`${DIENST}${weg}&apikey=${schluessel()}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) }); } catch { throw new PreisFehler('Keine Verbindung zum Preisdienst.'); }
    if (!r.ok) throw new PreisFehler(`Der Preisdienst ist gerade nicht erreichbar (${r.status}).`);
    try { return await r.json(); } catch { throw new PreisFehler('Unerwartete Antwort vom Preisdienst.'); }
  }
  return {
    einstellungen, stelle, schluessel, stand, rest,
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
      if (tankstellen.length >= HOECHSTENS) throw new PreisFehler('Es sind schon zehn Tankstellen ausgewählt. Bitte zuerst eine entfernen.');
      stelle({ tankstellen: [...tankstellen, { id, name, marke, ort, strasse, lat, lon }] });
    },
    entferne: id => stelle({ tankstellen: einstellungen().tankstellen.filter(t => t.id !== id) }),
    aendere: (id, x) => stelle({ tankstellen: einstellungen().tankstellen.map(t => (t.id === id ? { ...t, ...x } : t)) }),
    async aktualisiere() {
      const ids = einstellungen().tankstellen.map(t => encodeURIComponent(t.id));
      if (!schluessel() || !ids.length || vorrang || rest() > 0) return stand();
      const neu = { zeit: jetzt(), ids: einstellungen().tankstellen.map(t => t.id), preise: lesePreise(await frage(`prices.php?ids=${ids.join(',')}`)) };
      merke.setze(K.stand, JSON.stringify(neu));
      return neu;
    },
    // Der Mittelpunkt ist immer ein Ort aus der Liste, nie der Standort des Geräts.
    async umkreis({ lat, lon }, km) {
      if (!schluessel()) throw new PreisFehler('Der Schlüssel für die Preise fehlt noch.');
      if (vorrang || rest() > 0) throw new Geduld(rest() || MINUTE / 1000);
      const zeit = jetzt(), liste = leseUmkreis(await frage(`list.php?lat=${lat.toFixed(3)}&lng=${lon.toFixed(3)}&rad=${Math.min(km, WEITESTENS)}&sort=dist&type=all`));
      // Sind alle gewählten Tankstellen dabei, gelten ihre Preise von hier: Das spart ihre eigene Anfrage.
      const hier = einstellungen().tankstellen.map(t => liste.find(s => s.id === t.id));
      if (hier.length && hier.every(Boolean)) merke.setze(K.stand, JSON.stringify({ zeit, ids: hier.map(s => s.id), preise: Object.fromEntries(hier.map(({ id, offen, e5, e10, diesel }) => [id, offen ? { offen, e5, e10, diesel } : { offen, e5: null, e10: null, diesel: null }])) }));
      return liste;
    },
    // Eine offene Tankstellenseite wartet auf ihre Anfrage: So lange fragt sonst nichts.
    vorrang(an) { vorrang = an; },
    async detail(id) {
      if (!schluessel()) throw new PreisFehler('Der Schlüssel für die Preise fehlt noch.');
      if (rest() > 0) throw new Geduld(rest());
      const detail = leseDetail(await frage(`detail.php?id=${encodeURIComponent(id)}`)), neu = { zeit: jetzt(), detail };
      imKopf[id] = neu;
      const alle = Object.entries(details()).sort(([, a], [, b]) => b.zeit - a.zeit).slice(0, GEMERKT);
      for (const k of Object.keys(imKopf)) if (!alle.some(([x]) => x === k)) delete imKopf[k];
      try { merke.setze(K.detail, JSON.stringify(Object.fromEntries(alle))); } catch { /* voll: gilt bis zum Neuladen */ }
      return neu;
    },
    gemerkt(id) { const x = Object.hasOwn(details(), id) ? details()[id] : null; return x && { ...x, frisch: jetzt() - x.zeit < FRISCH }; },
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
