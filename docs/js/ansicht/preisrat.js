// Preise: wann tanken, dazu der Preis über den Tag.
import { lageWort, tagesbalken } from '../kern/lage.js';
import { SORTEN } from '../kern/preise.js';
import { fmt } from '../kern/zahl.js';
import { h } from './dom.js';
import { kachel } from './domteile.js';

const euro = x => `${fmt(x, 2)} €`;

function dauer(stunde, jetzt) {
  const m = stunde * 60 - jetzt.getHours() * 60 - jetzt.getMinutes(), n = Math.round(m / 60);
  return m < 55 ? `In ${m === 1 ? 'einer Minute' : `${m} Minuten`}` : n === 1 ? 'In etwa einer Stunde' : `In etwa ${n} Stunden`;
}
function worte(lage, sorte, liter, jetzt) {
  const { rat, beste } = lage, nichts = text => ['Wann tanken', '', text];
  if (lage.alt) return nichts('Die Preise sind älter als eine Stunde. Ohne neue gibt es keine Empfehlung.');
  if (lage.art === 'geschlossen') return nichts('Gerade sind alle geschlossen.');
  if (lage.art === 'ohne') return nichts(`Gerade ist kein Preis für ${SORTEN[sorte]} gemeldet.`);
  if (rat.art === 'warten') return [lageWort(lage, SORTEN[sorte]), `Ab ${rat.stunde} Uhr`, `${dauer(rat.stunde, jetzt)}, meist ${rat.cent} Cent weniger (${euro(rat.ersparnis)} bei ${fmt(liter, 0)} l)`];
  if (rat.art === 'jetzt') return [lageWort(lage, SORTEN[sorte]), 'Jetzt tanken', `Bei ${beste.name} wird es heute voraussichtlich nicht günstiger.`];
  if (rat.art === 'zu-wenig') { const n = rat.noetig - rat.tage; return ['Wann tanken', `Noch ${n} ${n === 1 ? 'Tag' : 'Tage'}`, `Dann hat der Helfer auf dem Mac genug Preise für eine Empfehlung (${rat.tage} von ${rat.noetig} Tagen).`]; }
  return nichts(rat.art === 'unklar' ? 'Für diese Uhrzeit gibt es noch keinen Preisverlauf.' : 'Der Preisverlauf fehlt gerade. Er kommt vom Helfer auf dem Mac über Dropbox.');
}
export function preisrat(lage, { sorte, liter, jetzt }) {
  if (['schluessel', 'wahl', 'leer'].includes(lage.art)) return null;
  const [titel, gross, text] = worte(lage, sorte, liter, jetzt);
  return h('div', { class: 'rat' }, h('strong', {}, titel), gross ? h('span', { class: 'zahl' }, gross) : null, h('p', {}, text));
}

// Die Höhe zeigt die Lage zwischen günstigster und teuerster Stunde, die Werte stehen als Satz darunter.
export function tagesverlauf(lage, verlauf, { sorte, jetzt }) {
  if (lage.art !== 'da' || lage.alt || !['jetzt', 'warten', 'unklar'].includes(lage.rat.art)) return null;
  const werte = tagesbalken(verlauf, lage.beste.id, sorte), da = werte.filter(w => w !== null);
  const tief = Math.min(...da), hoch = Math.max(...da), spanne = hoch - tief, gleich = spanne < 0.0005;
  const satz = gleich ? `Im Schnitt kostet es bei ${lage.beste.name} zu jeder Stunde gleich viel (${fmt(tief, 3)} €).`
    : `Im Schnitt bei ${lage.beste.name} am günstigsten um ${werte.indexOf(tief)} Uhr (${fmt(tief, 3)} €), am teuersten um ${werte.indexOf(hoch)} Uhr (${fmt(hoch, 3)} €). Farbig sind die günstigen Stunden, umrandet ist die aktuelle.`;
  return kachel({}, h('h2', {}, 'Preise über den Tag'),
    h('div', { class: 'tagesband', 'aria-hidden': 'true' }, werte.map((w, i) => {
      const teil = w === null ? null : gleich ? 0.5 : (w - tief) / spanne;
      const e = h('i', { class: [teil !== null && teil <= 0.25 ? 'an' : '', i === jetzt.getHours() ? 'jetzt' : ''].filter(Boolean).join(' ') });
      e.style.height = teil === null ? '0%' : `${Math.round(26 + teil * 74)}%`;
      return e;
    })),
    h('div', { class: 'tagesskala', 'aria-hidden': 'true' }, [0, 6, 12, 18, 24].map(x => h('span', {}, String(x)))),
    h('p', {}, satz));
}
