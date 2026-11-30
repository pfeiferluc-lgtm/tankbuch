import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { neuerSchluessel, oeffentlich, vapidKopf, verschluessle, versende } from '../werkzeuge/helfer/push.mjs';

const ub64 = t => Buffer.from(t, 'base64url');

// Prüfbeispiel aus RFC 8291, Anhang A
const RFC = {
  text: 'When I grow up, I want to be a watermelon',
  privat: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salz: 'DGv6ra1nlYgDCS1FRnbzlw',
  abo: { endpoint: 'https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } },
  ergebnis: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};
test('Verschlüsselung: Prüfbeispiel aus RFC 8291 Anhang A', () => {
  assert.equal(verschluessle(RFC.abo, RFC.text, { salz: ub64(RFC.salz), privat: ub64(RFC.privat) }).toString('base64url'), RFC.ergebnis);
});
test('Verschlüsselung: ohne Vorgabe jedes Mal ein anderes Ergebnis', () => {
  assert.notEqual(verschluessle(RFC.abo, 'a').toString('base64url'), verschluessle(RFC.abo, 'a').toString('base64url'));
});
test('Absendernachweis: Unterschrift passt zum öffentlichen Schlüssel, höchstens einen Tag gültig, ohne E-Mail-Adresse', () => {
  const jwk = neuerSchluessel(), jetzt = Date.parse('2027-02-01T08:00:00Z');
  const kopf = vapidKopf('https://web.push.apple.com/Q1/abc?x=1', { jwk, adresse: 'https://beispiel.test/tankbuch/' }, jetzt);
  const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(kopf), [a, b, u] = t.split('.');
  assert.equal(k, oeffentlich(jwk));
  assert.equal(ub64(k).length, 65);
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: ub64(k).subarray(1, 33).toString('base64url'), y: ub64(k).subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${a}.${b}`), { key: pub, dsaEncoding: 'ieee-p1363' }, ub64(u)));
  assert.deepEqual(JSON.parse(ub64(a)), { typ: 'JWT', alg: 'ES256' });
  const j = JSON.parse(ub64(b));
  assert.equal(j.aud, 'https://web.push.apple.com');
  assert.equal(j.sub, 'https://beispiel.test/tankbuch/');
  assert.ok(j.exp > jetzt / 1000 && j.exp <= jetzt / 1000 + 86400);
});
test('Versand: eine neue Mitteilung ersetzt die noch nicht zugestellte alte, Antwortcode kommt zurück', async () => {
  const rufe = [], schluessel = { jwk: neuerSchluessel(), adresse: 'https://beispiel.test/tankbuch/' };
  assert.equal(await versende(RFC.abo, 'Hallo', schluessel, async (url, o) => { rufe.push([url, o]); return { status: 201 }; }), 201);
  const [url, o] = rufe[0];
  assert.equal(url, RFC.abo.endpoint);
  assert.equal(o.method, 'POST');
  assert.equal(o.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(o.headers.Topic, 'monatsstand');
  assert.ok(Number(o.headers.TTL) > 0);
  assert.match(o.headers.Authorization, /^vapid t=/);
  assert.ok(!o.body.toString('latin1').includes('Hallo'));
  assert.equal(o.redirect, 'error');
});
test('Versand: nur an https-Adressen', async () => {
  const schluessel = { jwk: neuerSchluessel(), adresse: 'https://beispiel.test/' };
  await assert.rejects(versende({ ...RFC.abo, endpoint: 'http://web.push.apple.com/x' }, 'a', schluessel, async () => assert.fail('nicht senden')), /https/);
});
