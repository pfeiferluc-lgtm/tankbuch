// Ersatz für Gerätespeicher und Dropbox in den Tests.
import { DropboxFehler, KeinNetz, Konflikt, NeuVerbinden } from '../../docs/js/dropbox.js';

export function gedaechtnisAblage() {
  const lager = { eintraege: new Map(), k: new Map() };
  const kopie = x => (x === undefined ? undefined : structuredClone(x));
  return {
    lager,
    alle: async wo => [...lager[wo].values()].map(kopie),
    eins: async (wo, schluessel) => kopie(lager[wo].get(schluessel)),
    aendere: async (wo, schluessel, fn) => { for (const s of schluessel) lager[wo].set(s, kopie(fn(s, kopie(lager[wo].get(s))))); },
  };
}

export function dropboxAttrappe(dateien = {}) {
  const lager = new Map();
  let nr = 0;
  const text = new TextEncoder(), kopie = b => new Uint8Array(b);
  const d = {
    angemeldet: true, netz: true, hochgeladen: [], vorSchreiben: null, gesperrt: new Set(), lager,
    lege(pfad, inhalt) { lager.set(pfad, { bytes: typeof inhalt === 'string' ? text.encode(inhalt) : kopie(inhalt), rev: 'r' + ++nr }); },
    text: pfad => new TextDecoder().decode(lager.get(pfad).bytes),
    json: pfad => JSON.parse(d.text(pfad)),
    pruefe() { if (!d.netz) throw new KeinNetz('kein Netz'); if (!d.angemeldet) throw new NeuVerbinden('abgelaufen'); },
    verbunden: () => d.angemeldet,
    async lade(pfad) { d.pruefe(); const x = lager.get(pfad); return x ? { bytes: kopie(x.bytes), rev: x.rev } : null; },
    async schreibe(pfad, bytes, rev) {
      d.pruefe();
      await d.vorSchreiben?.(pfad);
      d.pruefe();
      if (d.gesperrt.has(pfad)) throw new DropboxFehler('Datei gesperrt');
      if ((lager.get(pfad)?.rev ?? null) !== rev) throw new Konflikt('Konflikt');
      d.lege(pfad, bytes);
      d.hochgeladen.push(pfad);
      return { rev: lager.get(pfad).rev };
    },
    async liste() { d.pruefe(); return [...lager].map(([pfad, x]) => ({ name: pfad.slice(1), pfad, rev: x.rev })); },
    async loesche(pfad) { d.pruefe(); lager.delete(pfad); },
  };
  for (const [pfad, inhalt] of Object.entries(dateien)) d.lege(pfad, inhalt);
  return d;
}
