// Schreibt Werte in benannte Bereiche einer xlsx-Datei und lässt alles andere stehen.
import { entpacken, packen, MappeFehler } from './zip.js';
export { MappeFehler };

const ohneRef = name => new MappeFehler('bereich-fehlt', `In der Excel-Datei fehlt der Bereich „${name}“.`);
const kaputt = () => new MappeFehler('kaputt', 'Die Excel-Datei hat einen unerwarteten Aufbau.');

const ENTITAET = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const lesbar = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (a, n) =>
  n[0] !== '#' ? ENTITAET[n] ?? a : String.fromCodePoint(/x/i.test(n[1]) ? parseInt(n.slice(2), 16) : +n.slice(1)));
// In XML verbotene Zeichen fallen weg, „_x0041_“ würde Excel sonst als Zeichencode lesen.
const maskiert = s => s.toWellFormed().replace(/�/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
  .replace(/_(?=x[\da-f]{4}_)/gi, '_x005F_').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attribut = (s, n) => { const m = new RegExp(`(?:^|\\s)${n}=(?:"([^"]*)"|'([^']*)')`).exec(s); return m ? lesbar(m[1] ?? m[2]) : null; };

const spalteZahl = s => [...s].reduce((n, b) => n * 26 + b.charCodeAt(0) - 64, 0);
const spalteText = n => (n > 26 ? spalteText(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));

class Blatt {
  constructor(xml) {
    const m = /<sheetData\s*\/>|<sheetData\b[^>]*>([\s\S]*)<\/sheetData>/.exec(xml);
    if (!m) throw kaputt();
    this.davor = xml.slice(0, m.index);
    this.danach = xml.slice(m.index + m[0].length);
    this.zeilen = new Map();
    let letzte = 0;
    for (const z of (m[1] ?? '').matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      letzte = +(attribut(z[1], 'r') ?? letzte + 1);
      this.zeilen.set(letzte, { merkmale: z[1], xml: z[2] ?? '', zellen: null });
    }
  }
  zeile(nr) {
    if (!this.zeilen.has(nr)) this.zeilen.set(nr, { merkmale: ` r="${nr}"`, xml: '', zellen: null, neu: true });
    const z = this.zeilen.get(nr);
    if (!z.zellen) {
      z.zellen = new Map();
      let letzte = 0;
      for (const c of z.xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const r = attribut(c[1], 'r');
        letzte = r ? spalteZahl(r.replace(/\d+/, '')) : letzte + 1;
        z.zellen.set(letzte, { xml: r ? c[0] : c[0].replace('<c', `<c r="${spalteText(letzte)}${nr}"`), merkmale: c[1], formel: /<f\b/.test(c[2] ?? '') });
      }
    }
    return z;
  }
  hatFormel(spalte, nr) { return this.zeilen.has(nr) && Boolean(this.zeile(nr).zellen.get(spalte)?.formel); }
  setze(spalte, nr, wert) {
    if (wert === null && !this.zeilen.has(nr)) return;
    const z = this.zeile(nr), alt = z.zellen.get(spalte);
    if (wert === null && !alt) return;
    const stil = alt && attribut(alt.merkmale, 's'), kopf = `<c r="${spalteText(spalte)}${nr}"${stil ? ` s="${stil}"` : ''}`;
    const xml = wert === null ? kopf + '/>' : typeof wert === 'number' ? `${kopf}><v>${wert}</v></c>`
      : `${kopf} t="inlineStr"><is><t xml:space="preserve">${maskiert(wert)}</t></is></c>`;
    if (!alt) z.merkmale = z.merkmale.replace(/\s+spans=("[^"]*"|'[^']*')/, '');
    z.zellen.set(spalte, { xml, merkmale: stil ? ` s="${stil}"` : '', formel: false });
  }
  alsXml() {
    const inhalt = [...this.zeilen].sort(([a], [b]) => a - b).map(([, z]) => {
      const x = z.zellen ? [...z.zellen].sort(([a], [b]) => a - b).map(([, c]) => c.xml).join('') : z.xml;
      return x ? `<row${z.merkmale}>${x}</row>` : `<row${z.merkmale}/>`;
    }).join('');
    return `${this.davor}<sheetData>${inhalt}</sheetData>${this.danach}`;
  }
}

class Mappe {
  constructor(teile) {
    this.teile = teile;
    this.blaetter = new Map();
    this.wb = this.lies('xl/workbook.xml');
    const ziele = new Map([...this.lies('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*?)\/?>/g)].map(m => [attribut(m[1], 'Id'), attribut(m[1], 'Target')]));
    this.pfade = new Map([...this.wb.matchAll(/<sheet\b([^>]*?)\/?>/g)].map(m => {
      const ziel = ziele.get(attribut(m[1], 'r:id')) ?? '';
      return [attribut(m[1], 'name'), ziel.startsWith('/') ? ziel.slice(1) : 'xl/' + ziel];
    }));
    this.namen = new Map([...this.wb.matchAll(/<definedName\b([^>]*)>([^<]*)<\/definedName>/g)]
      .filter(m => attribut(m[1], 'localSheetId') === null).map(m => [attribut(m[1], 'name'), lesbar(m[2])]));
  }
  lies(pfad) {
    if (!this.teile.has(pfad)) throw kaputt();
    return new TextDecoder().decode(this.teile.get(pfad));
  }
  bereich(name) {
    const m = /^(?:'((?:[^']|'')+)'|([^'!]+))!\$([A-Z]+)\$(\d+)(?::\$([A-Z]+)\$(\d+))?$/.exec(this.namen.get(name) ?? '');
    const pfad = m && this.pfade.get(m[1]?.replaceAll("''", "'") ?? m[2]);
    if (!pfad || !this.teile.has(pfad) || (m[5] ?? m[3]) !== m[3]) throw ohneRef(name);
    return { pfad, spalte: spalteZahl(m[3]), von: +m[4], bis: +(m[6] ?? m[4]) };
  }
  laenge(name) { const b = this.bereich(name); return b.bis - b.von + 1; }
  blatt(pfad) {
    if (!this.blaetter.has(pfad)) this.blaetter.set(pfad, new Blatt(this.lies(pfad)));
    return this.blaetter.get(pfad);
  }
  schreibe(name, werte) {
    const b = this.bereich(name);
    if (werte.length > b.bis - b.von + 1) throw new MappeFehler('voll', `In der Excel-Datei ist im Bereich „${name}“ kein Platz mehr.`);
    for (const w of werte) if (!(w === null || typeof w === 'string' || Number.isFinite(w))) throw new TypeError(`Unbrauchbarer Wert für ${name}`);
    const blatt = this.blatt(b.pfad);
    for (let nr = b.von; nr <= b.bis; nr++) if (blatt.hatFormel(b.spalte, nr)) throw ohneRef(name);
    for (let nr = b.von; nr <= b.bis; nr++) blatt.setze(b.spalte, nr, werte[nr - b.von] ?? null);
  }
  async speichere() {
    const teile = new Map(this.teile), schreib = (pfad, xml) => teile.set(pfad, new TextEncoder().encode(xml));
    for (const [pfad, blatt] of this.blaetter) schreib(pfad, blatt.alsXml());
    let wb = this.wb;
    if (/<calcPr\b/.test(wb)) wb = wb.replace(/<calcPr\b([^>]*?)(\/?)>/, (_, a, zu) => `<calcPr${a.replace(/\s+fullCalcOnLoad=("[^"]*"|'[^']*')/, '')} fullCalcOnLoad="1"${zu}>`);
    else wb = wb.replace(/(<\/definedNames>|<definedNames\s*\/>)/, '$1<calcPr fullCalcOnLoad="1"/>');
    schreib('xl/workbook.xml', wb);
    return packen(teile);
  }
}

export async function oeffne(bytes) { return new Mappe(await entpacken(bytes)); }
