// Abschnitt „Mitteilungen“ in den Einstellungen.
import { datumLang, h, melde } from './dom.js';

const ALT = 2 * 864e5;
const zwei = n => String(n).padStart(2, '0');
const zeitpunkt = d => `${datumLang(`${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`)}, ${zwei(d.getHours())}:${zwei(d.getMinutes())} Uhr`;
const TEXT = {
  'nicht-moeglich': 'Mitteilungen gibt es am iPhone nur in der App vom Home-Bildschirm. In Safari „Teilen“ und „Zum Home-Bildschirm“ antippen und die App von dort öffnen.',
  'nicht-verbunden': 'Für Mitteilungen die App zuerst mit Dropbox verbinden.',
  'kein-netz': 'Ohne Netz lässt sich der Zustand der Mitteilungen nicht prüfen.',
  'kein-helfer': 'Der Helfer auf dem Mac ist noch nicht eingerichtet.',
  gesperrt: 'Mitteilungen sind für das Tankbuch gesperrt. Am iPhone unter Einstellungen, Mitteilungen, Tankbuch erlauben.',
  aus: 'Am Ersten des Monats erinnert dich das Tankbuch daran, den Kilometerstand einzutragen.',
  an: 'Eingeschaltet. Am Ersten des Monats erinnert dich das Tankbuch an den Kilometerstand.',
};

export function abschnittMitteilungen(mitteilungen) {
  const el = h('section', {});
  function zeige(z) {
    const knopf = (klasse, text, fn) => h('button', { type: 'button', class: klasse, async onclick(e) {
      e.target.disabled = true;
      try { await fn(); } catch (f) { melde(f.message); } finally { e.target.disabled = false; }
    } }, text);
    const knoepfe = z.art === 'aus' ? [knopf('haupt', 'Mitteilungen einschalten', async () => zeige(await mitteilungen.einschalten()))]
      : z.art === 'an' ? [knopf('neben', 'Ausschalten', async () => zeige(await mitteilungen.ausschalten())),
        knopf('haupt', 'Testmitteilung', async () => { await mitteilungen.teste(); melde('Die Testmitteilung kommt innerhalb von 15 Minuten, wenn der Mac wach ist.'); })] : [];
    const alt = z.gesehen && Date.now() - z.gesehen > ALT;
    el.replaceChildren(h('h3', {}, 'Mitteilungen'), h('p', {}, TEXT[z.art]),
      z.gesehen ? h('p', { class: alt ? 'achtung' : 'hilfe' }, `Helfer auf dem Mac zuletzt gesehen: ${zeitpunkt(z.gesehen)}.${alt ? ' Mitteilungen kommen erst, wenn der Mac wieder läuft.' : ''}`) : '',
      knoepfe.length ? h('div', { class: 'knoepfe' }, knoepfe) : '');
  }
  el.append(h('h3', {}, 'Mitteilungen'), h('p', {}, 'Wird geprüft …'));
  mitteilungen.zustand().then(zeige, e => el.replaceChildren(h('h3', {}, 'Mitteilungen'), h('p', { class: 'achtung' }, e.message)));
  return el;
}
