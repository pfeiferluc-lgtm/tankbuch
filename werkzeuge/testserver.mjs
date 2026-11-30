// Kleiner Server zum Ausprobieren der App am Mac: node werkzeuge/testserver.mjs [Port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ordner = fileURLToPath(new URL('../docs', import.meta.url)), port = Number(process.argv[2] ?? 8765);
const ART = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
createServer(async (anfrage, antwort) => {
  const weg = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
  if (!weg.startsWith('/tankbuch/')) { antwort.writeHead(404).end(); return; }
  const rest = normalize(weg.slice('/tankbuch'.length)), datei = join(ordner, rest.endsWith('/') ? rest + 'index.html' : rest);
  try { const inhalt = await readFile(datei); antwort.writeHead(200, { 'Content-Type': ART[extname(datei)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(inhalt); }
  catch { antwort.writeHead(404).end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/tankbuch/`));
