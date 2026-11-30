// Übersicht in der Statistik: Geld und Liter insgesamt, je Jahr und je Monat.
import { ausgaben } from '../kern/ausgaben.js';
import { fmt, monatsname } from '../kern/zahl.js';
import { h } from './dom.js';

const euro = x => (x === null ? '–' : `${fmt(x, 2)} €`), liter = (x, stellen) => (x === null ? '–' : `${fmt(x, stellen)} l`);
const zellen = z => [h('td', {}, euro(z.kosten)), h('td', {}, liter(z.liter, 2)), h('td', {}, liter(z.verbraucht, 1))];

export function ausgabenTeile(zustand) {
  const a = ausgaben(zustand);
  if (!a.monate.length) return null;
  const jahr = j => h('div', { class: 'rollbar' }, h('table', { class: 'ausgaben' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, j.zeitraum), ['ausgegeben', 'getankt', 'verbraucht'].map(t => h('th', { scope: 'col' }, t)))),
    h('tbody', {},
      a.monate.filter(m => m.zeitraum.startsWith(j.zeitraum)).reverse().map(m => h('tr', {}, h('th', { scope: 'row' }, monatsname(m.zeitraum)), zellen(m))),
      h('tr', { class: 'summe' }, h('th', { scope: 'row' }, 'Jahr'), zellen(j)))));
  const wert = (name, inhalt) => h('div', { class: 'wert' }, h('dt', {}, name), h('dd', {}, inhalt));
  return [
    h('h2', { class: 'zeitraum' }, 'Gesamt'),
    h('dl', { class: 'werte' }, wert('Ausgegeben', euro(a.gesamt.kosten)), wert('Getankt', liter(a.gesamt.liter, 2)), wert('Verbraucht', liter(a.gesamt.verbraucht, 1))),
    ...[...a.jahre].reverse().map(jahr),
    h('p', { class: 'zusatz' }, 'Verbraucht ist gerechnet: gefahrene Kilometer mal Verbrauch. Monate ohne Kilometerstand fehlen darin.'),
  ];
}
