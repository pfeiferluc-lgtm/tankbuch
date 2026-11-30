// Abschnitt „Spritpreise“ der Einstellungen: persönlicher Schlüssel von Tankerkönig, nur auf diesem Gerät.
import { h, melde } from './dom.js';

export function abschnittPreise(app) {
  const s = h('section', {});
  function zeige() {
    const feld = h('input', { name: 'preisschluessel', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const setze = wert => { try { app.preise.setzeSchluessel(wert); } catch (e) { melde(e.message); return; } zeige(); app.zeichne(); };
    s.replaceChildren(h('h3', {}, 'Spritpreise'), ...(app.preise.schluessel()
      ? [h('p', {}, 'Der Schlüssel ist eingetragen.'), h('button', { type: 'button', class: 'neben', onclick: () => setze('') }, 'Schlüssel entfernen')]
      : [h('p', {}, 'Der Schlüssel ist kostenlos. Du forderst ihn selbst bei Tankerkönig an, er bleibt nur auf diesem Gerät.'), h('a', { class: 'neben knopf', target: '_blank', rel: 'noopener', href: 'https://onboarding.tankerkoenig.de' }, 'Bei Tankerkönig anfordern'), h('label', { class: 'feld' }, h('span', {}, 'Schlüssel'), feld), h('button', { type: 'button', class: 'haupt', onclick: () => setze(feld.value) }, 'Speichern')]));
  }
  zeige();
  return s;
}
