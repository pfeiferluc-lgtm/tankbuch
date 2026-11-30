// Schreibt docs/widget/tankbuch.js neu: Rechenkern und Hülle in einer Datei, weil Scriptable keine Module kennt.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ziel = new URL('../docs/widget/tankbuch.js', import.meta.url), kern = new URL('../docs/js/kern/', import.meta.url), huelle = new URL('./widget-huelle.js', import.meta.url);
const MODULE = ['zahl', 'preise', 'marken', 'widget'];

// Jedes Modul wird zu einer Funktion, damit sich gleiche Namen nicht in die Quere kommen.
function modul(name) {
  const namen = [];
  const t = readFileSync(new URL(`${name}.js`, kern), 'utf8')
    .replace(/^import \{([^}]*)\} from '\.\/(\w+)\.js';$/gm, (_, was, woher) => {
      if (!MODULE.slice(0, MODULE.indexOf(name)).includes(woher)) throw new Error(`${name}.js braucht ${woher}.js vorher.`);
      return `const {${was.replace(/ as /g, ': ')}} = M_${woher};`;
    })
    .replace(/^export (const|class|function) (\w+)/gm, (_, art, n) => { namen.push(n); return `${art} ${n}`; });
  if (/^\s*(import|export)\b/m.test(t)) throw new Error(`${name}.js: unbekannte Schreibweise von import oder export.`);
  return `const M_${name} = (() => {\n${t}return { ${namen.join(', ')} };\n})();\n`;
}
export const baue = () => readFileSync(huelle, 'utf8').replace('/*__KERN__*/\n', () => MODULE.map(modul).join(''));
if (process.argv[1] === fileURLToPath(import.meta.url)) { mkdirSync(new URL('./', ziel), { recursive: true }); writeFileSync(ziel, baue()); console.log('docs/widget/tankbuch.js geschrieben.'); }
