// Packt Logos für die Preisanzeige: node werkzeuge/logos-packen.mjs BILDORDNER ZIEL/Logos/logos.json
// Dateiname = Marke (aral.svg, shell.png …). Die Datei gehört in die eigene Dropbox, nicht ins Repository.
import fs from 'node:fs';
import path from 'node:path';
import { logosLesen } from '../docs/js/kern/marken.js';

const ART = { '.png': 'png', '.svg': 'svg+xml', '.webp': 'webp', '.jpg': 'jpeg' }, [ordner, ziel] = process.argv.slice(2);
const logos = Object.fromEntries(fs.readdirSync(ordner).filter(n => ART[path.extname(n)]).map(n => [path.parse(n).name, `data:image/${ART[path.extname(n)]};base64,${fs.readFileSync(path.join(ordner, n)).toString('base64')}`]));
const gut = logosLesen({ format: 'tankbuch-logos-1', logos });
fs.mkdirSync(path.dirname(ziel), { recursive: true });
fs.writeFileSync(ziel, JSON.stringify({ format: 'tankbuch-logos-1', logos: gut }));
console.log(`${Object.keys(gut).length} Logos: ${Object.keys(gut).join(', ')}`);
