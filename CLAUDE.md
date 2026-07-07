# CLAUDE.md – Leitplanken für dieses Projekt

Diese Datei ist verbindlich. Bei Konflikt mit einem Auftrag: hier nachfragen.

## Kontext in einem Satz

Ein rein clientseitiges Web-Tool, das aus einem Spielerplus-Export und zwei
NDS-Exporten zwei J+S-Importdateien erzeugt – für Trainer eines Handballvereins.

## Datenschutz (revDSG) – nicht verhandelbar

Die Eingabedateien enthalten besonders schützenswerte Personendaten, teils von
Minderjährigen (Namen, Personennummern, AHV-Nummern, Adressen, Geburtsdaten).

1. **Verarbeitung nur im Browser.** Kein Backend, das Personendaten empfängt.
   Kein Upload, kein Server-Roundtrip mit Dateiinhalten.
2. **Keine Persistenz.** Kein `localStorage`/`sessionStorage`/IndexedDB/Cookies für
   Personendaten. Alles nur im flüchtigen Speicher (in-memory), bis die Seite neu lädt.
3. **Keine Datenabflüsse.** Keine Analytics, kein Tracking, keine Fonts/Skripte, die
   Nutzerdaten an Dritte senden. Bibliotheken werden gebundelt/vendored, nicht zur
   Laufzeit von einem CDN mit Dateiinhalten kontaktiert.
4. **Datensparsamkeit.** Aus dem NDS-Teilnehmenden-/Leiter-Export werden nur
   `PERSONENNUMMER`, `NAME`, `VORNAME` gelesen. AHV-Nummer, Adresse, Geburtsdatum etc.
   werden ignoriert und nie weiterverarbeitet, geloggt oder angezeigt.
5. **Kein Logging von Personendaten** in der Produktion (keine `console.log` mit Namen/
   Nummern). Das In-App-Protokoll zeigt Aggregat-Infos; einzelne Namen nur dort, wo es
   für den Nutzer nötig ist (z. B. „nicht zuordenbar").
6. **Keine echten Personendaten** ins Repo committen. Beispiel-/Testdaten sind erfunden.

## Architektur

- **Statische Single-Page-App.** Zero- oder Minimal-Build (z. B. Vite + Vanilla TS, oder
  reines HTML/CSS/JS). Kein Framework-Zwang; einfach und wartbar halten.
- CSV-Parsing/-Schreiben clientseitig (z. B. PapaParse, gebundelt).
- Downloads via `Blob` + `URL.createObjectURL`.

## Regeln = Referenz-Script

`reference/spielerplus_to_js_import.py` ist die **Source of Truth** für sämtliche
Fachlogik (Statusregeln, Typ-Mapping, Datum-Overrides, Trainingszeiten-Muster,
Namensabgleich, BASPO-Validierung). Diese Logik **exakt** nach JS portieren – nicht neu
erfinden, nicht „verbessern". Abweichungen nur nach Rückfrage.

## Ausgabeformat – exakt einhalten

- Kodierung **UTF-8 mit BOM**, Zeilenende **CRLF**, Trenner **`;`**.
- Kopfzeilen exakt (bewusst unterschiedlich!):
  - Aktivitäten: `AKTIVITAETSTYP;DATUM;ZEIT;DAUER;ORT;FOKUS` (Typ-Spalte mit **AE**)
  - AWK: `PERSONENNUMMER;FUNKTION;DATUM;AKTIVITÄTSTYP;ZEIT;DAUER;ORT` (mit **Ä**)
- BASPO-Regeln: bei `Training` sind ZEIT/DAUER/ORT Pflicht; bei `Wettkampf` müssen ZEIT
  und ORT leer sein. DAUER in ganzen Minuten.

## Sprache & Stil

- UI-Texte und Doku: **Schweizer Hochdeutsch** (kein „ß").
- Code-Bezeichner: **Englisch**.
- Keine unnötige Komplexität. Kleine, testbare Einheiten. Vertical Slice zuerst.

## Definition of Done pro Aufgabe

- Läuft lokal ohne Netzwerkzugriff mit Dateiinhalten.
- Erzeugte Aktivitäten-Datei ist byte-identisch zur Referenz (siehe SPEC „Akzeptanz").
- AWK besteht die BASPO-Validierung ohne Fehler.
