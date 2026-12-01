// Werte und Diagrammreihen für einen Monat, ein Jahr oder alles. Gerechnet wird im Kern, hier wird nur ausgewählt.
import { jahresreihe, monatsreihe } from '../kern/fahrdaten.js';
import { jeTankstelle, tankstatistik, tankzeilen, zusammenfassung } from '../kern/tanken.js';
import { ersterTag, monat, monatsname, naechsterMonat, plusTage } from '../kern/zahl.js';

const vorMonat = m => monat(plusTage(ersterTag(m), -1));
const titelMonat = m => `${monatsname(m)} ${m.slice(0, 4)}`, kurzMonat = m => monatsname(m).slice(0, 3);
const ART = { '': 'gemessen', 'geschätzt': 'geschätzt', 'Lücke': 'lücke' };
const art = kennzeichen => ART[kennzeichen] ?? 'unvollständig';
function reiheBis(m, anzahl) {
  const aus = [m];
  while (aus.length < anzahl) aus.unshift(vorMonat(aus[0]));
  return aus;
}

export function zeitraumDaten(zustand, wahl, schluessel = null) {
  const zeilen = tankzeilen(zustand.eintraege), monate = monatsreihe(zustand), jahre = jahresreihe({ ...zustand, monate });
  const jeMonat = new Map(monate.map(m => [m.monat, m])), jeJahr = new Map(jahre.map(j => [j.jahr, j]));
  const tankMonat = new Map(tankstatistik(zeilen, 'monat').map(t => [t.zeitraum, t])), tankJahr = new Map(tankstatistik(zeilen, 'jahr').map(t => [t.zeitraum, t]));
  const alleMonate = [...new Set([...jeMonat.keys(), ...tankMonat.keys()])].sort();
  if (!alleMonate.length) return { wahl, leer: true, schluessel: null, davor: null, danach: null };
  const alleJahre = [...new Set(alleMonate.map(m => m.slice(0, 4)))].sort();

  const km = (k, x, name, kurz) => ({ schluessel: k, name, kurz, wert: x?.km ?? null, art: x ? art(x.kennzeichen) : 'lücke' });
  const betrag = (k, x, name, kurz) => ({ schluessel: k, name, kurz, wert: x?.kosten ?? null, art: x ? 'gemessen' : 'lücke' });
  const schluck = (k, wert, cupra, name, kurz) => ({ schluessel: k, name, kurz, wert, art: wert === null ? 'lücke' : cupra ? 'cupra' : 'gemessen' });
  const nachMonaten = liste => ({
    km: liste.map(m => km(m, jeMonat.get(m), titelMonat(m), kurzMonat(m))),
    verbrauch: liste.map(m => schluck(m, jeMonat.get(m)?.verbrauch ?? null, m < monat(zustand.stichtag), titelMonat(m), kurzMonat(m))),
    kosten: liste.map(m => betrag(m, tankMonat.get(m), titelMonat(m), kurzMonat(m))),
  });
  const nachJahren = liste => ({
    km: liste.map(j => km(j, jeJahr.get(j), j, j)),
    verbrauch: liste.map(j => schluck(j, tankJahr.get(j)?.verbrauch ?? null, false, j, j)),
    kosten: liste.map(j => betrag(j, tankJahr.get(j), j, j)),
  });
  const preise = (von, bis) => zeilen.filter(z => monat(z.datum) >= von && monat(z.datum) <= bis).map(z => ({ datum: z.datum, wert: z.preis, name: z.tankstelle }));
  const fertig = (k, titel, auswahl, eigene, mehr, diagramme, kurve = diagramme.verbrauch) => {
    const i = auswahl.indexOf(k), z = zusammenfassung(eigene);
    return { wahl, leer: false, schluessel: k, titel, davor: auswahl[i - 1] ?? null, danach: auswahl[i + 1] ?? null,
      werte: { ...z, kosten: z.anzahl ? z.kosten : null, liter: z.anzahl ? z.liter : null, verbrauchCupra: null, ...mehr }, diagramme: { ...diagramme, kurve }, tankstellen: jeTankstelle(eigene) };
  };

  const durchgehend = [];
  for (let m = alleMonate[0]; m <= alleMonate.at(-1); m = naechsterMonat(m)) durchgehend.push(m);

  if (wahl === 'monat') {
    const auswahl = durchgehend;
    const k = auswahl.includes(schluessel) ? schluessel : auswahl.at(-1), x = jeMonat.get(k), fenster = reiheBis(k, 12);
    return fertig(k, titelMonat(k), auswahl, zeilen.filter(z => monat(z.datum) === k), {
      km: x?.km ?? null, kennzeichen: x?.kennzeichen ?? '', herkunft: x?.herkunft ?? null, proTag: x?.proTag ?? null, verbrauchCupra: k < monat(zustand.stichtag) ? x?.cupraVerbrauch ?? null : null,
    }, { ...nachMonaten(fenster), preis: preise(fenster[0], k) });
  }
  if (wahl === 'jahr') {
    const k = alleJahre.includes(schluessel) ? schluessel : alleJahre.at(-1), j = jeJahr.get(k);
    return fertig(k, k, alleJahre, zeilen.filter(z => z.datum.startsWith(k)), {
      km: j?.km ?? null, kennzeichen: j?.kennzeichen ?? '', prognose: j?.prognose ?? null, prognoseArt: j?.prognoseArt ?? '', vorjahr: j?.vorjahr ?? null, schnittMonat: j?.schnittMonat ?? null,
      staerkster: j?.staerkster ?? null, schwaechster: j?.schwaechster ?? null,
    }, { ...nachMonaten(reiheBis(k + '-12', 12)), preis: preise(k + '-01', k + '-12') });
  }
  const mitKm = jahre.filter(j => j.km !== null);
  return fertig('alle', `${titelMonat(alleMonate[0])} bis ${titelMonat(alleMonate.at(-1))}`, ['alle'], zeilen, { km: mitKm.length ? mitKm.reduce((s, j) => s + j.km, 0) : null, kennzeichen: '' },
    { ...(alleJahre.length > 1 ? nachJahren(alleJahre) : nachMonaten(reiheBis(alleJahre[0] + '-12', 12))), preis: preise(alleMonate[0], alleMonate.at(-1)) }, nachMonaten(durchgehend).verbrauch);
}
