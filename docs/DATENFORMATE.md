# Datenformate

Alle Beispielzeilen sind **erfunden** (keine echten Personendaten).

## Eingaben

### 1. Spielerplus-Anwesenheiten (Semikolon, UTF-8)
Kopf (gekürzt auf das Relevante):
```
team_id;team_name;event_id;event_type;event_name;event_date_start;event_date_end;user_participation;user_id;user_name;search_params
```
Beispielzeile:
```
000000;SG Muster;11111111;training;Training;05-01-2026;;STATUS_CONFIRMED;222222;Max Mustermann;...
```
- `event_type`: `training`, `game`, `tournament`, `event`
- `event_date_start`: `TT-MM-JJJJ`
- `user_participation`: `STATUS_CONFIRMED`, `STATUS_ABSENCE`, `STATUS_REJECTED`,
  `STATUS_NOT_CHOOSED`, `STATUS_UNSURE`, `STATUS_NOT_NOMINATED`, `STATUS_UNEXCUSED`
- `user_name`: „Vorname … Nachname"

### 2. NDS „Teilnehmende" / 3. NDS „Leiter" (CSV oder Excel)

**CSV-Variante** (Semikolon, UTF-8), Kopf (nur die drei ersten Spalten werden
gelesen; Rest wird ignoriert):
```
PERSONENNUMMER;NAME;VORNAME;GEBURTSDATUM;GESCHLECHT;AHVN_NR;PEID;NATIONALITÄT;MUTTERSPRACHE;STRASSE;HAUSNUMMER;PLZ;ORT;LAND
```
Beispielzeile (erfunden):
```
9999999;Mustermann;Max;01.01.2009;M;;;CH;DE;;;4000;Musterstadt;CH
```

**Excel-Variante (.xlsx)**, wie das NDS sie seit 2026 liefert: ein Sheet, erste
Zeile = Kopf, Spaltennamen gemischt geschrieben:
```
Personennummer | Name | Vorname | Geburtsdatum | PLZ | Ort (rechtl. Sitz) | Funktion
```
Die Kopfzeilen werden beim Einlesen in Grossbuchstaben normalisiert, dadurch
funktionieren beide Varianten. Erkennung erfolgt am Dateiinhalt (ZIP-Signatur),
nicht an der Endung.

> Hinweis: `AHVN_NR`, Adresse, Geburtsdatum usw. werden **nicht** verarbeitet.

## Ausgaben

### A. `aktivitaeten_jugendausbildung.csv` (UTF-8 mit BOM, CRLF, `;`)
```
AKTIVITAETSTYP;DATUM;ZEIT;DAUER;ORT;FOKUS
Training;29.06.2026;20:45;90;Gymnasium Musterhausen;
Wettkampf;10.01.2026;;;;
```

### B. `anwesenheitskontrolle_jugendausbildung.csv` (UTF-8 mit BOM, CRLF, `;`)
```
PERSONENNUMMER;FUNKTION;DATUM;AKTIVITÄTSTYP;ZEIT;DAUER;ORT
9999999;Teilnehmer/in;05.01.2026;Training;20:45;90;Gymnasium Musterhausen
9999999;Teilnehmer/in;10.01.2026;Wettkampf;;;
```

> Achtung Kopfzeilen: Aktivitäten nutzen **AKTIVITAETSTYP** (AE), die AWK
> **AKTIVITÄTSTYP** (Ä) – bewusst so, um beide J+S-Vorlagen exakt zu treffen.
