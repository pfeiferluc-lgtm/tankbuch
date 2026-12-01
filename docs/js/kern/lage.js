// Die Preislage der gewählten Tankstellen: günstigste geöffnete, Unterschied, Empfehlung und die Stimmung des Grundes.
import { empfehlung } from './preise.js';

export const ALT = 36e5;
// Was mit der Rabattkarte zu zahlen ist (Rabatt in Cent je Liter), auf 0,1 Cent genau: Gleiches muss beim Vergleichen gleich sein.
export const mitRabatt = (preis, rabatt) => (preis === null ? null : Math.round(preis * 1000 - (rabatt || 0) * 10) / 1000);
const STELLE = { e5: 2, e10: 3, diesel: 4 };
const ohne = (art, mehr = {}) => ({ art, stimmung: 'ruhig', beste: null, andere: [], unterschied: 0, rat: { art: 'fehlt' }, zeit: null, alt: false, ...mehr });

export function preislage({ schluessel, wahl, stand, verlauf, sorte = wahl.sorte, jetzt }) {
  if (!schluessel) return ohne('schluessel');
  if (!wahl.tankstellen.length) return ohne('wahl');
  const bekannt = wahl.tankstellen.filter(t => stand?.preise?.[t.id]);
  if (!bekannt.length) return ohne('leer');
  const alle = wahl.tankstellen.map(t => ({ ...t, offen: stand.preise[t.id]?.offen ?? false, preis: stand.preise[t.id]?.[sorte] ?? null })).map(t => ({ ...t, zahlt: mitRabatt(t.preis, t.rabatt) }));
  const rang = t => (t.offen && t.preis ? 0 : t.offen ? 1 : 2);
  const reihe = [...alle].sort((a, b) => rang(a) - rang(b) || (a.zahlt ?? 9) - (b.zahlt ?? 9));
  const mitPreis = reihe.filter(t => t.offen && t.preis), zeit = stand.zeit, alt = jetzt.getTime() - zeit > ALT;
  if (!mitPreis.length) return ohne(bekannt.some(t => stand.preise[t.id].offen) ? 'ohne' : 'geschlossen', { andere: reihe, zeit, alt });

  const beste = mitPreis[0], unterschied = (mitPreis.at(-1).zahlt - beste.zahlt) * wahl.liter;
  let rat = verlauf ? empfehlung(verlauf, beste.id, sorte, jetzt, beste.preis) : { art: 'fehlt' };
  if (rat.art === 'warten') rat = { ...rat, ersparnis: (beste.preis - rat.preis) * wahl.liter, cent: Math.round((beste.preis - rat.preis) * 100) };
  const stimmung = alt ? 'ruhig' : { jetzt: 'guenstig', warten: 'teuer' }[rat.art] ?? 'ruhig';
  return { art: 'da', stimmung, beste, andere: reihe.slice(1), unterschied, rat, zeit, alt };
}

export function guenstigKachel({ art, rat, alt }) {
  const kachel = (wert, unter) => ({ wert, unter });
  if (art !== 'da') return kachel('–', 'ohne Preise keine Aussage');
  if (alt) return kachel('–', 'Preise sind älter als eine Stunde');
  if (rat.art === 'jetzt') return kachel('jetzt', 'später kaum billiger');
  if (rat.art === 'warten') return kachel(`ab ${rat.stunde}`, `meist ${rat.cent} ct weniger`);
  if (rat.art === 'zu-wenig') { const n = rat.noetig - rat.tage; return kachel(`noch ${n} ${n === 1 ? 'Tag' : 'Tage'}`, 'bis zur Empfehlung'); }
  return kachel('–', rat.art === 'fehlt' ? 'Preisverlauf fehlt gerade' : 'für diese Stunde fehlt Verlauf');
}

export const lageWort = ({ stimmung }, sorte) => ({ guenstig: `${sorte} gerade günstig`, teuer: `${sorte} noch teuer` })[stimmung] ?? '';

// Mittlerer Preis je Stunde (0 bis 23), null ohne Werte.
export function tagesbalken(verlauf, id, sorte) {
  const summen = Array.from({ length: 24 }, () => [0, 0]);
  for (const x of verlauf ?? []) {
    const wert = x[1] === id && x[STELLE[sorte]];
    if (!wert) continue;
    const s = summen[new Date(x[0]).getHours()];
    s[0] += wert;
    s[1]++;
  }
  return summen.map(([summe, n]) => (n ? summe / n : null));
}
