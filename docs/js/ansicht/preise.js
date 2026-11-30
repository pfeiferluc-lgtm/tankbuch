// Ansicht „Preise“: drei gewählte Tankstellen mit Live-Preisen als Liste oder Karte, Empfehlung, beste Tankstelle und Umkreis.
import { naechste } from '../kern/karte.js';
import { kennzahlen } from '../kern/kennzahlen.js';
import { logosLesen, markeVon } from '../kern/marken.js';
import { empfehlung, entfernung, orteZu, rechne, SORTEN } from '../kern/preise.js';
import { adresse } from '../kern/preisliste.js';
import { fmt, leseZahl } from '../kern/zahl.js';
import { frageStandort } from '../tankstellen.js';
import { blatt, h, melde, preis } from './dom.js';
import { erzeugeKarte } from './karte.js';

const ALLE = 5 * 60000, TAG = 864e5, UMKREIS = 10, WEITESTENS = 25, ANNAHME_VERBRAUCH = 7;
const tag = ms => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const uhr = ms => `${tag(ms) === tag(Date.now()) ? '' : `${tag(ms)}, `}${new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
const euro = x => `${fmt(x, 2)} €`;

export function ansichtPreise(app) {
  const p = app.preise, el = h('section', { id: 'preise', class: 'ansicht', hidden: true });
  let fehler = '', logos = {}, verlauf = [], umkreis = null, ordnung = 'preis', markeNur = '', beste = null, laeuft = false, geladen = 0;
  let schau = null, bevorzugt = p.einstellungen().sorte, art = 'liste', gewaehlt = null, ziel = 'alle', entwurf = null;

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
  const alle = () => { const fav = favoriten(); return [...fav.map(s => ({ ...s, gemerkt: true })), ...(umkreis?.liste ?? []).filter(s => !fav.some(f => f.id === s.id))]; };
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
      h('section', {}, h('p', {}, [s.strasse, s.ort].filter(Boolean).join(', ')), h('a', { class: 'haupt knopf', target: '_blank', rel: 'noopener', href: `https://maps.apple.com/?daddr=${s.lat},${s.lon}&dirflg=d` }, 'Route in Karten öffnen')),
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
  async function sucheUm(o, km) {
    try { umkreis = { ort: o.ort, liste: (await p.umkreis(o, km)).map(s => ({ ...s, weg: entfernung(o, s) })) }; markeNur = ''; } catch (e) { melde(e.message); return false; }
    return true;
  }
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
    if (!o) { melde('Das Verzeichnis der Tankstellen fehlt. Bitte mit Internet neu öffnen.'); return; }
    if (entfernung(mitte, o) > WEITESTENS) { melde('Hier ist keine Tankstelle in der Nähe bekannt.'); return; }
    if (!await sucheUm({ ort: o.ort ?? o.name, lat: o.lat, lon: o.lon }, karte.weite())) return;
    if (!umkreis.liste.length) melde('Hier sind keine Tankstellen gemeldet.');
    ziel = null; zeichne();
  }
  function fuelleKarte() {
    const l = alle(), min = Math.min(...l.map(s => wert(s) ?? Infinity));
    karte.zeige(l.map(s => {
      const w = wert(s), gut = w && w === min, stand = w ? `${fmt(w, 3)} €` : s.offen === false ? 'geschlossen' : 'kein Preis';
      return { id: s.id, lat: s.lat, lon: s.lon, rang: gut ? 0 : s.gemerkt ? 1 : 2 + (w ?? 9), art: [gut ? 'guenstig' : '', s.gemerkt ? 'gemerkt' : ''], titel: [s.name, stand, gut ? 'am günstigsten' : '', s.gemerkt ? 'ausgewählt' : ''].filter(Boolean).join(', '),
        inhalt: [schild(s), w ? preis(w) : h('span', { class: 'ohne' }, '–'), s.gemerkt ? h('span', { class: 'stern', 'aria-hidden': 'true' }, '★') : ''] };
    }), gewaehlt);
    const s = l.find(x => x.id === gewaehlt);
    wahl.replaceChildren(s
      ? h('div', { class: 'kartenwahl' }, schild(s), h('span', { class: 'wer' }, h('strong', {}, s.name), h('span', {}, [s.strasse, s.ort].filter(Boolean).join(', '))), anzeige(s), h('button', { type: 'button', class: 'klein', onclick: () => (s.gemerkt ? details(s) : nimm(s)) }, s.gemerkt ? 'Einzelheiten' : 'Auswählen'))
      : h('p', { class: 'hilfe' }, l.length ? 'Tippe auf ein Schild.' : 'Verschiebe die Karte und tippe auf „Hier suchen“.'));
  }
  function zeigeKarte() {
    const l = alle();
    if (ziel) { karte.passe(ziel === 'umkreis' && umkreis?.liste.length ? umkreis.liste : l); if (l.length) ziel = null; }
    fuelleKarte();
  }
  function umkreisListe() {
    const { tankstellen } = p.einstellungen();
    const teile = [h('h2', {}, 'Tankstellen im Umkreis'), ...ortssuche()];
    if (umkreis) {
      const marken = [...new Set(umkreis.liste.map(s => markeVon(s.marke, s.name).text))].sort();
      const wahl = h('select', { 'aria-label': 'Marke', onchange: e => { markeNur = e.target.value; zeichne(); } }, h('option', { value: '' }, 'alle Marken'), marken.map(m => h('option', { value: m, selected: m === markeNur }, m)));
      const reihe = h('select', { 'aria-label': 'Reihenfolge', onchange: e => { ordnung = e.target.value; zeichne(); } }, [['preis', 'nach Preis'], ['weg', 'nach Entfernung']].map(([k, t]) => h('option', { value: k, selected: k === ordnung }, t)));
      const l = umkreis.liste.filter(s => !markeNur || markeVon(s.marke, s.name).text === markeNur).sort((a, b) => (ordnung === 'weg' ? a.weg - b.weg : (wert(a) ?? 9) - (wert(b) ?? 9) || a.weg - b.weg));
      teile.push(h('div', { class: 'filter' }, wahl, reihe), h('ul', { class: 'umkreis' }, l.map(s => h('li', {}, schild(s), h('span', { class: 'wer' }, h('strong', {}, s.name), h('span', {}, `${[s.strasse, s.ort].filter(Boolean).join(', ')}, ${fmt(s.weg, 1)} km`)), anzeige(s),
        tankstellen.some(t => t.id === s.id) ? h('span', { class: 'dabei' }, 'ausgewählt') : h('button', { type: 'button', class: 'klein', onclick: () => nimm(s) }, 'Anzeigen')))));
    }
    return h('div', { class: 'feldgruppe' }, teile);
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
    if (!p.schluessel()) {
      el.replaceChildren(h('div', { class: 'feldgruppe' }, h('h2', {}, 'Preise einrichten'), h('p', {}, 'Für Live-Preise braucht die App deinen kostenlosen Schlüssel von Tankerkönig.'), h('button', { type: 'button', class: 'haupt', onclick: app.einstellungen }, 'Schlüssel eintragen')), preisliste());
      return;
    }
    entwurf = null;
    const sorten = h('div', { class: 'sorten', role: 'group', 'aria-label': 'Kraftstoff' }, Object.entries(SORTEN).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === sorte()), onclick() { schau = k === lieb ? null : k; beste = null; zeichne(); } }, t)));
    const schalter = h('div', { class: 'sorten', role: 'group', 'aria-label': 'Darstellung' }, [['liste', 'Liste'], ['karte', 'Karte']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === art), onclick() { art = k; zeichne(); } }, t)));
    const standZeile = tankstellen.length ? h('div', { class: 'preisstand' }, h('span', { class: fehler ? 'achtung' : '' }, fehler ? `${fehler}${stand ? ` Preise vom ${uhr(stand.zeit)}.`.replace(/vom (?=\d\d:)/, 'von ') : ''}` : stand ? `Stand ${uhr(stand.zeit)}, aktualisiert sich alle 5 Minuten` : 'Preise werden geladen'), h('button', { type: 'button', class: 'klein', onclick: () => aktualisiere(true) }, 'Aktualisieren')) : '';
    const quelle = h('p', { class: 'hilfe' }, 'Preise: Markttransparenzstelle für Kraftstoffe über Tankerkönig (CC BY 4.0).');
    if (art === 'karte') {
      el.replaceChildren(sorten, schalter, karte.el, wahl, standZeile, h('div', { class: 'feldgruppe' }, h('h2', {}, 'Ort auf der Karte zeigen'), ...ortssuche()), quelle,
        h('p', { class: 'hilfe' }, 'Die Kartenbilder lädt die App von OpenStreetMap. Der Dienst sieht dabei den Ausschnitt und deine IP-Adresse, nicht deinen Standort.'));
      zeigeKarte();
      return;
    }
    const kopf = tankstellen.length ? [tafel(), standZeile] : [h('p', { class: 'hilfe' }, 'Suche unten einen Ort und wähle bis zu drei Tankstellen für die Anzeige.')];
    el.replaceChildren(sorten, schalter, ...kopf, tankstellen.length ? rat() ?? '' : '', tankstellen.length ? besteTankstelle() : '', umkreisListe(), quelle);
  }
  // Im Hintergrund nie neu zeichnen, während jemand tippt oder auswählt.
  const tippt = () => el.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement?.tagName?.toUpperCase());
  const leise = () => { if (!tippt() && !karte.zieht()) zeichne(); };
  const faellig = () => { const s = p.stand(); return Date.now() - (s?.zeit ?? 0) >= ALLE || p.einstellungen().tankstellen.some(t => !s.ids?.includes(t.id)); };
  const sichtbar = () => !el.hidden && document.visibilityState === 'visible';
  setInterval(() => { if (sichtbar() && faellig()) aktualisiere(); }, 30000);
  return {
    el,
    verlassen() { schau = null; },
    aktualisiere() { if (!el.hidden) leise(); if (!el.hidden) { ladeDropbox(); if (faellig()) aktualisiere(); } },
  };
}
