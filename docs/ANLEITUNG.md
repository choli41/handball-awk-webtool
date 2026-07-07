# Kurzanleitung für Trainer

So erzeugst du die zwei J+S-Importdateien aus Spielerplus.

## Was du brauchst (3 Dateien)

1. **Spielerplus-Export:** In Spielerplus die Anwesenheiten des Teams als CSV
   exportieren.
2. **NDS-Export «Teilnehmende»:** Im NDS (Nationale Datenbank Sport) die
   Teilnehmendenliste des J+S-Angebots exportieren – CSV oder Excel (.xlsx),
   beides funktioniert direkt.
3. **NDS-Export «Leiter»:** Gleich wie 2., aber die Leiterliste. (Optional –
   ohne sie fehlen einfach die Leiter in der AWK.)

## Schritte

1. Das AWK Webtool öffnen: **https://awk.choli41.ch**
2. Die drei Dateien in die Felder ziehen oder per Klick auswählen.
3. Unter **Einstellungen** prüfen:
   - Trainingsort (Standard oder je Wochentag) und Trainingszeiten stimmen?
   - Nutzergruppe korrekt? (nur NG 2 braucht eine Wettkampf-Dauer)
   - Gibt es Termine, die erzwungen werden müssen (z. B. ein als «Event»
     erfasstes Training)?
4. **«Importdateien erzeugen»** klicken.
5. Das Protokoll lesen:
   - **Nicht zuordenbare Namen:** Person fehlt im NDS oder ist anders
     geschrieben. Im Abschnitt «Nicht zuordenbare Namen» kannst du sie direkt
     der richtigen NDS-Person zuordnen (oder bewusst ignorieren) und neu
     erzeugen; alternativ die Person im NDS ergänzen.
   - **Ignorierte Termine:** bewusst? Sonst unter Einstellungen → Sonderfälle
     erzwingen.
   - **Validierung: OK** muss am Ende stehen.
6. Beide Dateien herunterladen und im NDS importieren:
   - zuerst `aktivitaeten_jugendausbildung.csv` (Aktivitäten-Import),
   - dann `anwesenheitskontrolle_jugendausbildung.csv` (AWK-Import).

## Datenschutz

Alles läuft nur in deinem Browser. Es wird nichts hochgeladen und nichts
gespeichert – nach dem Schliessen der Seite sind alle Daten weg. Trotzdem gilt:
Die NDS-Exporte enthalten Personendaten, also Dateien nicht herumliegen lassen
und nicht weiterschicken.
