// Streckendienst routing.openstreetmap.de (OSRM). Er erfährt nur Start und Ziel: eine Tankstelle oder die Mitte eines Orts, nie den Standort.
import { leseStrecken } from './kern/strecke.js';

const DIENST = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/', PAUSE = 1000, FRIST = 20000;
const punkt = o => `${o.lon.toFixed(4)},${o.lat.toFixed(4)}`;

export function erzeugeStreckendienst({ fetch, jetzt = Date.now }) {
  let zuletzt = -Infinity;
  return {
    async suche(von, nach) {
      if (jetzt() - zuletzt < PAUSE) throw new Error('Der Streckendienst erlaubt eine Anfrage je Sekunde. Bitte noch einmal tippen.');
      zuletzt = jetzt();
      let r;
      // Die Adresse der App darf mit, sonst nichts: Der Dienst verlangt eine Herkunft.
      try { r = await fetch(`${DIENST}${punkt(von)};${punkt(nach)}?alternatives=2&steps=true&overview=false&geometries=polyline`, { cache: 'no-store', referrerPolicy: 'origin', signal: AbortSignal.timeout(FRIST) }); } catch { throw new Error('Keine Verbindung zum Streckendienst.'); }
      const j = await r.json().catch(() => null);
      if (!r.ok && !j?.code) throw new Error(`Der Streckendienst ist gerade nicht erreichbar (${r.status}).`);
      return leseStrecken(j);
    },
  };
}
