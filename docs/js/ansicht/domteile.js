// Bausteine, die in mehreren Ansichten vorkommen.
import { markeVon } from '../kern/marken.js';
import { h, preis } from './dom.js';
import { ICON } from './symbole.js';

export { preis as preisZahl };
export const nurVorlesen = text => h('span', { class: 'nur-vorlesen' }, text);

export function symbol(name) {
  if (!ICON[name]) throw new Error(`Symbol ${name} fehlt`);
  return h('span', { class: 'symbol', 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24">${ICON[name]}</svg>` });
}
export const symbolknopf = (name, text, onclick, attrs = {}) => h('button', { type: 'button', class: 'symbolknopf', 'aria-label': text, onclick, ...attrs }, symbol(name));

export function schild(station, logos) {
  const m = markeVon(station.marke, station.name), bild = logos?.[m.art];
  return bild ? h('span', { class: 'logo' }, h('img', { src: bild, alt: m.text })) : h('span', { class: `logo schild ${m.art}` }, m.text);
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
