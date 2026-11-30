// Liest und schreibt ZIP-Dateien (Methoden „gespeichert“ und „deflate“) nur mit Bordmitteln des Browsers.
export class MappeFehler extends Error {
  constructor(art, text) { super(text); this.art = art; }
}
const kaputt = () => new MappeFehler('kaputt', 'Die Excel-Datei ist beschädigt oder keine xlsx-Datei.');

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const durch = async (bytes, strom) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(strom)).arrayBuffer());

const ENDE = 0x06054b50, EINTRAG = 0x02014b50, KOPF = 0x04034b50;

export async function entpacken(bytes) {
  const sicht = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    let ende = bytes.length - 22;
    while (ende >= 0 && sicht.getUint32(ende, true) !== ENDE) ende--;
    if (ende < 0) throw kaputt();
    const anzahl = sicht.getUint16(ende + 10, true);
    let stelle = sicht.getUint32(ende + 16, true);
    const aus = new Map();
    for (let i = 0; i < anzahl; i++) {
      if (sicht.getUint32(stelle, true) !== EINTRAG) throw kaputt();
      const methode = sicht.getUint16(stelle + 10, true), crc = sicht.getUint32(stelle + 16, true);
      const gepackt = sicht.getUint32(stelle + 20, true), kopf = sicht.getUint32(stelle + 42, true);
      const nameLaenge = sicht.getUint16(stelle + 28, true), extra = sicht.getUint16(stelle + 30, true), notiz = sicht.getUint16(stelle + 32, true);
      const name = new TextDecoder().decode(bytes.subarray(stelle + 46, stelle + 46 + nameLaenge));
      if (sicht.getUint32(kopf, true) !== KOPF || (methode !== 0 && methode !== 8)) throw kaputt();
      const start = kopf + 30 + sicht.getUint16(kopf + 26, true) + sicht.getUint16(kopf + 28, true);
      if (start + gepackt > bytes.length) throw kaputt();
      const roh = bytes.subarray(start, start + gepackt);
      const inhalt = methode === 0 ? roh.slice() : await durch(roh, new DecompressionStream('deflate-raw'));
      if (crc32(inhalt) !== crc) throw kaputt();
      aus.set(name, inhalt);
      stelle += 46 + nameLaenge + extra + notiz;
    }
    return aus;
  } catch { throw kaputt(); }
}

export async function packen(teile) {
  const stuecke = [], verzeichnis = [];
  let stelle = 0;
  for (const [name, inhalt] of teile) {
    const n = new TextEncoder().encode(name), roh = inhalt.length ? await durch(inhalt, new CompressionStream('deflate-raw')) : inhalt;
    const felder = k => {
      const d = new DataView(new ArrayBuffer(k ? 46 : 30));
      let p = 0;
      const u16 = x => { d.setUint16(p, x, true); p += 2; }, u32 = x => { d.setUint32(p, x, true); p += 4; };
      u32(k ? EINTRAG : KOPF);
      if (k) u16(20);
      u16(20); u16(0x800); u16(inhalt.length ? 8 : 0); u16(0); u16(0x21);
      u32(crc32(inhalt)); u32(roh.length); u32(inhalt.length); u16(n.length); u16(0);
      if (k) { u16(0); u16(0); u16(0); u32(0); u32(stelle); }
      return new Uint8Array(d.buffer);
    };
    verzeichnis.push(felder(true), n);
    stuecke.push(felder(false), n, roh);
    stelle += 30 + n.length + roh.length;
  }
  const groesse = verzeichnis.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, ENDE, true);
  e.setUint16(8, teile.size, true); e.setUint16(10, teile.size, true);
  e.setUint32(12, groesse, true); e.setUint32(16, stelle, true);
  return new Uint8Array(await new Blob([...stuecke, ...verzeichnis, e]).arrayBuffer());
}
