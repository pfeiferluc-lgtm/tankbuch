// Preise, Preisverlauf und Logos, gemeinsam für Start, Preise und die Detailseite.
import { preislage } from './kern/lage.js';
import { logosLesen } from './kern/marken.js';
import { FORMAT_PREISE, leseVerlauf } from './kern/preise.js';

const ALLE = 5 * 60000, TAG = 864e5;

export function erzeugePreislauf({ preise, dropbox, speicher, eingerichtet = () => true, jetzt = () => Date.now() }) {
  let logos = {}, verlauf = null, fehler = '', laeuft = false, geladen = 0, gelesen = null, zuerst = null;
  const hoerer = new Set(), sage = () => { for (const f of [...hoerer]) f(); };
  const merke = async (k, w) => { try { await speicher.setze(k, w); } catch { /* voller Gerätespeicher: gilt bis zum Neuladen */ } };
  const hole = async k => { try { return await speicher.hole(k); } catch { return null; } };
  // Was beim letzten Mal geladen wurde, gilt auch ohne Netz weiter.
  const vomGeraet = () => (gelesen ??= (async () => {
    const v = await hole('preisverlauf');
    if (Array.isArray(v)) verlauf ??= leseVerlauf({ format: FORMAT_PREISE, werte: v });
    logos = (await hole('logos'))?.logos ?? logos;
  })());

  return {
    logos: () => logos,
    verlauf: () => verlauf,
    fehler: () => fehler,
    lage: (sorte = preise.einstellungen().sorte) => preislage({ schluessel: Boolean(preise.schluessel()), wahl: preise.einstellungen(), stand: preise.stand(), verlauf, sorte, jetzt: new Date(jetzt()) }),
    beobachte(f) { hoerer.add(f); return () => hoerer.delete(f); },
    faellig() {
      const s = preise.stand(), { tankstellen } = preise.einstellungen();
      return Boolean(preise.schluessel()) && tankstellen.length > 0 && (jetzt() - (s?.zeit ?? 0) >= ALLE || tankstellen.some(t => !s.ids?.includes(t.id)));
    },
    // Eine laufende Umgebungssuche geht vor: Ihre Antwort bringt die Preise der gewählten Tankstellen meist gleich mit.
    async erst(suche) {
      const diese = zuerst = suche.catch(e => console.error(e));
      await diese;
      if (zuerst === diese) zuerst = null;
      sage();
    },
    // true: neue Preise sind da.
    async aktualisiere() {
      const vorher = preise.stand()?.zeit;
      if (zuerst) await zuerst;
      if (laeuft) return false;
      laeuft = true;
      let neu = false;
      try {
        neu = (await preise.aktualisiere())?.zeit !== vorher;
        if (neu) fehler = '';
      } catch (e) { fehler = e.message; } finally { laeuft = false; }
      sage();
      return neu;
    },
    // Nach einer geänderten Auswahl gilt die Frist nicht.
    neu() { geladen = 0; },
    async ladeDropbox() {
      await vomGeraet();
      sage();
      if (!eingerichtet() || jetzt() - geladen < ALLE) return;
      geladen = jetzt();
      try {
        if (dropbox.verbunden()) {
          await preise.teile(dropbox);
          const neu = await preise.verlauf(dropbox);
          if (neu.length || !verlauf) { verlauf = neu; await merke('preisverlauf', neu); }
          if (!(jetzt() - (await hole('logos'))?.zeit < TAG)) {
            const d = await dropbox.lade('/Logos/logos.json');
            if (d) { logos = logosLesen(JSON.parse(new TextDecoder().decode(d.bytes))); await merke('logos', { zeit: jetzt(), logos }); }
          }
        }
      } catch { /* Preise gehen auch ohne Dropbox */ }
      sage();
    },
  };
}
