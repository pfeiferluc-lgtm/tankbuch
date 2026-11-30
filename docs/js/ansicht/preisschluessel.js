// Abschnitt „Spritpreise“ der Einstellungen: bevorzugte Spritart und persönlicher Schlüssel von Tankerkönig, nur auf diesem Gerät.
import { SORTEN } from '../kern/preise.js';
import { h, melde } from './dom.js';

export function abschnittPreise(app, geaendert = () => {}) {
  const s = h('section', {});
  function zeige() {
    const feld = h('input', { name: 'preisschluessel', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const setze = wert => { try { app.preise.setzeSchluessel(wert); } catch (e) { melde(e.message); return; } zeige(); app.zeichne(); };
    const sorten = h('div', { class: 'sorten', role: 'group', 'aria-label': 'Bevorzugte Spritart' }, Object.entries(SORTEN).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === app.preise.einstellungen().sorte), onclick() {
      app.preise.stelle({ sorte: k }); zeige(); geaendert(); app.zeichne();
      if (app.eingerichtet()) app.preise.teile(app.dropbox).catch(() => { /* die Preisansicht holt es nach */ });
    } }, t)));
    s.replaceChildren(h('h3', {}, 'Spritpreise'), h('p', {}, 'Bevorzugte Spritart'), sorten, h('p', { class: 'hilfe' }, 'Gilt für Preise, Karte, Empfehlung und Preisalarm.'), ...(app.preise.schluessel()
      ? [h('p', {}, 'Der Schlüssel ist eingetragen.'), h('button', { type: 'button', class: 'neben', onclick: () => setze('') }, 'Schlüssel entfernen')]
      : [h('p', {}, 'Der Schlüssel ist kostenlos. Du forderst ihn selbst bei Tankerkönig an, er bleibt nur auf diesem Gerät.'), h('a', { class: 'neben knopf', target: '_blank', rel: 'noopener', href: 'https://onboarding.tankerkoenig.de' }, 'Bei Tankerkönig anfordern'), h('label', { class: 'feld' }, h('span', {}, 'Schlüssel'), feld), h('button', { type: 'button', class: 'haupt', onclick: () => setze(feld.value) }, 'Speichern')]));
  }
  zeige();
  return s;
}
