#!/bin/zsh
# Doppelklick richtet den Helfer ein. Im Terminal auch mit --status oder --entfernen.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "${0:A:h}" || exit 1
command -v node >/dev/null || { echo "Node.js fehlt auf diesem Mac."; exit 1; }
if [[ $# -eq 0 && ! -f "$HOME/Library/Application Support/Tankbuch-Helfer/einstellungen.json" ]]; then
  read "adresse?Adresse der Tankbuch-App (https://…): "
  set -- --adresse "$adresse"
fi
node einrichten.mjs "$@"
