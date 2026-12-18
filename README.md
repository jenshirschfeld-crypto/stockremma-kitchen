# Stockremma Kitchen

Privates Kochbuch für Home Assistant OS mit JSON-Import und -Export, Foto-Upload, Versionen, Mengenrechner und Küchenmodus. Erste Testversion. Für den ersten Build ist Internetzugang erforderlich.

## Installation

In Home Assistant unter Einstellungen → Apps → App installieren das Menü öffnen, Repositories wählen und die HTTPS-Adresse dieses GitHub-Repositories hinzufügen. Stockremma Kitchen installieren, starten und die Weboberfläche öffnen.

## Daten und Sicherungen

Alle zugelassenen Nutzer teilen ein Kochbuch. Rezepte und Bilder liegen in der App unter /data. Die App in automatische HA-Backups aufnehmen, Backups unabhängig vom Gerät sichern und Wiederherstellung testen. Einzelne JSON-Exporte enthalten weder Bilder noch frühere Stände. Das Repository enthält nur den Anwendungscode und das Format für den Rezeptimport.

## Updates

Bei Änderungen die Version in stockremma_kitchen/config.yaml erhöhen. Den slug unverändert lassen. Vor Updates ein Backup erstellen.
