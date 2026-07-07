# Datenschutz (revDSG)

Die verarbeiteten Dateien enthalten besonders schützenswerte Personendaten, teils von
Minderjährigen: Namen, Personennummern, AHV-Nummern, Adressen, Geburtsdaten.

## Grundsätze

1. **Nur im Browser.** Die Verarbeitung findet ausschliesslich lokal im Browser des
   Trainers statt. Es werden keine Dateien an einen Server übertragen.
2. **Keine Speicherung.** Nichts wird persistiert. Nach dem Schliessen/Neuladen der
   Seite sind alle Daten weg.
3. **Datensparsamkeit.** Aus den NDS-Exporten werden nur Personennummer, Name und
   Vorname verwendet. Alle übrigen Felder (AHV-Nummer, Adresse, Geburtsdatum …) werden
   ignoriert.
4. **Keine Dritten.** Kein Analytics, kein Tracking, keine externen Dienste, die
   Dateiinhalte erhalten.

## Für Betreiber

- Die Seite kann als statische Seite gehostet werden (kein Backend).
- Vor Veröffentlichung im Netzwerk-Tab prüfen, dass **kein** ausgehender Request
  Dateiinhalte enthält.
- Keine echten Personendaten ins Repository committen.
