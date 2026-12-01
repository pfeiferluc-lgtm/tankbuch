// Marken erkennen. Die Logos liegen nur in der eigenen Dropbox (Logos/logos.json), ohne Logo steht ein Schild in Markenfarbe.
const MARKEN = [
  ['aral', 'Aral', /\baral\b/, '#0a3d91', '#fff'], ['shell', 'Shell', /\bshell\b/, '#fbce07', '#b5121b'], ['esso', 'Esso', /\besso\b/, '#fff', '#d5001c'],
  ['agip', 'Agip', /\b(agip|eni)\b/, '#ffd400', '#111'], ['total', 'Total', /\btotal/, '#fff', '#e2001a'], ['jet', 'JET', /\bjet\b/, '#ffd800', '#003b8e'],
  ['orlen', 'Orlen', /\borlen\b/, '#e4002b', '#fff', 'orlen-neu'], ['orlen', 'star', /\bstar\b/, '#e4002b', '#fff'], ['avia', 'Avia', /\bavia\b/, '#e30613', '#fff'], ['hem', 'HEM', /\bhem\b/, '#fff', '#e2001a'],
  ['omv', 'OMV', /\bomv\b/, '#00235a', '#9fe54b'], ['raiffeisen', 'Raiffeisen', /\braiffeisen/, '#00633a', '#ffe500'], ['bft', 'bft', /\bbft\b/, '#0055a5', '#fff'],
  ['westfalen', 'Westfalen', /\bwestfalen\b/, '#e2001a', '#fff'], ['q1', 'Q1', /\bq1\b/, '#e2001a', '#fff'], ['oil', 'OIL!', /\boil!/, '#fff', '#e2001a'],
  ['tamoil', 'Tamoil', /\btamoil\b/, '#0a3d91', '#fff'], ['classic', 'Classic', /\bclassic\b/, '#0b6b3a', '#fff'], ['sprint', 'Sprint', /\bsprint\b/, '#e2001a', '#fff'],
  ['globus', 'Globus', /\bglobus\b/, '#f08a00', '#fff'], ['bell', 'Bell', /\bbell oil\b/, '#0055a5', '#fff'],
  ['frei', 'Calpam', /\bcalpam\b/, '#4f656b', '#fff', 'calpam'],
].map(([art, text, muster, grund, schrift, logo = art]) => ({ art, text, muster, grund, schrift, logo }));

export function markeVon(marke, name) {
  for (const t of [marke, name]) { const m = MARKEN.find(x => x.muster.test((t ?? '').toLowerCase())); if (m) return m; }
  return { art: 'frei', text: marke?.trim() || 'Frei', grund: '#4f656b', schrift: '#fff' };
}
export function logosLesen(j) {
  if (j?.format !== 'tankbuch-logos-1' || !j.logos) return {};
  return Object.fromEntries(MARKEN.map(m => [m.logo, j.logos[m.logo]]).filter(([, d]) => typeof d === 'string' && /^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(d)));
}
