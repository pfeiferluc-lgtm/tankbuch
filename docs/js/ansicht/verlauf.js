// Ansicht „Verlauf“: alle Einträge, antippen zum Ändern oder Löschen.
import { sortiert } from '../kern/modell.js';
import { tankzeilen } from '../kern/tanken.js';
import { fmt, monat, monatsname } from '../kern/zahl.js';
import { blatt, datumKurz, datumLang, frage, h, melde, preis } from './dom.js';
import { eingabe } from './eingabe.js';
import { alsFormular, neuerStand, stempel } from './formular.js';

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
  function nachtragen() {
    const form = eingabe({ app, anfang: neuerStand(new Date()), knopf: 'Kilometerstand eintragen', async beimSpeichern(neu) { await app.sichere(neu); d.close(); melde('Kilometerstand eingetragen.'); } });
    const d = blatt('Kilometerstand', form.el, null, 'Abbrechen');
  }

  const zeileTank = z => h('button', { type: 'button', class: 'eintrag', onclick: () => bearbeite(app.zustand.eintraege.find(e => e.id === z.id)) },
    h('span', { class: 'tag' }, datumKurz(z.datum)),
    h('span', { class: 'was' }, h('strong', {}, z.tankstelle), h('span', {}, z.ort),
      h('span', {}, `${fmt(z.liter, 2)} l zu `, preis(z.preis), ' €'),
      h('span', {}, `${fmt(z.km, 0)} km${z.strecke === null ? '' : `, ${fmt(z.strecke, 0)} km gefahren`}`),
      z.luecke ? h('span', { class: 'zusatz' }, 'davor fehlt ein Tankvorgang') : z.voll ? null : h('span', { class: 'zusatz' }, 'nicht vollgetankt')),
    h('span', { class: 'betrag' }, h('strong', {}, `${fmt(z.gesamt, 2)} €`), z.verbrauch === null ? null : h('span', {}, `${fmt(z.verbrauch, 1)} l/100 km`),
      app.offen.has(z.id) ? h('span', { class: 'offen' }, 'nur auf diesem Gerät') : null));
  const zeileStand = e => h('button', { type: 'button', class: 'eintrag stand', onclick: () => bearbeite(e) },
    h('span', { class: 'tag' }, datumKurz(e.datum)), h('span', { class: 'was' }, h('span', {}, 'Kilometerstand')),
    h('span', { class: 'betrag' }, h('strong', {}, `${fmt(e.km, 0)} km`), app.offen.has(e.id) ? h('span', { class: 'offen' }, 'nur auf diesem Gerät') : null));

  return {
    el,
    aktualisiere() {
      const zeilen = new Map(tankzeilen(app.zustand.eintraege).map(z => [z.id, z])), alle = sortiert(app.zustand.eintraege).reverse(), teile = [];
      if (app.offen.size) teile.push(h('p', { class: 'achtung' }, `${app.offen.size === 1 ? '1 Eintrag ist' : `${app.offen.size} Einträge sind`} noch nicht in der Dropbox. Die App bis dahin nicht vom Home-Bildschirm löschen.`));
      let m = null, gruppe = null;
      for (const e of alle) {
        if (monat(e.datum) !== m) { m = monat(e.datum); gruppe = h('div', { class: 'gruppe' }, h('h2', {}, `${monatsname(m)} ${m.slice(0, 4)}`)); teile.push(gruppe); }
        gruppe.append(e.art === 'tank' ? zeileTank(zeilen.get(e.id)) : zeileStand(e));
      }
      if (!alle.length) teile.push(h('p', { class: 'leer' }, 'Noch keine Einträge. Den ersten Tankvorgang unter „Tanken“ eintragen.'));
      teile.push(h('button', { type: 'button', class: 'neben breit', onclick: nachtragen }, 'Kilometerstand nachtragen'));
      el.replaceChildren(...teile);
    },
  };
}
