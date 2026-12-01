// Kleine Grafiken in den Kacheln. Sie zeigen nur die Richtung, die Zahl steht daneben als Text.
import { h } from './dom.js';

const huelle = (klasse, b, t, inhalt) => h('div', { class: 'grafik', 'aria-hidden': 'true', html: `<svg class="${klasse}" viewBox="0 0 ${b} ${t}">${inhalt}</svg>` });
const r = x => Math.round(x * 10) / 10;

export function kurve(werte) {
  if (!werte.length) return null;
  const B = 150, H = 52, RAND = 6, hoch = Math.max(...werte), tief = Math.min(...werte), spanne = hoch - tief;
  const punkte = werte.map((w, i) => [r(werte.length === 1 ? B / 2 : RAND + i * (B - 2 * RAND) / (werte.length - 1)), r(spanne ? RAND + (hoch - w) / spanne * (H - 2 * RAND) : H / 2)]);
  const [x, y] = punkte.at(-1), weg = punkte.map(p => p.join(' ')).join('L');
  const linie = punkte.length > 1 ? `<path class="flaeche" d="M${weg}L${x} ${H}L${punkte[0][0]} ${H}Z"/><path class="strich" d="M${weg}"/>` : '';
  return huelle('kurve', B, H, `${linie}<circle cx="${x}" cy="${y}" r="5"/>`);
}

export function balken(werte, gewaehlt) {
  if (!werte.length) return null;
  const B = 150, H = 52, max = Math.max(...werte, 0), schritt = B / werte.length, breite = r(Math.min(schritt * 0.68, 26));
  return huelle('balken', B, H, werte.map((w, i) => {
    const hoehe = r(Math.max(3, max ? w / max * H : 0));
    return `<rect x="${r(i * schritt + (schritt - breite) / 2)}" y="${r(H - hoehe)}" width="${breite}" height="${hoehe}" rx="${r(Math.min(4, breite / 3, hoehe / 2))}"${i === gewaehlt ? ' class="an"' : ''}/>`;
  }).join(''));
}
