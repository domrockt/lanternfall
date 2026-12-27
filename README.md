# Lanternfall

Lanternfall ist ein Survivor-Action-Roguelite im verfluchten Moor: Du hältst die
letzte Laterne bis zur Morgendämmerung, weichst Gegnermassen aus, sammelst
Erfahrung und lässt deine Waffen automatisch feuern. Alle fünf Minuten erscheint
ein Boss; ein Run dauert 30 Minuten.

Die aktuelle v3-Fassung ist das Spiel: der 3D-Renderer läuft direkt auf der
Startseite (`index.html`).

## Bilder

| | |
|---|---|
| ![Friedhof](docs/bilder/friedhof.png) | ![Kampf](docs/bilder/kampf.png) |
| ![Boss](docs/bilder/boss.png) | ![Menü](docs/bilder/menue.png) |

## Steuerung

- Bewegung: WASD oder Pfeiltasten, Touch-Joystick, Gamepad
- Waffen und Effekte feuern automatisch
- Menüs: Maus, Touch, Pfeiltasten und Enter; `E` = Einstellungen
- `ESC` = Pause; im Level-up wird ein Angebot per Tastatur oder Touch gewählt

## Android installieren

Lade `lanternfall-android.apk` unter **Releases** herunter:
[Releases](../../releases). Öffne die APK auf dem Android-Gerät und bestätige
die Installation. Ab Android 7, empfohlen ist ein Tablet; die App braucht kein Internet und keine Rechte.

## Windows starten

Lade `lanternfall-windows.zip` unter **Releases** herunter:
[Releases](../../releases). ZIP entpacken, im Ordner `Lanternfall-win32-x64` die
Datei `Lanternfall.exe` starten. Eine eigene Grafikkarte wird empfohlen. **Windows warnt vor unsignierten Programmen**, weil dieser Build
nicht signiert ist – nur aus der offiziellen Quelle starten.

## Alte Pixel-Fassung

Die frühere Pixel-Fassung (v1.0) gibt es weiterhin als Release v1.0:
[Release v1.0](../../releases/tag/v1.0).

## Selbst bauen

Voraussetzung: Node.js mit npm. Im Wurzelordner:

```bash
npm ci
npm run build
npm test
npm run preview
```

Damit der Ordner klein bleibt, enthält er je Gegnerart nur eine Körperform. Die weiteren Varianten stecken in
den fertigen Fassungen für Windows und Android.

`npm run dev` startet den Entwicklungsserver, `npm run build` baut die Seite
nach `dist/` (Startseite ist v3), `npm run preview` liefert den Build lokal aus
und `npm test` führt die Tests aus.

## Lizenzen

Fremdinhalte sind die Schriftarten Cinzel und Alegreya (SIL Open Font License
1.1), CC0-Assets von ambientCG und Poly Haven, die npm-Pakete (three: MIT)
sowie Bewegungen aus dem Datensatz 100STYLE von Mason, Starke und Komura (CC BY 4.0).
Details und Lizenztexte stehen in [LIZENZEN.md](LIZENZEN.md); die OFL-/MIT-Texte
liegen unter `docs/lizenzen/`.
