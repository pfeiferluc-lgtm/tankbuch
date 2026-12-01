// Abschnitt „Widget und CarPlay“ der Einstellungen: Einrichtung in Scriptable und Übergabe der Auswahl, ohne Schlüssel.
import { kurzname, link, packe } from '../kern/widget.js';
import { h, melde } from './dom.js';

const ADRESSE = 'widget/tankbuch.js', ANFANG = '// Variables used by Scriptable.', LADEN = 'https://apps.apple.com/de/app/scriptable/id1405459188', LAENGE = 20, ZEILEN = 3;

export function abschnittWidget(app, { hole = u => fetch(u), kopiere = t => navigator.clipboard.writeText(t) } = {}) {
  const wahl = () => app.preise.einstellungen();
  // Vorab laden: Kopieren erlaubt das iPhone nur unmittelbar beim Tippen.
  let skript = null;
  async function lade() {
    try { const r = await hole(ADRESSE), t = r.ok ? await r.text() : ''; if (t.startsWith(ANFANG)) skript = t; } catch { /* beim Tippen noch einmal */ }
  }
  const handarbeit = h('textarea', { readonly: true, rows: '4', hidden: true, 'aria-label': 'Skript', class: 'skript' });
  async function kopieren() {
    if (!skript) { lade(); melde('Das Skript ist noch nicht geladen. Bitte gleich noch einmal tippen.'); return; }
    try { await kopiere(skript); melde('Skript kopiert.'); } catch {
      handarbeit.value = skript; handarbeit.hidden = false;
      melde('Bitte das Skript von Hand markieren und kopieren.');
    }
  }
  const schritt = (text, ...was) => h('li', {}, h('p', {}, text), ...was);
  const einrichten = h('details', { open: !wahl().uebergeben }, h('summary', {}, 'Einrichten'), h('ol', { class: 'schritte' },
    schritt('Die kostenlose App Scriptable laden, falls sie noch fehlt.', h('a', { class: 'neben knopf', target: '_blank', rel: 'noopener', href: LADEN }, 'Scriptable im App Store')),
    schritt('Das Skript kopieren.', h('button', { type: 'button', class: 'neben breit', onclick: kopieren }, 'Skript kopieren'), handarbeit),
    schritt('In Scriptable ein neues Skript anlegen, das Kopierte einfügen und oben als Namen „Tankbuch“ eintragen.', h('a', { class: 'neben knopf', href: 'scriptable:///add' }, 'Neues Skript öffnen')),
    schritt('Hier unten auf „An Widget übergeben“ tippen, in Scriptable bestätigen und deinen Schlüssel von Tankerkönig eingeben. Er bleibt im Schlüsselbund des iPhones.'),
    schritt('In Scriptable „Vorschau In der Nähe“ öffnen und den Standort erlauben, am besten „Beim Verwenden der App oder Widgets“.'),
    schritt('Auf dem Home-Bildschirm ein kleines Widget von Scriptable hinzufügen. Widget gedrückt halten, „Widget bearbeiten“: als Script „Tankbuch“ wählen, als Parameter „Favoriten“ oder „Nähe“.'),
    schritt('Fürs Auto ab iOS 26: in den Einstellungen des iPhones Allgemein, CarPlay, dein Auto, Widgets. Dort das Widget von Scriptable hinzufügen. Mit dem Parameter „Test“ zeigt es, was im Auto erreichbar ist.')));
  // Link und Hinweis bleiben dieselben Elemente: Ein Link, der beim Tippen verschwindet, öffnet Scriptable nicht sicher.
  const namen = h('div', { class: 'widget-namen' }), hinweis = h('p', { class: 'achtung' }, 'Seit der letzten Übergabe hat sich etwas geändert. Bitte noch einmal übergeben.');
  const geben = h('a', { class: 'haupt knopf', onclick() { app.preise.stelle({ uebergeben: packe(wahl()) }); pruefe(); } }, 'An Widget übergeben');
  function pruefe() {
    const e = wahl();
    geben.setAttribute('href', link(e));
    hinweis.hidden = !e.uebergeben || e.uebergeben === packe(e);
  }
  function feldFuer(s) {
    const vorschlag = kurzname(s);
    const merke = () => { const t = feld.value.trim(); app.preise.aendere(s.id, { kurz: t && t !== vorschlag ? t : null }); pruefe(); };
    const feld = h('input', { value: s.kurz ?? vorschlag, maxlength: String(LAENGE), autocomplete: 'off', oninput: merke, onchange() { merke(); feld.value = feld.value.trim() || vorschlag; } });
    return h('label', { class: 'feld' }, h('span', {}, [s.name, s.ort].filter(Boolean).join(', ')), feld);
  }
  function zeige() {
    const { tankstellen } = wahl();
    namen.replaceChildren(...(tankstellen.length ? [h('p', {}, 'Namen im Widget, am besten höchstens zehn Zeichen'), ...tankstellen.slice(0, ZEILEN).map(feldFuer), tankstellen.length > ZEILEN ? h('p', { class: 'hilfe' }, 'Das Widget zeigt die drei, die du zuerst ausgewählt hast.') : '']
      : [h('p', {}, 'Für „Favoriten“ wähle zuerst unter „Preise“ Tankstellen aus. „Nähe“ geht auch ohne.')]));
    pruefe();
  }
  lade();
  zeige();
  return { zeige, el: h('section', {}, h('h3', {}, 'Widget und CarPlay'), h('p', {}, 'Zeigt drei deiner Tankstellen oder die drei nächsten mit Preis, auf dem Home-Bildschirm und ab iOS 26 im Auto.'), einrichten, namen, hinweis, geben, h('p', { class: 'hilfe' }, 'Übergeben werden Spritart und Tankstellen, nicht der Schlüssel.')) };
}
