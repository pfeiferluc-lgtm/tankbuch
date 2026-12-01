// Liest die Farbwerte der Preislagen aus docs/stil.css und rechnet Kontraste (WCAG 2).
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../docs/stil.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const werte = t => Object.fromEntries([...t.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
const block = (text, wahl) => { const m = text.match(new RegExp(`(?:^|[}\\s])${wahl.replace(/[[\]]/g, '\\$&')}\\s*\\{([^{}]*)\\}`)); if (!m) throw new Error(`Block ${wahl} fehlt`); return werte(m[1]); };
const dunkel = css.match(/@media \(prefers-color-scheme: dark\) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/)[1];
const hell = css.replace(dunkel, '');
const RUHIG = ':root, [data-lage="ruhig"]', GUENSTIG = '[data-lage="guenstig"]', TEUER = '[data-lage="teuer"]';
export const LAGEN = { 'ruhig hell': block(hell, RUHIG), 'günstig hell': block(hell, GUENSTIG), 'ruhig dunkel': block(dunkel, RUHIG), 'günstig dunkel': block(dunkel, GUENSTIG), teuer: block(hell, TEUER) };
export { css };

export function farbe(t) {
  let m = /^#([0-9a-f]{6})$/i.exec(t);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = /^rgba?\((\d+), ?(\d+), ?(\d+)(?:, ?([\d.]+))?\)$/.exec(t);
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  throw new Error(`Unlesbare Farbe: ${t}`);
}
export const ueber = (oben, unten) => [0, 1, 2].map(i => oben[i] * oben[3] + unten[i] * (1 - oben[3])).concat(1);
const helligkeit = f => { const [r, g, b] = f.slice(0, 3).map(x => x / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const kontrast = (a, b) => { const [x, y] = [helligkeit(a), helligkeit(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Jede Stelle des Grundes ist eine Mischung seiner Farben. Alle Mischungen in Zehnteln.
export function grund(l) {
  const f = ['--oben', '--g0', '--g1', '--g2', '--g3'].map(k => farbe(l[k])), aus = [], n = 10;
  const teile = (rest, k) => (k === 1 ? [[rest]] : Array.from({ length: rest + 1 }, (_, i) => teile(rest - i, k - 1).map(x => [i, ...x])).flat());
  for (const anteil of teile(n, f.length)) aus.push([0, 1, 2].map(c => anteil.reduce((s, a, i) => s + a / n * f[i][c], 0)).concat(1));
  return aus;
}
