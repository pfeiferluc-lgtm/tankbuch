// Übergang ohne Schlüssel: Adresse der öffentlichen Preisliste eines Ortes. Die App ruft sie nie selbst ab, sie öffnet sie nur im Browser.
const SEITE = 'https://www.benzinpreis-aktuell.de/', UMKREIS = 10, LISTE = { e5: 'benzinpreise', e10: 'e10preise', diesel: 'dieselpreise' };
const ERSATZ = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
const alsTeil = ort => ort.normalize('NFC').toLowerCase().replace(/[äöüß]/g, z => ERSATZ[z]).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function leseOrt(text) {
  const [, plz, ort] = /^(\d{5}) (\p{L}[\p{L}\p{M} .()-]*)$/u.exec(text.trim().replace(/\s+/g, ' ')) ?? [];
  return plz ? { plz, ort } : null;
}
export const adresse = ({ plz, ort }, sorte) => `${SEITE}${plz}-${alsTeil(ort)}-aktuelle-${LISTE[sorte]}?umkreis=${UMKREIS}`;
