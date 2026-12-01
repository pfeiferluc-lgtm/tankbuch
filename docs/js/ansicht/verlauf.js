// Ansicht „Verlauf“: alle Einträge, antippen zum Ändern oder Löschen.
import { tankzeilen } from '../kern/tanken.js';
import { monatskacheln } from '../kern/uebersicht.js';
import { fmt } from '../kern/zahl.js';
import { blatt, datumKurz, datumLang, frage, h, melde, preis } from './dom.js';
import { kachel, schild } from './domteile.js';
import { eingabe } from './eingabe.js';
import { alsFormular, stempel } from './formular.js';
import { trageStandEin } from './monatsfrage.js';

const FEST = '\u00a0'; // Zahl und Einheit bleiben in einer Zeile.

export function ansichtVerlauf(app) {
  const el = h('section', { id: 'verlauf', class: 'ansicht', hidden: true });

  function bearbeite(e) {
    const form = eingabe({
      app, anfang: alsFormular(e),
      async beimSpeichern(neu) { await app.sichere(neu); d.close(); melde('Geändert.'); },
    });
    const loeschen = h('button', { type: 'button', class: 'heikel breit', async onclick() {
      const was = e.art === 'tank' ? `Den Tankvorgang vom ${datumLang(e.datum)} (${fmt(e.gesamt, 2)} €)` : `Den Kilometerstand vom ${datumLang(e.datum)}`;
      if (!(await frage(`${was} löschen?`, 'Löschen', 'Abbrechen', { heikel: true }))) return;
      try { await app.sichere({ ...e, geaendert: stempel(new Date(), e.geaendert), geloescht: true }); d.close(); melde('Gelöscht.'); }
      catch (f) { melde(`Nicht gelöscht: ${f.message}`); }
    } }, 'Löschen');
    const d = blatt(e.art === 'tank' ? 'Tankvorgang' : 'Kilometerstand', [form.el, loeschen], null, 'Abbrechen');
  }
  const offen = id => (app.offen.has(id) ? h('span', { class: 'offen' }, 'nur auf diesem Gerät') : null);
  const zeileTank = z => h('button', { type: 'button', class: 'eintrag', onclick: () => bearbeite(app.zustand.eintraege.find(e => e.id === z.id)) },
    schild({ marke: '', name: z.tankstelle }, app.preislauf?.logos()),
    h('span', { class: 'was' }, h('strong', {}, z.tankstelle), h('span', {}, [datumKurz(z.datum), z.ort].filter(Boolean).join(', ')),
      h('span', {}, `${fmt(z.liter, 2)}${FEST}l zu `, preis(z.preis), `${FEST}€`),
      h('span', {}, `${fmt(z.km, 0)}${FEST}km${z.strecke === null ? '' : `, ${fmt(z.strecke, 0)}${FEST}km gefahren`}`),
      z.luecke ? h('span', { class: 'zusatz' }, 'davor fehlt ein Tankvorgang') : z.voll ? null : h('span', { class: 'zusatz' }, 'nicht vollgetankt'), offen(z.id)),
    h('span', { class: 'betrag' }, h('strong', {}, `${fmt(z.gesamt, 2)} €`), z.verbrauch === null ? null : h('span', {}, `${fmt(z.verbrauch, 1)} l/100 km`)));
  const zeileStand = e => h('button', { type: 'button', class: 'eintrag stand', onclick: () => bearbeite(e) },
    h('span', { class: 'logo km', 'aria-hidden': 'true' }, 'km'), h('span', { class: 'was' }, h('strong', {}, 'Kilometerstand'), h('span', {}, datumKurz(e.datum)), offen(e.id)),
    h('span', { class: 'betrag' }, h('strong', {}, `${fmt(e.km, 0)} km`)));

  return {
    el,
    aktualisiere() {
      const zeilen = new Map(tankzeilen(app.zustand.eintraege).map(z => [z.id, z])), monate = monatskacheln(app.zustand), teile = [];
      if (app.offen.size) teile.push(h('p', { class: 'achtung' }, `${app.offen.size === 1 ? '1 Eintrag ist' : `${app.offen.size} Einträge sind`} noch nicht in der Dropbox. Die App bis dahin nicht vom Home-Bildschirm löschen.`));
      for (const m of monate) {
        const weg = [m.km > 0 ? `${fmt(m.km, 0)} km` : null, m.liter === null ? null : `${fmt(m.liter, 1)} Liter`].filter(Boolean).join(', ');
        teile.push(kachel({ class: 'monat' }, h('div', { class: 'kachel-kopf' }, h('h2', {}, m.name), m.kosten === null ? null : h('span', { class: 'zahl' }, `${fmt(m.kosten, 2)} €`)),
          weg ? h('p', {}, weg) : null, m.eintraege.map(e => (e.art === 'tank' ? zeileTank(zeilen.get(e.id)) : zeileStand(e)))));
      }
      if (!monate.length) teile.push(h('p', { class: 'leer' }, 'Noch keine Einträge. Den ersten Tankvorgang unter „Tanken“ eintragen.'));
      teile.push(h('button', { type: 'button', class: 'neben breit', onclick: () => trageStandEin(app) }, 'Kilometerstand nachtragen'));
      el.replaceChildren(...teile);
    },
  };
}
