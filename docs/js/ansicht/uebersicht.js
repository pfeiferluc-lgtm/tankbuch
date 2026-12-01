// Startseite: wo es gerade am günstigsten ist, Verbrauch, Kosten, Kilometerstand und der günstigste Zeitpunkt.
import { guenstigKachel } from '../kern/lage.js';
import { markeVon } from '../kern/marken.js';
import { SORTEN } from '../kern/preise.js';
import { startwerte } from '../kern/uebersicht.js';
import { fmt } from '../kern/zahl.js';
import { datumLang, h } from './dom.js';
import { balken, kurve } from './domkurve.js';
import { doppelpreis, kachel, preisZahl, rabattpreis, schild, symbol, vonZeit } from './domteile.js';
import { heute } from './formular.js';
import { monatsfrage } from './monatsfrage.js';

const euro = x => `${fmt(x, 2)} €`;
const marke = s => { const m = markeVon(s.marke, s.name); return m.art === 'frei' ? s.name : m.text; };
const absatz = text => (text ? h('p', {}, text) : null);

export function ansichtStart(app) {
  const lauf = app.preislauf, frage = monatsfrage(app);
  const hinweis = h('div', { hidden: true }), kacheln = h('div', { class: 'kacheln' });
  const el = h('section', { id: 'start', class: 'ansicht start' }, frage.el, hinweis, kacheln);
  let bild = '';

  const PILLEN = 4;
  function pillen(stationen) {
    const zeigt = stationen.length > PILLEN ? PILLEN - 1 : PILLEN, mehr = stationen.length - zeigt;
    return stationen.length ? h('div', { class: 'pillen' }, stationen.slice(0, zeigt).map(s => h('button', { type: 'button', onclick: () => app.oeffneStation(s) },
      h('span', {}, marke(s)), s.offen && s.preis ? preisZahl(s.preis) : h('span', {}, s.offen ? '–' : 'geschlossen'), s.offen && s.zahlt < s.preis ? rabattpreis(s.zahlt) : null)),
    mehr > 0 ? h('button', { type: 'button', onclick: () => app.oeffnePreise() }, `${mehr} weitere`) : null) : null;
  }

  function preis(lage, { sorte, liter }) {
    const leer = (titel, text, ziel) => kachel({ class: 'petrol preiskachel', onclick: ziel }, h('h2', {}, titel), absatz(text));
    const zurPreisansicht = () => app.oeffnePreise();
    const stand = lage.alt ? `Preise ${vonZeit(lage.zeit)}` : '';
    if (lage.art === 'schluessel') return leer('Preise einrichten', 'Mit deinem kostenlosen Schlüssel von Tankerkönig stehen hier die Live-Preise.', () => app.einstellungen());
    if (lage.art === 'wahl') return leer('Tankstellen wählen', 'Wähle bis zu zehn, dann steht hier die günstigste.', zurPreisansicht);
    if (lage.art === 'leer') return leer(lauf.fehler() ? 'Noch keine Preise' : 'Preise werden geladen', lauf.fehler(), zurPreisansicht);
    if (lage.art !== 'da') return kachel({ class: 'petrol preiskachel' }, h('h2', {}, lage.art === 'geschlossen' ? 'Gerade alle geschlossen' : `Kein Preis für ${SORTEN[sorte]} gemeldet`), absatz(stand), pillen(lage.andere));

    const { beste, andere, rat, unterschied } = lage;
    const teuerste = andere.filter(s => s.offen && s.preis).at(-1);
    const wort = { guenstig: ', gerade günstig', teuer: ', noch teuer' }[lage.stimmung] ?? '';
    const dazu = lage.alt ? stand : lage.stimmung === 'teuer' ? `ab ${rat.stunde} Uhr etwa ${euro(rat.ersparnis)} weniger`
      : unterschied >= 0.005 && teuerste ? `${euro(unterschied)} weniger als bei ${marke(teuerste) === marke(beste) ? teuerste.name : marke(teuerste)} (${fmt(liter, 0)} l)` : '';
    return kachel({ class: 'petrol preiskachel' },
      h('button', { type: 'button', onclick: () => app.oeffneStation(beste) },
        h('span', { class: 'preiskopf' }, schild(beste, lauf.logos()), h('span', {}, h('strong', {}, beste.name), h('small', {}, `${SORTEN[sorte]}${wort}`)), symbol('weiter')),
        h('span', { class: 'preiszeile' }, doppelpreis(beste.preis, beste.zahlt), dazu ? h('small', {}, dazu) : null)),
      pillen(andere));
  }
  function verbrauch(v) {
    return kachel({ class: 'mint halb', onclick: () => app.oeffneStatistik('alle') }, h('h2', {}, 'Verbrauch'),
      v ? h('span', { class: 'zahl' }, fmt(v.wert, 1), h('span', { class: 'zusatz' }, ' l/100 km')) : absatz('ab der zweiten Vollfüllung'),
      v ? absatz(`Schnitt ${fmt(v.schnitt, 1)}`) : null, v ? kurve(v.reihe.map(x => x.wert)) : null);
  }
  function monat(m) {
    const ganz = x => `${fmt(x, 0)} €`, d = m.unterschied === null ? null : Math.round(m.unterschied);
    const dazu = m.kosten === null ? (m.vormonat === null ? '' : `${m.vorname} ${ganz(m.vormonat)}`)
      : d === null ? '' : d === 0 ? `wie im ${m.vorname}` : `${ganz(Math.abs(d))} ${d < 0 ? 'weniger' : 'mehr'} als im ${m.vorname}`;
    return kachel({ class: 'butter halb', onclick: () => app.oeffneStatistik('uebersicht') }, h('h2', {}, m.name),
      m.kosten === null ? absatz('noch nichts getankt') : h('span', { class: 'zahl' }, ganz(m.kosten)), absatz(dazu),
      m.balken.some(b => b.kosten) ? balken(m.balken.map(b => b.kosten), m.balken.length - 1) : null);
  }
  const stand = s => kachel({ class: 'himmel gross', onclick: () => (frage.offen() ? frage.oeffne() : app.zeigeStand()) }, h('h2', {}, 'Kilometerstand'),
    s ? h('span', { class: 'zahl' }, `${fmt(s.km, 0)} km`) : absatz('noch kein Stand'),
    s ? absatz(s.kmJahr === null ? `am ${datumLang(s.datum)}` : `${fmt(s.kmJahr, 0)} km in diesem Jahr`) : null);
  function guenstig(lage) {
    const g = guenstigKachel(lage);
    return kachel({ class: 'koralle schmal', onclick: () => app.oeffnePreise() }, h('h2', {}, 'Günstig'), h('span', { class: 'zahl' }, g.wert), absatz(g.unter));
  }

  // Neu gezeichnet wird nur, was sich geändert hat: So springt beim Vorlesen nichts.
  function zeichne() {
    if (el.hidden) return;
    const lage = lauf.lage(), e = app.preise.einstellungen(), w = startwerte(app.zustand, heute(new Date()));
    const neu = JSON.stringify([lage, lauf.fehler(), Object.keys(lauf.logos()), e.sorte, e.liter, w, heute(new Date())]);
    if (neu === bild) return;
    bild = neu;
    kacheln.replaceChildren(...[preis(lage, e), verbrauch(w.verbrauch), monat(w.monat), stand(w.stand), guenstig(lage)]);
  }
  lauf.beobachte(zeichne);
  const takt = async () => {
    if (el.hidden || document.visibilityState !== 'visible') return;
    zeichne();
    await lauf.ladeDropbox();
    if (lauf.faellig()) await lauf.aktualisiere();
  };
  return {
    el, takt,
    geoeffnet() { takt(); },
    aktualisiere() {
      frage.aktualisiere();
      hinweis.hidden = !app.eingerichtet() || app.dropbox.verbunden();
      hinweis.replaceChildren(...(hinweis.hidden ? [] : [h('button', { type: 'button', class: 'streifen', onclick: () => app.einstellungen() }, 'Mit Dropbox verbinden')]));
      zeichne();
    },
    oeffneMonatsfrage: () => frage.oeffne(),
  };
}
