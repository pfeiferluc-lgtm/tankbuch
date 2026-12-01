// Art „Strecke“ der Seite Preise: die günstigsten Tankstellen entlang einer Fahrt, Abschnitt für Abschnitt.
// Ziel, Strecke und Ergebnis stehen nur hier im Arbeitsspeicher. Der Standort dient nur dazu, die nächste Tankstelle zu finden.
import { bisZu, entlang, suchpunkte, zielorte } from '../kern/strecke.js';
import { suchpunkt } from '../kern/umgebung.js';
import { fmt } from '../kern/zahl.js';
import { Geduld } from '../preise.js';
import { frageStandort } from '../tankstellen.js';
import { h } from './dom.js';
import { ortsfeld, ortsname, zeitText } from './domteile.js';
import { erzeugeKarte } from './karte.js';

const ABSTAENDE = [1, 2, 5, 10], ABSCHNITTE = [50, 100, 200, 300], KREIS = 25, ORTUNG = 20000, ERSTE = 10;
const waze = o => `https://waze.com/ul?ll=${o.lat.toFixed(5)},${o.lon.toFixed(5)}&navigate=yes`;
const aussen = (klasse, href, text) => h('a', { class: klasse, target: '_blank', rel: 'noopener', href }, text);
const kennung = o => `${o.lat.toFixed(4)}/${o.lon.toFixed(4)}`;

export function erzeugeStrecke({ app, keinVerzeichnis, sichtbar, zahlt, anzeige, schild, werknopf, oeffne, routeLink, stift, behalteFokus }) {
  const p = app.preise, orte = { von: null, nach: null }, felder = {};
  let abstand = 5, abschnitt = 100, strecken = [], nr = 0, ganz = false;
  let stationen = new Map(), erledigt = new Map(), nahe = [], meldung = '', fehler = '', laeuft = false, rechnet = false, uhr = null, wach = null, gang = 0;

  // ------------------------------ Eingabe: bleibt stehen, damit niemandem beim Tippen das Feld genommen wird
  const ortseingabe = (name, titel, platz) => {
    const [eingabe, treffer] = ortsfeld(() => app.tankstellen(), { name, placeholder: platz }, o => { orte[name] = o; eingabe.value = ortsname(o); treffer.replaceChildren(); });
    eingabe.addEventListener('input', () => { orte[name] = null; });
    felder[name] = eingabe;
    return [h('label', { class: 'feld' }, h('span', {}, titel), eingabe), treffer];
  };
  const auswahl = (titel, werte, jetzt, nimm) => {
    const knoepfe = werte.map(w => [w, h('button', { type: 'button', onclick() { nimm(w); druecke(); } }, `${w} km`)]);
    const druecke = () => { for (const [w, k] of knoepfe) k.setAttribute('aria-pressed', String(w === jetzt())); };
    druecke();
    return h('div', { class: 'strecke-wahl' }, h('span', {}, titel), h('div', { class: 'sorten', role: 'group', 'aria-label': titel }, knoepfe.map(([, k]) => k)));
  };
  const eingabe = h('div', { class: 'feldgruppe' }, h('h2', {}, 'Günstig tanken unterwegs'), ...ortseingabe('von', 'Von', 'Mein Standort'), ...ortseingabe('nach', 'Nach', 'Ort'),
    auswahl('Höchstens neben der Strecke', ABSTAENDE, () => abstand, w => { abstand = w; ganz = false; zeichne(); }),
    auswahl('Auf den nächsten', ABSCHNITTE, () => abschnitt, w => { abschnitt = w; neuerTeil(); }),
    h('button', { type: 'button', class: 'haupt', onclick: suche }, 'Strecke suchen'));
  const hinweise = [
    h('p', { class: 'hilfe' }, 'Der Abstand ist Luftlinie. Staus und die Fahrtrichtung einer Raststätte kennt die App nicht. Lass die App offen und das Display an, solange sie sucht.'),
    h('p', { class: 'hilfe' }, 'Strecke: routing.openstreetmap.de, © OpenStreetMap-Mitwirkende. Der Dienst erfährt statt deines Standorts nur die nächste Tankstelle und die Mitte des Zielorts, dazu deine IP-Adresse. Der Preisdienst erfährt Punkte auf der Strecke. Ziel und Strecke werden nicht gespeichert.')];

  // ------------------------------ Ergebnis
  const gesprochen = h('span', { role: 'status' }), rest = h('span', {}), stand = h('p', { class: 'strecke-stand' }, gesprochen, rest);
  const weiterKnopf = h('button', { type: 'button', class: 'neben', hidden: true, onclick() { fehler = ''; weiter(); } }, 'Weiter suchen');
  const wege = h('div', { class: 'sorten', role: 'group', 'aria-label': 'Strecke' }), inWaze = h('div', {}), liste = h('div', { class: 'feldgruppe', hidden: true });
  const karte = erzeugeKarte({ waehle: id => oeffne(nahe.find(s => s.id === id)) });
  const el = h('div', { class: 'strecke' }, eingabe, stand, weiterKnopf, wege, inWaze, karte.el, liste, hinweise);

  const punkte = () => strecken[nr].punkte, alle = () => suchpunkte(punkte(), abschnitt), offen = () => alle().filter(o => !erledigt.has(kennung(o)));
  const sage = (text, dazu = '') => { if (gesprochen.textContent !== text) gesprochen.textContent = text; rest.textContent = dazu; };
  function zeigeStand() {
    weiterKnopf.hidden = !fehler;
    stand.hidden = !strecken.length && !meldung;
    if (!strecken.length) { sage(meldung); return; }
    const n = alle().length, zu = offen().length, s = p.rest(), zeiten = alle().map(o => erledigt.get(kennung(o))).filter(Boolean);
    const text = `${n - zu} von ${n} Abschnitten durchsucht`, seit = zeiten.length ? `, Stand ${zeitText(Math.min(...zeiten))}` : '';
    const [satz, dazu] = fehler ? [fehler, ''] : !zu ? [text + seit, ''] : [text, seit + (laeuft || !s ? ', der nächste wird geladen' : `, der nächste in ${s} s`)];
    if (meldung) sage(meldung, ` ${satz}${dazu}`); else sage(satz, dazu);
  }
  // Geschlossene zuletzt, davor die ohne Preis in dieser Sorte.
  const rang = s => (s.offen === false ? 10 : zahlt(s) ?? 9);
  const zeile = s => h('li', {}, schild(s), werknopf(s, h('strong', {}, s.name), h('span', {}, `${s.ort ? `${s.ort}, ` : ''}nach ${fmt(s.nach, 0)} km, ${fmt(s.neben, 1)} km neben der Strecke`)), anzeige(s),
    h('div', { class: 'strecke-wege' }, aussen('klein', waze(s), 'In Waze öffnen'), routeLink(s)));
  function zeichne() {
    zeigeStand();
    const da = strecken.length > 0;
    wege.hidden = inWaze.hidden = karte.el.hidden = liste.hidden = !da;
    if (!da) { karte.linie([]); karte.zeige([], null); return; }
    const l = nahe.filter(s => s.neben <= abstand).sort((a, b) => rang(a) - rang(b) || a.nach - b.nach);
    wege.replaceChildren(...strecken.map((s, i) => h('button', { type: 'button', 'aria-pressed': String(i === nr), onclick() { nr = i; neuerTeil(); } }, `${s.name}, ${fmt(s.km, 0)} km`)));
    liste.replaceChildren(h('h2', {}, 'Tankstellen an der Strecke'), l.length ? h('ul', { class: 'umkreis' }, (ganz ? l : l.slice(0, ERSTE)).map(zeile))
      : h('p', {}, offen().length ? 'Noch keine gefunden.' : `Bis ${abstand} km neben der Strecke ist auf den nächsten ${abschnitt} km keine Tankstelle gemeldet.`),
      ...(!ganz && l.length > ERSTE ? [h('button', { type: 'button', class: 'neben', onclick() { ganz = true; zeichne(); } }, `Alle ${l.length} zeigen`)] : []));
    const min = Math.min(...l.map(s => zahlt(s) ?? Infinity));
    karte.zeige(l.map(s => stift(s, min)), null);
  }
  const rechne = () => { nahe = entlang(punkte(), [...stationen.values()], Math.max(...ABSTAENDE), abschnitt); };
  // Andere Strecke oder anderer Abschnitt: Was schon gefragt wurde, bleibt und zählt weiter.
  function neuerTeil() {
    if (!strecken.length) return;
    ganz = false;
    meldung = '';
    rechne();
    zeichne();
    karte.linie(punkte());
    karte.passe(bisZu(punkte(), abschnitt));
    weiter();
  }

  // ------------------------------ Suche: ein Takt je Sekunde, gefragt wird nur, wenn die Minute um und die Ansicht zu sehen ist
  function halt() { clearInterval(uhr); uhr = null; wachen(false); }
  // Mit dem Display ruht auch die Suche. Geht die App in den Hintergrund, löst das System die Sperre selbst.
  function wachen(an) {
    if (!an) wach?.then(w => w?.release());
    else wach ??= navigator.wakeLock?.request('screen').then(w => { w.addEventListener('release', () => { wach = null; }); return w; }).catch(() => { wach = null; });
  }
  function weiter() {
    if (uhr === null && !fehler && offen().length) uhr = setInterval(takt, 1000);
    takt();
  }
  function takt() {
    if (fehler || !strecken.length || !offen().length) halt();
    else if (!sichtbar()) { wachen(false); return; }
    else {
      wachen(true);
      if (!laeuft && !rechnet && p.rest() === 0) frage(offen()[0]);
    }
    zeigeStand();
  }
  async function frage(o) {
    const meins = gang;
    laeuft = true;
    try {
      const l = await p.umkreis(o, KREIS), zeit = Date.now();
      if (meins !== gang) return;
      for (const s of l) stationen.set(s.id, { ...s, zeit });
      erledigt.set(kennung(o), zeit);
      rechne();
      behalteFokus(zeichne);
    } catch (e) {
      // Eine offene Tankstellenseite hat Vorrang: Der nächste Takt versucht es wieder.
      if (meins === gang && !(e instanceof Geduld)) fehler = e.message;
    } finally {
      laeuft = false;
      if (fehler || !strecken.length || !offen().length) halt();
      zeigeStand();
    }
  }
  async function ortVon(name, verzeichnis) {
    const text = felder[name].value.trim().toLowerCase();
    if (orte[name] || !text) return orte[name];
    const genau = zielorte(verzeichnis, text).filter(o => o.ort.toLowerCase() === text);
    if (genau.length !== 1) throw new Error('Bitte den Ort aus der Liste wählen.');
    return genau[0];
  }
  async function meinStart(verzeichnis) {
    meldung = 'Dein Standort wird bestimmt.'; zeigeStand();
    const hier = await frageStandort(undefined, ORTUNG);
    if (!hier) throw new Error('Der Standort ist nicht verfügbar oder zu ungenau. Prüfe die Ortungsdienste für Safari-Websites oder gib bei „Von“ einen Ort ein.');
    const o = suchpunkt(verzeichnis, hier);
    if (!o) throw new Error('In deiner Nähe ist keine Tankstelle bekannt.');
    return o;
  }
  // Bis die neue Strecke da ist, bleibt die alte stehen: Ein Tippfehler oder Funkloch soll nichts kosten.
  async function suche() {
    if (rechnet) return;
    rechnet = true;
    meldung = 'Die Strecke wird berechnet.';
    zeigeStand();
    try {
      const verzeichnis = await app.tankstellen();
      if (!verzeichnis.length) throw new Error(keinVerzeichnis);
      const nach = await ortVon('nach', verzeichnis);
      if (!nach) throw new Error('Gib bei „Nach“ ein, wohin du fährst.');
      const von = await ortVon('von', verzeichnis) ?? await meinStart(verzeichnis);
      meldung = 'Die Strecke wird berechnet.'; zeigeStand();
      strecken = await app.strecken.suche(von, nach);
      gang++; halt();
      nr = 0; stationen = new Map(); erledigt = new Map(); fehler = '';
      inWaze.replaceChildren(aussen('neben knopf', waze(nach), `${ortsname(nach)} in Waze öffnen`));
      rechnet = false;
      neuerTeil();
    } catch (e) {
      meldung = e.message;
    } finally {
      rechnet = false;
      zeigeStand();
    }
  }
  zeichne();
  return { el, zeichne, zieht: karte.zieht, sucht: () => uhr !== null && sichtbar(), belegt: () => strecken.length > 0 || Object.values(felder).some(f => f.value) };
}
