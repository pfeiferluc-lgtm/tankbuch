// Ansicht „Statistik“: Übersicht über Geld und Liter, dazu dieselben Kennzahlen wie in Excel für einen Monat, ein Jahr oder alles.
import { kennzahlen } from '../kern/kennzahlen.js';
import { fmt, monatsname } from '../kern/zahl.js';
import { ausgabenTeile } from './ausgaben.js';
import { linie, saeulen } from './diagramm.js';
import { datumLang, h, preis } from './dom.js';
import { kachel, schild } from './domteile.js';
import { zeitraumDaten } from './zeitraum.js';

const WAHL = [['uebersicht', 'Übersicht'], ['monat', 'Monat'], ['jahr', 'Jahr'], ['alle', 'Alle']];
const KENNZEICHEN = { 'geschätzt': 'geschätzt', 'läuft': 'läuft noch', Teilmonat: 'nicht der ganze Monat bekannt', Teiljahr: 'nicht das ganze Jahr bekannt', 'unvollständig': 'mit Lücken', 'Lücke': 'zu wenige Kilometerstände' };
const titelMonat = m => `${monatsname(m)} ${m.slice(0, 4)}`;

export function ansichtStatistik(app) {
  const el = h('section', { id: 'statistik', class: 'ansicht', hidden: true });
  let wahl = 'uebersicht', schluessel = null;

  const wert = (name, inhalt, zusatz, klasse = '') => (inhalt === null ? null : h('div', { class: `wert${klasse}` }, h('dt', {}, name), h('dd', {}, inhalt, zusatz ? h('span', { class: 'zusatz' }, zusatz) : null)));
  const zahl = (x, stellen, einheit) => (x === null || x === undefined ? null : h('span', {}, `${fmt(x, stellen)} `, einheit.length > 2 ? h('span', { class: 'einheit' }, einheit) : einheit));

  // Die wichtigste Zahl: was der Zeitraum gekostet hat, ohne Tankvorgang die Strecke.
  function erste(d) {
    const w = d.werte, zeit = { monat: `Im ${d.titel}`, jahr: d.titel, alle: 'Insgesamt' }[wahl];
    return w.kosten !== null ? wert(`${zeit} ausgegeben`, zahl(w.kosten, 2, '€'), null, ' erster')
      : w.km !== null ? wert(`${zeit} gefahren`, zahl(w.km, 0, 'km'), KENNZEICHEN[w.kennzeichen], ' erster') : null;
  }
  function werte(d) {
    const w = d.werte, k = kennzahlen(app.zustand);
    const kmText = w.km !== null ? (w.kosten === null ? null : zahl(w.km, 0, 'km')) : w.kennzeichen === 'Lücke' ? '–' : null;
    const liste = [
      wert('Verbrauch', zahl(w.verbrauch, 1, 'l/100 km')),
      wert('Verbrauch laut Cupra', zahl(w.verbrauchCupra, 1, 'l/100 km')),
      wert('Kosten je 100 km', zahl(w.kosten100, 2, '€')),
      wert('Gefahren', kmText, KENNZEICHEN[w.kennzeichen]),
      wert('Ø am Tag', zahl(w.proTag, 0, 'km')),
      wert('Ø im Monat', zahl(w.schnittMonat, 0, 'km')),
      wert('Prognose', zahl(w.prognose, 0, 'km'), w.prognoseArt ? 'hochgerechnet auf 12 Monate' : null),
      wert('Gegenüber Vorjahr', w.vorjahr === null || w.vorjahr === undefined ? null : `${w.vorjahr > 0 ? '+' : ''}${fmt(w.vorjahr, 0)} km`),
      wert('Stärkster Monat', w.staerkster ? zahl(w.staerkster.km, 0, 'km') : null, w.staerkster && titelMonat(w.staerkster.monat)),
      wert('Schwächster Monat', w.schwaechster && w.schwaechster.monat !== w.staerkster.monat ? zahl(w.schwaechster.km, 0, 'km') : null, w.schwaechster && titelMonat(w.schwaechster.monat)),
      wert('Getankt', w.anzahl ? zahl(w.liter, 2, 'l') : null, w.anzahl ? `${w.anzahl} ${w.anzahl === 1 ? 'Tankvorgang' : 'Tankvorgänge'}` : null),
      wert('Ø Literpreis', w.schnitt === null ? null : h('span', {}, preis(w.schnitt), ' €'), w.anzahl > 1 ? `${fmt(w.min, 3)} bis ${fmt(w.max, 3)} €` : null),
      wert('Kilometerstand', k.stand === null || wahl !== 'alle' ? null : zahl(k.stand, 0, 'km'), k.standDatum && `Stand ${datumLang(k.standDatum)}`)].filter(Boolean);
    return liste.length ? [h('dl', { class: 'werte' }, liste)] : [];
  }

  function diagramm(titel, svg, legende = [], klasse = '') {
    const lesen = h('output', { class: 'ablesen' });
    const bild = h('div', { html: svg, onclick: e => {
      const t = e.target.closest('.treffer');
      if (!t) return;
      bild.querySelectorAll('.an').forEach(x => x.classList.remove('an'));
      t.classList.add('an');
      lesen.textContent = t.dataset.text;
    } });
    return h('figure', { class: 'kachel' }, h('figcaption', {}, h('span', {}, titel), lesen), bild, legende.length > 1 || legende.some(([k]) => k !== 'gemessen') ? h('ul', { class: `legende${klasse}` }, legende.map(([k, t]) => h('li', { class: k }, t))) : null);
  }
  const ARTEN = [['gemessen', 'gemessen', 'gemessen'], ['geschätzt', 'geschaetzt', 'geschätzt'], ['unvollständig', 'unvollstaendig', 'unvollständig']];
  const legendeZu = reihe => ARTEN.filter(([a]) => reihe.some(x => x.wert !== null && x.art === a)).map(([, k, t]) => [k, t]);
  const hatWerte = reihe => reihe.some(x => x.wert);

  function tabelle(d) {
    const zeilen = d.diagramme.km.map((x, i) => [x.name, x, d.diagramme.verbrauch[i], d.diagramme.kosten[i]]).filter(z => z.slice(1).some(x => x.wert !== null));
    return kachel({ class: 'tabellen' }, h('details', { class: 'tabelle' }, h('summary', {}, 'Werte als Tabelle'), h('div', { class: 'rollbar' }, h('table', {},
      h('thead', {}, h('tr', {}, ['', 'km', 'l/100 km', '€'].map(t => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, zeilen.map(([name, km, v, k]) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, fmt(km.wert, 0), ['geschätzt', 'unvollständig'].includes(km.art) && km.wert !== null ? h('span', { class: 'zusatz' }, km.art) : null),
        h('td', {}, fmt(v.wert, 1), v.art === 'cupra' ? h('span', { class: 'zusatz' }, 'Cupra') : null), h('td', {}, fmt(k.wert, 2)))))))));
  }

  function zeige() {
    const teile = [];
    teile.push(h('div', { class: 'wahl', role: 'group', 'aria-label': 'Zeitraum' }, WAHL.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === wahl), onclick: () => { wahl = k; schluessel = null; zeige(); } }, t))));
    if (wahl === 'uebersicht') {
      const jahr = zeitraumDaten(app.zustand, 'monat'), kosten = jahr.leer ? [] : jahr.diagramme.kosten;
      const eigene = ausgabenTeile(app.zustand, hatWerte(kosten) ? diagramm('Ausgegeben je Monat', saeulen({ werte: kosten, stellen: 2, einheit: '€', titel: 'Ausgegeben je Monat' })) : null);
      if (eigene) { el.replaceChildren(...teile, ...eigene); return; }
    }
    const d = zeitraumDaten(app.zustand, wahl, schluessel);
    if (d.leer) { el.replaceChildren(...teile, h('p', { class: 'leer' }, 'Die Statistik erscheint nach dem ersten Eintrag.')); return; }
    const weiter = (ziel, text, zeichen) => h('button', { type: 'button', 'aria-label': text, disabled: ziel === null, onclick: () => { schluessel = ziel; zeige(); } }, zeichen);
    teile.push(wahl === 'alle' ? h('h2', { class: 'zeitraum' }, d.titel) : h('div', { class: 'blaettern' }, weiter(d.davor, 'Zurück', '‹'), h('h2', {}, d.titel), weiter(d.danach, 'Weiter', '›')));
    const groesste = erste(d);
    if (groesste) teile.push(h('dl', { class: 'werte' }, groesste));
    const g = d.diagramme, zusatz = wahl === 'alle' && g.km[0]?.schluessel.length === 4 ? 'je Jahr' : 'je Monat', gewaehlt = wahl === 'monat' ? d.schluessel : null;
    if (hatWerte(g.km)) teile.push(diagramm(`Kilometer ${zusatz}`, saeulen({ werte: g.km, stellen: 0, einheit: 'km', titel: `Kilometer ${zusatz}`, gewaehlt }), legendeZu(g.km)));
    if (hatWerte(g.kurve)) {
      const arten = new Set(g.kurve.filter(x => x.wert !== null).map(x => x.art));
      teile.push(diagramm('Verbrauch in l/100 km', linie({ werte: g.kurve, stellen: 1, einheit: 'l/100 km', titel: 'Verbrauch je Monat', gewaehlt }), arten.has('cupra') && arten.size > 1 ? [['gemessen', 'getankt'], ['unvollstaendig', 'laut Cupra']] : arten.has('cupra') ? [['unvollstaendig', 'laut Cupra']] : [], ' punkte'));
    }
    if (hatWerte(g.kosten)) teile.push(diagramm(`Kosten ${zusatz} in €`, saeulen({ werte: g.kosten, stellen: 2, einheit: '€', titel: `Kosten ${zusatz}`, gewaehlt })));
    if (g.preis.length > 1) teile.push(diagramm('Literpreis in €', linie({ werte: g.preis, stellen: 3, einheit: '€', titel: 'Literpreis je Tankvorgang' })));
    teile.push(...werte(d), tabelle(d));
    if (d.tankstellen.length) teile.push(kachel({ class: 'orte' }, h('h2', {}, 'Tankstellen'), h('ul', { class: 'tankstellen' }, d.tankstellen.map(t => h('li', {}, schild({ marke: '', name: t.tankstelle }, app.preislauf?.logos()),
      h('span', { class: 'was' }, h('strong', {}, t.tankstelle), h('span', {}, t.ort)), h('span', { class: 'anzahl' }, `${t.anzahl}×`),
      h('span', { class: 'betrag' }, h('strong', {}, preis(t.schnitt), ' €'), h('span', {}, `${fmt(t.liter, 2)} l`)))))));
    el.replaceChildren(...teile);
  }
  return { el, aktualisiere: zeige, zeige(neu) { wahl = neu; schluessel = null; zeige(); } };
}
