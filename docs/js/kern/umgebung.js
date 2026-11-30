// Tankstellen rund um den Standort. Gerechnet wird auf dem Gerät, der Standort verlässt es nicht.
import { naechste } from './karte.js';
import { entfernung } from './preise.js';

const WEITESTENS = 25;
export const umgebung = (liste, pos, km) => liste.map(s => ({ ...s, weg: entfernung(pos, s) })).filter(s => s.weg <= km).sort((a, b) => a.weg - b.weg);
// Nach draußen geht nur diese Tankstelle aus dem Verzeichnis. Für alle Standorte in ihrer Nähe ist die Anfrage gleich.
export function suchpunkt(liste, pos) {
  const s = naechste(liste, pos);
  return s && entfernung(pos, s) <= WEITESTENS ? { ort: s.ort ?? s.name, lat: s.lat, lon: s.lon } : null;
}
const aufKilometer = x => Math.round(x * 100) / 100;
export const grob = ({ lat, lon }) => ({ lat: aufKilometer(lat), lon: aufKilometer(lon) });
