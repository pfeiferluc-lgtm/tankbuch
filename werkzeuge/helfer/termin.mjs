// Wann die Mitteilung zum Kilometerstand fällig ist. Gesendet wird nur zwischen 8 und 21 Uhr.
import { abfrageOffen } from '../../docs/js/kern/kennzahlen.js';
import { monatsname } from '../../docs/js/kern/zahl.js';

const TERMINE = [['01', '08'], ['01', '18'], ['02', '08'], ['03', '08'], ['04', '08']], VON = '08:00', BIS = '21:00', LETZTER_TAG = '04';

export function faellig({ jetzt: { datum, zeit }, eintraege, stichtag, gesendet }) {
  if (zeit < VON || zeit >= BIS || datum.slice(8) > LETZTER_TAG) return null;
  const monat = abfrageOffen(eintraege, datum, stichtag);
  if (!monat) return null;
  // Von verpassten Terminen zählt nur der jüngste.
  const schluessel = TERMINE.map(([tag, stunde]) => `${monat}-${tag}T${stunde}`).filter(s => s <= `${datum}T${zeit}`).at(-1);
  return gesendet.includes(schluessel) ? null : { schluessel, monat, text: `Kilometerstand für ${monatsname(monat)} eintragen` };
}
