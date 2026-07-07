---
name: verify
description: Verifikationsrezept für das Handball AWK Webtool (statische Seite + Byte-Vergleich gegen Python-Referenz)
---

# Verifikation Handball AWK Webtool

## 1. Byte-Vergleich gegen die Referenz (DoD Phase 1)

```powershell
# Python-Referenz auf den Fixtures laufen lassen (schreibt in CWD)
Push-Location <tempdir>\pyout
python <repo>\reference\spielerplus_to_js_import.py `
    <repo>\tests\fixtures\Spielerplus-Anwesenheiten.csv `
    <repo>\tests\fixtures\NDS_Teilnehmende.csv `
    <repo>\tests\fixtures\NDS_Leiter.csv
Pop-Location

# JS-Port auf denselben Fixtures
node <repo>\tests\run_test.mjs <tempdir>\jsout

# XLSX-Pfad (NDS liefert seit 2026 Excel; Fixtures via tests\make_xlsx_fixtures.py)
node <repo>\tests\run_test_xlsx.mjs <tempdir>\jsout-xlsx

# SHA256 aller Ausgabepaare vergleichen -> muss identisch sein
```

## 2. Browser-E2E (Preview)

- Server: `preview_start` mit Konfiguration `awk-webtool` (`.claude/launch.json`,
  `python -m http.server 8123 --directory web`).
- Fixtures temporär nach `web/testdata/` kopieren (danach wieder löschen!).
- Dateifelder per `preview_eval` füllen: `fetch('testdata/…')` → `new File(...)` →
  `DataTransfer` → `input.files = dt.files` + `change`-Event dispatchen.
- `#generate` klicken, `#log`-Text und Download-Blobs (via `fetch(a.href)`) prüfen.
- BOM prüfen: erste Bytes des Blobs müssen `ef bb bf` sein (arrayBuffer).
- `preview_network`: es dürfen NUR localhost-GETs erscheinen (Datenschutz-DoD).

## Gotchas

- **Cache-Busting:** Die Asset-URLs in index.html tragen ein `?v=N` – bei jeder
  Änderung an css/js **hochzählen**, sonst fahren Browser (auch das
  Preview-Tab!) alte Scripts aus dem Cache. Symptom: Code-Änderung „wirkt
  nicht", obwohl die Datei stimmt. Im Test zusätzlich mit
  `location.href = '/?bust=' + Zufall` neu laden und die Frische prüfen
  (z. B. `typeof SpLogic.IGNORE_ASSIGNMENT`).

- Das Preview-Tab läuft versteckt (`document.hidden = true`): CSS-Transitions
  frieren ein (getComputedStyle liefert dann Zwischen-/Startwerte, z. B.
  Disabled-Grau statt Schwarz) und `preview_screenshot` läuft in Timeouts.
  Farben deshalb mit `el.style.transition = 'none'` prüfen; Screenshots im
  sichtbaren Browser machen.
- Design-Referenz ist das SGWL-Dienstplan-Tool (dienstplan.choli41.ch,
  `/static/app.css`) – bei Design-Änderungen dort abgleichen.

- Scripts sind klassische Scripts (kein ES-Modul), damit file:// funktioniert.
- Leiter-Export ist optional: ohne ihn WARNUNG im Log, AWK ohne Leiter/in-Zeilen.
- Keine echten Personendaten verwenden – nur `tests/fixtures/` (erfunden).
