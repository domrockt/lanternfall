# Lanternfall

Ein eigener Pixel-Survivor im verfluchten Moor: Die letzte Laterne muss bis zur
Morgendämmerung überleben. Bewegst deine Heldin/deinen Helden mit Tastatur, Touch oder
Gamepad — die Waffen feuern automatisch. Sammle XP, stufe auf, kombiniere bis zu
6 Waffen mit 6 Powerups und verwandle sie in der Truhe eines Bosses in seine Evolution.

**Ein Run dauert 30 Minuten.** Alle 5 Minuten erscheint ein Boss — jeder Boss droppt eine
Truhe mit Upgrades. Bei 30:00 wartet der Endboss; sein Sieg bringt die Morgendämmerung.

## Spielprofil

- **Setting:** endlose Nacht im Moor, draufsichtige Pixel-Action (eigene interne Auflösung 480x270, ganzzahlig skaliert)
- **Run-Länge:** 30:00 Minuten, Bosse bei 5/10/15/20/25 min + Endboss
- **Inhalte:** 30 Gegnertypen, 6 Waffen, 6 Powerups, 6 Evolutionen, 2 Helden (Mira Ashwick und Bruder Kael), 6 Bosse + Endboss, jede Truhe mit Upgrade-Rollen
- **Steuerung:** WASD/Pfeile, Touch-Joystick, Gamepad; ESC = Pause; Level-up-Dialog per Tastatur oder Tap
- **Technik:** Phaser 3 + Vite + TypeScript, datengetriebene Inhalte (`src/data`), Spiellogik als reine Funktionen (`src/logic`) mit Vitest-Tests, seeded RNG für reproduzierbare Läufe (`?seed=123`)

## v1.0

Lanternfall v1.0 (Tag `v1.0` = `37bb6dd0`, 2026-11-28) ist der abgeschlossene Basis-Stand des Spiels:
ein vollständiger 30-Minuten-Survivor-
Run auf Desktop und Android-Tablet — 6 Bosse + Endboss mit Truhen und Evolutions-Freischaltung,
Sieg „Morgendämmerung“, deutschsprachiges UI, offiziell abgenommen auf dem Redmi Pad Pro
(Adreno 710). Der Stand ist als Referenz für den anstehenden v2-Overhaul eingefroren
(`docs/v1-reference.md`); die Weiterentwicklung läuft hinter `?r=three` und ändert v1.0 nicht.

### Abnahme-Tore (Stand 2026-11-28, Release-Check 20:56Z)

| Tor | Inhalt | Urteil |
|---|---|---|
| K1 | 6 Evo-Fenster ≥ 60 FPS (Ziel 90, Gerät) | PASS (~120 FPS) |
| K2 | Minute-25 ≥ 60 FPS (Gerät) | PASS (109,4 FPS) |
| K3 | gfxinfo janky < 10 % / Frame-Pacing (Gerät) | FAIL (2-Vsync-Pacing, 50,1 FPS, p95 33,4 ms — janky 0 %) |
| K4 | 10 min ohne Thermik-Einbruch (Gerät) | PASS (−1,5 %, Thermal 0) |
| K5 | Panels lesbar, RENDER_SCALE == 1 | PASS |
| Endabnahme | 30-min-Lauf: Bosse/Truhen/Sieg dawn | PASS (Content-Tore am Gerät) |
| Endabnahme | JS-Fehler / FPS ≥ 60 / Heap retained | FAIL (Build-Stand bzw. Pacing/Heap-Befunde, Hebel-Liste siehe Freigabe-Unterlage) |

Quelle: `docs/qa/v10-release-prep-2026-11-28.md` (Prüfwerkzeug `scripts/m10-v10-release-check.mjs`,
Urteile je Tor mit Belegpfad und Verantwortlichkeiten).

### APK / Release

- **latest-build-APK:** laufende Builds werden als GitHub-Release „neuester Build“ veröffentlicht
  (`lanternfall.apk`) und sind die Test-Referenz für das Android-Tablet; das release-check-Tool
  prüft, ob der Build exakt dem Repo-HEAD entspricht.
- **v1.0-Tag:** gesetzt — Tag `v1.0` (= `37bb6dd0`, 2026-11-28) und Branch `release/v1` zeigen auf
  den abgenommenen Stand und sind auf GitHub gepusht; kein separates GitHub-Release, da laufende
  Builds als „neuester Build“ veröffentlicht werden. Freigabe-Notiz: `docs/lanes/m10-v10-release-prep.md`,
  eingefrorene Referenz-Messwerte: `docs/v1-reference.md`.

## Entwicklung

```bash
npm install
npm run dev        # Dev-Server
npm run build      # Typecheck + Produktions-Build
npm test           # Vitest-Suite
npm run verify     # Headless-Smoke-Checks gegen den gebauten Stand
```

Weitere Skripte (Inhaltszählung, Performance-, Sicht- und Eingabeverify-Läufe) finden sich
in `package.json` (`scripts`) und in `docs/qa/` dokumentiert.

## Assets & Lizenz

Alles in diesem Repo ist eigenständig entworfen: Figuren, Gegner, Bosse, Icons, Effekte,
Sounds und Texte stammen aus diesem Projekt und enthalten keine Inhalte aus anderen
Spielen. Code und Assets werden mit dem Projekt veröffentlicht; die endgültige Lizenz
wird bei der v1.0-Freigabe ergänzt.
