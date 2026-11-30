// Überträgt den Zustand in die benannten Bereiche der Excel-Datei. Gerechnet wird dort mit Formeln.
import { jahresreihe, letzterStand, monatsreihe } from '../kern/fahrdaten.js';
import { sortiert } from '../kern/modell.js';
import { jeTankstelle, tankzeilen } from '../kern/tanken.js';
import { ersterTag, excelDatum, excelZeit } from '../kern/zahl.js';
import { oeffne } from './mappe.js';

const tag = d => (d ? excelDatum(d) : null);
const leer = t => t || null;
const zwei = n => String(n).padStart(2, '0');
const zeitpunkt = d => excelDatum(`${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`) + excelZeit(`${zwei(d.getHours())}:${zwei(d.getMinutes())}`);

export async function befuelle(bytes, zustand, jetzt = new Date()) {
  const m = await oeffne(bytes);
  const spalten = (praefix, zeilen, felder) => { for (const [n, wert] of Object.entries(felder)) m.schreibe(praefix + n, zeilen.map(z => wert(z) ?? null)); };
  const zeilen = tankzeilen(zustand.eintraege), monate = monatsreihe(zustand), stand = letzterStand(zustand);

  spalten('tb_', zeilen, {
    datum: z => tag(z.datum), zeit: z => excelZeit(z.zeit), station: z => z.tankstelle, ort: z => z.ort, km: z => z.km, liter: z => z.liter,
    preis: z => z.preis, gesamt: z => z.gesamt, voll: z => (z.voll ? 'ja' : 'nein'), luecke: z => (z.luecke ? 'ja' : null),
  });
  spalten('ts_', jeTankstelle(zeilen).slice(0, m.laenge('ts_station')), { station: t => t.tankstelle, ort: t => t.ort });
  spalten('fd_', monate, {
    monat: x => tag(ersterTag(x.monat)), anfang: x => x.anfang, ende: x => x.ende, direkt: x => x.direkt, tage: x => x.tage,
    cupra: x => x.cupraVerbrauch, herkunft: x => x.herkunft, kennzeichen: x => leer(x.kennzeichen),
  });
  spalten('fj_', jahresreihe({ ...zustand, monate }), {
    jahr: x => +x.jahr, anfang: x => x.anfang, ende: x => x.ende, zusatz: x => leer(x.zusatz), tage: x => x.tage, kennzeichen: x => leer(x.kennzeichen),
  });
  spalten('ms_', sortiert(zustand.eintraege).filter(e => e.art === 'stand'), { datum: e => tag(e.datum), km: e => e.km });
  spalten('cu_', zustand.fahrdaten.staende, { datum: s => tag(s.datum), km: s => s.km, quelle: s => s.quelle, ignoriert: s => (s.ignoriert ? 'ignoriert' : null) });
  spalten('cz_', zustand.fahrdaten.zeitraeume.toSorted((a, b) => (a.von < b.von ? -1 : a.von > b.von ? 1 : 0)), {
    von: z => tag(z.von), bis: z => tag(z.bis), km: z => z.km, verbrauch: z => z.verbrauch, quelle: z => z.quelle,
  });
  m.schreibe('ue_stand', [stand?.km ?? null]);
  m.schreibe('ue_datum', [tag(stand?.datum)]);
  m.schreibe('ue_aktualisiert', [zeitpunkt(jetzt)]);
  return m.speichere();
}
