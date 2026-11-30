// Mitteilungen des Mac-Helfers: Dieses Gerät legt seine Zustelladresse in den Ordner Mitteilungen/ der eigenen Dropbox.
import { KeinNetz, Konflikt, NeuVerbinden } from './dropbox.js';

const ORDNER = '/Mitteilungen/', ID = 'tankbuch-mitteilung-id', FORMAT = 'tankbuch-push-1', FRIST = 8000;
const zuBytes = t => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const geraeteName = agent => /iPhone|iPad|Android/.exec(agent)?.[0] ?? 'Browser';
const neueId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(36).padStart(2, '0')).join('');
const gleicheBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export function erzeugeMitteilungen({ dropbox, merke, umgebung = globalThis, jetzt = () => new Date() }) {
  const pfad = (art, id) => `${ORDNER}${art}-${id}.json`, text = new TextEncoder();

  async function holeJson(p) {
    const d = await dropbox.lade(p);
    try { return d && JSON.parse(new TextDecoder().decode(d.bytes)); } catch { return null; }
  }
  async function holeSchluessel() {
    const j = await holeJson(ORDNER + 'schluessel.json');
    try { return j?.format === FORMAT ? zuBytes(j.publicKey) : null; } catch { return null; }
  }
  async function lege(p, inhalt) {
    const alt = await dropbox.lade(p);
    await dropbox.schreibe(p, text.encode(JSON.stringify(inhalt)), alt?.rev ?? null);
  }
  // Meldet sich der Offline-Dienst nicht, gibt es keine Mitteilungen.
  async function pushDienst() {
    let uhr;
    const dienst = await Promise.race([umgebung.navigator.serviceWorker.ready, new Promise(f => { uhr = setTimeout(() => f(null), FRIST); })]);
    clearTimeout(uhr);
    return dienst?.pushManager ?? null;
  }
  const moeglich = () => Boolean(umgebung.navigator?.serviceWorker && umgebung.PushManager && umgebung.Notification);

  async function pruefe() {
    if (!moeglich()) return { art: 'nicht-moeglich' };
    if (!dropbox.verbunden()) return { art: 'nicht-verbunden' };
    const schluessel = await holeSchluessel();
    if (!schluessel) return { art: 'kein-helfer' };
    const gesehen = new Date((await holeJson(ORDNER + 'helfer.json'))?.gesehen ?? NaN), mit = art => ({ art, gesehen: Number.isNaN(gesehen.getTime()) ? null : gesehen });
    if (umgebung.Notification.permission === 'denied') return mit('gesperrt');
    const push = await pushDienst();
    if (!push) return { art: 'nicht-moeglich' };
    const id = merke.hole(ID), abo = await push.getSubscription();
    const passt = id && abo?.options?.applicationServerKey && gleicheBytes(new Uint8Array(abo.options.applicationServerKey), schluessel);
    return mit(passt && await dropbox.lade(pfad('geraet', id)) ? 'an' : 'aus');
  }
  async function zustand() {
    try { return await pruefe(); }
    catch (e) {
      if (e instanceof KeinNetz) return { art: 'kein-netz' };
      if (e instanceof NeuVerbinden) return { art: 'nicht-verbunden' };
      throw e;
    }
  }

  return {
    zustand,
    eingeschaltet: () => merke.hole(ID) !== null,
    // Die Erlaubnis kommt zuerst: Das iPhone fragt nur unmittelbar nach dem Antippen.
    async einschalten() {
      if (!moeglich()) return { art: 'nicht-moeglich' };
      if (await umgebung.Notification.requestPermission() !== 'granted') return zustand();
      const schluessel = await holeSchluessel(), push = await pushDienst();
      if (!schluessel || !push) return zustand();
      await (await push.getSubscription())?.unsubscribe();
      const abo = await push.subscribe({ userVisibleOnly: true, applicationServerKey: schluessel });
      if (!merke.hole(ID)) merke.setze(ID, neueId());
      try {
        const { endpoint, keys } = abo.toJSON();
        await lege(pfad('geraet', merke.hole(ID)), { endpoint, keys, geraet: geraeteName(umgebung.navigator.userAgent), erstellt: jetzt().toISOString() });
      } catch (e) {
        await abo.unsubscribe().catch(() => {});
        throw e;
      }
      return zustand();
    },
    // Zuerst die Zustelladresse entfernen: Scheitert das ohne Netz, bleibt alles eingeschaltet.
    async ausschalten() {
      const id = merke.hole(ID);
      if (id) for (const art of ['geraet', 'test']) await dropbox.loesche(pfad(art, id));
      await (await (await pushDienst())?.getSubscription())?.unsubscribe();
      merke.setze(ID, null);
      return zustand();
    },
    // Vor dem Trennen der Dropbox. Ohne Netz genügt das Abmelden: Der Helfer entfernt die abgelaufene Adresse selbst.
    async vergiss() {
      if (!merke.hole(ID)) return;
      for (const art of ['geraet', 'test']) await dropbox.loesche(pfad(art, merke.hole(ID))).catch(() => {});
      try { await (await (await pushDienst())?.getSubscription())?.unsubscribe(); } catch { /* dann läuft die Adresse ab */ }
      merke.setze(ID, null);
    },
    async teste() {
      try { await lege(pfad('test', merke.hole(ID)), { gewuenscht: jetzt().toISOString() }); }
      catch (e) { if (!(e instanceof Konflikt)) throw e; }
    },
  };
}
