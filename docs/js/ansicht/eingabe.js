// Das Eingabeformular, gemeinsam für neue Tankvorgänge, Monatsstände und das Bearbeiten.
import { letzterCupraStand } from '../kern/fahrdaten.js';
import { sortiert } from '../kern/modell.js';
import { fmt, leseZahl } from '../kern/zahl.js';
import { vereine } from '../tankstellen.js';
import { alsEintrag, fertig, heute, meldungen, pruefeVorschlag, setze, zuletztGenutzt } from './formular.js';
import { frage, h, melde } from './dom.js';

const ZULETZT = 5;
const FELDER = [['km', 'Kilometerstand', 'km', 'numeric'], ['liter', 'Liter', 'l', 'decimal'], ['preis', 'Preis je Liter', '€', 'decimal'], ['gesamt', 'Gesamtpreis', '€', 'decimal']];

// beimAendern(f) nach jeder Eingabe, beimSpeichern(eintrag) sichert, knopf ist die Beschriftung des Hauptknopfs.
export function eingabe({ app, anfang, beimAendern = () => {}, beimSpeichern, knopf = 'Speichern', kompakt = false, jetzt = () => new Date() }) {
  let f = anfang, versucht = false, sichert = false;
  const tank = f.art === 'tank', felder = {}, optionen = () => ({ stichtag: app.zustand.stichtag, cupraStand: letzterCupraStand(app.zustand.fahrdaten) });

  function zeige() {
    for (const [name, e] of Object.entries(felder)) {
      if (e.type === 'checkbox') e.checked = f[name];
      else if (document.activeElement !== e && e.value !== f[name]) e.value = f[name];
      e.classList.toggle('berechnet', f.berechnet === name);
    }
    if (felder.gesamt && f.berechnet && document.activeElement !== felder[f.berechnet]) felder[f.berechnet].value = f[f.berechnet];
    const m = meldungen(f, app.zustand.eintraege, optionen(), jetzt());
    const sperren = versucht ? m.sperren : m.sperren.filter(s => !/ fehlt\.$/.test(s) && !(document.activeElement === felder.km && /^Der Kilometerstand muss über/.test(s)));
    liste.replaceChildren(...sperren.map(s => h('li', { class: 'sperre' }, s)), ...m.hinweise.map(s => h('li', { class: 'hinweis' }, s)));
    const km = leseZahl(f.km, 'km'), davor = sortiert(app.zustand.eintraege.filter(e => e.id !== f.id)).filter(e => e.datum < f.datum || (e.datum === f.datum && (e.zeit ?? '') <= (f.zeit || '24'))).at(-1);
    const letzter = davor?.km ?? (f.datum >= app.zustand.stichtag ? letzterCupraStand(app.zustand.fahrdaten) : null);
    hilfe.textContent = letzter === null ? '' : `zuletzt ${fmt(letzter, 0)} km${km > letzter ? `, seitdem ${fmt(km - letzter, 0)} km` : ''}`;
    hilfe.hidden = letzter === null;
    return m;
  }
  const uebernimm = neu => { f = neu; beimAendern(f); zeige(); };

  const zahl = ([name, text, einheit, tastatur]) => {
    felder[name] = h('input', { name, inputmode: tastatur, autocomplete: 'off', enterkeyhint: 'done', value: f[name], oninput: e => uebernimm(setze(f, name, e.target.value)),
      onblur: () => { uebernimm(fertig(f)); felder[name].value = f[name]; } });
    return h('label', { class: 'zeile' + (name === 'km' ? ' stand' : '') }, h('span', {}, text), felder[name], h('span', { class: 'einheit' }, einheit));
  };
  const text = (name, beschriftung, mehr = {}) => {
    felder[name] = h('input', { name, value: f[name], autocomplete: 'off', oninput: e => uebernimm({ ...f, [name]: e.target.value, ...(['tankstelle', 'ort'].includes(name) ? { vorgeschlagen: false } : {}) }), ...mehr });
    return h('label', { class: 'feld' }, h('span', {}, beschriftung), felder[name]);
  };
  const schalter = (name, beschriftung) => {
    felder[name] = h('input', { name, type: 'checkbox', role: 'switch', checked: f[name], onchange: e => uebernimm({ ...f, [name]: e.target.checked }) });
    return h('label', { class: 'schalter' }, h('span', {}, beschriftung), felder[name]);
  };
  // Bei geändertem Datum gilt der Vorschlag vom Standort nicht mehr.
  const datumGeaendert = () => { uebernimm(pruefeVorschlag(f, umgebung?.vorauswahl ?? null, heute(jetzt()))); if (tank) zeigeAuswahl(); };
  const hilfe = h('p', { class: 'hilfe' }), liste = h('ul', { class: 'meldungen', 'aria-live': 'polite' });

  // ------------------------------ Tankstelle: in der Nähe, dann die zuletzt genutzten
  const auswahl = h('div', { class: 'auswahl' });
  let umgebung = null;
  function zeigeAuswahl() {
    const gilt = umgebung && f.datum === heute(jetzt()), alle = vereine(gilt ? umgebung.auswahl : [], zuletztGenutzt(app.zustand.eintraege, ZULETZT));
    auswahl.replaceChildren(...alle.map(s => h('button', { type: 'button', onclick: () => uebernimm({ ...f, tankstelle: s.name, ort: s.ort, vorgeschlagen: false }) }, h('strong', {}, s.name), ` ${s.ort}`)));
    auswahl.hidden = !alle.length;
  }

  const speichern = h('button', { type: 'submit', class: 'haupt' }, knopf);
  async function absenden(ereignis) {
    ereignis.preventDefault();
    if (sichert) return;
    sichert = true;
    speichern.disabled = true;
    try {
      document.activeElement?.blur();
      f = fertig(f);
      versucht = true;
      const m = zeige();
      if (m.sperren.length) { liste.scrollIntoView({ block: 'nearest' }); return; }
      if (m.rueckfrage && !(await frage(m.rueckfrage, 'Trotzdem speichern'))) return;
      await beimSpeichern(alsEintrag(f, jetzt()));
    } catch (e) {
      melde(`Nicht gespeichert: ${e.message}`);
    } finally {
      sichert = false;
      speichern.disabled = false;
    }
  }

  const datum = text('datum', 'Datum', { type: 'date', required: true, onchange: datumGeaendert }), zeit = tank ? text('zeit', 'Uhrzeit', { type: 'time', required: true }) : null;
  const el = h('form', { class: 'eingabe' + (kompakt ? ' kompakt' : ''), novalidate: true, onsubmit: absenden },
    h('div', { class: 'wann' }, datum, zeit),
    h('div', { class: 'anzeige' }, zahl(FELDER[0]), hilfe, ...(tank ? FELDER.slice(1).map(zahl) : [])),
    tank ? h('div', { class: 'ort' }, text('tankstelle', 'Tankstelle', { autocapitalize: 'words' }), text('ort', 'Ort', { autocapitalize: 'words' }), auswahl) : null,
    tank ? schalter('voll', 'Vollgetankt') : null,
    tank ? h('details', { open: f.luecke }, h('summary', {}, 'Davor fehlt ein Tankvorgang'), schalter('luecke', 'Ein Tankvorgang davor wurde nicht eingetragen'),
      h('p', { class: 'hilfe' }, 'Für diesen Abschnitt wird dann kein Verbrauch berechnet.')) : null,
    liste, speichern);
  if (tank) zeigeAuswahl();
  zeige();

  return {
    el,
    formular: () => f,
    setzeFormular(neu) { f = neu; versucht = false; for (const [n, e] of Object.entries(felder)) if (e.type !== 'checkbox') e.value = f[n]; if (tank) zeigeAuswahl(); zeige(); },
    aktualisiere() { if (tank) zeigeAuswahl(); zeige(); },
    // Ergebnis der Umkreissuche, null: kein Standort
    setzeUmgebung(neu) { umgebung = neu; uebernimm(pruefeVorschlag(f, umgebung?.vorauswahl ?? null, heute(jetzt()))); zeigeAuswahl(); },
    fokus() { felder.km.focus(); },
  };
}
