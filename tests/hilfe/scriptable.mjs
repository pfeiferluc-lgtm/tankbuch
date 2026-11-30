// Nachgebautes Scriptable, so weit das Widget es braucht (Vorlage: scriptable.app/docs/reference). Unbekannte Aufrufe schlagen fehl.
import vm from 'node:vm';

export function starteSkript(quelle, { parameter = null, daten = null, imWidget = true, bund = new Map(), dateien = new Map(), ort = null, netz = async () => { throw new Error('offline'); }, jetzt = Date.now(), antworten = [], gesperrt = false, nurLesen = false, groesse = 'small' } = {}) {
  const spuren = { anfragen: [], meldungen: [], widget: null, fertig: 0, vorschau: [], ortsfragen: 0 };
  class Color { constructor(hex) { this.hex = hex; } static dynamic(hell, dunkel) { return { hell: hell.hex, dunkel: dunkel.hex }; } }
  class Font { constructor(name, size) { Object.assign(this, { name, size }); } }
  for (const f of ['systemFont', 'mediumSystemFont', 'semiboldSystemFont', 'boldSystemFont']) Font[f] = size => new Font(f, size);
  class Size { constructor(width, height) { Object.assign(this, { width, height }); } }
  class Kasten {
    constructor() { this.kinder = []; }
    addText(t) { if (typeof t !== 'string') throw new TypeError('Expected value of type string'); const e = { text: t, rightAlignText() {}, centerAlignText() {}, leftAlignText() {} }; this.kinder.push(e); return e; }
    addStack() { const k = new Kasten(); this.kinder.push(k); return k; }
    addSpacer(l) { this.kinder.push({ abstand: l ?? null }); }
    layoutVertically() { this.senkrecht = true; } layoutHorizontally() {} centerAlignContent() {} topAlignContent() {} bottomAlignContent() {} setPadding(...p) { this.rand = p; }
  }
  class ListWidget extends Kasten { async presentSmall() { spuren.vorschau.push(this); } }
  class Request {
    constructor(url) { this.url = url; this.timeoutInterval = 60; }
    async loadString() {
      spuren.anfragen.push(this.url);
      const { status = 200, text } = await netz(this.url);
      this.response = { statusCode: status };
      return text;
    }
  }
  class Alert {
    constructor() { this.aktionen = []; this.felder = []; }
    addAction(t) { this.aktionen.push(t); } addDestructiveAction(t) { this.aktionen.push(t); } addCancelAction(t) { this.abbruch = t; }
    addSecureTextField(p, t) { this.felder.push({ verdeckt: true, text: t ?? '' }); return this.felder.at(-1); }
    addTextField() { throw new Error('Der Schlüssel darf nicht sichtbar eingegeben werden.'); }
    textFieldValue(i) { return this.felder[i].text; }
    async presentAlert() {
      spuren.meldungen.push({ titel: this.title, text: this.message, aktionen: this.aktionen, felder: this.felder.length });
      const a = antworten.shift();
      if (a === undefined || a === null) return -1;
      if (typeof a === 'object') { this.felder[0].text = a.text; return 0; }
      const i = this.aktionen.indexOf(a);
      if (i < 0) throw new Error(`Die Aktion „${a}“ gibt es nicht: ${this.aktionen.join(', ')}`);
      return i;
    }
    presentSheet() { return this.presentAlert(); }
  }
  const zu = () => { if (gesperrt) throw new Error('errSecInteractionNotAllowed'); };
  const fm = { libraryDirectory: () => '/lib', joinPath: (a, b) => `${a}/${b}`, fileExists: p => dateien.has(p), createDirectory: p => { if (nurLesen) throw new Error('schreibgeschützt'); dateien.set(p, null); },
    readString: p => dateien.get(p), writeString: (p, t) => { if (nurLesen) throw new Error('schreibgeschützt'); dateien.set(p, t); }, remove: p => { dateien.delete(p); } };
  class Zeit extends Date { constructor(...a) { super(...(a.length ? a : [jetzt])); } static now() { return jetzt; } }
  const umgebung = vm.createContext({
    Color, Font, Size, ListWidget, Request, Alert, Date: Zeit, console,
    Keychain: { contains: k => !gesperrt && bund.has(k), get: k => { zu(); if (!bund.has(k)) throw new Error('kein Eintrag'); return bund.get(k); }, set: (k, v) => { zu(); bund.set(k, v); }, remove: k => { zu(); bund.delete(k); } },
    FileManager: { local: () => fm },
    Location: { setAccuracyToHundredMeters() {}, current: () => { spuren.ortsfragen++; return ort === 'haengt' ? new Promise(() => {}) : ort ? Promise.resolve({ latitude: ort.lat, longitude: ort.lon, altitude: 0, horizontalAccuracy: ort.genau ?? 50, verticalAccuracy: 1 }) : Promise.reject(new Error('kein Ort')); } },
    Timer: { schedule: (ms, _, f) => { const t = setTimeout(f, ort === 'haengt' ? 1 : ms); return { invalidate: () => clearTimeout(t) }; } },
    config: { runsInWidget: imWidget, runsInApp: !imWidget, widgetFamily: imWidget ? groesse : null, runsInAccessoryWidget: false },
    args: { widgetParameter: parameter, queryParameters: daten === null ? {} : { daten } },
    Script: { setWidget: w => { spuren.widget = w; }, complete: () => { spuren.fertig++; }, name: () => 'Tankbuch' },
  });
  return vm.runInContext(`(async () => {${quelle}\n})()`, umgebung).then(() => ({ ...spuren, bund, dateien }));
}
export const texte = k => (k?.kinder ?? []).flatMap(x => (x.kinder ? texte(x) : typeof x.text === 'string' ? [x.text] : []));
