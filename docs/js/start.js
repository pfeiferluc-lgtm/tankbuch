// Start der App: verbindet Speicher, Dropbox, Abgleich und Ansichten.
import { APP_KEY, STICHTAG } from '../konfig.js';
import { abgleichen } from './abgleich.js';
import { erzeugeAngaben } from './angaben.js';
import { ansichtPreise } from './ansicht/preise.js';
import { oeffneStation } from './ansicht/station.js';
import { ansichtStatistik } from './ansicht/statistik.js';
import { ansichtTanken } from './ansicht/tanken.js';
import { ansichtStart } from './ansicht/uebersicht.js';
import { ansichtVerlauf } from './ansicht/verlauf.js';
import { h, melde } from './ansicht/dom.js';
import { oeffneEinstellungen } from './ansicht/einstellungen.js';
import { trageStandEin } from './ansicht/monatsfrage.js';
import { erzeugeDropbox } from './dropbox.js';
import { befuelle } from './excel/befuellen.js';
import { FORMAT_FAHRDATEN } from './kern/modell.js';
import { lageWort } from './kern/lage.js';
import { SORTEN } from './kern/preise.js';
import { statusKopf } from './kopf.js';
import { erzeugeMitteilungen } from './mitteilungen.js';
import { erzeugePreise } from './preise.js';
import { erzeugePreislauf } from './preislauf.js';
import { erzeugeStreckendienst } from './strecke.js';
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
// Was sich nicht zeichnen lässt, hält weder die anderen Ansichten noch das Sichern und Abgleichen auf.
const sicher = f => { try { f(); } catch (e) { console.error(e); melde('Ein Teil der Anzeige ließ sich nicht aufbauen.'); } };

const app = {
  merke, dropbox, speicher, offen: new Set(), status: null, beschaeftigt: 0, ansichten: {}, mitteilungen, preise,
  zustand: { eintraege: [], fahrdaten: { format: FORMAT_FAHRDATEN, staende: [], zeitraeume: [] }, stichtag: STICHTAG },
  eingerichtet: () => Boolean(APP_KEY),
  strecken: erzeugeStreckendienst({ fetch: (...a) => fetch(...a) }),
  einstellungen: () => oeffneEinstellungen(app),
  preislauf: erzeugePreislauf({ preise, dropbox, speicher, eingerichtet: () => Boolean(APP_KEY) }),
  zeigeStand: () => trageStandEin(app),
  oeffneStation: (s, umfeld) => oeffneStation(app, s, umfeld),
  oeffneStatistik(wahl) { app.waehle('statistik'); app.ansichten.statistik.zeige(wahl); },
  angaben: erzeugeAngaben({ speicher, dropbox, tankstellen: () => app.tankstellen(), async hole() {
    const r = await fetch('daten/angaben.json');
    if (!r.ok) throw new Error('Die Angaben aus OpenStreetMap fehlen.');
    return r.json();
  } }),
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
    for (const a of Object.values(app.ansichten)) sicher(() => a.aktualisiere());
    app.stimmung();
    const { art, kurz } = statusKopf(app.status, app.offen.size), text = app.statusText();
    $('status').hidden = !kurz;
    $('status').textContent = kurz;
    $('status').setAttribute('aria-label', `Abgleich: ${text}`);
    $('zahnrad').querySelector('.punkt').className = `punkt ${art}`;
    $('zahnrad').setAttribute('aria-label', `Einstellungen, Abgleich: ${text}`);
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
    app.angaben.gleicheAb().catch(() => { /* kommt beim nächsten Abgleich nach */ });
    await app.laden();
    app.zeichne();
  },
};

const TITEL = { start: 'Tankbuch', preise: 'Preise', tanken: 'Tanken', verlauf: 'Verlauf', statistik: 'Statistik' };
// Die Stimmung des Grundes. Auf Start und Preise steht das Wort dazu in der Ansicht, sonst im Kopf.
app.zeigeLage = (lage, sorte) => {
  if (document.documentElement.dataset.lage !== lage.stimmung) {
    document.documentElement.dataset.lage = lage.stimmung;
    faerbeRand();
  }
  $('lage').textContent = ['start', 'preise'].includes(document.body.dataset.ansicht) ? '' : lageWort(lage, SORTEN[sorte]);
};
app.stimmung = () => sicher(() => {
  const a = app.ansichten[document.body.dataset.ansicht], sorte = a?.sorte?.() ?? preise.einstellungen().sorte;
  app.zeigeLage(app.preislauf.lage(sorte), sorte);
});
app.titel = text => { $('titel').textContent = text; };
function faerbeRand() {
  const farbe = getComputedStyle(document.documentElement).getPropertyValue('--oben').trim();
  for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = farbe;
}
// Wo Preise stehen, kommt zuerst die Umgebung. Dafür fragt iOS nach dem Standort.
const sucheUmgebung = () => { if (['start', 'preise'].includes(document.body.dataset.ansicht)) app.ansichten.preise.vonSelbst(); };
let davor = 'start';
function waehle(name) {
  const jetzt = document.body.dataset.ansicht;
  if (name !== jetzt && jetzt !== 'tanken') davor = jetzt;
  document.body.dataset.ansicht = name;
  for (const [k, a] of Object.entries(app.ansichten)) { a.el.hidden = k !== name; if (a.el.hidden) a.verlassen?.(name); }
  sucheUmgebung();
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-current', b.dataset.ansicht === name ? 'page' : 'false');
  app.titel(TITEL[name]);
  $('zurueck').hidden = name !== 'tanken';
  $('kopfteil').replaceChildren(...[app.ansichten[name].kopf ?? []].flat());
  sicher(() => app.ansichten[name].aktualisiere());
  app.ansichten[name].geoeffnet?.();
  app.stimmung();
  window.scrollTo({ top: 0 });
}
app.waehle = waehle;
function folgeAdresse() {
  if (!['#monatsstand', '#preise'].includes(location.hash)) return;
  const ziel = location.hash;
  history.replaceState(null, '', location.pathname + location.search);
  if (ziel === '#preise') oeffnePreise(); else oeffneMonatsstand();
}
function oeffnePreise() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  app.ansichten.preise.zeigeFavoriten();
  waehle('preise');
}
app.oeffnePreise = oeffnePreise;
function oeffneMonatsstand() {
  document.querySelectorAll('dialog').forEach(d => d.close());
  waehle('start');
  app.ansichten.start.oeffneMonatsfrage();
}

// Eine neue Fassung wird übernommen, wenn die App in den Hintergrund geht und nichts halb Ausgefülltes verloren ginge.
// Das Tankformular zählt nicht dazu, es ist als Entwurf gesichert.
function dienst() {
  if (!('serviceWorker' in navigator)) return;
  const hatteSchon = Boolean(navigator.serviceWorker.controller);
  const ruhig = () => document.visibilityState === 'hidden' && !app.beschaeftigt && !document.querySelector('dialog') && !app.ansichten.preise.belegt() && ![...document.querySelectorAll('.monatsfrage input[name=km]')].some(e => e.value);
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
  app.ansichten = { start: ansichtStart(app), preise: ansichtPreise(app), tanken: ansichtTanken(app), verlauf: ansichtVerlauf(app), statistik: ansichtStatistik(app) };
  $('inhalt').replaceChildren(...Object.values(app.ansichten).map(a => a.el));
  for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => waehle(b.dataset.ansicht));
  $('zurueck').addEventListener('click', () => waehle(davor));
  $('zahnrad').addEventListener('click', app.einstellungen);
  $('status').addEventListener('click', app.einstellungen);
  app.zeichne();
  faerbeRand();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', faerbeRand);
  app.preislauf.beobachte(app.stimmung);
  waehle('start');
  setInterval(() => app.ansichten.start.takt(), 30000);
  addEventListener('hashchange', folgeAdresse);
  addEventListener('online', () => app.gleicheAb());
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    sucheUmgebung();
    await app.laden();
    app.zeichne();
    app.ansichten[document.body.dataset.ansicht].geoeffnet?.();
    app.gleicheAb();
  });
  folgeAdresse();
  dauerhaft();
  dienst();
  app.gleicheAb();
}
start().catch(e => melde(`Die App konnte nicht starten: ${e.message}`));
