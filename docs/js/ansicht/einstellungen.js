// Einstellungen: Dropbox, Mitteilungen, Angaben zu den Daten.
import { letzterCupraStand } from '../kern/fahrdaten.js';
import { fmt } from '../kern/zahl.js';
import { abschnittMitteilungen } from './mitteilungen.js';
import { abschnittPreise } from './preisschluessel.js';
import { abschnittWidget } from './widget.js';
import { blatt, datumLang, frage, h, melde } from './dom.js';

export function oeffneEinstellungen(app) {
  const dropbox = h('section', {}), daten = h('section', {}), mitteilungen = h('div', {});
  const offen = () => (app.offen.size ? h('p', { class: 'achtung' }, `${app.offen.size === 1 ? '1 Eintrag ist' : `${app.offen.size} Einträge sind`} noch nicht in der Dropbox. Die App bis dahin nicht vom Home-Bildschirm löschen.`) : null);

  function zeigeVerbunden() {
    dropbox.replaceChildren(h('h3', {}, 'Dropbox'), h('p', {}, `Verbunden. Stand: ${app.statusText()}`), offen() ?? '',
      h('div', { class: 'knoepfe' },
        h('button', { type: 'button', class: 'neben', async onclick() {
          const hinweis = app.offen.size ? ` ${app.offen.size} Einträge sind noch nicht übertragen und bleiben auf diesem Gerät.` : '';
          if (!(await frage(`Verbindung zur Dropbox trennen?${hinweis}`, 'Trennen', 'Abbrechen', { heikel: true }))) return;
          await app.mitteilungen.vergiss();
          await app.dropbox.trennen();
          await app.gleicheAb();
          zeige();
        } }, 'Trennen'),
        h('button', { type: 'button', class: 'haupt', async onclick() { await app.gleicheAb(); zeige(); melde(app.statusText()); } }, 'Jetzt abgleichen')));
  }
  async function zeigeVerbinden() {
    const code = h('input', { autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Code von Dropbox' });
    const anmelden = h('a', { class: 'haupt knopf', target: '_blank', rel: 'noopener' }, 'Bei Dropbox anmelden');
    dropbox.replaceChildren(h('h3', {}, 'Dropbox'), offen() ?? '',
      h('ol', { class: 'schritte' },
        h('li', {}, h('p', {}, 'Bei Dropbox anmelden, „Zulassen“ tippen und den angezeigten Code kopieren.'), anmelden),
        h('li', {}, h('p', {}, 'Zurück in der App den Code einfügen.'), h('label', { class: 'feld' }, h('span', {}, 'Code'), code),
          h('button', { type: 'button', class: 'haupt breit', async onclick(e) {
            if (!code.value.trim()) { melde('Bitte den Code von Dropbox einfügen.'); return; }
            e.target.disabled = true;
            try { await app.dropbox.einloesen(code.value); await app.gleicheAb(); melde('Mit Dropbox verbunden.'); zeige(); }
            catch (f) { melde(f.message); anmelden.href = await app.dropbox.anmeldeLink(); }
            finally { e.target.disabled = false; }
          } }, 'Verbinden'))));
    anmelden.href = await app.dropbox.anmeldeLink();
  }
  function zeige() {
    if (!app.eingerichtet()) dropbox.replaceChildren(h('h3', {}, 'Dropbox'), h('p', {}, 'Die Verbindung zur Dropbox ist noch nicht eingerichtet. Einträge bleiben auf diesem Gerät.'), offen() ?? '');
    else if (app.dropbox.verbunden()) zeigeVerbunden();
    else zeigeVerbinden();
    mitteilungen.replaceChildren(...(app.eingerichtet() ? [abschnittMitteilungen(app.mitteilungen)] : []));
    const cupra = letzterCupraStand(app.zustand.fahrdaten);
    daten.replaceChildren(h('h3', {}, 'Daten'), h('dl', { class: 'angaben' },
      h('dt', {}, 'Stichtag'), h('dd', {}, datumLang(app.zustand.stichtag)),
      ...(cupra === null ? [] : [h('dt', {}, 'Letzter Stand aus Cupra'), h('dd', {}, `${fmt(cupra, 0)} km`)]),
      h('dt', {}, 'Einträge'), h('dd', {}, String(app.zustand.eintraege.filter(e => !e.geloescht).length))),
      cupra === null ? '' : h('p', { class: 'hilfe' }, 'Bis zum Stichtag zählen die Daten aus Cupra, danach nur die Einträge in dieser App.'),
      h('p', { class: 'hilfe' }, 'Tankstellen, Automat und Bezahlen: © OpenStreetMap-Mitwirkende, Lizenz ODbL. Dein Standort dient nur dazu, Tankstellen in der Nähe und auf deiner Strecke zu finden. Er bleibt auf dem Gerät und wird danach verworfen.'));
  }
  zeige();
  const widget = abschnittWidget(app);
  return blatt('Einstellungen', [dropbox, mitteilungen, abschnittPreise(app, widget.zeige), widget.el, daten], () => app.zeichne());
}
