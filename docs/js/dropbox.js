// Dropbox-Schnittstelle: Anmeldung mit PKCE und Code zum Einfügen, Zugriff nur auf den eigenen App-Ordner.
export class DropboxFehler extends Error {}
export class KeinNetz extends DropboxFehler {}
export class Konflikt extends DropboxFehler {}
export class NeuVerbinden extends DropboxFehler {}

const API = 'https://api.dropboxapi.com/', INHALT = 'https://content.dropboxapi.com/2/files/';
const REFRESH = 'tankbuch-dbx-refresh', VERIFIER = 'tankbuch-dbx-verifier';
const FRIST = 60000, VERSUCHE = 4, LAENGSTENS = 30;
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const kopfJson = o => JSON.stringify(o).replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

export function erzeugeDropbox({ appKey, merke, fetch, schlaf = ms => new Promise(r => setTimeout(r, ms)), jetzt = Date.now }) {
  let zugang = null, zugangBis = 0;

  async function hole(url, optionen) {
    let r;
    try { r = await fetch(url, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(FRIST), ...optionen }); }
    catch { throw new KeinNetz('Keine Verbindung zu Dropbox.'); }
    if (r.status >= 500) throw new KeinNetz('Dropbox ist gerade nicht erreichbar.');
    return r;
  }
  async function token(felder) {
    const r = await hole(API + 'oauth2/token', { body: new URLSearchParams({ client_id: appKey, ...felder }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) throw new KeinNetz('Dropbox bittet um Geduld.');
    if (!r.ok || !j.access_token) throw Object.assign(new DropboxFehler(`Die Anmeldung bei Dropbox ist fehlgeschlagen (${r.status}).`), { grund: j.error });
    zugang = j.access_token;
    zugangBis = jetzt() + (j.expires_in - 120) * 1000;
    return j;
  }
  async function zugriff() {
    if (zugang && jetzt() < zugangBis) return zugang;
    const refresh = merke.hole(REFRESH);
    if (!refresh) throw new NeuVerbinden('Nicht mit Dropbox verbunden.');
    try { await token({ grant_type: 'refresh_token', refresh_token: refresh }); }
    catch (e) {
      if (e.grund !== 'invalid_grant') throw e;
      if (merke.hole(REFRESH) === refresh) merke.setze(REFRESH, null);
      throw new NeuVerbinden('Die Anmeldung bei Dropbox ist abgelaufen.');
    }
    return zugang;
  }
  // Gibt bei Erfolg die Antwort zurück, bei 409 den Grund von Dropbox als { grund }.
  async function anfrage(url, optionen) {
    let erneuert = false;
    for (let versuch = 1; ; versuch++) {
      const r = await hole(url, { ...optionen, headers: { ...optionen.headers, Authorization: 'Bearer ' + await zugriff() } });
      if (r.ok) return { r };
      const text = await r.text().catch(() => '');
      if (r.status === 409) return { grund: text };
      if (r.status === 401 && /missing_scope/.test(text)) {
        const recht = /required_scope"\s*:\s*"([\w.]+)/.exec(text)?.[1] ?? 'files.content.write';
        throw new DropboxFehler(`Der Dropbox-App fehlt das Recht „${recht}“. Unter dropbox.com/developers bei „Permissions“ anhaken und neu verbinden.`);
      }
      if (r.status === 401) {
        if (erneuert) throw new NeuVerbinden('Die Anmeldung bei Dropbox ist abgelaufen.');
        erneuert = true; zugang = null;
        continue;
      }
      if (r.status === 429) {
        const warte = Number(r.headers.get('Retry-After')) || 2;
        if (versuch >= VERSUCHE || warte > LAENGSTENS) throw new KeinNetz('Dropbox bittet um Geduld.');
        await schlaf(warte * 1000);
        continue;
      }
      throw new DropboxFehler(`Dropbox antwortet mit ${r.status}.`);
    }
  }
  const ruf = (weg, o) => anfrage(API + '2/' + weg, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
  const fehlt = grund => grund !== undefined && /not_found/.test(grund);
  const fehler = grund => new DropboxFehler(/insufficient_space/.test(grund) ? 'In der Dropbox ist kein Speicherplatz mehr frei.' : 'Dropbox hat die Anfrage abgelehnt.');
  function mitRev(j) {
    if (typeof j?.rev !== 'string') throw new DropboxFehler('Unerwartete Antwort von Dropbox.');
    return j.rev;
  }
  const vergiss = () => { zugang = null; merke.setze(REFRESH, null); merke.setze(VERIFIER, null); };

  return {
    verbunden: () => merke.hole(REFRESH) !== null,
    // Der Prüfschlüssel bleibt gespeichert, bis der Code eingelöst ist: So passt er auch, wenn die App zwischendurch neu lädt.
    async anmeldeLink() {
      if (!merke.hole(VERIFIER)) merke.setze(VERIFIER, b64url(crypto.getRandomValues(new Uint8Array(48))));
      const pruef = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(merke.hole(VERIFIER)))));
      return 'https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({ client_id: appKey, response_type: 'code', code_challenge: pruef, code_challenge_method: 'S256', token_access_type: 'offline' });
    },
    async einloesen(code) {
      let j;
      try { j = await token({ grant_type: 'authorization_code', code: code.trim(), code_verifier: merke.hole(VERIFIER) ?? '' }); }
      catch (e) {
        if (e.grund !== 'invalid_grant') throw e;
        merke.setze(VERIFIER, null);
        throw new DropboxFehler('Der Code ist ungültig oder abgelaufen. Bitte noch einmal anmelden und den neuen Code einfügen.');
      }
      if (!j.refresh_token) throw new DropboxFehler('Unerwartete Antwort von Dropbox.');
      merke.setze(REFRESH, j.refresh_token);
      merke.setze(VERIFIER, null);
    },
    async trennen() {
      try { await ruf('auth/token/revoke', null); } catch { /* ohne Netz genügt das Vergessen auf dem Gerät */ }
      vergiss();
    },
    async lade(pfad) {
      const { r, grund } = await anfrage(INHALT + 'download', { headers: { 'Dropbox-API-Arg': kopfJson({ path: pfad }) } });
      if (fehlt(grund)) return null;
      if (!r) throw fehler(grund);
      let kopf = null;
      try { kopf = JSON.parse(r.headers.get('Dropbox-API-Result')); } catch { /* unten gemeldet */ }
      const rev = mitRev(kopf);
      try { return { bytes: new Uint8Array(await r.arrayBuffer()), rev }; } catch { throw new KeinNetz('Die Verbindung zu Dropbox ist abgebrochen.'); }
    },
    async schreibe(pfad, bytes, rev) {
      const arg = { path: pfad, mode: rev === null ? 'add' : { '.tag': 'update', update: rev }, autorename: false, mute: true };
      const { r, grund } = await anfrage(INHALT + 'upload', { headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': kopfJson(arg) }, body: bytes });
      if (grund !== undefined && /conflict/.test(grund)) throw new Konflikt('Die Datei wurde inzwischen geändert.');
      if (!r) throw fehler(grund);
      return { rev: mitRev(await r.json().catch(() => null)) };
    },
    async liste(pfad) {
      const dateien = [];
      let { r, grund } = await ruf('files/list_folder', { path: pfad, limit: 2000 });
      for (;;) {
        if (fehlt(grund)) return [];
        if (!r) throw fehler(grund);
        const j = await r.json().catch(() => null);
        if (!Array.isArray(j?.entries)) throw new DropboxFehler('Unerwartete Antwort von Dropbox.');
        for (const e of j.entries) if (e['.tag'] === 'file') dateien.push({ name: e.name, pfad: e.path_display, rev: e.rev });
        if (!j.has_more) return dateien;
        ({ r, grund } = await ruf('files/list_folder/continue', { cursor: j.cursor }));
      }
    },
    async loesche(pfad) {
      const { r, grund } = await ruf('files/delete_v2', { path: pfad });
      if (!r && !fehlt(grund)) throw fehler(grund);
    },
  };
}
