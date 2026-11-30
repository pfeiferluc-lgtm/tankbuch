// Mitteilung verschlüsseln und an den Zustelldienst des Geräts senden (RFC 8291, 8292, 8030), nur mit Node-Bordmitteln.
import crypto from 'node:crypto';

const ub64 = t => Buffer.from(t, 'base64url'), b64u = x => Buffer.from(x).toString('base64url');
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
const TAG = 86400, FRIST = 20000;

export const neuerSchluessel = () => crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
export const oeffentlich = jwk => b64u(Buffer.concat([Buffer.from([4]), ub64(jwk.x), ub64(jwk.y)]));

// salz und privat gibt nur der Test vor.
export function verschluessle({ keys }, text, { salz = crypto.randomBytes(16), privat = null } = {}) {
  const empfaenger = ub64(keys.p256dh), ecdh = crypto.createECDH('prime256v1');
  if (privat) ecdh.setPrivateKey(privat); else ecdh.generateKeys();
  const absender = ecdh.getPublicKey(), geheim = ecdh.computeSecret(empfaenger);
  const ikm = hmac(hmac(ub64(keys.auth), geheim), Buffer.concat([Buffer.from('WebPush: info\0'), empfaenger, absender, Buffer.from([1])]));
  const prk = hmac(salz, ikm), teil = (name, laenge) => hmac(prk, Buffer.from(`Content-Encoding: ${name}\0\x01`, 'latin1')).subarray(0, laenge);
  const c = crypto.createCipheriv('aes-128-gcm', teil('aes128gcm', 16), teil('nonce', 12));
  const inhalt = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const kopf = Buffer.alloc(21);
  salz.copy(kopf);
  kopf.writeUInt32BE(4096, 16);
  kopf[20] = absender.length;
  return Buffer.concat([kopf, absender, inhalt]);
}

export function vapidKopf(endpoint, { jwk, adresse }, jetzt = Date.now()) {
  const kopf = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), inhalt = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(jetzt / 1000) + TAG / 2, sub: adresse }));
  const unterschrift = crypto.sign('sha256', Buffer.from(`${kopf}.${inhalt}`), { key: crypto.createPrivateKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${kopf}.${inhalt}.${b64u(unterschrift)}, k=${oeffentlich(jwk)}`;
}

// Gibt den Antwortcode zurück. „Topic“: Was noch nicht zugestellt ist, wird durch die neue Mitteilung ersetzt.
export async function versende(abo, text, schluessel, hole = fetch) {
  if (new URL(abo.endpoint).protocol !== 'https:') throw new Error('Die Zustelladresse ist keine https-Adresse.');
  const r = await hole(abo.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(FRIST), body: verschluessle(abo, text),
    headers: { TTL: String(TAG), Urgency: 'normal', Topic: 'monatsstand', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapidKopf(abo.endpoint, schluessel) },
  });
  return r.status;
}
