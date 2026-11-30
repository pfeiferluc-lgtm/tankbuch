// Überträgt die Einträge des Geräts: erst tankdaten.json, dann Tankbuch.xlsx. Die Tankdaten sind maßgeblich.
import { EXCEL_STAND, STICHTAG } from '../konfig.js';
import { DropboxFehler, KeinNetz, Konflikt, NeuVerbinden } from './dropbox.js';
import { MappeFehler } from './excel/mappe.js';
import { FormatFehler, FORMAT_FAHRDATEN, fuehreZusammen, leseFahrdaten, leseTankdaten, schreibeTankdaten } from './kern/modell.js';

const TANKDATEN = '/tankdaten.json', FAHRDATEN = '/fahrdaten.json', EXCEL = '/Tankbuch.xlsx', VERSUCHE = 5;
const LEERE_FAHRDATEN = { format: FORMAT_FAHRDATEN, staende: [], zeitraeume: [] };
const alsText = bytes => new TextDecoder().decode(bytes), alsBytes = text => new TextEncoder().encode(text);
const fingerabdruck = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', alsBytes(text)))].map(b => b.toString(16).padStart(2, '0')).join('');

async function gleicheDatenAb({ speicher, dropbox }) {
  for (let versuch = 1; ; versuch++) {
    const datei = await dropbox.lade(TANKDATEN);
    const fern = datei ? leseTankdaten(alsText(datei.bytes)) : [];
    await speicher.uebernimm(fern);
    const gemeinsam = fuehreZusammen(fern, await speicher.alleEintraege());
    const text = schreibeTankdaten(gemeinsam);
    if (text === schreibeTankdaten(fern)) return gemeinsam;
    try {
      await dropbox.schreibe(TANKDATEN, alsBytes(text), datei?.rev ?? null);
      await speicher.uebernimm(gemeinsam);
      return gemeinsam;
    } catch (e) {
      if (!(e instanceof Konflikt) || versuch >= VERSUCHE) throw e;
    }
  }
}

async function ladeFahrdaten({ speicher, dropbox }) {
  const datei = await dropbox.lade(FAHRDATEN);
  const fahrdaten = datei ? leseFahrdaten(alsText(datei.bytes)) : LEERE_FAHRDATEN;
  await speicher.setze('fahrdaten', fahrdaten);
  return fahrdaten;
}

async function gleicheExcelAb({ speicher, dropbox, befuelle, ladeVorlage }, eintraege, fahrdaten) {
  const inhalt = await fingerabdruck(JSON.stringify([EXCEL_STAND, fahrdaten]) + schreibeTankdaten(eintraege));
  const zuletzt = await speicher.hole('excel');
  if (zuletzt?.inhalt === inhalt) {
    const jetzt = (await dropbox.liste('')).find(d => d.name === EXCEL.slice(1));
    if (jetzt?.rev === zuletzt.rev) return;
  }
  for (let versuch = 1; ; versuch++) {
    const datei = await dropbox.lade(EXCEL);
    const bytes = await befuelle(datei?.bytes ?? await ladeVorlage(), { eintraege, fahrdaten, stichtag: STICHTAG });
    try {
      const { rev } = await dropbox.schreibe(EXCEL, bytes, datei?.rev ?? null);
      return await speicher.setze('excel', { inhalt, rev });
    } catch (e) {
      if (!(e instanceof Konflikt) || versuch >= VERSUCHE) throw e;
    }
  }
}

async function durchgang(teile) {
  const { speicher, dropbox } = teile;
  const ergebnis = async (daten, excel, text) => ({ daten, excel, offen: (await speicher.offene()).length, text });
  const verbinden = () => ergebnis('neu-verbinden', 'ausstehend', 'mit Dropbox verbinden');
  if (!dropbox.verbunden()) return verbinden();
  let eintraege;
  try { eintraege = await gleicheDatenAb(teile); }
  catch (e) {
    if (e instanceof NeuVerbinden) return verbinden();
    if (e instanceof KeinNetz) return ergebnis('wartet', 'ausstehend', 'wartet auf Netz');
    if (e instanceof Konflikt) return ergebnis('wartet', 'ausstehend', 'wartet auf Dropbox');
    return ergebnis('fehler', 'ausstehend', e instanceof FormatFehler ? `tankdaten.json: ${e.message}` : e.message);
  }
  try {
    await gleicheExcelAb(teile, eintraege, await ladeFahrdaten(teile));
    return await ergebnis('gesichert', 'aktuell', 'gesichert');
  } catch (e) {
    if (e instanceof NeuVerbinden) return verbinden();
    const sagbar = e instanceof MappeFehler || (e instanceof DropboxFehler && !(e instanceof KeinNetz || e instanceof Konflikt));
    const grund = e instanceof FormatFehler ? ` fahrdaten.json: ${e.message}` : sagbar ? ' ' + e.message : '';
    return ergebnis('gesichert', 'ausstehend', 'Excel noch nicht aktualisiert' + (grund ? '.' + grund : ''));
  }
}

// Nie zwei Durchgänge gleichzeitig. Kommt währenddessen ein Aufruf, folgt genau ein weiterer.
let laeuft = null, nochmal = false;
export function abgleichen(teile) {
  if (laeuft) { nochmal = true; return laeuft; }
  laeuft = (async () => {
    try {
      let aus;
      do { nochmal = false; aus = await durchgang(teile); } while (nochmal);
      return aus;
    } finally { laeuft = null; }
  })();
  return laeuft;
}
