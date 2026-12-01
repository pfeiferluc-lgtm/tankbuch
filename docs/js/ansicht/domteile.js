// Bausteine, die in mehreren Ansichten vorkommen.
import { markeVon } from '../kern/marken.js';
import { zielorte } from '../kern/strecke.js';
import { fmt } from '../kern/zahl.js';
import { h, preis } from './dom.js';
import { ICON } from './symbole.js';

export { preis as preisZahl };
// Groß steht immer der Preis an der Säule, klein und grün der mit Rabattkarte.
export const rabattpreis = zahlt => h('span', { class: 'rabattpreis' }, 'mit\u00a0Rabatt ', preis(zahlt));
export const doppelpreis = (anSaeule, zahlt) => (zahlt < anSaeule && zahlt !== null ? h('span', { class: 'doppelpreis' }, preis(anSaeule), rabattpreis(zahlt)) : preis(anSaeule));
export const cent = x => fmt(x, Number.isInteger(x) ? 0 : 1);
export const nurVorlesen = text => h('span', { class: 'nur-vorlesen' }, text);

export function symbol(name) {
  if (!ICON[name]) throw new Error(`Symbol ${name} fehlt`);
  return h('span', { class: 'symbol', 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24">${ICON[name]}</svg>` });
}
export const symbolknopf = (name, text, onclick, attrs = {}) => h('button', { type: 'button', class: 'symbolknopf', 'aria-label': text, onclick, ...attrs }, symbol(name));

export function schild(station, logos) {
  const m = markeVon(station.marke, station.name), bild = logos?.[m.logo];
  if (bild) return h('span', { class: 'logo' }, h('img', { src: bild, alt: m.text }));
  // Fremde Namen können ganz aus Großbuchstaben bestehen, davon passen fünf nebeneinander.
  return h('span', { class: `logo schild ${m.art}` }, ...(m.text.length > (m.art === 'frei' ? 5 : 7) ? [symbol('zapf'), nurVorlesen(m.text)] : [m.text]));
}

export const ortsname = o => (o.bei ? `${o.ort} (bei ${o.bei})` : o.ort);
// Suchfeld für Orte aus dem Verzeichnis. Gleichnamige Orte stehen einzeln da.
export function ortsfeld(tankstellen, attrs, nimm) {
  const treffer = h('div', { class: 'treffer-liste' }), eingabe = h('input', { type: 'search', autocomplete: 'off', ...attrs });
  eingabe.addEventListener('input', async () => {
    const orte = zielorte(await tankstellen(), eingabe.value);
    treffer.replaceChildren(...(!orte.length && eingabe.value.trim().length > 1 ? [h('p', { class: 'hilfe' }, 'Kein Ort mit diesem Anfang gefunden.')] : []),
      ...orte.map(o => h('button', { type: 'button', class: 'neben', onclick: () => nimm(o) }, ortsname(o))));
  });
  return [eingabe, treffer];
}

// Eine Kachel mit Ziel ist ein Knopf.
export const kachel = ({ class: klasse = '', ...attrs } = {}, ...kinder) =>
  h(attrs.onclick ? 'button' : 'div', { ...(attrs.onclick ? { type: 'button' } : {}), class: `kachel ${klasse}`.trim(), ...attrs }, ...kinder);

// Uhrzeit eines Standes, an anderen Tagen mit Datum.
const tag = ms => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const uhr = ms => `${new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
const amHeutigen = ms => tag(ms) === tag(Date.now());
export const zeitText = ms => (amHeutigen(ms) ? uhr(ms) : `${tag(ms)}, ${uhr(ms)}`);
export const vonZeit = ms => `${amHeutigen(ms) ? 'von' : 'vom'} ${zeitText(ms)}`;
