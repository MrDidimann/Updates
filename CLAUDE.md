# Updates für die Diddy-Apps

Jede App sieht hier in ihrem Ordner nach, ob es eine neuere Version gibt. Die App lädt das Repo über
`https://raw.githubusercontent.com/MrDidimann/Updates/main/<app>/neu.bin`, deshalb zählt nur der Branch `main`.
GitHub liefert eine geänderte Datei bis zu fünf Minuten lang noch alt aus.

**Dieses Repo ist öffentlich.** Nie Schlüssel, Quellcode einer App oder eigene Daten unverschlüsselt hochladen.

## Zuerst: von der Version auf dem PC ausgehen

Die Update-Funktion wurde nachträglich eingebaut. Wer eine App ändert, nimmt deshalb immer den Stand, der auf dem PC
installiert ist, und nicht eine ältere Kopie aus einem Chat. Sonst fehlt die Update-Funktion danach wieder.

| App | Ordner hier | Installiert in (im Benutzerordner) | Art |
|---|---|---|---|
| Diddycord | `diddycord` | `Diddycord\resources\app` | Electron |
| Diddy's Brain | `brain` | `Diddys Brain\resources\app` | Electron |
| Diddy's Baubot | `baubot` | `Diddys Baubot\resources\app` | Electron, fertige Bausteine in `resources\module.asar` |
| Didis AFK-Client | `afk-client` | `AFK-Client` | Node, Programm in `kern.js`, `app.js` startet nur |
| ChartPilot | `chartpilot` | `signalbot.py` auf dem Desktop | Python, eine Datei |
| Lumen Admin Panel | `lumen-admin` | `Documents\LumenTV\Cast\lumen_admin.pyw` | Python, eine Datei |
| Lüfter Studio | `luefter-studio` | `Luefter Studio\LuefterStudio.exe` | über Diddy's Brain |
| LED Studio (früher Tastatur Studio) | `led-studio` | `LED Studio\LEDStudio.exe` | über Diddy's Brain, dazu eigener Update-Knopf ab 3.0 (`Neu.cs`) |
| Diddyfy | `diddyfy` | `Diddyfy\Diddyfy.exe` | über Diddy's Brain |
| Arbeitslosen Admin | `arbeitslosen-admin` | `Arbeitslosen Admin\Arbeitslosen Admin.exe` | über Diddy's Brain |
| Server-Baukasten | `server-baukasten` | `Server-Baukasten\Server-Baukasten.exe` auf dem Desktop | über Diddy's Brain |
| Diddywall | `diddywall` | eigenes Format und eigener Schlüssel, nicht mit `freigeben.py` anfassen | Tauri |

„Über Diddy's Brain“ heißt: Neben der `.exe` liegt eine `Update.json`. Brain findet sie über die Verknüpfung auf seiner
Apps-Seite und tauscht das Programm auf Klick aus. Wer eine dieser `.exe` von Hand ersetzt, schreibt auch die
`Update.json` neu (macht `freigeben.py --exe` von selbst). Passt die Prüfsumme nicht, bietet Brain nichts an.

## Ein Update freigeben

1. Version erhöhen (`package.json`, bei Python `VERSION = "…"`) und die App testen.
2. Den Schlüssel holen: `schluessel.json` aus dem Ordner „Diddy Updates“ im Benutzerordner auf dem PC. Er bleibt
   außerhalb dieses Repos.
3. Paket bauen, zum Beispiel:

   ```
   export DIDDY_SCHLUESSEL=/pfad/schluessel.json
   python3 werkzeug/freigeben.py diddycord 1.5.0 --ordner /pfad/Diddycord --dateien 'resources/app/*' --neu "Neue Farben"
   python3 werkzeug/freigeben.py brain 1.8.0 --ordner "/pfad/Diddys Brain" --dateien 'resources/app/*' 'resources/app/fonts/**' 'resources/app/lib/**' --neu "…"
   python3 werkzeug/freigeben.py baubot 1.2.0 --ordner "/pfad/Diddys Baubot" --dateien 'resources/app/**' --neu "…"
   python3 werkzeug/freigeben.py afk-client 1.2.0 --ordner /pfad/AFK-Client --dateien '*.js' index.html package.json --neu "…"
   python3 werkzeug/freigeben.py chartpilot 1.2.0 --ordner /pfad --dateien signalbot.py --neu "…"
   python3 werkzeug/freigeben.py diddyfy 1.9.0 --ordner /pfad --exe Diddyfy.exe --neu "…"
   ```

   Für Apps „über Diddy's Brain“ geht das auch direkt auf dem PC, ohne dass der Schlüssel ihn verlässt (braucht nur Node):

   ```
   node werkzeug/freigeben.js led-studio 2.1.0 --ordner "…\LED Studio" --exe LEDStudio.exe --name "LED Studio" --dateien LIESMICH.txt --ziel …\frei --neu "…"
   ```

   `--neue-app` legt beim ersten Mal den Schlüssel der App an.

   `--neu` sind kurze Sätze auf Deutsch, die der Nutzer in der App liest. `--weg` löscht Dateien, die es nicht mehr gibt.
   Ordner `Daten` und `data` gehören nie in ein Paket, das Programm lehnt sie ab.
4. Auf `main` committen und pushen.

Alle Apps spielen erst auf Klick ein, prüfen Schlüssel, Unterschrift und Prüfsumme, heben die vorherige Version auf und
holen sie von selbst zurück, wenn die neue nicht startet.

## Format

`neu.bin` und `paket-<version>.bin`: `DUP1`, 16 Byte IV, AES-256-CBC, zum Schluss HMAC-SHA256 über alles davor.
Schlüssel für AES: SHA256("enc" + App-Schlüssel), für HMAC: SHA256("mac" + App-Schlüssel).
`neu.bin` enthält `{"d": "<JSON als Text>", "s": "<RSA-3072-Unterschrift von d, PKCS#1 v1.5 mit SHA-256, Base64>"}`, d ist
`{app, v, datei, groesse, sha, neu, zeit}`. Das Paket ist gzip: 4 Byte Länge (little endian), Kopf
`{"dateien": [{"p": Pfad, "n": Länge}], "weg": []}`, danach die Dateien hintereinander.
Der öffentliche Schlüssel steht in `werkzeug/update.js`. Fertige Gegenstücke zum Einbauen: `update.js` und `start.js`
(Electron und Node), `update_vorlage.py` (Python).
