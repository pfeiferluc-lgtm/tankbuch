// Gerätespeicher (IndexedDB). Ein Eintrag ist „offen“, bis genau dieser Stand in der Dropbox angekommen ist.
import { fuehreZusammen, gleich } from './kern/modell.js';

export function erzeugeSpeicher(ablage) {
  return {
    alleEintraege: async () => (await ablage.alle('eintraege')).map(x => x.eintrag),
    offene: async () => (await ablage.alle('eintraege')).filter(x => x.offen).map(x => x.eintrag),
    sichere: eintrag => ablage.aendere('eintraege', [eintrag.id], () => ({ eintrag, offen: true })),
    // Einträge, wie sie in der Dropbox stehen. Was auf dem Gerät inzwischen jünger ist, bleibt und bleibt offen.
    uebernimm(inDropbox) {
      const neu = new Map(inDropbox.map(e => [e.id, e]));
      return ablage.aendere('eintraege', [...neu.keys()], (id, alt) => {
        if (!alt) return { eintrag: neu.get(id), offen: false };
        const [eintrag] = fuehreZusammen([alt.eintrag], [neu.get(id)]);
        return { eintrag, offen: !gleich(eintrag, neu.get(id)) };
      });
    },
    hole: async k => (await ablage.eins('k', k))?.wert ?? null,
    setze: (k, wert) => ablage.aendere('k', [k], () => ({ wert })),
  };
}

export function idbAblage(idb = indexedDB) {
  let offen = null;
  const db = () => (offen ??= new Promise((ja, nein) => {
    const r = idb.open('tankbuch', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('eintraege'); r.result.createObjectStore('k'); };
    r.onsuccess = () => {
      r.result.onversionchange = r.result.onclose = () => { r.result.close(); offen = null; };
      ja(r.result);
    };
    r.onerror = () => { offen = null; nein(r.error); };
  }));
  // Fertig ist ein Vorgang erst, wenn der Browser ihn vollständig geschrieben hat.
  async function vorgang(wo, art, fn) {
    const beginne = v => v.transaction(wo, art, { durability: 'strict' });
    const verbindung = await db();
    let t;
    // Safari kann die Verbindung im Hintergrund verlieren, ohne es zu melden: einmal neu öffnen.
    try { t = beginne(verbindung); } catch { offen = null; try { verbindung.close(); } catch { /* schon weg */ } t = beginne(await db()); }
    return new Promise((ja, nein) => {
      const aus = fn(t.objectStore(wo));
      t.oncomplete = () => ja(aus?.result);
      t.onabort = t.onerror = () => nein(t.error ?? new Error('Der Gerätespeicher hat abgebrochen.'));
    });
  }
  return {
    alle: wo => vorgang(wo, 'readonly', s => s.getAll()),
    eins: (wo, schluessel) => vorgang(wo, 'readonly', s => s.get(schluessel)),
    async aendere(wo, schluessel, fn) {
      if (!schluessel.length) return;
      await vorgang(wo, 'readwrite', s => {
        for (const k of schluessel) { const r = s.get(k); r.onsuccess = () => s.put(fn(k, r.result), k); }
      });
    },
  };
}

// Bittet den Browser, den Speicher nicht von selbst zu leeren.
export async function dauerhaft() {
  try { return (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch { return false; }
}
