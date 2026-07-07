# ROADMAP – Handball AWK Webtool

Vorgehen: **Vertical Slice zuerst** – lieber früh ein durchgängig funktionierender
Ablauf (Upload → Ausgabe) als viele halbfertige Teile.

## Phase 0 – Skelett (erledigt)
- Repo-Struktur, `CLAUDE.md`, `SPEC.md`, Datenformate, Referenz-Script.

## Phase 1 – MVP (durchgängiger Ablauf) (erledigt)
- Statische Seite mit drei Dateifeldern.
- CSV-Parsing im Browser (PapaParse, gebundelt).
- Portierung der Fachlogik aus dem Referenz-Script nach JS/TS:
  Namensabgleich, Statusregel, Typ-Mapping + Datum-Override, Trainingszeiten,
  Aktivitäten- und AWK-Erzeugung, BASPO-Validierung.
- Zwei Downloads (korrekte Kopfzeilen, BOM, CRLF, `;`).
- Protokollbereich (Aggregat + nicht zuordenbare Namen).
- **DoD:** Aktivitäten-Ausgabe byte-identisch zur Referenz; AWK-Validierung fehlerfrei;
  kein ausgehender Request mit Dateiinhalten.

## Phase 2 – Konfiguration im UI (erledigt)
- Einstellungsformular: Trainingszeit-Muster + Overrides, Ort, Dauer, Nutzergruppe,
  Ausschlüsse, Datum-Overrides. Nur in-memory (keine Persistenz von Personendaten).
- Sinnvolle Standardwerte vorbelegt.

## Phase 3 – Robustheit & Komfort (erledigt)
- Review-/Korrektur-UI für nicht zuordenbare Namen (manuelles Zuordnen oder
  bewusstes Ignorieren, nur in-memory).
- Klare Fehlermeldungen bei falschem Dateiformat/Kodierung (Spalten-Checks,
  XLSX-Fehler, Windows-1252-Fallback mit Protokoll-Hinweis).
- Anzeige der Validierungsdetails pro Zeile (BASPO-Probleme mit Zeilennummer
  und Datum im Protokoll, rot hervorgehoben).

## Phase 4 – Bereitstellung (erledigt)
- Deployed als Cloudflare-Pages-Projekt `awk-webtool`
  → https://awk-webtool.pages.dev (Redeploy-Rezept in `docs/DEPLOYMENT.md`).
- Optional: Einbettung als Widget in die Vereins-Website. → iframe-Snippet in
  `docs/DEPLOYMENT.md`.
- Optional: Kurzanleitung für Trainer. → `docs/ANLEITUNG.md`.
- Offen: Custom-Domain (z. B. awk.choli41.work), falls gewünscht.

## Bewusst NICHT im Scope (vorerst)
- Login/Benutzerkonten, serverseitige Speicherung, Mehrmandantenfähigkeit.
- Direkte Anbindung an Spielerplus- oder NDS-APIs.
