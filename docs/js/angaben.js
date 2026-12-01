// Angaben zu Automat und Bezahlen: eine feste Liste aus OpenStreetMap und die eigenen Angaben auf dem Gerät und in der Dropbox.
import { alsPunkt, eigeneDatei, fuehreZusammen, gehoertZu, leseAngaben, leseEigene, nurGueltige, ordneZu, vereine } from './kern/angaben.js';
import { DropboxFehler, Konflikt } from './dropbox.js';

const SCHLUESSEL = 'angaben', PFAD = '/Tankstellen/angaben.json', VERSUCHE = 3;
const rund = x => Math.round(x * 1e5) / 1e5;

export function erzeugeAngaben({ speicher, dropbox, hole, tankstellen, jetzt = Date.now }) {
  let osm = [], verzeichnis = [], liste = [], bereit = null, gelesen = false, geladen = null, reihe = Promise.resolve();

  const vomGeraet = () => (bereit ??= (async () => {
    try { liste = fuehreZusammen(leseEigene(await speicher.hole(SCHLUESSEL)) ?? [], liste); } catch { /* ohne Gerätespeicher gilt nur, was gerade eingetragen wird */ }
    gelesen = true;
  })());
  async function sichere() {
    try { await speicher.setze(SCHLUESSEL, eigeneDatei(liste)); } catch { /* gilt dann bis zum Schließen der App */ }
  }
  async function ladeEinmal() {
    await vomGeraet();
    const [a, v] = await Promise.allSettled([hole(), tankstellen()]);
    if (a.status === 'fulfilled') osm = leseAngaben(a.value);
    if (v.status === 'fulfilled') verzeichnis = v.value.map(alsPunkt);
    if (a.status === 'rejected' || !verzeichnis.length) geladen = null;
  }
  // Kommen zwei Geräte zu zwei Einträgen für dieselbe Tankstelle, gilt der neuere.
  const eintrag = s => liste.filter(e => gehoertZu(e, s, [verzeichnis, osm])).reduce((a, b) => (!a || b.geaendert > a.geaendert ? b : a), null);

  async function gleicheAbJetzt() {
    await vomGeraet();
    if (!dropbox.verbunden()) return false;
    for (let versuch = 1; ; versuch++) {
      const datei = await dropbox.lade(PFAD);
      let dort = [];
      if (datei) {
        try { dort = leseEigene(JSON.parse(new TextDecoder().decode(datei.bytes))); } catch { dort = null; }
        if (!dort) throw new DropboxFehler('Die Angaben in der Dropbox sind nicht lesbar.');
      }
      const vorher = JSON.stringify(liste);
      liste = fuehreZusammen(liste, dort);
      const anders = JSON.stringify(liste) !== vorher;
      if (anders) await sichere();
      // Was dort schon in derselben Fassung liegt, wird nicht noch einmal geschrieben.
      const stand = l => JSON.stringify(l.map(e => [e.lat, e.lon, e.geaendert]).sort());
      if (stand(liste) === stand(fuehreZusammen(dort, []))) return anders;
      try {
        await dropbox.schreibe(PFAD, new TextEncoder().encode(JSON.stringify(eigeneDatei(liste))), datei?.rev ?? null);
        return anders;
      } catch (e) { if (!(e instanceof Konflikt) || versuch >= VERSUCHE) throw e; }
    }
  }
  // Nacheinander, damit sich zwei Abgleiche nicht überholen.
  const gleicheAb = () => { const p = reihe.then(gleicheAbJetzt); reihe = p.catch(() => {}); return p; };

  return {
    // Holt die Liste aus OpenStreetMap beim ersten Mal. Ohne Netz gilt, was auf dem Gerät steht, und der nächste Aufruf versucht es wieder.
    lade: () => (geladen ??= ladeEinmal()),
    fuer: s => vereine(ordneZu(osm, s), eintrag(s)?.werte),
    eigene: s => ({ ...eintrag(s)?.werte }),
    // Nach dem Laden gilt die Angabe sofort, gesichert wird sie danach.
    async merke(s, werte) {
      if (!gelesen) await vomGeraet();
      const alt = eintrag(s), zeit = Math.max(jetzt(), alt ? Date.parse(alt.geaendert) + 1 : 0);
      const neu = {
        ...(alt ?? { ...alsPunkt(s), lat: rund(s.lat), lon: rund(s.lon) }), ...(s.id && { id: s.id }),
        werte: nurGueltige({ ...alt?.werte, ...werte }), geaendert: new Date(zeit).toISOString(),
      };
      liste = alt ? liste.map(e => (e === alt ? neu : e)) : fuehreZusammen(liste, [neu]);
      await sichere();
      try { await gleicheAb(); } catch { /* kommt beim nächsten Abgleich nach */ }
    },
    gleicheAb,
  };
}
