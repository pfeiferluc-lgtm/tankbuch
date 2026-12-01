// Der Abgleich im Kopf: ein Punkt am Regler, daneben Text nur, wenn etwas zu tun ist.
export function statusKopf(status, offen) {
  if (!status) return { art: 'arbeitet', kurz: '' };
  if (status.daten === 'fehler') return { art: 'schlecht', kurz: 'Fehler' };
  if (status.daten === 'gesichert') return status.excel === 'aktuell' ? { art: 'gut', kurz: '' } : { art: 'achtung', kurz: 'Excel offen' };
  return { art: 'achtung', kurz: offen ? `${offen} offen` : status.daten === 'neu-verbinden' ? 'verbinden' : '' };
}
