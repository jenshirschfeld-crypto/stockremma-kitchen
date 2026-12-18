# Stockremma Kitchen · 0.3.0

Gemeinsames Kochbuch für Home Assistant OS. Rezeptimport und -export im [Stockremma-Format](stockremma_kitchen/schema.json), Bilder, Mengenrechner, Papierkorb, Rezeptstände und ein geräteübergreifender Kochmodus.

## Rezeptkalkulator

Im Rezept unter der Mengenwahl „Rezeptkalkulator“ öffnen. Die App liest bestehende Rezepte weiter ein. Für alte Rezepte schlägt sie anhand der Zutaten- und Gruppennamen eine Zuordnung vor. Vor der ersten Berechnung unter „Zutaten zuordnen und Preise pflegen“ prüfen.

1. Rezeptmenge, Rohgewicht, Stückzahl × Rohgewicht, Fleisch, Mehlvorrat, Gesamtmehl oder eine einzelne Zutat auswählen. Bei identischen Namen lässt sich der gesamte Bedarf über alle Gruppen einschließlich Finish wählen. „Vorhandenes Mehl“ meint das separat abzuwiegende Mehl einschließlich Vorteigen. „Gesamtmehl“ enthält zusätzlich das Mehl im Anstellgut.
2. Unter „Hydration und Teigausbeute“ optional die Zielhydration oder Netto-TA einstellen. 65 % Hydration entsprechen TA 165. Nur die ausgewählte Wasserposition gleicht die Differenz aus. Andere lineare Zutaten folgen dem Rezeptfaktor. Die App berücksichtigt reines Wasser und Anstellgut aus Mehl und Wasser. Dessen voreingestellte Hydration von 100 % lässt sich je Zutat ändern. Der Wassergehalt von Milch, Eiern und weiteren Zutaten wird nicht geschätzt.
3. „Nur Finish“ zählt zu Kosten und Zutatenbedarf, aber nicht zum Rohgewicht. „Weglassen“ setzt eine Zutat auf null. Reserven und optionale Zutaten werden ansonsten mit der eingetragenen Menge gerechnet. „Im Teig“ legt fest, welcher Anteil nach Abtropfen in der Masse bleibt. Die Einkaufskosten beziehen sich auf die volle Menge. Wiege bei Bedarf einmal nach. Gar- und Backverluste sind im Rohgewicht nicht enthalten.
4. Preis in SEK pro kg eintragen, ggf. Gewicht je Einheit ergänzen. Fehlende Preise führen zu Teilkosten. Die Kalkulation umfasst Zutaten ohne Arbeitszeit und Energie. Bei fester Stückzahl sind auch Stückkosten sichtbar. Die Anzeige rundet je nach Größenordnung. Intern rechnet die App mit ungerundeten Mengen.
5. „Mengen übernehmen“ zeigt die Berechnung im Rezept an. Anschließend den Kochmodus starten, um den Durchgang mit seinen Mengen auf allen Geräten fortzusetzen. Der Rezepttext, seine Zeitangaben und die ursprünglichen Mengen im Rezepteditor und Export bleiben erhalten. Nur die ausdrückliche Speicherfunktion im Zuordnungsbereich legt eine neue Rezeptversion mit Preisen und Zuordnungen an.

Technik: Das optionale Feld `calc` je Zutat ist in schema.json beschrieben. Bestehende Dateien ohne dieses Feld bleiben gültig. Der Export enthält gespeicherte Preise. Nach Umbenennen einer Zutat oder Ändern der Einheit die Zuordnung und den Preis neu prüfen. Rechentests laufen mit `node --test tests/calculator.test.js`.

## Installation und Update

1. Vor dem Update ein HA-Backup mit den Daten von Stockremma Kitchen erstellen und außerhalb des Geräts sichern. Nicht deinstallieren. Die App fügt der bestehenden Datenbank Tabellen hinzu. Vor dem Update noch im Browser laufende Timer separat sichern, sie lassen sich aus 0.1.0 nicht übernehmen.
2. Bei der Erstinstallation unter Einstellungen → Apps → App installieren → Menü → Repositories die Adresse `https://github.com/jenshirschfeld-crypto/stockremma-kitchen` hinzufügen. Bei vorhandener Installation im Store nach Updates suchen, dann die App öffnen und aktualisieren. Der Build benötigt Internetzugang.
3. Die App starten und die Ansicht neu laden. In der Kopfzeile steht nun „Timer“. Bei Problemen das App-Protokoll prüfen.

**Berechtigungen** · Diese Version benötigt für Benachrichtigungen, Geräteauswahl und Dashboard die HA-Core-API. Über diese Schnittstelle hat die App Administratorrechte. Der Supervisor-Token bleibt auf dem Server. Die App veröffentlicht keinen Netzwerkport. Alle Personen mit Zugriff auf die App können alle Rezepte und Zubereitungen sehen, übernehmen, ändern und beenden. Der Name ist ein Anzeigename ohne Zugriffsschutz. Die optionalen Sprachbefehle sind standardmäßig aus.

## Kochen und übergeben

- Rezept öffnen, Menge einstellen und Kochmodus starten. Namen eintragen und bei Bedarf mehrere Ziele wählen. Die letzte Wahl merkt sich der Browser. Ohne Auswahl erscheinen Meldungen in der App.
- Jede neue Zubereitung speichert eine Referenz auf die konkrete Rezeptversion, die Zielmenge, den Namen, abgehakte Zutaten und die aktuelle Schrittnummer. Auch nach Rezeptänderungen bleibt der ursprüngliche Stand verfügbar.
- Über „Zur Übersicht“ oder die Seitenleiste weggehen. Unter „Aktive Zubereitungen“ auf jedem Gerät mit „Fortsetzen“ einsteigen. Ein weiterer Start aus der Rezeptansicht erstellt einen unabhängigen Durchgang.
- Unter „Übergabe & Geräte“ den Namen und die Ziele ändern. „Test senden“ nutzt die aktuell angekreuzten Ziele. Anschließend „Übernehmen“ wählen. Vor der Übergabe eingereihte Nachrichten behalten ihre bisherigen Ziele.
- Offene Ansichten gleichen sich etwa alle 2,5 Sekunden ab. Gleichzeitige Schritte werden auf Konflikte geprüft. Bei Verbindungsverlust Änderungen nach dem Verbinden kontrollieren. „Beenden“ entfernt den Durchgang nach Bestätigung. Vorher Timer quittieren oder entfernen.

## Timer

Der Wyse verwaltet die Termine in SQLite. Die Endzeiten gelten auch bei ausgeschaltetem Display, nach Seitenwechsel und nach einem Neustart. Bei gestoppter App erfolgen keine pünktlichen Meldungen. Beim Neustart fasst die App verpasste Phasen eines Timers zur letzten fälligen Nachricht zusammen. Die Timer sind keine sicherheitsrelevante Ofensteuerung.

- **Countdown und Langzeit** · Minuten einschließlich Dezimalstellen. Für 12 Stunden 720 Minuten eingeben. Ein Zeitbereich im Schritt wird, wenn erkannt, als editierbares Fenster vorgeschlagen.
- **Zeitfenster** · Früheste und späteste Erinnerung, beide vom Start an gerechnet. Änderungen per Pause oder Verlängerung verschieben auch nachfolgende Termine.
- **Intervall** · Abstand und Anzahl, z. B. dreimal alle 30 Minuten.
- **Zielzeit** · Datum und Uhrzeit in der lokalen Zeitzone des Browsers.
- **Timerkette** · Pro Zeile Dauer in Minuten, senkrechter Strich, Meldung am Abschnittsende. Die voreingestellte Brotkette ist ein Beispiel. Phasen wechseln automatisch, Rezeptschritte nur auf Anweisung.
- Über „Timer“ lassen sich alle Durchgänge verwalten. Pause, Fortsetzen, +5 Minuten, Quittieren und Entfernen wirken geräteübergreifend. Ein abgelaufener Timer bleibt bis zur Quittierung sichtbar. Pro Zubereitung sind 40 Timer, pro Timer bis zu 100 Abschnitte möglich.

## Home Assistant

Als Ziele stehen HA-Mitteilungen, registrierte Companion-App-Dienste (notify.mobile_app_…) und verfügbare Assist-Satelliten mit Ansagefunktion zur Auswahl. Die Geräte erhalten Meldungen, keine eigenen parallel laufenden Wecker. Für Ansagen muss die Sprachausgabe am Satelliten eingerichtet sein. Das Handy benötigt die Benachrichtigungsberechtigung. Namen und Rezepttitel können in Meldungen, im HA-Verlauf und je nach Einstellungen auf dem Sperrbildschirm stehen.

Bei API-Fehlern erfolgen bis zu sechs Zustellversuche. Eine erfolgreiche API-Antwort garantiert keinen hörbaren Alarm. Nach dem letzten Fehler bleibt der Hinweis ungefähr eine Stunde sichtbar. Die App selbst zeigt fällige Timer unabhängig davon an.

Für das Dashboard veröffentlicht die App `sensor.stockremma_kitchen` mit der Anzahl aktiver Durchgänge und dem Attribut `active`. Der Sensor kann nach einem Neustart bis zu einer Minute benötigen. Beispiel für eine manuelle Markdown-Karte:

```yaml
type: markdown
title: Küche
content: |-
  {% for c in state_attr('sensor.stockremma_kitchen', 'active') or [] %}
  **{{ c.owner }} · {{ c.title }}** – Schritt {{ c.step }}
  {% for t in c.timers %}
  - {{ t.name }} · {{ (t.due | timestamp_custom('%H:%M', true)) if t.due else ('Pause' if t.status == 'paused' else 'Fertig') }} {{ t.alarm }}
  {% endfor %}
  {% else %}
  Keine aktive Zubereitung.
  {% endfor %}
```

## Optionale Sprachsteuerung mit Assist

1. [stockremma_voice.yaml](examples/stockremma_voice.yaml) als Datei in den HA-Paketordner kopieren. Für die gezeigte Struktur muss unter dem bestehenden Schlüssel `homeassistant:` die Zeile `  packages: !include_dir_named packages` eingerichtet sein. Keine vorhandene Paketkonfiguration überschreiben. Bei Verwendung dieses Beispiels ist der Zielpfad `/config/packages/stockremma_voice.yaml`.
2. HA-Konfiguration prüfen, HA neu starten. Prüfen, ob `input_text.stockremma_befehl` existiert. Dann in der App-Konfiguration `voice_control` einschalten und die App neu starten. Lokale Assist-Satztrigger müssen aktiv sein. Die Automation und der Helfer sind nur für diesen Zweck vorgesehen.
3. Beispielbefehle mit optionalem Namen am Ende
   - „Küche Restzeit für Alex“
   - „Küche nächster Schritt“
   - „Küche Schritt wiederholen“
   - „Küche zehn Minuten länger“
   - „Küche wie viel Salz“

Ohne Namen muss genau eine Zubereitung aktiv sein, mit Namen genau eine passende. Verlängern erfordert genau einen laufenden Timer in diesem Durchgang. Die Salzabfrage berücksichtigt bezifferte Zutaten namens „Salz“ und die eingestellte Menge. Keine Sprechererkennung. Berechtigte Nutzer des Helfers und Personen in Hörweite eines Satelliten können diese Befehle auslösen. Bei fehlender Antwort den Schritt vor dem Wiederholen prüfen.

## Daten und Tests

Die Datenbank unter `/data/kitchen.db` enthält Rezepte, Bilder, Versionsstände, aktive Durchgänge und ausstehende Nachrichten. JSON-Exporte enthalten einen einzelnen Rezeptstand ohne Fotos und laufende Timer. HA-Backups regelmäßig auf Wiederherstellbarkeit prüfen.

Tests mit Python 3.12 aus dem Repository über `python tests/test_kitchen.py`. Der lokale Entwicklermodus `python stockremma_kitchen/server.py --local` nutzt eine eigene Testdatenbank und ist unter http://127.0.0.1:8099/ erreichbar. Ohne Supervisor sind keine HA-Dienste verfügbar.
