// Start der App: verbindet Speicher, Dropbox, Abgleich und Ansichten.
import { APP_KEY, STICHTAG } from '../konfig.js';
import { abgleichen } from './abgleich.js';
import { ansichtPreise } from './ansicht/preise.js';
import { ansichtStatistik } from './ansicht/statistik.js';
import { ansichtTanken } from './ansicht/tanken.js';
import { ansichtVerlauf } from './ansicht/verlauf.js';
import { h, melde } from './ansicht/dom.js';
import { oeffneEinstellungen } from './ansicht/einstellungen.js';
import { erzeugeDropbox } from './dropbox.js';
import { befuelle } from './excel/befuellen.js';
import { FORMAT_FAHRDATEN } from './kern/modell.js';
import { erzeugeMitteilungen } from './mitteilungen.js';
import { erzeugePreise } from './preise.js';
import { entpacke } from './tankstellen.js';
import { dauerhaft, erzeugeSpeicher, idbAblage } from './speicher.js';

const merke = {
  hole: k => { try { return localStorage.getItem(k); } catch { return null; } },
  setze: (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* ohne localStorage: nur für diese Sitzung */ } },
};
const speicher = erzeugeSpeicher(idbAblage());
const dropbox = erzeugeDropbox({ appKey: APP_KEY, merke, fetch: (...a) => fetch(...a) });
const mitteilungen = erzeugeMitteilungen({ dropbox, merke });
const preise = erzeugePreise({ merke, fetch: (...a) => fetch(...a) });
const ladeVorlage = async () => {
  const r = await fetch('vorlage/Tankbuch.xlsx');
  if (!r.ok) throw new Error('Die Excel-Vorlage ist nicht erreichbar.');
  return new Uint8Array(await r.arrayBuffer());
};
const $ = id => document.getElementById(id);

const app = {
  merke, dropbox, speicher, offen: new Set(), status: null, beschaeftigt: 0, ansichten: {}, mitteilungen, preise,
  zustand: { eintraege: [], fahrdaten: { format: FORMAT_FAHRDATEN, staende: [], zeitraeume: [] }, stichtag: STICHTAG },
  eingerichtet: () => Boolean(APP_KEY),
  einstellungen: () => oeffneEinstellungen(app),
  tankstellenListe: null,
  async tankstellen() {
    try { app.tankstellenListe ??= entpacke(await (await fetch('daten/tankstellen.json')).json()); } catch { /* dann von Hand */ }
    return app.tankstellenListe ?? [];
  },
  statusText() {
    const offen = app.offen.size ? ` (${app.offen.size} offen)` : '';
    if (!app.eingerichtet()) return 'nur auf diesem Gerät' + offen;
    return (app.status?.text ?? 'wird abgeglichen') + (app.status?.daten === 'gesichert' ? '' : offen);
  },
  async laden() {
    app.zustand = { ...app.zustand, eintraege: await speicher.alleEintraege(), fahrdaten: await speicher.hole('fahrdaten') ?? app.zustand.fahrdaten };
    app.offen = new Set((await speicher.offene()).map(e => e.id));
  },
  zeichne() {
    for (const a of Object.values(app.ansichten)) a.aktualisiere();
    const s = $('status'), art = !app.status ? 'arbeitet' : app.status.daten === 'gesichert' ? (app.status.excel === 'aktuell' ? 'gut' : 'achtung') : app.status.daten === 'fehler' ? 'schlecht' : 'achtung';
    s.className = art;
    s.replaceChildren(h('span', {}, app.statusText().split('. ')[0]));
  },
  async sichere(eintrag) {
    await speicher.sichere(eintrag);
    await app.laden();
    app.zeichne();
    app.gleicheAb();
  },
  async gleicheAb() {
    if (!app.eingerichtet()) { app.status = { daten: 'neu-verbinden', excel: 'ausstehend', text: '' }; app.zeichne(); return; }
    app.beschaeftigt++;
    try { app.status = await abgleichen({ speicher, dropbox, befuelle, ladeVorlage }); }
    catch (e) { app.status = { daten: 'fehler', excel: 'ausstehend', text: e.message }; }
    finally { app.beschaeftigt--; }
    await app.laden();
    app.zeichne();
  },
};

function waehle(name) {
  for (const [k, a] of Object.entries(app.ansichten)) { a.el.hidden = k !== name; if (a.el.hidden) a.verlassen?.(); }
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-current', b.dataset.ansicht === name ? 'page' : 'false');
  app.ansichten[name].aktualisiere();
  window.scrollTo({ top: 0 });
}
function folgeAdresse() {
  if (!['#monatsstand', '#preise'].includes(location.hash)) return;
  const ziel = location.hash;
  history.replaceState(null, '', location.pathname + location.search);
  if (ziel === '#preise') oeffnePreise(); else oeffneMonatsstand();
}
function oeffnePreise() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  waehle('preise');
}
function oeffneMonatsstand() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  waehle('tanken');
  app.ansichten.tanken.oeffneMonatsfrage();
}

// Eine neue Fassung wird übernommen, wenn die App in den Hintergrund geht und nichts halb Ausgefülltes verloren ginge.
// Das Tankformular zählt nicht dazu, es ist als Entwurf gesichert.
function dienst() {
  if (!('serviceWorker' in navigator)) return;
  const hatteSchon = Boolean(navigator.serviceWorker.controller);
  const ruhig = () => document.visibilityState === 'hidden' && !app.beschaeftigt && !document.querySelector('dialog') && ![...document.querySelectorAll('.monatsfrage input[name=km]')].some(e => e.value);
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'monatsstand') oeffneMonatsstand(); if (e.data === 'preise') oeffnePreise(); });
  const registrierung = () => navigator.serviceWorker.getRegistration().catch(() => null);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hatteSchon && ruhig()) location.reload(); });
  document.addEventListener('visibilitychange', async () => {
    const r = await registrierung();
    if (document.visibilityState === 'visible') r?.update().catch(() => {});
    else if (r?.waiting && ruhig()) r.waiting.postMessage('uebernehmen');
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

async function start() {
  try { await app.laden(); }
  catch {
    $('inhalt').replaceChildren(h('p', { class: 'achtung' }, 'Der Gerätespeicher ist nicht verfügbar. Die App bitte außerhalb des privaten Modus öffnen und neu laden.'));
    return;
  }
  app.ansichten = { tanken: ansichtTanken(app), preise: ansichtPreise(app), verlauf: ansichtVerlauf(app), statistik: ansichtStatistik(app) };
  $('inhalt').replaceChildren(...Object.values(app.ansichten).map(a => a.el));
  for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => waehle(b.dataset.ansicht));
  $('zahnrad').addEventListener('click', app.einstellungen);
  $('status').addEventListener('click', app.einstellungen);
  app.zeichne();
  addEventListener('hashchange', folgeAdresse);
  addEventListener('online', () => app.gleicheAb());
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    await app.laden();
    app.zeichne();
    app.ansichten.tanken.geoeffnet();
    app.gleicheAb();
  });
  folgeAdresse();
  app.ansichten.tanken.geoeffnet();
  dauerhaft();
  dienst();
  app.gleicheAb();
}
start().catch(e => melde(`Die App konnte nicht starten: ${e.message}`));
