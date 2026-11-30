// Tankstellen in der Nähe. Der Standort bleibt auf dem Gerät und wird nach der Suche verworfen, Koordinaten verlassen dieses Modul nicht.
const NAH = 200, WEIT = 1000, UNGENAU = 1000, FRIST = 8000, METER_JE_GRAD = 111195;

const oeffentlich = ({ name, ort }) => ({ name, ort });
const gleicheStation = (a, b) => a.name === b.name && a.ort === b.ort;

export function vereine(nah, zuletzt) {
  const alle = [];
  for (const s of [...nah, ...zuletzt]) if (!alle.some(a => gleicheStation(a, s))) alle.push(oeffentlich(s));
  return alle;
}

export function vorschlaege(liste, pos, zuletzt) {
  const ost = pos ? METER_JE_GRAD * Math.cos(pos.lat * Math.PI / 180) : 0;
  const nah = !pos ? [] : liste.map(s => ({ s, m: Math.hypot((s.lat - pos.lat) * METER_JE_GRAD, (s.lon - pos.lon) * ost) }))
    .filter(x => x.m <= WEIT).sort((a, b) => a.m - b.m);
  return { vorauswahl: nah[0]?.m <= NAH ? oeffentlich(nah[0].s) : null, auswahl: vereine(nah.map(x => x.s), zuletzt) };
}

export function entpacke(j) {
  if (j?.format !== 'tankstellen-1' || !Array.isArray(j.liste)) return [];
  return j.liste.map(([lat, lon, name, ort]) => ({ name: j.namen[name], ort: j.orte[ort], lat: lat / 1e4, lon: lon / 1e4 }));
}

// Jeder Fehler (keine Erlaubnis, kein Empfang, Frist vorbei, zu ungenau) ergibt null.
export function frageStandort(geo = globalThis.navigator?.geolocation, frist = FRIST) {
  return new Promise(fertig => {
    const uhr = setTimeout(() => fertig(null), frist), aus = x => { clearTimeout(uhr); fertig(x); };
    try {
      geo.getCurrentPosition(p => aus(p.coords.accuracy > UNGENAU ? null : { lat: p.coords.latitude, lon: p.coords.longitude }), () => aus(null), { enableHighAccuracy: true, timeout: frist, maximumAge: 30000 });
    } catch { aus(null); }
  });
}
