# SPEC – Handball AWK Webtool

## 1. Zweck & Nutzer

Ein J+S-Coach lädt drei CSV-Dateien und erhält die zwei fertigen J+S-Importdateien.
Ziel: den manuellen Abgleich Spielerplus ↔ NDS und das Befüllen der AWK automatisieren.

## 2. Eingaben (3 CSV, Semikolon-getrennt, UTF-8)

### 2.1 Spielerplus-Anwesenheiten-Export
Relevante Spalten: `event_type`, `event_name`, `event_date_start` (Format `TT-MM-JJJJ`),
`user_participation` (Status), `user_name` (Format „Vorname … Nachname").

### 2.2 NDS-Export „Teilnehmende"
Gelesen werden **nur** `PERSONENNUMMER`, `NAME`, `VORNAME`. → Funktion `Teilnehmer/in`.

### 2.3 NDS-Export „Leiter"
Gleiche Spalten wie 2.2. → Funktion `Leiter/in`.

Details & Beispielzeilen: `docs/DATENFORMATE.md`.

## 3. Ausgaben (2 CSV, UTF-8 **mit BOM**, **CRLF**, `;`)

### 3.1 `aktivitaeten_jugendausbildung.csv`
Kopf: `AKTIVITAETSTYP;DATUM;ZEIT;DAUER;ORT;FOKUS`
Eine Zeile je eindeutiger Aktivität (Datum + Typ), neueste zuerst. `FOKUS` bleibt leer.

### 3.2 `anwesenheitskontrolle_jugendausbildung.csv`
Kopf: `PERSONENNUMMER;FUNKTION;DATUM;AKTIVITÄTSTYP;ZEIT;DAUER;ORT`
Eine Zeile je **anwesender** Person und Aktivität, chronologisch; pro Tag Leiter zuerst.

## 4. Verarbeitungsregeln

**Massgeblich ist `reference/spielerplus_to_js_import.py`.** Kurzfassung:

- **Anwesend** = Spielerplus-Status `STATUS_CONFIRMED` (konfigurierbar).
- **Typ-Mapping:** `training→Training`, `game→Wettkampf`, `tournament→Wettkampf`,
  `event→` (ignoriert). Ignorierte Termine werden dem Nutzer gemeldet.
- **Datum-Override:** einzelne sonst ignorierte Termine erzwingbar (z. B. ein als
  „event" gelabeltes, faktisches Training).
- **Mehrere Events pro Tag/Typ:** bester Status je Person zählt (Prioritätsliste).
- **Trainingszeit:** Muster je Wochentag (z. B. Mo 20:45, Fr 19:15) + Einzel-Overrides;
  Fallback = Default-Zeit. **Ort** und **Dauer** (Minuten) aus Konfiguration.
- **Trainingsort je Wochentag** (Erweiterung gegenüber dem Referenz-Script,
  abgesprochen 07.07.2026): optionales Muster analog zur Trainingszeit;
  leer = Standard-Ort. Mit leerem Muster identisches Verhalten wie die Referenz.
- **Wettkampf:** ZEIT/ORT leer; DAUER nur bei Nutzergruppe NG 2 (sonst leer).
- **Namensabgleich Spielerplus ↔ NDS:** Schlüssel = (erstes Vornamen-Wort, letztes
  Nachnamen-Wort), normalisiert (Gross-/Kleinschreibung, Umlaute). Trennt gleiche
  Nachnamen über den Vornamen; verbindet Kurz- und Langvornamen
  („Jan" ↔ „Jan Luca").
- **Ausschluss:** einzelne Personen per Personennummer ausschliessbar.
- **Manuelle Zuordnung** (Erweiterung, ROADMAP Phase 3): nicht zuordenbare
  Spielerplus-Namen können im UI einer NDS-Person zugeordnet oder bewusst
  ignoriert werden (nur in-memory). Mit leerer Zuordnungstabelle identisches
  Verhalten wie die Referenz.
- **Kodierung:** CSV wird strikt als UTF-8 gelesen; bei ungültigem UTF-8
  (typisch: aus Excel gespeichert) Fallback auf Windows-1252 mit Hinweis im
  Protokoll.

## 5. BASPO-Validierung (Pflicht vor Ausgabe)

- `PERSONENNUMMER` rein numerisch (Schutz vor Formel-Injection aus
  manipulierten NDS-Dateien; ändert keine Ausgabebytes, nur Protokoll).
- `FUNKTION` ∈ {`Teilnehmer/in`, `Leiter/in`}.
- `Training`: ZEIT, DAUER, ORT gesetzt.
- `Wettkampf`: ZEIT und ORT leer.
- DAUER = ganze Minuten.

Grundlage: BASPO „Import der Anwesenheitskontrolle (AWK)", 11.09.2023.

## 6. UI (MVP)

- Drei Dateifelder (Drag & Drop).
- Kleines Einstellungsformular: Trainingszeit-Muster, Ort, Dauer, Nutzergruppe,
  optionale Ausschlüsse/Datum-Overrides.
- Button „Importdateien erzeugen" → zwei Download-Buttons.
- Protokollbereich: erkannte Aktivitäten, nicht zuordenbare Spielerplus-Namen,
  ignorierte/übersteuerte Termine, Validierungsergebnis.

## 7. Akzeptanzkriterien

- Mit einem realen Datensatz (lokal) ist die erzeugte **Aktivitäten-Datei
  byte-identisch** zur bekannten Referenzausgabe.
- Die AWK besteht die Validierung fehlerfrei.
- Netzwerk-Tab zeigt **keinen** ausgehenden Request mit Dateiinhalten.
- Ein nicht zuordenbarer Name bricht nicht ab, sondern wird sichtbar gemeldet.
