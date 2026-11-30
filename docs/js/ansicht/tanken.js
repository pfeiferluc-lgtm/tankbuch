// Ansicht „Tanken“: Monatsabfrage und neuer Tankvorgang.
import { abfrageOffen } from '../kern/kennzahlen.js';
import { monatsname } from '../kern/zahl.js';
import { eingabe } from './eingabe.js';
import { entwurfLaden, heute, neuerStand, neuesFormular, unberuehrt } from './formular.js';
import { frageStandort, vorschlaege } from '../tankstellen.js';
import { h, melde } from './dom.js';

const ENTWURF = 'tankbuch-entwurf', FRISCH = 5 * 60000;

export function ansichtTanken(app) {
  const merken = f => app.merke.setze(ENTWURF, unberuehrt(f) ? null : JSON.stringify(f));
  const formular = eingabe({
    app, anfang: entwurfLaden(app.merke.hole(ENTWURF), app.zustand.eintraege, new Date()), beimAendern: merken,
    async beimSpeichern(eintrag) {
      await app.sichere(eintrag);
      app.merke.setze(ENTWURF, null);
      formular.setzeFormular(neuesFormular(new Date()));
      // Ein zweiter Tipp auf „Speichern“ darf im leeren Formular nichts auslösen.
      formular.el.inert = true;
      setTimeout(() => { formular.el.inert = false; }, 700);
      window.scrollTo({ top: 0 });
      melde('Gespeichert.');
    },
  });

  // Der Standort wird beim ersten Tippen ins Formular abgefragt, bei erteilter Erlaubnis schon beim Öffnen. Danach ist er weg.
  let gesucht = 0;
  async function sucheTankstelle() {
    if (gesucht) return;
    gesucht = Date.now();
    const pos = await frageStandort();
    formular.setzeUmgebung(pos && vorschlaege(await app.tankstellen(), pos, []));
  }
  async function sucheWennErlaubt() {
    const p = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
    if (p?.state === 'granted') sucheTankstelle();
  }
  formular.el.addEventListener('focusin', sucheTankstelle);

  let frageMonat = null, monatsfrage = null;
  const platz = h('div', { class: 'monatsfrage', hidden: true }), hinweis = h('div', { hidden: true });
  function zeigeMonatsfrage() {
    const m = abfrageOffen(app.zustand.eintraege, heute(new Date()), app.zustand.stichtag);
    if (m === frageMonat) { monatsfrage?.aktualisiere(); return; }
    frageMonat = m;
    platz.hidden = !m;
    if (!m) { monatsfrage = null; platz.replaceChildren(); return; }
    monatsfrage = eingabe({
      app, anfang: neuerStand(new Date()), kompakt: true, knopf: 'Eintragen',
      async beimSpeichern(eintrag) {
        await app.sichere(eintrag);
        melde('Kilometerstand eingetragen.');
        // Bleibt die Abfrage offen, beginnt sie mit einem neuen Eintrag: sonst ersetzte der nächste Stand diesen.
        frageMonat = undefined;
        zeigeMonatsfrage();
      },
    });
    platz.replaceChildren(h('h2', {}, `Kilometerstand für ${monatsname(m)} eintragen`), monatsfrage.el);
  }

  const el = h('section', { id: 'tanken', class: 'ansicht' }, hinweis, platz, formular.el);
  return {
    el, formular,
    // Beim Öffnen und beim Zurückkommen in die App: Eine ältere Suche gilt nicht mehr.
    geoeffnet() {
      if (gesucht && Date.now() - gesucht < FRISCH) return;
      if (gesucht) formular.setzeUmgebung(null);
      gesucht = 0;
      sucheWennErlaubt();
    },
    aktualisiere() {
      // Ein unbenutztes Formular bekommt beim Wiederkommen die neue Uhrzeit.
      const f = formular.formular();
      if (unberuehrt(f) && !el.contains(document.activeElement)) formular.setzeFormular({ ...neuesFormular(new Date()), id: f.id, tankstelle: f.tankstelle, ort: f.ort, vorgeschlagen: f.vorgeschlagen });
      else formular.aktualisiere();
      zeigeMonatsfrage();
      hinweis.hidden = !app.eingerichtet() || app.dropbox.verbunden();
      hinweis.replaceChildren(...(!hinweis.hidden ? [h('button', { type: 'button', class: 'streifen', onclick: () => app.einstellungen() }, 'Mit Dropbox verbinden')] : []));
    },
    oeffneMonatsfrage() {
      zeigeMonatsfrage();
      if (!monatsfrage) { melde('Der Kilometerstand für diesen Monat ist schon eingetragen.'); return; }
      platz.scrollIntoView({ block: 'start' });
      monatsfrage.fokus();
    },
  };
}
