// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: gas-pump;

// Tankbuch-Widget für Scriptable. Das Skript muss „Tankbuch“ heißen.
// Preise: Tankerkönig (Daten der MTS-K), CC BY 4.0. Verzeichnis: © OpenStreetMap-Mitwirkende.
// Der Standort verlässt das iPhone nicht und wird nicht gespeichert. Der Schlüssel liegt im Schlüsselbund.
// Die Datei entsteht aus werkzeuge/widget-huelle.js und docs/js/kern: node werkzeuge/widget-bauen.mjs
/*__KERN__*/
const { lesePreise, leseUmkreis, PreisFehler, SORTEN } = M_preise, { fmt } = M_zahl;
const { flach, FORMAT_WIDGET, gedeckt, leseArt, lesePaket, leseSchluessel, plane, standText, suchpunktFlach, zeilenFavoriten, zeilenNaehe } = M_widget;
const ADRESSE = 'https://pfeiferluc-lgtm.github.io/tankbuch/', DIENST = 'https://creativecommons.tankerkoenig.de/json/';
const SCHLUESSEL = 'tankbuch-tankerkoenig', PROBE = 'tankbuch-probe', MINUTE = 60000, UNGENAU = 3000;
const ARTEN = { favoriten: 'Favoriten', naehe: 'In der Nähe' };
const jetzt = () => Date.now();

// Ablage: eigener Ordner, nicht in der iCloud. Ein Fehler beim Lesen oder Schreiben darf das Widget nicht aufhalten.
const fm = FileManager.local(), ordner = fm.joinPath(fm.libraryDirectory(), 'tankbuch-widget');
const pfad = name => fm.joinPath(ordner, `${name}.json`);
function lies(name) { try { return fm.fileExists(pfad(name)) ? JSON.parse(fm.readString(pfad(name))) : null; } catch { return null; } }
function schreib(name, inhalt) {
  try { if (!fm.fileExists(ordner)) fm.createDirectory(ordner, true); fm.writeString(pfad(name), JSON.stringify(inhalt)); } catch { /* dann ohne Gedächtnis */ }
}
function loesche(name) { try { if (fm.fileExists(pfad(name))) fm.remove(pfad(name)); } catch { /* bleibt liegen */ } }
function schluessel() { try { return Keychain.contains(SCHLUESSEL) ? Keychain.get(SCHLUESSEL) : null; } catch { return null; } }
const liesZeit = x => (Number.isFinite(x?.zeit) ? x.zeit : null);
// lesePaket gibt die Angaben ohne Format zurück, und so liegen sie auch in der Ablage.
const liesPaket = () => { const p = lies('paket'); return p && lesePaket(JSON.stringify({ format: FORMAT_WIDGET, ...p })); };

async function hole(adresse) {
  const r = new Request(adresse);
  r.timeoutInterval = 12;
  let t;
  try { t = await r.loadString(); } catch { throw new PreisFehler('Keine Verbindung zum Netz.'); }
  if (r.response?.statusCode !== 200) throw new PreisFehler(`Der Dienst ist gerade nicht erreichbar (${r.response?.statusCode ?? '?'}).`);
  return t;
}
const entziffere = t => { try { return JSON.parse(t); } catch { throw new PreisFehler('Unerwartete Antwort vom Dienst.'); } };
async function frage(weg) {
  const s = schluessel();
  if (!s) throw new PreisFehler('Öffne das Skript in Scriptable und gib deinen Schlüssel ein.');
  schreib('anfrage', { zeit: jetzt() });
  return entziffere(await hole(`${DIENST}${weg}&apikey=${s}`));
}
async function punkte(neu = false) {
  const alt = lies('punkte');
  if (!neu && Array.isArray(alt) && alt.length) return alt;
  const p = flach(entziffere(await hole(`${ADRESSE}daten/tankstellen.json`)));
  if (p.length) schreib('punkte', p);
  return p;
}
// Jeder Fehler (keine Erlaubnis, gesperrt, zu ungenau, Frist vorbei) ergibt null.
async function standort(frist) {
  try {
    Location.setAccuracyToHundredMeters();
    const p = await new Promise(fertig => {
      const uhr = Timer.schedule(frist, false, () => fertig(null)), aus = x => { uhr.invalidate(); fertig(x); };
      Location.current().then(aus, () => aus(null));
    });
    return p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && (p.horizontalAccuracy ?? 0) <= UNGENAU ? { lat: p.latitude, lon: p.longitude } : null;
  } catch { return null; }
}

function planen(art, stand) {
  const w = lies('wartet'), wartet = liesZeit(w) === null ? null : w;
  const p = plane({ art, jetzt: jetzt(), stand, anfrage: liesZeit(lies('anfrage')), wartet });
  if (p.warten) schreib('wartet', { art, zeit: jetzt() });
  else if (p.laden && wartet?.art === art) loesche('wartet');
  return p;
}
// Lädt, wenn es Zeit ist, und behält sonst die letzten Werte samt Uhrzeit.
async function aktuell(art, alt, lade) {
  const plan = planen(art, liesZeit(alt));
  let werte = alt, fehler = null;
  if (plan.laden) try { werte = { zeit: jetzt(), ...(await lade()) }; schreib(art, werte); } catch (e) { fehler = e; }
  return { werte, stand: standText(liesZeit(werte), jetzt()), fehler, wieder: plan.wieder };
}
const grund = e => (e instanceof PreisFehler ? e.message : 'Gerade sind keine Preise da.');

async function favoriten(paket) {
  if (!paket.tankstellen.length) return hinweis('Wähle im Tankbuch unter „Preise“ deine Tankstellen aus und übergib sie ans Widget.');
  const ids = paket.tankstellen.map(s => s.id), alt = lies('favoriten');
  const passt = alt?.preise && typeof alt.preise === 'object' && ids.every(id => id in alt.preise);
  const { werte, stand, fehler, wieder } = await aktuell('favoriten', passt ? alt : null, async () => {
    const p = lesePreise(await frage(`prices.php?ids=${ids.join(',')}`));
    return { preise: Object.fromEntries(ids.map(id => [id, p[id] ?? null])) };
  });
  if (stand.zuAlt) return hinweis(fehler ? grund(fehler) : 'Die Preise kommen gleich.', wieder);
  return tafel({ sorte: paket.sorte, art: 'favoriten', zeilen: zeilenFavoriten(paket, werte.preise), stand, wieder });
}

async function naehe(paket, frist) {
  const pos = await standort(frist), alt = lies('naehe');
  const passt = alt && Array.isArray(alt.stationen) && Number.isFinite(alt.mitte?.lat) && Number.isFinite(alt.mitte?.lon) && gedeckt(alt.mitte, pos);
  const { werte, stand, fehler, wieder } = await aktuell('naehe', passt ? alt : null, async () => {
    if (!pos) throw new PreisFehler('Der Standort ist nicht verfügbar. Erlaube ihn Scriptable unter Einstellungen, Ortungsdienste.');
    const mitte = suchpunktFlach(await punkte(), pos);
    if (!mitte) throw new PreisFehler('Im Umkreis von 25 km ist keine Tankstelle bekannt.');
    // Nach draußen geht nur die nächste Tankstelle aus dem Verzeichnis, immer mit 15 km Umkreis.
    const l = leseUmkreis(await frage(`list.php?lat=${mitte.lat.toFixed(3)}&lng=${mitte.lon.toFixed(3)}&rad=15&sort=dist&type=all`));
    return { mitte, stationen: l.map(({ name, marke, ort, lat, lon, offen, e5, e10, diesel }) => ({ name, marke, ort, lat, lon, offen, e5, e10, diesel })) };
  });
  if (stand.zuAlt) return hinweis(fehler ? grund(fehler) : 'Die Preise kommen gleich.', wieder);
  const zeilen = zeilenNaehe(werte.stationen, pos, paket.sorte);
  return zeilen.length ? tafel({ sorte: paket.sorte, art: 'naehe', zeilen, stand, wieder }) : hinweis('Im Umkreis von 10 km ist gerade keine geöffnete Tankstelle mit Preis.', wieder);
}

// Zeigt, was an diesem Ort erreichbar ist, zum Beispiel im Auto bei gesperrtem iPhone. Ohne Koordinaten und ohne Schlüssel.
async function probe(frist) {
  const klappt = async fn => { try { return Boolean(await fn()); } catch { return false; } };
  const l = [['Netz', await klappt(() => hole(`${ADRESSE}manifest.webmanifest`))], ['Ort', await klappt(() => standort(frist))], ['Schlüsselbund', await klappt(() => Keychain.get(PROBE) === 'ja')], ['Datei', await klappt(() => lies('probe')?.ok === true)]];
  const w = blatt(jetzt() + 5 * MINUTE), zwei = n => String(n).padStart(2, '0'), d = new Date(jetzt());
  schrift(w, 'Tankbuch-Test', Font.boldSystemFont(13), FARBE.text);
  for (const [was, gut] of l) {
    w.addSpacer(null);
    const z = w.addStack();
    schrift(z, was, Font.systemFont(14), FARBE.text);
    z.addSpacer(null);
    schrift(z, gut ? '✓' : '✗', Font.boldSystemFont(14), gut ? FARBE.gut : FARBE.achtung);
  }
  w.addSpacer(null);
  schrift(w, `Zuletzt ${[d.getHours(), d.getMinutes(), d.getSeconds()].map(zwei).join(':')}`, Font.systemFont(11), FARBE.leise);
  return w;
}

// Aussehen: hell dunkle Schrift, dunkel wie die Preistafel der App. CarPlay blendet den Grund aus, die Schrift bleibt lesbar.
const farbe = (hell, dunkel) => Color.dynamic(new Color(hell), new Color(dunkel));
const FARBE = { grund: farbe('#fafcfc', '#0c3640'), text: farbe('#12262c', '#eaf6f4'), leise: farbe('#4f656b', '#a9c9cd'), gut: farbe('#0a5563', '#f2c879'), achtung: farbe('#9a3412', '#f2c879') };
function schrift(wo, text, font, textColor) { return Object.assign(wo.addText(text), { font, textColor, lineLimit: 1, minimumScaleFactor: 0.7 }); }
function blatt(wieder) {
  const w = new ListWidget();
  w.backgroundColor = FARBE.grund;
  w.setPadding(12, 12, 10, 12);
  w.refreshAfterDate = new Date(wieder);
  return w;
}
function hinweis(text, wieder = jetzt() + 10 * MINUTE) {
  const w = blatt(wieder);
  schrift(w, 'Tankbuch', Font.boldSystemFont(13), FARBE.text);
  w.addSpacer(null);
  Object.assign(schrift(w, text, Font.systemFont(13), FARBE.text), { lineLimit: 6 });
  w.addSpacer(null);
  return w;
}
function preis(wo, z) {
  const p = wo.addStack(), laut = z.guenstig ? FARBE.gut : FARBE.text;
  p.size = new Size(60, 0);
  p.topAlignContent();
  p.addSpacer(null);
  if (z.preis === null) { schrift(p, z.zustand === 'zu' ? 'zu' : '–', Font.systemFont(15), FARBE.leise); return; }
  // Die günstigste ist nicht nur an der Farbe zu erkennen.
  if (z.guenstig) { schrift(p, '●', Font.systemFont(7), laut); p.addSpacer(2); }
  const t = fmt(z.preis, 3);
  schrift(p, t.slice(0, -1), new Font('DINAlternate-Bold', 20), laut);
  schrift(p, t.slice(-1), new Font('DINAlternate-Bold', 12), laut);
}
function tafel({ sorte, art, zeilen, stand, wieder }) {
  const w = blatt(wieder), kopf = w.addStack();
  kopf.centerAlignContent();
  schrift(kopf, SORTEN[sorte], Font.boldSystemFont(13), FARBE.text);
  kopf.addSpacer(null);
  schrift(kopf, ARTEN[art], Font.systemFont(11), FARBE.leise);
  for (const z of zeilen) {
    w.addSpacer(null);
    const r = w.addStack(), wer = r.addStack();
    r.centerAlignContent();
    wer.layoutVertically();
    schrift(wer, z.name, Font.semiboldSystemFont(13), FARBE.text);
    if (z.zusatz) schrift(wer, z.zusatz, Font.systemFont(11), FARBE.leise);
    r.addSpacer(null);
    preis(r, z);
  }
  w.addSpacer(null);
  schrift(w, stand.text, Font.systemFont(11), stand.alt ? FARBE.achtung : FARBE.leise);
  w.url = `https://maps.apple.com/?daddr=${zeilen[0].ziel.lat},${zeilen[0].ziel.lon}&dirflg=d`;
  return w;
}
async function widget(art, frist = 8000) {
  try {
    if (art === 'test') return await probe(frist);
    const paket = liesPaket();
    if (!paket) return hinweis('Tippe im Tankbuch unter Einstellungen bei „Widget und CarPlay“ auf „An Widget übergeben“.');
    return await (art === 'naehe' ? naehe(paket, frist) : favoriten(paket));
  } catch (e) { return hinweis(grund(e)); }
}

async function fenster(titel, text, aktionen, abbruch = 'Abbrechen') {
  const a = new Alert();
  a.title = titel;
  a.message = text;
  for (const t of aktionen) if (/löschen/i.test(t)) a.addDestructiveAction(t); else a.addAction(t);
  a.addCancelAction(abbruch);
  return aktionen[await a.presentAlert()] ?? null;
}
async function gibSchluesselEin() {
  const a = new Alert();
  a.title = 'Schlüssel von Tankerkönig';
  a.message = 'Er bleibt im Schlüsselbund dieses iPhones und geht nur an Tankerkönig.';
  a.addSecureTextField('Schlüssel', '');
  a.addAction('Speichern');
  a.addCancelAction('Abbrechen');
  if (await a.presentAlert() !== 0) return;
  const s = leseSchluessel(a.textFieldValue(0));
  if (!s) { await fenster('Nicht gespeichert', 'Das ist kein gültiger Schlüssel. Er besteht aus fünf Gruppen mit Bindestrichen.', [], 'OK'); return; }
  Keychain.set(SCHLUESSEL, s);
}
async function uebernimm(text) {
  const p = lesePaket(text);
  if (!p) { await fenster('Nicht übernommen', 'Die Übergabe war unvollständig. Tippe im Tankbuch noch einmal auf „An Widget übergeben“.', [], 'OK'); return; }
  if (await fenster('Ins Widget übernehmen?', [SORTEN[p.sorte], ...p.tankstellen.map(s => s.name)].join('\n'), ['Übernehmen']) === null) return;
  schreib('paket', p);
  if (!schluessel()) await gibSchluesselEin();
  try { await punkte(true); } catch { /* das Widget holt es nach */ }
}
async function programm() {
  // Für den Autotest: ein belangloser Eintrag im Schlüsselbund und eine Datei.
  try { Keychain.set(PROBE, 'ja'); } catch { /* der Test zeigt es */ }
  schreib('probe', { ok: true });
  const daten = args.queryParameters?.daten;
  if (typeof daten === 'string' && daten) await uebernimm(daten);
  for (;;) {
    const p = liesPaket(), s = schluessel();
    const wahl = await fenster('Tankbuch-Widget', `${p ? `${SORTEN[p.sorte]}, ${p.tankstellen.length} ${p.tankstellen.length === 1 ? 'Tankstelle' : 'Tankstellen'}` : 'Noch nichts übergeben'}\n${s ? 'Schlüssel eingegeben' : 'Schlüssel fehlt noch'}\n\nPreise: Tankerkönig (MTS-K), CC BY 4.0\nVerzeichnis: © OpenStreetMap-Mitwirkende`,
      ['Vorschau Favoriten', 'Vorschau In der Nähe', s ? 'Schlüssel ändern' : 'Schlüssel eingeben', 'Autotest', ...(s ? ['Schlüssel löschen'] : [])], 'Schließen');
    if (wahl === null) return;
    if (wahl === 'Vorschau Favoriten') await (await widget('favoriten')).presentSmall();
    else if (wahl === 'Vorschau In der Nähe') await (await widget('naehe', MINUTE)).presentSmall();
    else if (wahl === 'Autotest') await (await widget('test', MINUTE)).presentSmall();
    else if (wahl !== 'Schlüssel löschen') await gibSchluesselEin();
    else if (await fenster('Schlüssel löschen?', 'Das Widget zeigt dann keine Preise mehr.', ['Löschen']) !== null) { Keychain.remove(SCHLUESSEL); for (const n of ['favoriten', 'naehe', 'wartet']) loesche(n); }
  }
}

if (config.runsInWidget) Script.setWidget(await widget(leseArt(args.widgetParameter)));
else await programm();
Script.complete();
