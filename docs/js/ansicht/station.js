// Seite einer Tankstelle: alle Preise, Öffnungszeiten, Automat, Bezahlen, Alarm und Rabatt, Route und „Hier tanken“.
import { alsPunkt, ordneZu, PUNKTE } from '../kern/angaben.js';
import { ALT, mitRabatt } from '../kern/lage.js';
import { markeVon } from '../kern/marken.js';
import { satz, sondertage, zeilen } from '../kern/oeffnung.js';
import { entfernung, SORTEN } from '../kern/preise.js';
import { fmt, leseZahl } from '../kern/zahl.js';
import { Geduld } from '../preise.js';
import { datumLang, dialog, h, melde } from './dom.js';
import { cent, doppelpreis, kachel, schild, symbol, symbolknopf, vonZeit, zeitText } from './domteile.js';
import { heute } from './formular.js';

const ALLE = 5 * 60000;
const KEIN = { bar: 'kein Bargeld', girocard: 'keine Girocard', kredit: 'keine Kreditkarte', kontaktlos: 'nicht kontaktlos', tankkarte: 'keine Tankkarte', app: 'keine App' };
const AUTOMAT = '24 Stunden am Automaten';
export const route = s => `https://maps.apple.com/?daddr=${s.lat},${s.lon}&dirflg=d`;
const gleich = (a, b) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

// Unter welchem Namen die Tankstelle ins Tankbuch kommt: wie beim letzten Mal dort, sonst wie im Verzeichnis, sonst wie gemeldet.
export function tankname(s, eintraege, verzeichnis) {
  const dort = ordneZu(verzeichnis.map(v => ({ ...alsPunkt(v), v })), s)?.v, art = markeVon(s.marke, s.name).art, ort = dort?.ort ?? s.ort;
  const frueher = eintraege.filter(e => e.art === 'tank' && !e.geloescht && e.tankstelle && gleich(e.ort, ort)).sort((a, b) => `${b.datum}${b.zeit}`.localeCompare(`${a.datum}${a.zeit}`));
  const nenne = e => ({ name: e.tankstelle, ort: e.ort });
  const genau = frueher.find(e => gleich(e.tankstelle, dort?.name ?? s.name));
  if (genau) return nenne(genau);
  // Über die Marke nur, wenn es im Ort keine zweite davon gibt.
  const gleiche = verzeichnis.filter(v => gleich(v.ort, ort) && markeVon('', v.name).art === art);
  const marke = art !== 'frei' && gleiche.length < 2 && frueher.find(e => markeVon('', e.tankstelle).art === art);
  return marke ? nenne(marke) : dort ? { name: dort.name, ort: dort.ort } : { name: s.name, ort: s.ort };
}

export function oeffneStation(app, s, { pos = null, sorte = null, beimSchliessen = () => {} } = {}) {
  if (document.querySelector('dialog.station')) return;
  const p = app.preise, id = s.id && !String(s.id).includes('/') ? s.id : null, mit = Boolean(p.schluessel());
  // Einträge aus dem Verzeichnis tragen ihre Lage als Kennung, die gilt nur für die Karte.
  const stelle = { ...s, id: id ?? undefined }, abfragbar = mit && id !== null;
  const lieb = () => sorte ?? p.einstellungen().sorte, favorit = () => p.einstellungen().tankstellen.find(t => t.id === id);
  let zu = false, laeuft = false, fehler = '', wieder = 0, entfernt = null;

  // ------------------------------ Was gerade bekannt ist: der neueste Stand zuerst
  function quellen() {
    const st = p.stand(), g = id && p.gemerkt(id), hier = st?.preise?.[id];
    return [hier && { ...hier, zeit: st.zeit }, g && { ...g.detail, zeit: g.zeit }, s].filter(q => Number.isFinite(q?.zeit)).sort((a, b) => b.zeit - a.zeit);
  }
  const hatPreis = q => q.e5 || q.e10 || q.diesel;
  function noetig() {
    if (!abfragbar || Date.now() < wieder) return null;
    if (!p.gemerkt(id)?.frisch) return 'zeiten';
    return !favorit() && Date.now() - (quellen()[0]?.zeit ?? 0) >= ALLE ? 'preise' : null;
  }
  // Die eine Anfrage je Minute gehört der offenen Seite, bis sie ihre Antwort hat.
  function pruefe() {
    if (zu || laeuft || !abfragbar) return;
    const was = noetig();
    p.vorrang(was !== null);
    if (!was) return;
    if (p.rest() > 0) zeichneZeiten(); else frage();
  }
  async function frage() {
    laeuft = true;
    zeichneZeiten();
    try { await p.detail(id); fehler = ''; } catch (e) { if (!(e instanceof Geduld)) { fehler = e.message; wieder = Date.now() + ALLE; } }
    laeuft = false;
    if (zu) return;
    p.vorrang(noetig() !== null);
    zeichne();
  }

  // ------------------------------ Kopf, Preise, Öffnungszeiten
  const stern = symbolknopf('stern', '', () => schalteStern());
  const stand = h('p', { class: 'station-stand' }), preise = kachel({ class: 'station-preise' }), zeiten = kachel({});
  function zeichneStern() {
    stern.setAttribute('aria-pressed', String(Boolean(favorit())));
    stern.setAttribute('aria-label', 'Favorit');
  }
  function zeichnePreise() {
    const [neu] = quellen(), q = quellen().find(hatPreis), offen = neu && Date.now() - neu.zeit <= ALT ? neu.offen : null, g = id && p.gemerkt(id), rabatt = favorit()?.rabatt;
    const text = g ? satz(g.detail, offen ?? null, new Date()) : offen === true ? 'Geöffnet' : offen === false ? 'Geschlossen' : '';
    if (stand.textContent !== text) stand.textContent = text;
    stand.hidden = !text;
    preise.replaceChildren(h('dl', { class: 'drei-sorten' }, Object.entries(SORTEN).map(([k, t]) => h('div', { class: k === lieb() ? 'bevorzugt' : null }, h('dt', {}, t), h('dd', {}, q?.[k] ? doppelpreis(q[k], mitRabatt(q[k], rabatt)) : '–')))),
      ...(q ? [h('p', {}, neu.offen === false ? `Letzter gemeldeter Preis ${vonZeit(q.zeit)}` : `Stand ${zeitText(q.zeit)}`)] : []), q && rabatt ? h('p', {}, `Groß steht der Preis an der Säule, grün der mit deinem Rabatt von ${cent(rabatt)} Cent je Liter.`) : '');
  }
  let bild = null;
  function zeichneZeiten() {
    const g = id && p.gemerkt(id), n = p.rest(), jetzt = new Date(), d = g?.detail;
    const wartet = !laeuft && noetig() === 'zeiten' && n > 0;
    const neu = JSON.stringify([g?.zeit, laeuft, fehler, wartet && !g ? n : 0, heute(jetzt)]);
    if (neu === bild) return;
    bild = neu;
    const teile = [h('h2', {}, 'Öffnungszeiten')];
    if (d) {
      const z = zeilen(d, jetzt), sonder = sondertage(d, jetzt);
      zeiten.hidden = !z.length && !sonder.length && d.rund && !fehler;
      teile.push(z.length ? h('dl', { class: 'zeiten' }, z.map(x => h('div', { 'aria-current': x.heute ? 'date' : null }, h('dt', {}, x.text), h('dd', {}, x.zeit)))) : h('p', {}, d.rund ? 'Rund um die Uhr' : 'Die Zeiten sind nicht bekannt.'));
      if (sonder.length) teile.push(h('ul', { class: 'sondertage' }, sonder.map(t => h('li', {}, t))));
      if (!g.frisch) teile.push(h('p', { class: 'quelle' }, `Öffnungszeiten vom ${datumLang(heute(new Date(g.zeit)))}`));
    } else if (wartet) teile.push(h('p', {}, `Öffnungszeiten kommen in ${n} ${n === 1 ? 'Sekunde' : 'Sekunden'}.`));
    else if (!fehler) teile.push(h('p', {}, 'Werden geladen.'));
    if (fehler) teile.push(h('p', { role: 'status' }, fehler), h('button', { type: 'button', class: 'neben', onclick() { wieder = 0; fehler = ''; zeichneZeiten(); pruefe(); } }, 'Noch einmal versuchen'));
    zeiten.replaceChildren(...teile);
  }
  function zeichne() { zeichneStern(); if (abfragbar) { zeichnePreise(); zeichneZeiten(); } }

  // ------------------------------ Automat und Bezahlen
  const automat = kachel({ class: 'automat', hidden: true }), bezahlen = h('div', {}), eintragen = kachel({ hidden: true });
  const ergaenzen = h('button', { type: 'button', class: 'neben', 'aria-expanded': 'false', onclick() {
    eintragen.hidden = !eintragen.hidden;
    ergaenzen.setAttribute('aria-expanded', String(!eintragen.hidden));
    if (!eintragen.hidden) eintragen.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } }, 'Angaben ergänzen');
  const zahlkachel = kachel({ hidden: true }, h('h2', {}, 'Bezahlen'), bezahlen, ergaenzen);
  const herkunft = werte => {
    const q = new Set(werte.map(x => x.quelle).filter(Boolean)), text = q.size > 1 ? 'Aus OpenStreetMap und von dir ergänzt' : q.has('osm') ? 'Aus OpenStreetMap' : q.has('eigen') ? 'Von dir ergänzt' : '';
    return text ? h('p', { class: 'quelle' }, text) : '';
  };
  function zeichneAngaben() {
    const a = app.angaben.fuer(stelle), ja = a.automat.wert === true, ganz = ja && (a.rund || a.automat.quelle === 'eigen');
    automat.className = `kachel automat${ganz ? ' mint' : ''}`;
    automat.replaceChildren(h('h2', {}, AUTOMAT), h('p', {}, ganz ? 'Ja' : ja ? 'Tankautomat vorhanden, Zeiten nicht bekannt' : a.automat.wert === false ? 'Nein' : 'Nicht bekannt'), herkunft([a.automat]));
    const punkte = Object.keys(PUNKTE), geht = punkte.filter(k => a[k].wert === true), nicht = punkte.filter(k => a[k].wert === false);
    bezahlen.replaceChildren(geht.length + nicht.length
      ? h('ul', { class: 'bezahlen' }, geht.map(k => h('li', {}, symbol('haken'), PUNKTE[k])), nicht.map(k => h('li', { class: 'nein' }, KEIN[k])))
      : h('p', {}, 'Nicht bekannt'), herkunft(punkte.map(k => a[k])));
    automat.hidden = zahlkachel.hidden = false;
  }
  function baueEintragen() {
    eintragen.replaceChildren(h('h2', {}, 'Was du vor Ort siehst'), ...Object.entries({ automat: AUTOMAT, ...PUNKTE }).map(([k, name]) => {
      const knopf = (wert, text, lang) => h('button', { type: 'button', 'aria-label': lang, onclick: () => setze(wert) }, text), felder = [[true, 'Ja'], [false, 'Nein'], [null, '?', 'nicht bekannt']].map(([w, t, l]) => [w, knopf(w, t, l)]);
      const druecke = () => { const w = app.angaben.eigene(stelle)[k] ?? null; for (const [x, b] of felder) b.setAttribute('aria-pressed', String(x === w)); };
      const setze = w => { app.angaben.merke(stelle, { [k]: w }); druecke(); zeichneAngaben(); };
      druecke();
      return h('fieldset', { class: 'dreifach' }, h('legend', {}, name), h('div', {}, felder.map(([, b]) => b)));
    }), h('p', { class: 'quelle' }, 'Gilt sofort und nur für dich. Bei „?“ zählt OpenStreetMap.'));
  }

  // ------------------------------ Favorit: Stern, Alarm, Rabatt
  const extras = h('div', { class: 'station-extras' });
  const geaendert = () => { zeichnePreise(); app.preislauf.neu(); app.preislauf.ladeDropbox(); };
  function schalteStern() {
    const f = favorit();
    if (f) { entfernt = { alarm: f.alarm, rabatt: f.rabatt }; p.entferne(id); } else {
      try { p.waehle(stelle); } catch (e) { melde(e.message); return; }
      if (entfernt) p.aendere(id, entfernt);
    }
    zeichneStern();
    zeichneExtras();
    geaendert();
  }
  function zeichneExtras() {
    const f = favorit();
    if (!f) { extras.replaceChildren(); return; }
    const feld = (name, wert, stellen, min, max, was, platz) => {
      const e = h('input', { inputmode: 'decimal', name, autocomplete: 'off', value: wert ? fmt(wert, stellen) : '', placeholder: platz });
      e.addEventListener('change', () => { const t = e.value.trim(), x = t ? leseZahl(t) : null; if (t && !(x >= min && x <= max)) { melde(`${was} passt nicht.`); return; } p.aendere(id, { [name]: x }); geaendert(); });
      return e;
    };
    extras.replaceChildren(
      kachel({}, h('h2', {}, 'Preisalarm'), h('label', { class: 'feld' }, h('span', {}, `Melden, wenn ${SORTEN[p.einstellungen().sorte]} höchstens so viel kostet (€/l)`), feld('alarm', f.alarm, 3, 0.5, 4, 'Der Wunschpreis', 'z. B. 1,659')),
        h('p', { class: 'quelle' }, 'Der Helfer auf dem Mac prüft alle 15 Minuten, solange der Mac wach ist, und meldet sich höchstens einmal am Tag je Tankstelle.')),
      kachel({}, h('h2', {}, 'Rabattkarte'), h('label', { class: 'feld' }, h('span', {}, 'Rabatt in Cent je Liter'), feld('rabatt', f.rabatt, 1, 0, 30, 'Der Rabatt', 'z. B. 1')), h('p', { class: 'quelle' }, 'Beim Vergleichen zählt der Preis mit Rabatt. Preisalarm, Preisverlauf und Widget nehmen den Preis an der Säule.')));
  }

  // ------------------------------ Aufbau
  const adresse = [s.strasse, s.ort].filter(Boolean).join(', ');
  const ohneSchluessel = kachel({}, h('h2', {}, 'Preise und Öffnungszeiten'), h('p', {}, 'Dafür braucht die App deinen kostenlosen Schlüssel von Tankerkönig.'), h('button', { type: 'button', class: 'haupt', onclick() { d.close(); app.einstellungen(); } }, 'Schlüssel eintragen'));
  async function hierTanken() {
    const wer = tankname(stelle, app.zustand.eintraege, await app.tankstellen());
    d.close();
    app.ansichten.tanken.setzeTankstelle(wer);
    app.waehle('tanken');
  }
  const d = dialog('station', [
    h('div', { class: 'station-kopf' }, h('button', { type: 'button', class: 'zurueck', onclick: () => d.close() }, symbol('weiter'), 'Zurück'), abfragbar ? stern : ''),
    h('div', { class: 'station-rolle' },
      h('div', { class: 'station-wer' }, schild(s, app.preislauf.logos()), h('div', {}, h('h2', { tabindex: '-1', autofocus: true }, s.name), adresse ? h('p', {}, adresse) : '', pos ? h('p', {}, `${fmt(entfernung(pos, s), 1)} km entfernt`) : '')),
      ...(abfragbar ? [stand, preise, zeiten] : mit ? [] : [ohneSchluessel]), automat, zahlkachel, eintragen, extras,
      h('p', { class: 'quelle' }, `${abfragbar ? 'Preise und Öffnungszeiten: Markttransparenzstelle für Kraftstoffe über Tankerkönig (CC BY 4.0). ' : ''}Automat und Bezahlen: © OpenStreetMap-Mitwirkende und eigene Angaben.`)),
    h('div', { class: 'station-fuss' }, h('a', { class: 'neben', target: '_blank', rel: 'noopener', href: route(s) }, 'Route'), h('button', { type: 'button', class: 'haupt', onclick: hierTanken }, symbol('zapf'), 'Hier tanken')),
  ], () => {
    zu = true;
    clearInterval(uhr);
    vergiss();
    if (abfragbar) p.vorrang(false);
    beimSchliessen();
    app.zeichne();
  });
  d.setAttribute('aria-label', s.name);
  const vergiss = app.preislauf.beobachte(() => { if (!zu) zeichne(); });
  const uhr = setInterval(() => { if (document.visibilityState === 'visible') pruefe(); }, 1000);
  zeichne();
  zeichneExtras();
  pruefe();
  app.angaben.lade().then(() => { if (!zu) { zeichneAngaben(); baueEintragen(); } });
}
