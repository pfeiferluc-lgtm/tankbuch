// Schreibt docs/sw.js neu: Dateiliste und Fassung aus dem Inhalt von docs.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const docs = new URL('../docs/', import.meta.url), vorlage = new URL('./sw-vorlage.js', import.meta.url);

export function baue() {
  const alle = readdirSync(docs, { recursive: true }).filter(d => statSync(new URL(d, docs)).isFile() && !/(^|\/)\./.test(d) && d !== 'sw.js').sort();
  const text = readFileSync(vorlage, 'utf8'), summe = createHash('sha256').update(text);
  for (const d of alle) summe.update(`\n${d}\n`).update(readFileSync(new URL(d, docs)));
  const liste = ['./', ...alle.filter(d => d !== 'index.html')];
  return text.replace('__FASSUNG__', 'tankbuch-' + summe.digest('hex').slice(0, 12)).replace('__DATEIEN__', `[\n${liste.map(d => `  '${d}',`).join('\n').replace(/,$/, '')}\n]`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { writeFileSync(new URL('sw.js', docs), baue()); console.log('docs/sw.js geschrieben.'); }
