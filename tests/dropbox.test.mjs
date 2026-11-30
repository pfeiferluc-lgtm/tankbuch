import { test } from 'node:test';
import { strictEqual as eq, deepStrictEqual as deepEq, match, ok, rejects } from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DropboxFehler, KeinNetz, Konflikt, NeuVerbinden, erzeugeDropbox } from '../docs/js/dropbox.js';

const antwort = (status, inhalt, kopf = {}) => new Response(typeof inhalt === 'string' || inhalt instanceof Uint8Array ? inhalt : JSON.stringify(inhalt), { status, headers: kopf });
const TOKEN = () => antwort(200, { access_token: 'zugang', expires_in: 14400, refresh_token: 'dauer', scope: 'files.content.write files.content.read' });
const c409 = art => antwort(409, { error_summary: art + '/..' });

function aufbau(antworten, anfang = { 'tankbuch-dbx-refresh': 'dauer' }) {
  const lager = new Map(Object.entries(anfang)), anfragen = [], geschlafen = [];
  const dropbox = erzeugeDropbox({
    appKey: 'schluessel',
    merke: { hole: k => lager.get(k) ?? null, setze: (k, v) => (v === null ? lager.delete(k) : lager.set(k, v)) },
    schlaf: async ms => { geschlafen.push(ms); },
    fetch: async (url, o) => {
      if (url.endsWith('/oauth2/token') && !antworten.token) return TOKEN();
      anfragen.push({ url, ...o });
      const a = url.endsWith('/oauth2/token') ? antworten.token.shift() : antworten.shift();
      if (a === undefined) throw new Error('unerwartete Anfrage: ' + url);
      if (a instanceof Error) throw a;
      return a;
    },
  });
  return { dropbox, anfragen, geschlafen, lager };
}
const arg = a => JSON.parse(a.headers['Dropbox-API-Arg']);

test('Anmeldelink: PKCE mit S256, dauerhafter Zugang, keine Rechteliste; gleicher Link nach Neuladen', async () => {
  const { dropbox, lager } = aufbau([], {});
  eq(dropbox.verbunden(), false);
  const u = new URL(await dropbox.anmeldeLink()), p = Object.fromEntries(u.searchParams);
  eq(u.origin + u.pathname, 'https://www.dropbox.com/oauth2/authorize');
  const soll = createHash('sha256').update(lager.get('tankbuch-dbx-verifier')).digest('base64url');
  deepEq(p, { client_id: 'schluessel', response_type: 'code', code_challenge: soll, code_challenge_method: 'S256', token_access_type: 'offline' });
  ok(lager.get('tankbuch-dbx-verifier').length >= 43);
  eq(await dropbox.anmeldeLink(), u.href);
});

test('Code einlösen: verbunden, Prüfschlüssel weg', async () => {
  const { dropbox, anfragen, lager } = aufbau(Object.assign([], { token: [TOKEN()] }), { 'tankbuch-dbx-verifier': 'v' });
  await dropbox.einloesen('  abc \n');
  const f = Object.fromEntries(anfragen[0].body);
  deepEq(f, { client_id: 'schluessel', grant_type: 'authorization_code', code: 'abc', code_verifier: 'v' });
  eq(dropbox.verbunden(), true);
  eq(lager.has('tankbuch-dbx-verifier'), false);
});

test('falscher Code: verständliche Meldung, alte Verbindung bleibt, neuer Prüfschlüssel', async () => {
  const { dropbox, lager } = aufbau(Object.assign([], { token: [antwort(400, { error: 'invalid_grant' })] }), { 'tankbuch-dbx-refresh': 'alt', 'tankbuch-dbx-verifier': 'v' });
  await rejects(dropbox.einloesen('abc'), e => e instanceof DropboxFehler && /ungültig oder abgelaufen/.test(e.message));
  eq(dropbox.verbunden(), true);
  eq(lager.get('tankbuch-dbx-refresh'), 'alt');
  eq(lager.has('tankbuch-dbx-verifier'), false);
});

test('laden: Inhalt und rev, fehlende Datei ergibt null', async () => {
  const { dropbox, anfragen } = aufbau([antwort(200, new Uint8Array([1, 2]), { 'Dropbox-API-Result': '{"rev":"abc"}' }), c409('path/not_found')]);
  deepEq(await dropbox.lade('/tankdaten.json'), { bytes: new Uint8Array([1, 2]), rev: 'abc' });
  eq(anfragen[0].url, 'https://content.dropboxapi.com/2/files/download');
  eq(anfragen[0].headers.Authorization, 'Bearer zugang');
  eq(anfragen[0].cache, 'no-store');
  deepEq(arg(anfragen[0]), { path: '/tankdaten.json' });
  eq(await dropbox.lade('/x'), null);
});

test('schreiben: mit rev „update“, ohne „add“, nie überschreiben; Konflikt wird erkannt', async () => {
  const { dropbox, anfragen } = aufbau([antwort(200, { rev: 'neu' }), antwort(200, { rev: 'neu2' }), c409('path/conflict/file'), c409('path/insufficient_space')]);
  deepEq(await dropbox.schreibe('/a.json', new Uint8Array([7]), 'alt'), { rev: 'neu' });
  deepEq(arg(anfragen[0]), { path: '/a.json', mode: { '.tag': 'update', update: 'alt' }, autorename: false, mute: true });
  deepEq([...anfragen[0].body], [7]);
  await dropbox.schreibe('/a.json', new Uint8Array([7]), null);
  deepEq(arg(anfragen[1]).mode, 'add');
  await rejects(dropbox.schreibe('/a.json', new Uint8Array([7]), 'alt'), Konflikt);
  await rejects(dropbox.schreibe('/a.json', new Uint8Array([7]), 'alt'), e => e instanceof DropboxFehler && /Speicherplatz/.test(e.message));
});

test('liste: alle Seiten, nur Dateien, fehlender Ordner ist leer', async () => {
  const datei = n => ({ '.tag': 'file', name: n, path_display: '/Mitteilungen/' + n, rev: 'r' + n });
  const { dropbox, anfragen } = aufbau([antwort(200, { entries: [datei('a'), { '.tag': 'folder', name: 'o' }], has_more: true, cursor: 'c' }),
    antwort(200, { entries: [datei('b')], has_more: false }), c409('path/not_found')]);
  deepEq(await dropbox.liste('/Mitteilungen'), [{ name: 'a', pfad: '/Mitteilungen/a', rev: 'ra' }, { name: 'b', pfad: '/Mitteilungen/b', rev: 'rb' }]);
  deepEq(anfragen.map(a => a.url.split('/files/')[1]), ['list_folder', 'list_folder/continue']);
  deepEq(await dropbox.liste('/gibtsnicht'), []);
});

test('löschen: fehlende Datei ist kein Fehler', async () => {
  const { dropbox } = aufbau([c409('path_lookup/not_found'), antwort(200, {}), antwort(500, '')]);
  await dropbox.loesche('/a');
  await dropbox.loesche('/a');
  await rejects(dropbox.loesche('/a'), KeinNetz);
});

test('invalid_grant: neu verbinden, nicht mehr verbunden', async () => {
  const { dropbox, lager } = aufbau(Object.assign([], { token: [antwort(400, { error: 'invalid_grant' })] }));
  await rejects(dropbox.lade('/a'), NeuVerbinden);
  eq(dropbox.verbunden(), false);
  eq(lager.has('tankbuch-dbx-refresh'), false);
  await rejects(dropbox.lade('/a'), NeuVerbinden);
});

test('Token-Server nicht erreichbar oder gestört: kein Netz, Verbindung bleibt', async () => {
  for (const a of [new TypeError('Load failed'), antwort(503, 'gestört')]) {
    const { dropbox } = aufbau(Object.assign([], { token: [a] }));
    await rejects(dropbox.lade('/a'), KeinNetz);
    eq(dropbox.verbunden(), true);
  }
});

test('401 einmal: Zugang erneuern und wiederholen, danach neu verbinden', async () => {
  const abgelaufen = () => antwort(401, { error_summary: 'expired_access_token/' });
  const a = aufbau([abgelaufen(), antwort(200, 'x', { 'Dropbox-API-Result': '{"rev":"1"}' })]);
  eq((await a.dropbox.lade('/a')).rev, '1');
  const zugang = n => antwort(200, { access_token: n, expires_in: 14400 });
  const c = aufbau(Object.assign([abgelaufen(), c409('path/not_found')], { token: [zugang('z1'), zugang('z2')] }));
  eq(await c.dropbox.lade('/a'), null);
  deepEq(c.anfragen.filter(a => a.headers).map(a => a.headers.Authorization), ['Bearer z1', 'Bearer z2']);
  const b = aufbau([abgelaufen(), abgelaufen()]);
  await rejects(b.dropbox.lade('/a'), NeuVerbinden);
});

test('fehlendes Recht: Meldung nennt das Recht, Verbindung bleibt', async () => {
  const { dropbox } = aufbau([antwort(401, { error_summary: 'missing_scope/', error: { '.tag': 'missing_scope', required_scope: 'files.content.write' } })]);
  await rejects(dropbox.schreibe('/a', new Uint8Array(1), null), e => e instanceof DropboxFehler && /files\.content\.write/.test(e.message));
  eq(dropbox.verbunden(), true);
});

test('429: warten laut Retry-After, dann wiederholen; nicht endlos', async () => {
  const zuviel = s => antwort(429, '', s ? { 'Retry-After': String(s) } : {});
  const a = aufbau([zuviel(3), antwort(200, 'x', { 'Dropbox-API-Result': '{"rev":"1"}' })]);
  await a.dropbox.lade('/a');
  deepEq(a.geschlafen, [3000]);
  const b = aufbau([zuviel(), zuviel(), zuviel(), zuviel(), zuviel()]);
  await rejects(b.dropbox.lade('/a'), KeinNetz);
  ok(b.anfragen.length <= 4);
  const c = aufbau([zuviel(600)]);
  await rejects(c.dropbox.lade('/a'), KeinNetz);
  deepEq(c.geschlafen, []);
});

test('keine Verbindung und Serverfehler gelten als kein Netz', async () => {
  for (const a of [new TypeError('Load failed'), antwort(503, ''), new DOMException('zu lang', 'TimeoutError')]) {
    const { dropbox } = aufbau([a]);
    await rejects(dropbox.lade('/a'), KeinNetz);
  }
});

test('Antwort ohne rev oder kein JSON vom Server ist ein Fehler, kein Absturz', async () => {
  const { dropbox } = aufbau([antwort(200, 'x'), antwort(400, 'Anmeldeseite des WLAN')]);
  await rejects(dropbox.lade('/a'), DropboxFehler);
  await rejects(dropbox.lade('/a'), DropboxFehler);
});

test('Dropbox-API-Arg enthält nur ASCII', async () => {
  const { dropbox, anfragen } = aufbau([c409('path/not_found')]);
  await dropbox.lade('/Tänkbuch „neu“ 🚗.xlsx');
  match(anfragen[0].headers['Dropbox-API-Arg'], /^[\x20-\x7e]+$/);
  eq(arg(anfragen[0]).path, '/Tänkbuch „neu“ 🚗.xlsx');
});

test('trennen vergisst die Anmeldung, auch ohne Netz', async () => {
  const { dropbox, lager } = aufbau([new TypeError('Load failed')]);
  await dropbox.trennen();
  eq(dropbox.verbunden(), false);
  deepEq([...lager.keys()], []);
});

test('geheime Werte landen nie in einer Adresse', async () => {
  const { dropbox, anfragen } = aufbau(Object.assign([c409('path/not_found')], { token: [TOKEN()] }));
  await dropbox.lade('/a');
  for (const a of anfragen) ok(!/dauer|zugang/.test(a.url), a.url);
});
