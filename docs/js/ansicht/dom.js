// Kleine Helfer für die Oberfläche.
import { fmt } from '../kern/zahl.js';

export function h(art, merkmale = {}, ...kinder) {
  const e = document.createElement(art);
  for (const [k, v] of Object.entries(merkmale)) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;             // nur für SVG aus diagramm.js, dort ist alles maskiert
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kinder.flat().filter(x => x !== null && x !== undefined && x !== false));
  return e;
}

// Wie an der Preistafel: die dritte Nachkommastelle steht hoch.
export function preis(x) {
  const t = fmt(x, 3);
  return h('span', { class: 'preis' }, h('span', { 'aria-hidden': 'true' }, t.slice(0, -1), h('sup', {}, t.slice(-1))), h('span', { class: 'nur-vorlesen' }, t));
}
export const datumKurz = d => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
export const datumLang = d => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

// Ein offener Dialog liegt über allem: Die Meldung muss darin stehen, sonst ist sie unsichtbar.
const meldung = () => document.getElementById('meldung');
const oben = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
let uhr = null;
export function melde(text) {
  const e = meldung();
  if (e.parentNode !== oben()) oben().append(e);
  e.textContent = text;
  e.hidden = false;
  clearTimeout(uhr);
  uhr = setTimeout(() => { e.hidden = true; }, 3500);
}

export function dialog(klasse, inhalt, beimSchliessen) {
  const d = h('dialog', { class: klasse }, inhalt);
  d.addEventListener('close', () => { if (d.contains(meldung())) document.body.append(meldung()); d.remove(); beimSchliessen?.(d.returnValue); });
  document.body.append(d);
  d.showModal();
  return d;
}

export function frage(text, ja, nein = 'Abbrechen', { heikel = false } = {}) {
  return new Promise(fertig => {
    const d = dialog('frage', [h('p', {}, text), h('div', { class: 'knoepfe' },
      h('button', { type: 'button', class: 'neben', onclick: () => d.close('nein') }, nein),
      h('button', { type: 'button', class: heikel ? 'heikel' : 'haupt', onclick: () => d.close('ja') }, ja))], wert => fertig(wert === 'ja'));
  });
}

export function blatt(titel, inhalt, beimSchliessen, schluss = 'Fertig') {
  const d = dialog('blatt', [h('div', { class: 'blatt-kopf' }, h('h2', { tabindex: '-1', autofocus: true }, titel), h('button', { type: 'button', class: 'schliessen', onclick: () => d.close() }, schluss)), h('div', { class: 'blatt-inhalt' }, inhalt)], beimSchliessen);
  d.setAttribute('aria-label', titel);
  return d;
}
