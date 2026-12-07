// Ansicht „Preise“: die gewählten Tankstellen mit Live-Preisen als Liste oder Karte, Empfehlung, beste Tankstelle und Umkreis.
import { naechste } from '../kern/karte.js';
import { kennzahlen } from '../kern/kennzahlen.js';
import { mitRabatt } from '../kern/lage.js';
import { markeVon } from '../kern/marken.js';
import { entfernung, rechne, SORTEN } from '../kern/preise.js';
import { adresse } from '../kern/preisliste.js';
import { grob, suchpunkt, umgebung } from '../kern/umgebung.js';
import { fmt, leseZahl } from '../kern/zahl.js';
import { Geduld } from '../preise.js';
import { erzeugePreislauf } from '../preislauf.js';
import { frageStandort } from '../tankstellen.js';
import { h, melde } from './dom.js';
import { cent, doppelpreis, kachel, nurVorlesen, ortsfeld, preisZahl, schild as zeichen, symbol, zeitText } from './domteile.js';
import { erzeugeKarte } from './karte.js';
import { preisrat, tagesverlauf } from './preisrat.js';
import { erzeugeStrecke } from './strecke.js';

const UMKREIS = 10, WEITESTENS = 25, ANNAHME_VERBRAUCH = 7;
// Um die nächste Tankstelle wird immer gleich weit gesucht: Ein Umkreis nach Abstand verriete, wie weit das Gerät von ihr weg ist.
const KREIS = 15, ERSTE = 10, KARTE_NAH = 10, ORTUNG = 20000, FRISCH = 10 * 60000, NEU_NACH = 5 * 60000;
const KEIN_VERZEICHNIS = 'Das Verzeichnis der Tankstellen fehlt. Bitte mit Internet neu öffnen.';
const route = s => `https://maps.apple.com/?daddr=${s.lat},${s.lon}&dirflg=d`;
const euro = x => `${fmt(x, 2)} €`;

export function ansichtPreise(app) {
  const p = app.preise, lauf = app.preislauf ??= erzeugePreislauf({ preise: p, dropbox: app.dropbox, speicher: app.speicher, eingerichtet: app.eingerichtet }), el = h('section', { id: 'preise', class: 'ansicht', hidden: true });
  let umkreis = null, ordnung = 'preis', markeNur = '', beste = null;
  let schau = null, bevorzugt = p.einstellungen().sorte, art = 'liste', gewaehlt = null, ziel = 'alle', entwurf = null;
  // Der Standort steht nur hier im Arbeitsspeicher und nur, solange Start oder Preise offen sind. „gang“ verwirft Antworten, die zu spät kommen.
  let pos = null, gang = 0, naehe = '', vonSelbst = false, ganz = false;

  // Die Knöpfe oben zeigen nur vorübergehend eine andere Sorte, gespeichert ist die bevorzugte aus den Einstellungen.
  const sorte = () => schau ?? p.einstellungen().sorte;
  const schild = s => zeichen(s, lauf.logos());
  // Frisch gewählt: bis zur nächsten Abfrage gilt der Preis aus der Umkreisliste.
  const nurPreise = s => (s ? { offen: s.offen, e5: s.e5, e10: s.e10, diesel: s.diesel, zeit: s.zeit } : { offen: null });
  const mitPreis = t => { const st = p.stand(), hier = st?.preise[t.id]; return { ...t, ...(hier ? { ...hier, zeit: st.zeit } : nurPreise(umkreis?.liste.find(s => s.id === t.id))) }; };
  const favoriten = () => p.einstellungen().tankstellen.map(mitPreis);
  // Mit Schlüssel gilt nur Tankerkönig, ohne nur das Verzeichnis.
  const quelle = () => (p.schluessel() ? 'preise' : 'verzeichnis');
  const alle = () => { if (!p.schluessel()) return umkreis?.liste ?? []; const fav = favoriten(); return [...fav.map(s => ({ ...s, gemerkt: true })), ...(umkreis?.liste ?? []).filter(s => !fav.some(f => f.id === s.id))]; };
  // Der Umkreis nennt auch Preise geschlossener Tankstellen. Dort kann gerade niemand tanken, also zählen sie nicht.
  const wert = s => (s.offen === false ? null : s[sorte()] ?? null);
  // Verglichen wird, was mit der Rabattkarte zu zahlen ist.
  const rabatt = s => p.einstellungen().tankstellen.find(t => t.id === s.id)?.rabatt, zahlt = s => mitRabatt(wert(s), rabatt(s));
  const anzeige = s => (wert(s) ? doppelpreis(wert(s), zahlt(s)) : h('span', { class: 'ohne' }, s.offen === false ? 'geschlossen' : '–'));

  async function aktualisiere(laut = false) {
    const neu = await lauf.aktualisiere();
    // Die Minute kann auch die Umgebungssuche verbraucht haben, dann sind die Preise älter.
    const wartet = p.rest() && Date.now() - (p.stand()?.zeit ?? 0) >= 60000;
    if (laut) melde(neu ? 'Preise aktualisiert.' : lauf.fehler() || (wartet ? new Geduld(p.rest()).message : 'Die Preise sind noch keine Minute alt.'));
  }
  const geaendert = () => { lauf.neu(); beste = null; zeichne(); lauf.ladeDropbox(); };

  // Die Seite der Tankstelle. Alarm und Rabatt stehen dort, danach kann sich die Auswahl geändert haben.
  const knoepfe = new Map();
  const zeilenknopf = (klasse, s, ...inhalt) => { const k = h('button', { type: 'button', class: klasse, onclick: () => oeffne(s, klasse) }, inhalt); knoepfe.set(klasse + s.id, k); return k; };
  function oeffne(s, klasse) {
    // Die Zeile wird beim Schließen neu gezeichnet. War sie angewählt (Tastatur), ist es danach ihre Nachfolgerin.
    const hier = () => knoepfe.get(klasse + s.id), angewaehlt = hier() && document.activeElement === hier();
    const wahl = () => JSON.stringify(p.einstellungen().tankstellen), vorher = wahl();
    app.oeffneStation(s, { pos: meinPunkt(), sorte: sorte(), beimSchliessen: () => { if (wahl() === vorher) zeichne(); else geaendert(); if (angewaehlt) hier().focus(); } });
  }
  const werknopf = (s, ...inhalt) => zeilenknopf('wer', s, ...inhalt);
  function tafel() {
    const { liter } = p.einstellungen(), l = favoriten(), min = Math.min(...l.map(s => zahlt(s) ?? Infinity));
    const dazu = s => {
      const mehr = (zahlt(s) - min) * liter;
      return !wert(s) || l.length < 2 ? null : mehr < 0.005 ? h('em', {}, 'am günstigsten') : h('span', {}, `+${euro(mehr)} bei ${fmt(liter, 0)} l`);
    };
    return kachel({ class: 'tafel' }, l.map(s => zeilenknopf('tafel-zeile', s, schild(s),
      h('span', { class: 'wer' }, h('strong', {}, s.name), h('span', {}, [s.strasse, s.ort].filter(Boolean).join(', ')), dazu(s), s.alarm ? h('span', {}, `Alarm ab ${fmt(s.alarm, 3)} €`) : null), anzeige(s))));
  }
  function rat() {
    const lage = lauf.lage(sorte()), o = { sorte: sorte(), liter: p.einstellungen().liter, jetzt: new Date(Date.now()) };
    return [preisrat(lage, o), tagesverlauf(lage, lauf.verlauf(), o)].filter(Boolean);
  }
  async function findeBeste() {
    const pos = await frageStandort();
    if (!pos) { melde('Der Standort ist nicht verfügbar.'); return; }
    const { liter } = p.einstellungen();
    beste = rechne({ stationen: alle(), pos, sorte: sorte(), liter, verbrauch: kennzahlen(app.zustand).verbrauch ?? ANNAHME_VERBRAUCH }).slice(0, 3);
    zeichne();
  }
  function besteTankstelle() {
    const e = p.einstellungen(), v = kennzahlen(app.zustand).verbrauch, liter = h('input', { inputmode: 'numeric', name: 'liter', value: String(e.liter) });
    liter.addEventListener('change', () => { const x = leseZahl(liter.value); if (x >= 5 && x <= 120) { p.stelle({ liter: x }); beste = null; zeichne(); } else melde('Bitte 5 bis 120 Liter.'); });
    return h('div', { class: 'feldgruppe' }, h('h2', {}, 'Beste Tankstelle'), h('label', { class: 'feld' }, h('span', {}, 'Liter, die du tanken willst'), liter),
      beste?.length ? h('ol', { class: 'beste' }, beste.map((b, i) => h('li', {}, schild(b), werknopf(b, h('strong', {}, b.name), h('span', {}, `etwa ${fmt(b.km, 1)} km, ${euro(b.kosten)} mit Fahrt`), b.rabatt ? h('span', { class: 'rabattpreis' }, 'Rabatt schon abgezogen') : null, i === 0 && b.ersparnis >= 0.01 ? h('em', {}, `spart ${euro(b.ersparnis)} gegenüber ${b.gegen}`) : null)))) : beste ? h('p', { class: 'hilfe' }, 'Gerade ist keine Tankstelle mit Preis geöffnet.') : null,
      h('button', { type: 'button', class: 'neben', onclick: findeBeste }, 'Berechnen'),
      h('p', { class: 'hilfe' }, `Preis, Rabatt und Hin- und Rückweg mit ${fmt(v ?? ANNAHME_VERBRAUCH, 1)} l/100 km${v ? '' : ' (angenommen)'}. Entfernungen sind geschätzt. Dein Standort bleibt auf dem Gerät.`));
  }
  const ausVerzeichnis = ({ name, ort, lat, lon, weg }) => ({ id: `${lat}/${lon}`, name, marke: '', strasse: '', ort: ort ?? '', lat, lon, offen: null, weg });
  // ab: von hier zählt die Entfernung, bis: was weiter weg ist, fällt weg.
  async function hole(o, km, ab = o, bis = Infinity) {
    const q = quelle(), zeit = Date.now();
    const liste = q === 'preise' ? umgebung(await p.umkreis(o, km), ab, bis) : umgebung(await app.tankstellen(), ab, Math.min(km, bis)).map(ausVerzeichnis);
    return { quelle: q, zeit, liste: liste.map(s => ({ ...s, zeit })) };
  }
  const uebernimm = neu => { umkreis = neu; markeNur = ''; ganz = false; };
  const meinPunkt = () => (pos && Date.now() - pos.zeit < FRISCH ? pos : null);
  async function sucheUm(o, km) {
    const meins = ++gang, wartete = naehe;
    naehe = '';
    try { const neu = await hole(o, km); if (meins !== gang) return false; uebernimm({ ...neu, ort: o.ort }); } catch (e) { melde(e.message); if (wartete) zeichne(); return false; }
    return true;
  }
  // Gesucht wird um die nächste Tankstelle aus dem Verzeichnis. Was davon in der Nähe liegt, rechnet das Gerät selbst aus.
  async function inDerNaehe(schon = null, selbst = false) {
    const meins = ++gang, sage = t => { naehe = t; nachher(); }, melden = t => { if (!el.hidden) melde(t); };
    vonSelbst = selbst;
    if (!schon) { naehe = 'Dein Standort wird bestimmt.'; zeichne(); }
    const hier = schon ?? await frageStandort(undefined, ORTUNG);
    if (meins !== gang) return;
    if (!hier) { melden('Der Standort ist nicht verfügbar oder zu ungenau. Prüfe die Ortungsdienste für Safari-Websites.'); sage(''); return; }
    const liste = await app.tankstellen(), o = suchpunkt(liste, hier);
    if (meins !== gang) return;
    if (!o) { melden(liste.length ? 'In deiner Nähe ist keine Tankstelle bekannt.' : KEIN_VERZEICHNIS); sage(''); return; }
    try {
      // Liegt ein Favorit außerhalb des Suchkreises (1 km Rand, der Dienst rundet den Mittelpunkt), bringt die Umgebung seinen Preis nicht mit. Dann gehört die Minute den Favoriten, die Umgebung kommt danach.
      if (selbst && !schon && faellig() && !p.einstellungen().tankstellen.every(t => entfernung(o, t) < KREIS - 1)) throw new Geduld(60);
      const neu = await hole(o, KREIS, hier, UMKREIS);
      if (meins !== gang) return;
      pos = { ...hier, zeit: schon?.zeit ?? Date.now() }; ziel = 'umkreis'; gewaehlt = null;
      uebernimm({ ...neu, ort: '', nah: true });
    } catch (e) {
      if (meins !== gang) return;
      if (e instanceof Geduld) {
        const zeit = Date.now();
        setTimeout(() => { if (meins === gang) inDerNaehe({ zeit, ...hier }, selbst); }, e.sekunden * 1000 + 300);
        sage('Der Preisdienst erlaubt eine Anfrage je Minute. Deine Umgebung kommt gleich von selbst.');
      } else { melden(e.message); sage(''); }
      return;
    }
    sage('');
    if (!umkreis.liste.length) melden(`Im Umkreis von ${UMKREIS} km ist keine Tankstelle gemeldet.`);
    else if (art === 'liste' && !selbst) el.querySelector('#umkreis')?.scrollIntoView({ block: 'nearest' });
  }
  // Solange nichts gewählt ist, steht der Knopf aus dem Kopf auch ausgeschrieben da.
  const wartezeile = () => h('p', { class: 'hilfe', role: 'status' }, naehe);
  const naehesuche = (gross = false) => [gross ? h('button', { type: 'button', class: 'neben', onclick: () => inDerNaehe() }, 'In meiner Nähe') : '', naehe && !vonSelbst ? wartezeile() : ''];
  function ortssuche() {
    return ortsfeld(() => app.tankstellen(), { name: 'ort', placeholder: 'Ort', 'aria-label': 'Ort suchen', value: umkreis?.ort ?? '' }, async o => {
      if (await sucheUm(o, UMKREIS)) { ziel = 'umkreis'; gewaehlt = null; zeichne(); }
    });
  }
  const nimm = s => { try { p.waehle(s); } catch (e) { melde(e.message); return; } geaendert(); aktualisiere(); };

  const wahl = h('div', { 'aria-live': 'polite' });
  const karte = erzeugeKarte({ waehle: id => { gewaehlt = id; fuelleKarte(); }, dazu: [h('button', { type: 'button', class: 'klein', onclick: hierSuchen }, 'Hier suchen')] });
  // Gesucht wird um die nächste Tankstelle aus dem Verzeichnis, nie um den Standort des Geräts.
  async function hierSuchen() {
    const mitte = karte.mitte(), o = naechste(await app.tankstellen(), mitte);
    if (!o) { melde(KEIN_VERZEICHNIS); return; }
    if (entfernung(mitte, o) > WEITESTENS) { melde('Hier ist keine Tankstelle in der Nähe bekannt.'); return; }
    if (!await sucheUm({ ort: o.ort ?? o.name, lat: o.lat, lon: o.lon }, karte.weite())) return;
    if (!umkreis.liste.length) melde('Hier sind keine Tankstellen gemeldet.');
    ziel = null; zeichne();
  }
  const fern = s => (umkreis?.nah && s.weg !== undefined ? `${fmt(s.weg, 1)} km` : '');
  function stift(s, min) {
    const mit = p.schluessel(), w = wert(s), z = zahlt(s), ab = w && z < w, gut = w && z === min, stand = !mit ? fern(s) : w ? `${fmt(w, 3)} €` : s.offen === false ? 'geschlossen' : 'kein Preis';
    return { id: s.id, lat: s.lat, lon: s.lon, rang: gut ? 0 : s.gemerkt ? 1 : 2 + (z ?? 9), art: [gut ? 'guenstig' : '', s.gemerkt ? 'gemerkt' : ''], titel: [s.name, stand, ab ? `mit Rabatt ${fmt(z, 3)} €` : '', gut ? 'am günstigsten' : '', s.gemerkt ? 'ausgewählt' : ''].filter(Boolean).join(', '),
      inhalt: [schild(s), w ? preisZahl(w) : mit ? h('span', { class: 'ohne' }, '–') : '', s.gemerkt ? h('span', { class: 'stern', 'aria-hidden': 'true' }, '★') : '', ab ? h('span', { class: 'abzug', 'aria-hidden': 'true' }, `−${cent(rabatt(s))} ct`) : ''] };
  }
  function fuelleKarte() {
    const l = alle(), mit = p.schluessel(), min = Math.min(...l.map(s => zahlt(s) ?? Infinity));
    karte.standort(meinPunkt());
    karte.zeige(l.map(s => stift(s, min)), gewaehlt);
    const s = l.find(x => x.id === gewaehlt);
    wahl.replaceChildren(s
      ? h('div', { class: 'kartenwahl' }, schild(s), werknopf(s, h('strong', {}, s.name), h('span', {}, [s.strasse, s.ort, fern(s)].filter(Boolean).join(', '))), mit ? anzeige(s) : '',
        mit ? h('button', { type: 'button', class: 'klein', onclick: () => (s.gemerkt ? oeffne(s) : nimm(s)) }, s.gemerkt ? 'Einzelheiten' : 'Auswählen') : routeLink(s))
      : h('p', { class: 'hilfe' }, umkreis?.nah && meinPunkt() ? 'Der blaue Punkt bist du. Tippe auf ein Schild.' : l.length ? 'Tippe auf ein Schild.' : 'Tippe oben auf den Standortpfeil oder verschiebe die Karte und tippe auf „Hier suchen“.'));
  }
  function zeigeKarte() {
    const l = alle();
    // In der Nähe zählen die nächsten paar und der Standort, gerundet: So verrät der Ausschnitt nur die Gegend.
    const auswahl = ziel === 'umkreis' && umkreis?.liste.length ? (umkreis.nah && pos ? [...umkreis.liste.slice(0, KARTE_NAH), grob(pos)] : umkreis.liste) : l;
    if (ziel) { karte.passe(auswahl); if (l.length) ziel = null; }
    fuelleKarte();
  }
  const routeLink = s => h('a', { class: 'klein', target: '_blank', rel: 'noopener', href: route(s) }, 'Route');
  function umkreisListe() {
    const { tankstellen } = p.einstellungen(), mit = p.schluessel();
    const teile = [h('h2', {}, 'Tankstellen im Umkreis'), ...ortssuche(), umkreis?.nah ? h('p', { class: 'hilfe' }, `Tankstellen bis ${UMKREIS} km um deinen Standort${mit ? '' : ', aus dem Verzeichnis und ohne Preise'}.`) : '', naehe && vonSelbst ? wartezeile() : ''];
    if (umkreis) {
      const marken = [...new Set(umkreis.liste.map(s => markeVon(s.marke, s.name).text))].sort();
      const wahl = h('select', { 'aria-label': 'Marke', onchange: e => { markeNur = e.target.value; zeichne(); } }, h('option', { value: '' }, 'alle Marken'), marken.map(m => h('option', { value: m, selected: m === markeNur }, m)));
      const reihe = h('select', { 'aria-label': 'Reihenfolge', onchange: e => { ordnung = e.target.value; zeichne(); } }, [['preis', 'nach Preis'], ['weg', 'nach Entfernung']].map(([k, t]) => h('option', { value: k, selected: k === ordnung }, t)));
      const l = umkreis.liste.filter(s => !markeNur || markeVon(s.marke, s.name).text === markeNur).sort((a, b) => (!mit || ordnung === 'weg' ? a.weg - b.weg : (zahlt(a) ?? 9) - (zahlt(b) ?? 9) || a.weg - b.weg));
      teile.push(h('div', { class: 'filter' }, wahl, mit ? reihe : ''), h('ul', { class: 'umkreis' }, (ganz ? l : l.slice(0, ERSTE)).map(s => h('li', {}, schild(s), werknopf(s, h('strong', {}, s.name), h('span', {}, `${[s.strasse, s.ort].filter(Boolean).join(', ')}, ${fmt(s.weg, 1)} km`)), ...(!mit ? [routeLink(s)] : [anzeige(s),
        tankstellen.some(t => t.id === s.id) ? h('span', { class: 'dabei' }, 'ausgewählt') : h('button', { type: 'button', class: 'klein', onclick: () => nimm(s) }, 'Anzeigen')])))));
      if (!ganz && l.length > ERSTE) teile.push(h('button', { type: 'button', class: 'neben', onclick() { ganz = true; zeichne(); } }, `Alle ${l.length} zeigen`));
    }
    teile.push(h('p', { class: 'hilfe' }, mit ? 'Dein Standort bleibt auf dem Gerät. Der Preisdienst erfährt nur, um welche Tankstelle herum gesucht wird.' : 'Tankstellen: © OpenStreetMap-Mitwirkende. Dein Standort bleibt auf dem Gerät.'));
    return h('div', { class: 'feldgruppe', id: 'umkreis' }, teile);
  }
  // Übergang, solange der Schlüssel fehlt: Die App öffnet die Liste nur im Browser und ruft selbst nichts ab.
  function preisliste() {
    const o = p.ort(), so = p.einstellungen().sorte;
    if (o && entwurf === null) {
      return h('div', { class: 'feldgruppe' }, h('h2', {}, 'Bis dahin: Preisliste im Browser'),
        h('a', { class: 'haupt knopf', target: '_blank', rel: 'noopener noreferrer', href: adresse(o, so) }, `${SORTEN[so]} um ${o.ort} ansehen`),
        h('button', { type: 'button', class: 'neben', onclick() { entwurf = `${o.plz} ${o.ort}`; zeichne(); } }, 'Ort ändern'),
        h('p', { class: 'hilfe' }, 'Öffnet benzinpreis-aktuell.de mit Tankstellen im Umkreis von 10 km. Die Seite sieht dabei deine IP-Adresse und den Ort. Sobald der Schlüssel eingetragen ist, löscht die App den Ort und nutzt nur noch Tankerkönig.'));
    }
    const feld = h('input', { name: 'preisort', autocomplete: 'off', placeholder: 'z. B. 10115 Berlin', value: entwurf ?? '' });
    feld.addEventListener('input', () => { entwurf = feld.value; });
    const merke = () => { try { p.setzeOrt(feld.value); } catch (e) { melde(e.message); return; } entwurf = null; zeichne(); };
    return h('div', { class: 'feldgruppe' }, h('h2', {}, 'Bis dahin: Preisliste im Browser'),
      h('label', { class: 'feld' }, h('span', {}, 'Postleitzahl und Ort'), feld), h('button', { type: 'button', class: 'neben', onclick: merke }, 'Ort merken'),
      h('p', { class: 'hilfe' }, 'Damit öffnest du die öffentliche Preisliste von benzinpreis-aktuell.de. Der Ort bleibt auf diesem Gerät.'));
  }
  const knopf = onclick => h('button', { type: 'button', class: 'symbolknopf', onclick });
  const schalter = knopf(() => { art = art === 'karte' ? 'liste' : 'karte'; zeichne(); }), nah = knopf(() => { if (art === 'strecke') art = 'liste'; inDerNaehe(); });
  const unterwegs = knopf(() => { art = art === 'strecke' ? 'liste' : 'strecke'; zeichne(); });
  nah.replaceChildren(symbol('nah'), nurVorlesen('In meiner Nähe'));
  unterwegs.replaceChildren(symbol('strecke'), nurVorlesen('Strecke'));
  function zeigeSchalter() {
    const [bild, text] = art === 'karte' ? ['liste', 'Liste'] : ['karte', 'Karte'];
    schalter.replaceChildren(symbol(bild), nurVorlesen(text));
    unterwegs.setAttribute('aria-pressed', String(art === 'strecke'));
  }
  // Die angewählte Zeile (Tastatur) bleibt angewählt, auch wenn sie neu entsteht.
  function behalteFokus(f) {
    const fokus = [...knoepfe].find(([, k]) => k === document.activeElement)?.[0];
    f();
    if (fokus) knoepfe.get(fokus).focus({ preventScroll: true });
  }
  const zeichne = () => { if (!el.hidden) behalteFokus(baue); };
  function baue() {
    const { tankstellen, sorte: lieb } = p.einstellungen(), stand = p.stand();
    if (lieb !== bevorzugt) { bevorzugt = lieb; schau = null; }
    if (umkreis && umkreis.quelle !== quelle()) { uebernimm(null); gewaehlt = null; pos = null; gang++; naehe = ''; ziel = 'alle'; }
    zeigeSchalter();
    const ortskarte = () => h('div', { class: 'feldgruppe' }, h('h2', {}, 'Ort auf der Karte zeigen'), ...ortssuche());
    const kartenhinweis = h('p', { class: 'hilfe' }, 'Die Kartenbilder lädt die App von OpenStreetMap. Der Dienst sieht dabei den gezeigten Ausschnitt und deine IP-Adresse, nicht deinen genauen Standort.');
    if (!p.schluessel()) {
      const einrichten = [h('div', { class: 'feldgruppe' }, h('h2', {}, 'Preise einrichten'), h('p', {}, 'Für Live-Preise braucht die App deinen kostenlosen Schlüssel von Tankerkönig.'), h('button', { type: 'button', class: 'haupt', onclick: app.einstellungen }, 'Schlüssel eintragen')), preisliste()];
      el.replaceChildren(...(art === 'strecke' ? [] : naehesuche(true)), ...(art === 'karte' ? [karte.el, wahl, ortskarte(), ...einrichten, kartenhinweis] : art === 'strecke' ? einrichten : [umkreisListe(), ...einrichten]));
      if (art === 'karte') zeigeKarte();
      return;
    }
    entwurf = null;
    const sorten = h('div', { class: 'sorten', role: 'group', 'aria-label': 'Kraftstoff' }, Object.entries(SORTEN).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === sorte()), onclick() { schau = k === lieb ? null : k; beste = null; zeichne(); stimme(); } }, t)));
    const fehler = lauf.fehler(), alt = stand ? ` Preise vom ${zeitText(stand.zeit)}.`.replace(/vom (?=\d\d:)/, 'von ') : '';
    const standZeile = tankstellen.length ? h('div', { class: 'preisstand' }, h('span', { class: fehler ? 'achtung' : '' }, fehler ? fehler + alt : stand ? `Stand ${zeitText(stand.zeit)}, aktualisiert sich alle 5 Minuten` : 'Preise werden geladen'), h('button', { type: 'button', class: 'klein', onclick: () => aktualisiere(true) }, 'Aktualisieren')) : '';
    const nachweis = h('p', { class: 'hilfe' }, 'Preise: Markttransparenzstelle für Kraftstoffe über Tankerkönig (CC BY 4.0).');
    if (art === 'strecke') {
      el.replaceChildren(sorten, strecke.el, nachweis, kartenhinweis);
      strecke.zeichne();
      return;
    }
    if (art === 'karte') {
      el.replaceChildren(sorten, ...naehesuche(!tankstellen.length), karte.el, wahl, standZeile, ortskarte(), nachweis, kartenhinweis);
      zeigeKarte();
      return;
    }
    const oben = tankstellen.length ? [...rat(), tafel(), standZeile] : [h('p', { class: 'hilfe' }, 'Tippe auf „In meiner Nähe“ oder suche unten einen Ort. Dann wähle bis zu zehn Tankstellen für die Anzeige.')];
    el.replaceChildren(sorten, ...naehesuche(!tankstellen.length), ...oben, umkreisListe(), tankstellen.length ? besteTankstelle() : '', nachweis);
  }
  const stimme = () => app.zeigeLage?.(lauf.lage(sorte()), sorte());
  // Im Hintergrund nie neu zeichnen, während jemand tippt oder auswählt.
  const tippt = () => el.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement?.tagName?.toUpperCase());
  // Ein Ergebnis, auf das jemand wartet, kommt nach dem Tippen.
  const nachher = () => { if (tippt()) setTimeout(nachher, 1000); else zeichne(); };
  const leise = () => { if (!tippt() && !karte.zieht() && !strecke.zieht()) zeichne(); };
  const sichtbar = () => !el.hidden && document.visibilityState === 'visible';
  const strecke = erzeugeStrecke({ app, keinVerzeichnis: KEIN_VERZEICHNIS, sichtbar: () => sichtbar() && art === 'strecke', zahlt, anzeige, schild, werknopf, oeffne, routeLink, stift, behalteFokus });
  // Die eine Anfrage je Minute gehört der Streckensuche, solange sie läuft.
  const faellig = () => !strecke.sucht() && lauf.faellig();
  setInterval(() => { if (sichtbar() && faellig()) aktualisiere(); }, 30000);
  lauf.beobachte(() => { if (!el.hidden) leise(); });
  return {
    el, kopf: [schalter, nah, unterwegs], sorte, belegt: strecke.belegt,
    // Wer von außen zu den Preisen kommt, will seine Tankstellen sehen.
    zeigeFavoriten() { if (art === 'strecke') { art = 'liste'; zeichne(); } },
    // Beim Öffnen kommt die Umgebung von selbst. Was keine fünf Minuten alt ist, bleibt stehen.
    vonSelbst() {
      if (art === 'strecke' || naehe || (umkreis && Date.now() - umkreis.zeit < NEU_NACH)) return;
      lauf.erst(inDerNaehe(null, true));
    },
    // Auf Start läuft die Suche weiter, dort stehen dieselben Preise.
    verlassen(nach) {
      if (nach !== 'start') { pos = null; naehe = ''; gang++; }
      if (schau) { schau = null; stimme(); }
    },
    aktualisiere() {
      if (el.hidden) return;
      leise();
      lauf.ladeDropbox();
      if (faellig()) aktualisiere();
    },
  };
}
