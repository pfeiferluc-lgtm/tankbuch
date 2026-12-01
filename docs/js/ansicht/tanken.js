// Ansicht „Tanken“: ein neuer Tankvorgang.
import { eingabe } from './eingabe.js';
import { entwurfLaden, neuesFormular, setzeStelle, unberuehrt } from './formular.js';
import { frageStandort, vorschlaege } from '../tankstellen.js';
import { h, melde } from './dom.js';

const ENTWURF = 'tankbuch-entwurf', FRISCH = 5 * 60000, GILT = 2 * 3600000, TASTATUR = 120;

// Über der Bildschirmtastatur: „Speichern“ rückt mit hoch. Ein vergrößerter Ausschnitt zählt nicht als Tastatur.
function folgeTastatur() {
  const vv = globalThis.visualViewport, seite = document.documentElement;
  const pruefe = () => {
    const offen = vv.scale < 1.01 && seite.clientHeight - vv.height > TASTATUR;
    seite.style.setProperty('--tastatur', `${offen ? Math.max(0, Math.round(seite.clientHeight - vv.height - vv.offsetTop)) : 0}px`);
    seite.classList.toggle('tastatur', offen);
  };
  for (const n of ['resize', 'scroll']) vv?.addEventListener(n, pruefe);
}

export function ansichtTanken(app) {
  const merken = f => app.merke.setze(ENTWURF, unberuehrt(f) ? null : JSON.stringify(f));
  const formular = eingabe({
    app, seite: true, anfang: entwurfLaden(app.merke.hole(ENTWURF), app.zustand.eintraege, new Date()), beimAendern: merken,
    async beimSpeichern(eintrag) {
      await app.sichere(eintrag);
      app.merke.setze(ENTWURF, null);
      gewuenscht = null;
      formular.setzeFormular(neuesFormular(new Date()));
      formular.schliesseWann();
      // Ein zweiter Tipp auf „Speichern“ darf im leeren Formular nichts auslösen.
      formular.el.inert = true;
      setTimeout(() => { formular.el.inert = false; }, 700);
      window.scrollTo({ top: 0 });
      melde('Gespeichert.');
    },
  });

  // „Hier tanken“ gilt zwei Stunden und nur, solange die Suche keine andere Tankstelle findet.
  let gewuenscht = null, gefunden = null;
  const wunsch = () => (gewuenscht && Date.now() - gewuenscht.seit < GILT ? { name: gewuenscht.name, ort: gewuenscht.ort } : null);
  const umgebung = neu => { gefunden = neu; formular.setzeUmgebung(wunsch() && !neu?.vorauswahl ? { auswahl: neu?.auswahl ?? [], vorauswahl: wunsch() } : neu); };

  // Der Standort wird beim ersten Tippen ins Formular abgefragt, bei erteilter Erlaubnis schon beim Öffnen. Danach ist er weg.
  let gesucht = 0;
  async function sucheTankstelle() {
    if (gesucht) return;
    gesucht = Date.now();
    const pos = await frageStandort();
    umgebung(pos && vorschlaege(await app.tankstellen(), pos, []));
  }
  async function sucheWennErlaubt() {
    const p = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
    if (p?.state === 'granted') sucheTankstelle();
  }
  formular.el.addEventListener('focusin', sucheTankstelle);
  folgeTastatur();

  const el = h('section', { id: 'tanken', class: 'ansicht', hidden: true }, formular.el);
  return {
    el, formular, kopf: formular.wannknopf,
    setzeTankstelle({ name, ort }) {
      gewuenscht = { name, ort, seit: Date.now() };
      formular.setzeFormular(setzeStelle(formular.formular(), { name, ort }, new Date()));
      formular.setzeUmgebung({ auswahl: gefunden?.auswahl ?? [], vorauswahl: { name, ort } });
    },
    // Beim Öffnen und beim Zurückkommen in die App: Eine ältere Suche gilt nicht mehr.
    geoeffnet() {
      if (gesucht && Date.now() - gesucht < FRISCH) return;
      if (gesucht) umgebung(null);
      gesucht = 0;
      sucheWennErlaubt();
    },
    verlassen() { if (unberuehrt(formular.formular())) formular.schliesseWann(); },
    aktualisiere() {
      // Ein unbenutztes Formular bekommt beim Wiederkommen die neue Uhrzeit.
      const f = formular.formular();
      if (unberuehrt(f) && !formular.wannOffen() && !el.contains(document.activeElement)) formular.setzeFormular({ ...neuesFormular(new Date()), id: f.id, tankstelle: f.tankstelle, ort: f.ort, vorgeschlagen: f.vorgeschlagen });
      else formular.aktualisiere();
    },
  };
}
