# Mitwirken

Beiträge sind willkommen – insbesondere Unterstützung für weitere
Anwesenheits-Quellsysteme neben Spielerplus.

## Nicht verhandelbare Grundsätze

1. **Datenschutz** ([`CLAUDE.md`](CLAUDE.md), [`docs/DATENSCHUTZ.md`](docs/DATENSCHUTZ.md)):
   Verarbeitung nur im Browser, keine Persistenz, keine externen Ressourcen
   zur Laufzeit, Datensparsamkeit. PRs, die Personendaten an einen Server
   senden oder in `localStorage` legen, werden nicht angenommen.
2. **Keine echten Personendaten** im Repo – Test-Fixtures sind erfunden
   (die `.gitignore` blockiert CSV/XLSX ausserhalb von `tests/fixtures/`).
3. **Byte-Parität:** Für die Spielerplus-Pipeline ist
   [`reference/spielerplus_to_js_import.py`](reference/spielerplus_to_js_import.py)
   die Source of Truth. `node tests/parity.mjs` muss grün bleiben (läuft auch
   als GitHub Action).
4. **Ausgabeformat niemals ändern:** UTF-8 mit BOM, CRLF, `;`, exakte
   Kopfzeilen (Aktivitäten mit `AKTIVITAETSTYP`, AWK mit `AKTIVITÄTSTYP` –
   bewusst unterschiedlich). BASPO-Regeln siehe [`SPEC.md`](SPEC.md).
5. Kein Build-Schritt, kein Framework, keine Laufzeit-Abhängigkeiten.
   UI-Texte in Schweizer Hochdeutsch (kein «ß»), Code-Bezeichner Englisch.

## Architektur in 30 Sekunden

```
Datei (CSV/XLSX)
  └─ csv.js / xlsx.js         Parsen -> {header, rows}
       └─ app.js               UI, Einstellungen, Quell-Erkennung
            └─ logic.js
                 loadSpielerplus()  Quelle -> Records + übersprungene Termine
                 loadNds()/buildRoster()  NDS -> Personen-Roster
                 build()            Records + Roster -> Aktivitäten + AWK
                 validateAwk()      BASPO-Pflichtfeldregeln
                 writeCsv (csv.js)  UTF-8 BOM, CRLF, ';'
```

Die Quelle liefert **Records** dieser Form (siehe `loadSpielerplus()`):

```js
{ date: Date,        // UTC, nur Datum
  typ: 'Training' | 'Wettkampf',   // bereits gemappt (typeMap + Overrides)
  status: string,    // roher Teilnahme-Status der Quelle
  name: string }     // "Vorname … Nachname" für den NDS-Abgleich
```

Alles danach (Roster-Abgleich, Aktivitäten, AWK, Validierung, Dateiformat)
ist quellenunabhängig.

## Eine neue Anwesenheits-Quelle ergänzen

Beispiel: dein Verein nutzt nicht Spielerplus, sondern ein anderes Tool mit
Anwesenheits-Export.

1. **Loader schreiben** – analog `loadSpielerplus()` in
   [`web/js/logic.js`](web/js/logic.js): nimmt geparste Zeilen, liefert
   `{records, skipped}` in der obigen Record-Form. Dazu gehört:
   - Datum der Quelle nach `Date` (UTC) parsen,
   - Termintypen auf `Training`/`Wettkampf`/ignoriert mappen
     (konfigurierbar wie `typeMap`),
   - festlegen, welche Status als «anwesend» gelten
     (wie `presentStatuses`).
2. **UI anbinden** – in `web/index.html`/`web/js/app.js`: entweder eine
   Quellenwahl (Select) oder automatische Erkennung über die Kopfzeile der
   Datei (so unterscheidet das Tool heute schon CSV/XLSX und prüft Spalten
   mit `checkColumns()`).
3. **Fixtures + Tests** – erfundene Beispieldateien nach `tests/fixtures/`,
   einen Testlauf analog `tests/run_test.mjs` ergänzen. Die
   Spielerplus-Paritätstests müssen unverändert grün bleiben.
4. **Doku** – Format in [`docs/DATENFORMATE.md`](docs/DATENFORMATE.md)
   beschreiben (nur erfundene Beispielzeilen!).

## Entwicklungs-Setup

```bash
python -m http.server 8123 --directory web    # lokal starten
node tests/parity.mjs                          # Akzeptanztest (Byte-Parität)
```

Nach Änderungen an CSS/JS das `?v=` in `web/index.html` hochzählen, sonst
liefern Browser-Caches alte Scripts aus.
