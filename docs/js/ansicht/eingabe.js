// Das Eingabeformular, gemeinsam für neue Tankvorgänge, Monatsstände und das Bearbeiten.
import { letzterCupraStand } from '../kern/fahrdaten.js';
import { sortiert } from '../kern/modell.js';
import { fuellung } from '../kern/uebersicht.js';
import { fmt, leseZahl } from '../kern/zahl.js';
import { vereine } from '../tankstellen.js';
import { alsEintrag, fertig, heute, meldungen, pruefeVorschlag, setze, wannText, zuletztGenutzt } from './formular.js';
import { frage, h, melde } from './dom.js';
import { kachel, symbol } from './domteile.js';

const ZULETZT = 5;
const FELDER = [['km', 'Kilometerstand', 'km', 'numeric'], ['liter', 'Liter', 'l', 'decimal'], ['preis', 'Preis je Liter', '€', 'decimal'], ['gesamt', 'Gesamtpreis', '€', 'decimal']];

// beimAendern(f) nach jeder Eingabe, beimSpeichern(eintrag) sichert, knopf ist die Beschriftung des Hauptknopfs.
// seite: Datum und Uhrzeit klappen über wannknopf auf, der Verbrauch dieser Füllung steht dabei, „Speichern“ steht fest unten.
export function eingabe({ app, anfang, beimAendern = () => {}, beimSpeichern, knopf = 'Speichern', kompakt = false, seite = false, jetzt = () => new Date() }) {
  let f = anfang, versucht = false, sichert = false, wannAuf = !seite;
  const tank = f.art === 'tank', felder = {}, gerechnet = {}, optionen = () => ({ stichtag: app.zustand.stichtag, cupraStand: letzterCupraStand(app.zustand.fahrdaten) });

  function zeige() {
    for (const [name, e] of Object.entries(felder)) {
      if (e.type === 'checkbox') e.checked = f[name];
      else if (document.activeElement !== e && e.value !== f[name]) e.value = f[name];
      e.classList.toggle('berechnet', f.berechnet === name);
      if (gerechnet[name]) gerechnet[name].textContent = f.berechnet === name ? 'ausgerechnet' : '';
    }
    if (felder.gesamt && f.berechnet && document.activeElement !== felder[f.berechnet]) felder[f.berechnet].value = f[f.berechnet];
    const m = meldungen(f, app.zustand.eintraege, optionen(), jetzt());
    const sperren = versucht ? m.sperren : m.sperren.filter(s => !/ fehlt\.$/.test(s) && !(document.activeElement === felder.km && /^Der Kilometerstand muss über/.test(s)));
    liste.replaceChildren(...sperren.map(s => h('li', { class: 'sperre' }, s)), ...m.hinweise.map(s => h('li', { class: 'hinweis' }, s)));
    const km = leseZahl(f.km, 'km'), davor = sortiert(app.zustand.eintraege.filter(e => e.id !== f.id)).filter(e => e.datum < f.datum || (e.datum === f.datum && (e.zeit ?? '') <= (f.zeit || '24'))).at(-1);
    const letzter = davor?.km ?? (f.datum >= app.zustand.stichtag ? letzterCupraStand(app.zustand.fahrdaten) : null);
    hilfe.textContent = letzter === null ? '' : kompakt ? `zuletzt ${fmt(letzter, 0)} km${km > letzter ? `, seitdem ${fmt(km - letzter, 0)} km` : ''}` : km > letzter ? `${fmt(km - letzter, 0)} km gefahren` : `zuletzt ${fmt(letzter, 0)} km`;
    hilfe.hidden = letzter === null;
    if (sperren.some(s => /^(Datum|Uhrzeit) fehlt|^Das Datum/.test(s))) wannAuf = true;
    zeigeWann();
    if (seite) zeigeFuellung();
    zeigeWahl();
    return m;
  }
  function zeigeWann() {
    wann.hidden = !wannAuf;
    if (!seite) return;
    wannwort.textContent = wannText(f, jetzt());
    wannknopf.setAttribute('aria-expanded', String(wannAuf));
  }
  function zeigeFuellung() {
    const x = fuellung(app.zustand, alsEintrag(f, jetzt()));
    diese.hidden = !x;
    if (!x) return;
    const u = x.unterschied === null ? null : fmt(Math.abs(x.unterschied), 1);
    diese.replaceChildren(h('div', {}, h('h2', {}, 'Diese Füllung'), h('p', {}, u === null ? 'Liter auf 100 km' : u === '0,0' ? 'wie sonst' : `${u} ${x.unterschied < 0 ? 'weniger' : 'mehr'} als sonst`)),
      h('span', { class: 'zahl' }, fmt(x.verbrauch, 1), u === null ? null : h('span', { class: 'nur-vorlesen' }, ' Liter auf 100 km')));
  }
  const uebernimm = neu => { f = neu; beimAendern(f); zeige(); };

  const zahl = ([name, text, einheit, tastatur]) => {
    felder[name] = h('input', { name, inputmode: tastatur, autocomplete: 'off', enterkeyhint: 'done', value: f[name], oninput: e => uebernimm(setze(f, name, e.target.value)),
      onblur: () => { uebernimm(fertig(f)); felder[name].value = f[name]; } });
    if (name !== 'km') gerechnet[name] = h('small', {});
    return h('label', { class: 'zeile' + (name === 'km' ? ' stand' : '') }, h('span', {}, text, name !== 'km' ? gerechnet[name] : kompakt ? null : hilfe), felder[name], h('span', { class: 'einheit' }, einheit));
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
  const hilfe = kompakt ? h('p', { class: 'hilfe' }) : h('small', {}), liste = h('ul', { class: 'meldungen', 'aria-live': 'polite' });

  // ------------------------------ Tankstelle: in der Nähe, dann die zuletzt genutzten
  const auswahl = h('div', { class: 'auswahl' });
  let umgebung = null;
  function zeigeAuswahl() {
    const gilt = umgebung && f.datum === heute(jetzt()), alle = vereine(gilt ? umgebung.auswahl : [], zuletztGenutzt(app.zustand.eintraege, ZULETZT));
    auswahl.replaceChildren(...alle.map(s => {
      const b = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => uebernimm({ ...f, tankstelle: s.name, ort: s.ort, vorgeschlagen: false }) }, h('strong', {}, s.name), h('span', {}, ` ${s.ort}`));
      Object.assign(b.dataset, { name: s.name, ort: s.ort });
      return b;
    }));
    auswahl.hidden = !alle.length;
    zeigeWahl();
  }
  function zeigeWahl() { for (const b of auswahl.children) b.setAttribute('aria-pressed', String(b.dataset.name === f.tankstelle && b.dataset.ort === f.ort)); }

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

  const wann = h('div', { class: 'wann' }, text('datum', 'Datum', { type: 'date', required: true, onchange: datumGeaendert }), tank ? text('zeit', 'Uhrzeit', { type: 'time', required: true }) : null);
  const wannwort = h('span', {}), wannknopf = seite ? h('button', { type: 'button', class: 'wannknopf', onclick: () => { wannAuf = !wannAuf; zeigeWann(); } }, wannwort, symbol('runter')) : null;
  const diese = seite ? kachel({ class: 'fuellung', hidden: true, 'aria-live': 'polite' }) : null;
  const el = h('form', { class: 'eingabe' + (kompakt ? ' kompakt' : ''), novalidate: true, onsubmit: absenden },
    wann,
    h('div', { class: 'anzeige' }, zahl(FELDER[0]), kompakt ? hilfe : null, ...(tank ? FELDER.slice(1).map(zahl) : [])),
    tank ? h('div', { class: 'ort' }, auswahl, text('tankstelle', 'Tankstelle', { autocapitalize: 'words' }), text('ort', 'Ort', { autocapitalize: 'words' })) : null,
    diese,
    tank ? h('div', { class: 'kachel weiteres' }, schalter('voll', 'Vollgetankt'),
      h('details', { open: f.luecke }, h('summary', {}, 'Davor fehlt ein Tankvorgang'), schalter('luecke', 'Ein Tankvorgang davor wurde nicht eingetragen'),
        h('p', { class: 'hilfe' }, 'Für diesen Abschnitt wird dann kein Verbrauch berechnet.'))) : null,
    liste, seite ? h('div', { class: 'fuss' }, h('div', {}, speichern)) : speichern);
  if (tank) zeigeAuswahl();
  zeige();

  return {
    el, wannknopf,
    wannOffen: () => wannAuf,
    schliesseWann() { wannAuf = false; zeigeWann(); },
    formular: () => f,
    setzeFormular(neu) { f = neu; versucht = false; for (const [n, e] of Object.entries(felder)) if (e.type !== 'checkbox') e.value = f[n]; if (tank) zeigeAuswahl(); zeige(); },
    aktualisiere() { if (tank) zeigeAuswahl(); zeige(); },
    // Ergebnis der Umkreissuche, null: kein Standort
    setzeUmgebung(neu) { umgebung = neu; uebernimm(pruefeVorschlag(f, umgebung?.vorauswahl ?? null, heute(jetzt()))); zeigeAuswahl(); },
    fokus() { felder.km.focus(); },
  };
}
