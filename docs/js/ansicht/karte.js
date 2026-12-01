// Verschiebbare Karte mit Kacheln von OpenStreetMap. Kennt keine Preise. Der eigene Standort ist nur ein Punkt obenauf:
// Er bestimmt keine Kachel, steht in keiner Adresse und wird nicht gespeichert.
import { entzerre, kacheln, KACHEL, passe, spannweite, vonWelt, ZOOM, zuWelt } from '../kern/karte.js';
import { h } from './dom.js';

const ADRESSE = 'https://tile.openstreetmap.org', ZUG = 6, SCHRITT = 60, UEBER = 80;
// Strecke: heller Rand, damit die Linie auf hellen und dunklen Karten zu sehen ist.
const LINIE = [[8, '#ffffff'], [4.5, '#1f6feb']];
const px = (x, y) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;

export function erzeugeKarte({ waehle, dazu = [] }) {
  const flaeche = h('div', { class: 'karten-kacheln', 'aria-hidden': 'true' }), ebene = h('div', { class: 'karten-stifte' });
  const leinwand = h('canvas', { class: 'karten-linie', hidden: true, 'aria-hidden': 'true' });
  const ich = h('span', { class: 'karten-ich', hidden: true, 'aria-hidden': 'true' });
  const bilder = new Map(), stifte = new Map(), finger = new Map();
  let sicht = passe([], 340, 380), punkte = [], gewaehlt = null, gezogen = false, bewegt = false, geplant = false, hier = null, linie = [];

  const el = h('div', { class: 'karte', tabindex: '0', role: 'group', 'aria-label': 'Karte der Tankstellen' }, flaeche, leinwand, ebene, ich,
    h('div', { class: 'karten-bedienung karten-zoom' }, h('button', { type: 'button', 'aria-label': 'Vergrößern', onclick: () => stufe(1) }, '+'), h('button', { type: 'button', 'aria-label': 'Verkleinern', onclick: () => stufe(-1) }, '−')),
    h('div', { class: 'karten-bedienung karten-suche' }, dazu),
    h('a', { class: 'karten-bedienung karten-quelle', target: '_blank', rel: 'noopener', href: 'https://www.openstreetmap.org/copyright' }, '© OpenStreetMap-Mitwirkende'));
  const breite = () => el.clientWidth ?? 340, hoehe = () => el.clientHeight ?? 380;

  // Die Adresse der App darf mit, sonst nichts: Der Kartendienst verlangt eine Herkunft.
  function bild(k) {
    const e = { ...k, fertig: false };
    const ende = gut => () => { e.fertig = true; e.gut = gut; e.img.hidden = !gut; plane(); };
    e.img = h('img', { alt: '', draggable: 'false', referrerpolicy: 'origin', onload: ende(true), onerror: ende(false), src: `${ADRESSE}/${k.z}/${k.x}/${k.y}.png` });
    flaeche.append(e.img);
    return e;
  }
  function ziehe(b, ho, ecke) {
    leinwand.hidden = !linie.length;
    const stift = linie.length ? leinwand.getContext?.('2d') : null;
    if (!stift) return;
    const dichte = globalThis.devicePixelRatio || 1, f = 2 ** sicht.z;
    // Neue Maße leeren die Fläche.
    leinwand.width = Math.round(b * dichte); leinwand.height = Math.round(ho * dichte);
    stift.scale(dichte, dichte);
    stift.lineJoin = stift.lineCap = 'round';
    stift.beginPath();
    let u = Infinity, v = Infinity;
    linie.forEach((p, i) => {
      const x = p.x * f - ecke.x, y = p.y * f - ecke.y;
      if (Math.abs(x - u) + Math.abs(y - v) < 1 && i < linie.length - 1) return;
      stift.lineTo(x, y); u = x; v = y;
    });
    for (const [dicke, farbe] of LINIE) { stift.lineWidth = dicke; stift.strokeStyle = farbe; stift.stroke(); }
  }
  function male() {
    const b = breite(), ho = hoehe();
    if (!b || !ho) return;
    const noetig = kacheln(sicht, sicht.z, b, ho), m = zuWelt(sicht, sicht.z), ecke = { x: m.x - b / 2, y: m.y - ho / 2 };
    const name = k => `${k.z}/${k.x}/${k.y}`, da = new Set(noetig.map(name));
    for (const k of noetig) if (!bilder.has(name(k))) bilder.set(name(k), bild(k));
    // Bilder der vorigen Stufe bleiben liegen, bis die neuen da sind, sonst blitzt die Karte leer auf.
    const alle = noetig.every(k => bilder.get(name(k)).fertig), stufe = Math.round(sicht.z);
    for (const [n, e] of bilder) {
      const g = KACHEL * 2 ** (sicht.z - e.z), x = e.x * g - ecke.x, y = e.y * g - ecke.y;
      if (!da.has(n) && (alle || e.z === stufe || x > b || y > ho || x + g < 0 || y + g < 0)) { e.img.remove(); bilder.delete(n); continue; }
      e.img.style.transform = `${px(x, y)} scale(${((g + 0.5) / KACHEL).toFixed(4)})`;
    }
    ziehe(b, ho, ecke);
    ich.hidden = !hier;
    if (hier) { const w = zuWelt(hier, sicht.z); ich.style.transform = px(w.x - ecke.x, w.y - ecke.y); }
    for (const s of entzerre(punkte.map(p => { const w = zuWelt(p, sicht.z); return { ...p, x: w.x - ecke.x, y: w.y - ecke.y, rang: p.id === gewaehlt ? -1 : p.rang }; }))) {
      const e = stifte.get(s.id);
      e.className = ['stift', ...s.art, s.klein ? 'punkt' : '', s.id === gewaehlt ? 'an' : ''].filter(Boolean).join(' ');
      e.setAttribute('aria-pressed', String(s.id === gewaehlt));
      e.hidden = s.x < -UEBER || s.y < -UEBER || s.x > b + UEBER || s.y > ho + UEBER;
      e.style.transform = px(s.x, s.y);
      e.style.zIndex = String(s.id === gewaehlt ? 3 : s.klein ? 1 : 2);
    }
  }
  function plane() {
    if (geplant) return;
    if (!globalThis.requestAnimationFrame) { male(); return; }
    geplant = true;
    requestAnimationFrame(() => { geplant = false; male(); });
  }
  function schiebe(dx, dy) {
    const m = zuWelt(sicht, sicht.z), n = vonWelt({ x: m.x - dx, y: m.y - dy }, sicht.z);
    sicht = { z: sicht.z, lat: Math.min(Math.max(n.lat, -85), 85), lon: Math.min(Math.max(n.lon, -180), 180) };
    bewegt = true; plane();
  }
  function zoome(z, x = breite() / 2, y = hoehe() / 2) {
    const ziel = Math.min(Math.max(z, ZOOM.min), ZOOM.max), dx = x - breite() / 2, dy = y - hoehe() / 2, m = zuWelt(sicht, sicht.z);
    const fest = zuWelt(vonWelt({ x: m.x + dx, y: m.y + dy }, sicht.z), ziel);
    sicht = { ...vonWelt({ x: fest.x - dx, y: fest.y - dy }, ziel), z: ziel };
    bewegt = true; plane();
  }
  const stufe = d => zoome(Math.round(sicht.z) + d);
  const ort = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const lage = () => { const [a, b = a] = [...finger.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, weite: Math.hypot(a.x - b.x, a.y - b.y), anzahl: finger.size }; };
  const bedienung = e => e.target.closest?.('.karten-bedienung');

  el.addEventListener('pointerdown', e => {
    if (bedienung(e) || e.button > 0 || finger.size > 1) return;
    if (e.isPrimary) finger.clear();
    if (!finger.size) gezogen = false;
    finger.set(e.pointerId, { ...ort(e), x0: ort(e).x, y0: ort(e).y });
  });
  el.addEventListener('pointermove', e => {
    const f = finger.get(e.pointerId);
    if (!f) return;
    const vorher = lage(), n = ort(e);
    // Erst ab einer kleinen Strecke ist es ein Zug, sonst ein Antippen. Vor dem Festhalten käme der Tipp nicht beim Schild an.
    if (!gezogen && finger.size < 2 && Math.hypot(n.x - f.x0, n.y - f.y0) < ZUG) return;
    if (!gezogen) { gezogen = true; for (const id of finger.keys()) try { el.setPointerCapture(id); } catch { /* Finger schon weg */ } }
    f.x = n.x; f.y = n.y;
    const jetzt = lage();
    if (finger.size > 1 && vorher.weite > 10) zoome(sicht.z + Math.log2(Math.max(jetzt.weite, 10) / vorher.weite), vorher.x, vorher.y);
    schiebe(jetzt.x - vorher.x, jetzt.y - vorher.y);
  });
  // Gibt das angetippte Schild den Finger an die Karte ab, meldet es das auch hier: Das beendet den Zug nicht.
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, e => { if (n !== 'lostpointercapture' || e.target === el) finger.delete(e.pointerId); });
  el.addEventListener('click', e => { if (gezogen && !bedienung(e)) { e.stopPropagation(); e.preventDefault(); } }, true);
  el.addEventListener('dblclick', e => { if (!bedienung(e) && !e.target.closest?.('.stift')) { const p = ort(e); zoome(Math.round(sicht.z) + 1, p.x, p.y); } });
  el.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const p = ort(e); zoome(sicht.z - e.deltaY / 100, p.x, p.y); });
  el.addEventListener('keydown', e => {
    const w = { ArrowLeft: [SCHRITT, 0], ArrowRight: [-SCHRITT, 0], ArrowUp: [0, SCHRITT], ArrowDown: [0, -SCHRITT] }[e.key];
    if (e.target !== el) return;
    if (w) { e.preventDefault(); schiebe(...w); } else if (e.key === '+') stufe(1); else if (e.key === '-') stufe(-1);
  });
  globalThis.addEventListener?.('online', () => { for (const [n, e] of bilder) if (e.fertig && !e.gut) { e.img.remove(); bilder.delete(n); } plane(); });
  if (globalThis.ResizeObserver) new ResizeObserver(plane).observe(el);

  return {
    el, mitte: () => ({ lat: sicht.lat, lon: sicht.lon }), weite: () => spannweite(sicht, sicht.z, breite(), hoehe()),
    zieht: () => finger.size > 0, bewegt: () => bewegt,
    standort(p) { hier = p; plane(); },
    linie(strecke) { linie = strecke.map(p => zuWelt(p, 0)); plane(); },
    passe(liste) { sicht = passe(liste, breite() || 340, hoehe() || 380); bewegt = false; plane(); },
    // punkt: { id, lat, lon, rang, art: [Klassen], titel, inhalt: [Elemente] }
    zeige(neu, auswahl) {
      punkte = neu; gewaehlt = auswahl;
      const ids = new Set(neu.map(p => p.id));
      for (const id of [...stifte.keys()]) if (!ids.has(id)) stifte.delete(id);
      for (const p of neu) {
        if (!stifte.has(p.id)) stifte.set(p.id, h('button', { type: 'button', onclick: () => waehle(p.id) }));
        const e = stifte.get(p.id);
        e.setAttribute('aria-label', p.titel); e.replaceChildren(...p.inhalt);
      }
      const soll = [...stifte.values()];
      if (soll.length !== ebene.children.length || soll.some((s, i) => s !== ebene.children[i])) ebene.replaceChildren(...soll);
      male();
    },
  };
}
