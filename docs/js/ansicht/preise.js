// Ansicht „Preise“: drei gewählte Tankstellen mit Live-Preisen als Liste oder Karte, Empfehlung, beste Tankstelle und Umkreis.
import { naechste } from '../kern/karte.js';
import { kennzahlen } from '../kern/kennzahlen.js';
import { logosLesen, markeVon } from '../kern/marken.js';
import { empfehlung, entfernung, orteZu, rechne, SORTEN } from '../kern/preise.js';
import { adresse } from '../kern/preisliste.js';
import { grob, suchpunkt, umgebung } from '../kern/umgebung.js';
import { fmt, leseZahl } from '../kern/zahl.js';
import { Geduld } from '../preise.js';
import { frageStandort } from '../tankstellen.js';
import { blatt, h, melde, preis } from './dom.js';
import { erzeugeKarte } from './karte.js';

const ALLE = 5 * 60000, TAG = 864e5, UMKREIS = 10, WEITESTENS = 25, ANNAHME_VERBRAUCH = 7;
// Um die nächste Tankstelle wird immer gleich weit gesucht: Ein Umkreis nach Abstand verriete, wie weit das Gerät von ihr weg ist.
const KREIS = 15, ERSTE = 10, KARTE_NAH = 10, ORTUNG = 20000, FRISCH = 10 * 60000;
const KEIN_VERZEICHNIS = 'Das Verzeichnis der Tankstellen fehlt. Bitte mit Internet neu öffnen.';
const route = s => `https://maps.apple.com/?daddr=${s.lat},${s.lon}&dirflg=d`;
const tag = ms => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const uhr = ms => `${tag(ms) === tag(Date.now()) ? '' : `${tag(ms)}, `}${new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
const euro = x => `${fmt(x, 2)} €`;

export function ansichtPreise(app) {
  const p = app.preise, el = h('section', { id: 'preise', class: 'ansicht', hidden: true });
  let fehler = '', logos = {}, verlauf = [], umkreis = null, ordnung = 'preis', markeNur = '', beste = null, laeuft = false, geladen = 0;
  let schau = null, bevorzugt = p.einstellungen().sorte, art = 'liste', gewaehlt = null, ziel = 'alle', entwurf = null;
  // Der Standort steht nur hier im Arbeitsspeicher und nur, solange die Ansicht offen ist. „gang“ verwirft Antworten, die zu spät kommen.
  let pos = null, gang = 0, naehe = '', ganz = false;

  // Die Knöpfe oben zeigen nur vorübergehend eine andere Sorte, gespeichert ist die bevorzugte aus den Einstellungen.
  const sorte = () => schau ?? p.einstellungen().sorte;
  const schild = s => {
    const m = markeVon(s.marke, s.name), bild = logos[m.art];
    return bild ? h('span', { class: 'logo' }, h('img', { src: bild, alt: m.text })) : h('span', { class: `logo schild ${m.art}` }, m.text);
  };
  // Frisch gewählt: bis zur nächsten Abfrage gilt der Preis aus der Umkreisliste.
  const nurPreise = s => (s ? { offen: s.offen, e5: s.e5, e10: s.e10, diesel: s.diesel } : { offen: null });
  const mitPreis = t => ({ ...t, ...(p.stand()?.preise[t.id] ?? nurPreise(umkreis?.liste.find(s => s.id === t.id))) });
  const favoriten = () => p.einstellungen().tankstellen.map(mitPreis);
  // Mit Schlüssel gilt nur Tankerkönig, ohne nur das Verzeichnis.
  const quelle = () => (p.schluessel() ? 'preise' : 'verzeichnis');
  const alle = () => { if (!p.schluessel()) return umkreis?.liste ?? []; const fav = favoriten(); return [...fav.map(s => ({ ...s, gemerkt: true })), ...(umkreis?.liste ?? []).filter(s => !fav.some(f => f.id === s.id))]; };
  // Der Umkreis nennt auch Preise geschlossener Tankstellen. Dort kann gerade niemand tanken, also zählen sie nicht.
  const wert = s => (s.offen === false ? null : s[sorte()] ?? null);
  const anzeige = s => (wert(s) ? preis(wert(s)) : h('span', { class: 'ohne' }, s.offen === false ? 'geschlossen' : '–'));

  async function aktualisiere(laut = false) {
    if (laeuft) return;
    laeuft = true;
    const vorher = p.stand()?.zeit;
    try {
      const neu = await p.aktualisiere();
      if (neu?.zeit !== vorher) fehler = '';
      if (laut) melde(neu?.zeit !== vorher ? 'Preise aktualisiert.' : 'Die Preise sind noch keine Minute alt.');
    } catch (e) { fehler = e.message; } finally { laeuft = false; }
    leise();
  }
  async function ladeDropbox() {
    if (!app.eingerichtet() || Date.now() - geladen < ALLE) return;
    geladen = Date.now();
    try {
      await p.teile(app.dropbox);
      verlauf = await p.verlauf(app.dropbox);
      const alt = await app.speicher.hole('logos');
      if (app.dropbox.verbunden() && !(Date.now() - alt?.zeit < TAG)) {
        const d = await app.dropbox.lade('/Logos/logos.json');
        if (d) await app.speicher.setze('logos', { zeit: Date.now(), logos: logosLesen(JSON.parse(new TextDecoder().decode(d.bytes))) });
      }
    } catch { /* Preise gehen auch ohne Dropbox */ }
    logos = (await app.speicher.hole('logos').catch(() => null))?.logos ?? logos;
    leise();
  }
  const geaendert = () => { geladen = 0; beste = null; zeichne(); ladeDropbox(); };

  function details(s) {
    const alarm = h('input', { inputmode: 'decimal', name: 'alarm', autocomplete: 'off', value: s.alarm ? fmt(s.alarm, 3) : '', placeholder: 'z. B. 1,659' });
    const rabatt = h('input', { inputmode: 'decimal', name: 'rabatt', autocomplete: 'off', value: s.rabatt ? fmt(s.rabatt, 1) : '', placeholder: 'z. B. 1' });
    const nimm = (feld, name, min, max, was) => { const t = feld.value.trim(), x = t ? leseZahl(t) : null; if (t && !(x >= min && x <= max)) { melde(`${was} passt nicht.`); return; } p.aendere(s.id, { [name]: x }); geaendert(); };
    alarm.addEventListener('change', () => nimm(alarm, 'alarm', 0.5, 4, 'Der Wunschpreis'));
    rabatt.addEventListener('change', () => nimm(rabatt, 'rabatt', 0, 30, 'Der Rabatt'));
    const d = blatt(s.name, [
      h('section', {}, h('p', {}, [s.strasse, s.ort].filter(Boolean).join(', ')), h('a', { class: 'haupt knopf', target: '_blank', rel: 'noopener', href: route(s) }, 'Route in Karten öffnen')),
      h('section', {}, h('h3', {}, 'Preisalarm'), h('label', { class: 'feld' }, h('span', {}, `Melden, wenn ${SORTEN[p.einstellungen().sorte]} höchstens so viel kostet (€/l)`), alarm),
        h('p', { class: 'hilfe' }, 'Der Helfer auf dem Mac prüft alle 15 Minuten, solange der Mac wach ist, und meldet sich höchstens einmal am Tag je Tankstelle.')),
      h('section', {}, h('h3', {}, 'Rabattkarte'), h('label', { class: 'feld' }, h('span', {}, 'Rabatt in Cent je Liter'), rabatt), h('p', { class: 'hilfe' }, 'Zählt bei „Beste Tankstelle“ mit.')),
      h('section', {}, h('button', { type: 'button', class: 'neben', onclick() { p.entferne(s.id); d.close(); geaendert(); } }, 'Aus der Anzeige entfernen')),
    ]);
  }
  function tafel() {
    const so = sorte(), l = favoriten(), min = Math.min(...l.map(s => s[so] ?? Infinity));
    return h('div', { class: 'tafel' }, l.map(s => h('button', { type: 'button', class: 'tafel-zeile', onclick: () => details(s) }, schild(s),
      h('span', { class: 'wer' }, h('strong', {}, s.name), h('span', {}, [s.strasse, s.ort].filter(Boolean).join(', ')), s[so] && s[so] === min && l.length > 1 ? h('em', {}, 'am günstigsten') : s.alarm ? h('span', {}, `Alarm ab ${fmt(s.alarm, 3)} €`) : null), anzeige(s))));
  }
  function rat() {
    const so = sorte(), s = favoriten().filter(x => x.offen && x[so]).sort((a, b) => a[so] - b[so])[0];
    if (!s) return null;
    const r = empfehlung(verlauf, s.id, so, new Date(), s[so]);
    const text = { 'zu-wenig': `Für eine Empfehlung sammelt der Helfer auf dem Mac noch Preise (${r.tage} von ${r.noetig} Tagen).`, unklar: 'Für diese Uhrzeit gibt es noch keinen Verlauf.', jetzt: `Jetzt tanken: Bei ${s.name} wird es heute voraussichtlich nicht günstiger.`, warten: `Warten lohnt sich: ab ${r.stunde} Uhr voraussichtlich ${r.preis ? fmt(r.preis, 3) : ''} € bei ${s.name} (geschätzt).` }[r.art];
    return h('div', { class: 'feldgruppe' }, h('h2', {}, 'Wann tanken'), h('p', { class: r.art === 'warten' || r.art === 'jetzt' ? '' : 'hilfe' }, text));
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
      beste?.length ? h('ol', { class: 'beste' }, beste.map((b, i) => h('li', {}, schild(b), h('span', { class: 'wer' }, h('strong', {}, b.name), h('span', {}, `etwa ${fmt(b.km, 1)} km, ${euro(b.kosten)} mit Fahrt`), i === 0 && b.ersparnis >= 0.01 ? h('em', {}, `spart ${euro(b.ersparnis)} gegenüber ${b.gegen}`) : null)))) : beste ? h('p', { class: 'hilfe' }, 'Gerade ist keine Tankstelle mit Preis geöffnet.') : null,
      h('button', { type: 'button', class: 'neben', onclick: findeBeste }, 'Berechnen'),
      h('p', { class: 'hilfe' }, `Preis, Rabatt und Hin- und Rückweg mit ${fmt(v ?? ANNAHME_VERBRAUCH, 1)} l/100 km${v ? '' : ' (angenommen)'}. Entfernungen sind geschätzt. Dein Standort bleibt auf dem Gerät.`));
  }
  const ausVerzeichnis = ({ name, ort, lat, lon, weg }) => ({ id: `${lat}/${lon}`, name, marke: '', strasse: '', ort: ort ?? '', lat, lon, offen: null, weg });
  // ab: von hier zählt die Entfernung, bis: was weiter weg ist, fällt weg.
  async function hole(o, km, ab = o, bis = Infinity) {
    const q = quelle();
    return { quelle: q, liste: q === 'preise' ? umgebung(await p.umkreis(o, km), ab, bis) : umgebung(await app.tankstellen(), ab, Math.min(km, bis)).map(ausVerzeichnis) };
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
  async function inDerNaehe(schon = null) {
    const meins = ++gang, sage = t => { naehe = t; nachher(); };
    if (!schon) { naehe = 'Dein Standort wird bestimmt.'; zeichne(); }
    const hier = schon ?? await frageStandort(undefined, ORTUNG);
    if (meins !== gang) return;
    if (!hier) { melde('Der Standort ist nicht verfügbar oder zu ungenau. Prüfe die Ortungsdienste für Safari-Websites.'); sage(''); return; }
    const liste = await app.tankstellen(), o = suchpunkt(liste, hier);
    if (meins !== gang) return;
    if (!o) { melde(liste.length ? 'In deiner Nähe ist keine Tankstelle bekannt.' : KEIN_VERZEICHNIS); sage(''); return; }
    try {
      const neu = await hole(o, KREIS, hier, UMKREIS);
      if (meins !== gang) return;
      pos = { ...hier, zeit: schon?.zeit ?? Date.now() }; ziel = 'umkreis'; gewaehlt = null;
      uebernimm({ ...neu, ort: '', nah: true });
    } catch (e) {
      if (meins !== gang) return;
      if (e instanceof Geduld) {
        const zeit = Date.now();
        setTimeout(() => { if (meins === gang) inDerNaehe({ zeit, ...hier }); }, e.sekunden * 1000 + 300);
        sage('Der Preisdienst erlaubt eine Anfrage je Minute. Deine Umgebung kommt gleich von selbst.');
      } else { melde(e.message); sage(''); }
      return;
    }
    sage('');
    if (!umkreis.liste.length) melde(`Im Umkreis von ${UMKREIS} km ist keine Tankstelle gemeldet.`);
    else if (art === 'liste') el.querySelector('#umkreis')?.scrollIntoView({ block: 'nearest' });
  }
  const naehesuche = () => [h('button', { type: 'button', class: 'neben', onclick: () => inDerNaehe() }, 'In meiner Nähe'), naehe ? h('p', { class: 'hilfe', role: 'status' }, naehe) : ''];
  function ortssuche() {
    const treffer = h('div', { class: 'treffer-liste' });
    const suche = h('input', { type: 'search', name: 'ort', autocomplete: 'off', placeholder: 'Ort', 'aria-label': 'Ort suchen', value: umkreis?.ort ?? '' });
    suche.addEventListener('input', async () => {
      const orte = orteZu(await app.tankstellen(), suche.value);
      treffer.replaceChildren(...(!orte.length && suche.value.trim().length > 1 ? [h('p', { class: 'hilfe' }, 'Kein Ort mit diesem Anfang gefunden.')] : []), ...orte.map(o => h('button', { type: 'button', class: 'neben', async onclick() {
        if (await sucheUm(o, UMKREIS)) { ziel = 'umkreis'; gewaehlt = null; zeichne(); }
      } }, o.ort)));
    });
    return [suche, treffer];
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
  function fuelleKarte() {
    const l = alle(), mit = p.schluessel(), min = Math.min(...l.map(s => wert(s) ?? Infinity));
    const fern = s => (umkreis?.nah && s.weg !== undefined ? `${fmt(s.weg, 1)} km` : '');
    karte.standort(meinPunkt());
    karte.zeige(l.map(s => {
      const w = wert(s), gut = w && w === min, stand = !mit ? fern(s) : w ? `${fmt(w, 3)} €` : s.offen === false ? 'geschlossen' : 'kein Preis';
      return { id: s.id, lat: s.lat, lon: s.lon, rang: gut ? 0 : s.gemerkt ? 1 : 2 + (w ?? 9), art: [gut ? 'guenstig' : '', s.gemerkt ? 'gemerkt' : ''], titel: [s.name, stand, gut ? 'am günstigsten' : '', s.gemerkt ? 'ausgewählt' : ''].filter(Boolean).join(', '),
        inhalt: [schild(s), w ? preis(w) : mit ? h('span', { class: 'ohne' }, '–') : '', s.gemerkt ? h('span', { class: 'stern', 'aria-hidden': 'true' }, '★') : ''] };
    }), gewaehlt);
    const s = l.find(x => x.id === gewaehlt);
    wahl.replaceChildren(s
      ? h('div', { class: 'kartenwahl' }, schild(s), h('span', { class: 'wer' }, h('strong', {}, s.name), h('span', {}, [s.strasse, s.ort, fern(s)].filter(Boolean).join(', '))), mit ? anzeige(s) : '',
        mit ? h('button', { type: 'button', class: 'klein', onclick: () => (s.gemerkt ? details(s) : nimm(s)) }, s.gemerkt ? 'Einzelheiten' : 'Auswählen') : routeLink(s))
      : h('p', { class: 'hilfe' }, umkreis?.nah && meinPunkt() ? 'Der blaue Punkt bist du. Tippe auf ein Schild.' : l.length ? 'Tippe auf ein Schild.' : 'Tippe auf „In meiner Nähe“ oder verschiebe die Karte und tippe auf „Hier suchen“.'));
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
    const teile = [h('h2', {}, 'Tankstellen im Umkreis'), ...ortssuche(), umkreis?.nah ? h('p', { class: 'hilfe' }, `Tankstellen bis ${UMKREIS} km um deinen Standort${mit ? '' : ', aus dem Verzeichnis und ohne Preise'}.`) : ''];
    if (umkreis) {
      const marken = [...new Set(umkreis.liste.map(s => markeVon(s.marke, s.name).text))].sort();
      const wahl = h('select', { 'aria-label': 'Marke', onchange: e => { markeNur = e.target.value; zeichne(); } }, h('option', { value: '' }, 'alle Marken'), marken.map(m => h('option', { value: m, selected: m === markeNur }, m)));
      const reihe = h('select', { 'aria-label': 'Reihenfolge', onchange: e => { ordnung = e.target.value; zeichne(); } }, [['preis', 'nach Preis'], ['weg', 'nach Entfernung']].map(([k, t]) => h('option', { value: k, selected: k === ordnung }, t)));
      const l = umkreis.liste.filter(s => !markeNur || markeVon(s.marke, s.name).text === markeNur).sort((a, b) => (!mit || ordnung === 'weg' ? a.weg - b.weg : (wert(a) ?? 9) - (wert(b) ?? 9) || a.weg - b.weg));
      teile.push(h('div', { class: 'filter' }, wahl, mit ? reihe : ''), h('ul', { class: 'umkreis' }, (ganz ? l : l.slice(0, ERSTE)).map(s => h('li', {}, schild(s), h('span', { class: 'wer' }, h('strong', {}, s.name), h('span', {}, `${[s.strasse, s.ort].filter(Boolean).join(', ')}, ${fmt(s.weg, 1)} km`)), ...(!mit ? [routeLink(s)] : [anzeige(s),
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
  function zeichne() {
    const { tankstellen, sorte: lieb } = p.einstellungen(), stand = p.stand();
    if (lieb !== bevorzugt) { bevorzugt = lieb; schau = null; }
    if (umkreis && umkreis.quelle !== quelle()) { uebernimm(null); gewaehlt = null; pos = null; gang++; naehe = ''; ziel = 'alle'; }
    const schalter = h('div', { class: 'sorten', role: 'group', 'aria-label': 'Darstellung' }, [['liste', 'Liste'], ['karte', 'Karte']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === art), onclick() { art = k; zeichne(); } }, t)));
    const ortskarte = () => h('div', { class: 'feldgruppe' }, h('h2', {}, 'Ort auf der Karte zeigen'), ...ortssuche());
    const kartenhinweis = h('p', { class: 'hilfe' }, 'Die Kartenbilder lädt die App von OpenStreetMap. Der Dienst sieht dabei den gezeigten Ausschnitt und deine IP-Adresse, nicht deinen genauen Standort.');
    if (!p.schluessel()) {
      const einrichten = [h('div', { class: 'feldgruppe' }, h('h2', {}, 'Preise einrichten'), h('p', {}, 'Für Live-Preise braucht die App deinen kostenlosen Schlüssel von Tankerkönig.'), h('button', { type: 'button', class: 'haupt', onclick: app.einstellungen }, 'Schlüssel eintragen')), preisliste()];
      el.replaceChildren(schalter, ...naehesuche(), ...(art === 'karte' ? [karte.el, wahl, ortskarte(), ...einrichten, kartenhinweis] : [umkreisListe(), ...einrichten]));
      if (art === 'karte') zeigeKarte();
      return;
    }
    entwurf = null;
    const sorten = h('div', { class: 'sorten', role: 'group', 'aria-label': 'Kraftstoff' }, Object.entries(SORTEN).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === sorte()), onclick() { schau = k === lieb ? null : k; beste = null; zeichne(); } }, t)));
    const standZeile = tankstellen.length ? h('div', { class: 'preisstand' }, h('span', { class: fehler ? 'achtung' : '' }, fehler ? `${fehler}${stand ? ` Preise vom ${uhr(stand.zeit)}.`.replace(/vom (?=\d\d:)/, 'von ') : ''}` : stand ? `Stand ${uhr(stand.zeit)}, aktualisiert sich alle 5 Minuten` : 'Preise werden geladen'), h('button', { type: 'button', class: 'klein', onclick: () => aktualisiere(true) }, 'Aktualisieren')) : '';
    const nachweis = h('p', { class: 'hilfe' }, 'Preise: Markttransparenzstelle für Kraftstoffe über Tankerkönig (CC BY 4.0).');
    if (art === 'karte') {
      el.replaceChildren(sorten, schalter, ...naehesuche(), karte.el, wahl, standZeile, ortskarte(), nachweis, kartenhinweis);
      zeigeKarte();
      return;
    }
    const kopf = tankstellen.length ? [tafel(), standZeile] : [h('p', { class: 'hilfe' }, 'Tippe auf „In meiner Nähe“ oder suche unten einen Ort. Dann wähle bis zu drei Tankstellen für die Anzeige.')];
    el.replaceChildren(sorten, schalter, ...naehesuche(), ...kopf, tankstellen.length ? rat() ?? '' : '', tankstellen.length ? besteTankstelle() : '', umkreisListe(), nachweis);
  }
  // Im Hintergrund nie neu zeichnen, während jemand tippt oder auswählt.
  const tippt = () => el.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement?.tagName?.toUpperCase());
  // Ein Ergebnis, auf das jemand wartet, kommt nach dem Tippen.
  const nachher = () => { if (tippt()) setTimeout(nachher, 1000); else zeichne(); };
  const leise = () => { if (!tippt() && !karte.zieht()) zeichne(); };
  const faellig = () => { const s = p.stand(); return Date.now() - (s?.zeit ?? 0) >= ALLE || p.einstellungen().tankstellen.some(t => !s.ids?.includes(t.id)); };
  const sichtbar = () => !el.hidden && document.visibilityState === 'visible';
  setInterval(() => { if (sichtbar() && faellig()) aktualisiere(); }, 30000);
  return {
    el,
    verlassen() { schau = null; pos = null; naehe = ''; gang++; },
    aktualisiere() { if (!el.hidden) leise(); if (!el.hidden) { ladeDropbox(); if (faellig()) aktualisiere(); } },
  };
}
