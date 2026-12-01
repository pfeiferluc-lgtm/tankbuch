// Die Monatsabfrage des Kilometerstands auf der Startseite, dazu das Eintragen von Hand.
import { abfrageOffen } from '../kern/kennzahlen.js';
import { monatsname } from '../kern/zahl.js';
import { blatt, h, melde } from './dom.js';
import { eingabe } from './eingabe.js';
import { heute, neuerStand } from './formular.js';

export function monatsfrage(app) {
  let monat = null, form = null;
  const el = h('div', { class: 'kachel monatsfrage', hidden: true });
  function aktualisiere() {
    const m = abfrageOffen(app.zustand.eintraege, heute(new Date()), app.zustand.stichtag);
    if (m === monat) { form?.aktualisiere(); return; }
    monat = m;
    el.hidden = !m;
    if (!m) { form = null; el.replaceChildren(); return; }
    form = eingabe({
      app, anfang: neuerStand(new Date()), kompakt: true, knopf: 'Eintragen',
      async beimSpeichern(eintrag) {
        await app.sichere(eintrag);
        melde('Kilometerstand eingetragen.');
        // Bleibt die Abfrage offen, beginnt sie mit einem neuen Eintrag: sonst ersetzte der nächste Stand diesen.
        monat = undefined;
        aktualisiere();
      },
    });
    el.replaceChildren(h('h2', {}, `Kilometerstand für ${monatsname(m)} eintragen`), form.el);
  }
  return {
    el, aktualisiere,
    offen: () => Boolean(form),
    oeffne() {
      aktualisiere();
      if (!form) { melde('Der Kilometerstand für diesen Monat ist schon eingetragen.'); return; }
      el.scrollIntoView({ block: 'center' });
      form.fokus();
    },
  };
}

export function trageStandEin(app) {
  const form = eingabe({ app, anfang: neuerStand(new Date()), knopf: 'Kilometerstand eintragen', async beimSpeichern(neu) { await app.sichere(neu); d.close(); melde('Kilometerstand eingetragen.'); } });
  const d = blatt('Kilometerstand', form.el, null, 'Abbrechen');
}
