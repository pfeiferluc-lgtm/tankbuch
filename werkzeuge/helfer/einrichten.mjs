// Richtet den Tankbuch-Helfer auf dem Mac ein. Aufruf über „Tankbuch-Helfer einrichten.command“:
// [--ordner PFAD] [--adresse https://…] [--preis-schluessel …] | --status | --entfernen
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ABLAGE } from './tankbuch-helfer.mjs';

const NAME = 'de.tankbuch.helfer', ALLE = 900;
const maskiert = t => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function plist({ node, programm, protokoll }) {
  const text = t => `<string>${maskiert(t)}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${text(NAME)}
  <key>ProgramArguments</key>
  <array>${text(node)}${text(programm)}</array>
  <key>StartInterval</key><integer>${ALLE}</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>MaterializeDatalessFiles</key><true/>
  <key>StandardOutPath</key>${text(protokoll)}
  <key>StandardErrorPath</key>${text(protokoll)}
</dict>
</plist>
`;
}

// Der App-Ordner der Dropbox ist der, in dem tankdaten.json liegt.
export function sucheOrdner(heim) {
  const gefunden = [], unter = (o, filter = () => true) => { try { return fs.readdirSync(o).filter(filter).map(n => path.join(o, n)); } catch { return []; } };
  const dropbox = [...unter(path.join(heim, 'Library/CloudStorage'), n => n.startsWith('Dropbox')), ...unter(heim, n => n.startsWith('Dropbox'))];
  for (const d of dropbox) for (const o of unter(path.join(d, 'Apps'))) if (fs.existsSync(path.join(o, 'tankdaten.json')) && !gefunden.some(g => fs.realpathSync(g) === fs.realpathSync(o))) gefunden.push(o);
  return gefunden.length === 1 ? gefunden[0] : null;
}

function main() {
  const hier = path.dirname(fileURLToPath(import.meta.url)), auftrag = path.join(os.homedir(), 'Library/LaunchAgents', NAME + '.plist'), protokoll = path.join(os.homedir(), 'Library/Logs/Tankbuch-Helfer.log');
  const einstellungen = path.join(ABLAGE, 'einstellungen.json'), bereich = `gui/${process.getuid()}`, arg = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] ?? null; };
  const launchctl = (...a) => { try { return execFileSync('/bin/launchctl', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch { return null; } };
  const lies = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const bisher = lies(einstellungen), abmelden = () => launchctl('bootout', `${bereich}/${NAME}`);

  if (process.argv.includes('--status')) {
    const zustand = launchctl('print', `${bereich}/${NAME}`), lauf = lies(path.join(ABLAGE, 'letzter-lauf.json'));
    console.log(zustand ? `Der Helfer ist eingerichtet (letzter Rückgabewert: ${/last exit code = (.+)/.exec(zustand)?.[1] ?? 'keiner'}).` : 'Der Helfer ist nicht eingerichtet.');
    if (bisher) console.log(`Ordner: ${bisher.ordner}\nAdresse der App: ${bisher.adresse}`);
    if (lauf) console.log(`Letzter Durchgang: ${new Date(lauf.zeit).toLocaleString('de-DE')}\n${lauf.protokoll.join('\n') || 'ohne Meldung'}`);
    return;
  }
  if (process.argv.includes('--entfernen')) {
    abmelden();
    fs.rmSync(auftrag, { force: true });
    if (bisher?.ordner) for (const n of ['schluessel.json', 'helfer.json']) fs.rmSync(path.join(bisher.ordner, 'Mitteilungen', n), { force: true });
    fs.rmSync(ABLAGE, { recursive: true, force: true });
    fs.rmSync(protokoll, { force: true });
    console.log('Der Tankbuch-Helfer ist entfernt, samt Schlüssel und Protokoll. Deine Tankdaten sind unverändert.');
    return;
  }
  const ordner = arg('--ordner') ?? bisher?.ordner ?? sucheOrdner(os.homedir()), adresse = arg('--adresse') ?? bisher?.adresse;
  if (!ordner || !fs.existsSync(ordner)) { console.error('Der App-Ordner der Dropbox wurde nicht gefunden. Bitte mit --ordner angeben.'); process.exit(1); }
  if (!/^https:\/\//.test(adresse ?? '')) { console.error('Die Adresse der App fehlt. Bitte mit --adresse https://… angeben.'); process.exit(1); }
  const node = ['/opt/homebrew/bin/node', '/usr/local/bin/node'].find(p => fs.existsSync(p)) ?? process.execPath;
  fs.mkdirSync(ABLAGE, { recursive: true, mode: 0o700 });
  fs.writeFileSync(einstellungen, JSON.stringify({ ordner, adresse, preisSchluessel: arg('--preis-schluessel') ?? bisher?.preisSchluessel }, null, 1) + '\n', { mode: 0o600 });
  fs.mkdirSync(path.dirname(auftrag), { recursive: true });
  fs.writeFileSync(auftrag, plist({ node, programm: path.join(hier, 'tankbuch-helfer.mjs'), protokoll }));
  abmelden();
  // Nach dem Abmelden braucht launchd einen Moment.
  let laeuft = null;
  for (let versuch = 0; laeuft === null && versuch < 5; versuch++) { if (versuch) execFileSync('/bin/sleep', ['1']); laeuft = launchctl('bootstrap', bereich, auftrag); }
  if (laeuft === null) { console.error('launchd hat den Helfer nicht angenommen.'); process.exit(1); }
  console.log(`Der Tankbuch-Helfer läuft jetzt alle ${ALLE / 60} Minuten.\nOrdner: ${ordner}\nAdresse der App: ${adresse}`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
