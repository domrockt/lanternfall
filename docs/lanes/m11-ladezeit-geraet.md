# Lane m11-ladezeit-geraet — Ladezeit-Ziel auf Doms Redmi Pad

**Ziel (Dom 2026-11-29T14:10Z, verbindlich):** Kaltstart auf dem Redmi Pad < 15 s
(App-Icon-Tap → Titel interaktiv). Zählen Ladezeit und VRAM/Frame-Budget, NICHT APK-Größe (~500 MB unkritisch).

**Board:** #21455 K1 Baseline (doing) · #21456 K2 Fix am Top-Hebel (conditional) · #21457 K3 Nachher + Doku.

## Messprotokoll (frozen)

- Skript: `scripts/m11-ladezeit-probe.mjs` (EINMAL geschrieben, 1 Fix-Iteration nach Lauf-1:
  Attach nur an frische CDP-Targets, da das alte Target beim Force-Stop stirbt — danach frozen).
- Ablauf je Lauf: `POST /launch?q=debug=1` (Bridge force-stoppt + startet die App) → CDP-Attach
  (nur Targets mit `performance.timeOrigin >= t0 − 1 s` Slack) → `window.__bootTimings.titleRendered` gesetzt.
- 3 Läufe, Median + p95. Stufen:
  - `js_bis_vortext_ms`: JS-Start → Boot-preload (schwarz → Vor-Text sichtbar)
  - `vortext_wav_ms`: Boot-Vor-Phase (LADE MOOR… + echter WAV-Loader-Balken)
  - `ladescreen_ms`: Loading-Szene (gewichtete Warmup-Tasks, 1 Task/Frame)
  - `titel_start_ms`: loadingDone → erster gerendertes Titel-Frame
- Belege: `~/games/.evidence/m11-ladezeit-geraet/`.

## Ausgangslage

- m11-loading-progress-real (echter Fortschritt im Ladescreen) in main (812f5bc2).
- APK latest-build (Release 20261129-1504-44020b0): 37,5 MB — Schmiede-Props (27 MB GLBs, 14:07Z in main) enthalten.
- Install: `POST /install` (Bridge installiert die Main-APK vom Host). sha256 (Release-Download): `a5d1bc89c76456dd02a292e234dd01e5c4fa9285f800d6cc28d29b82720fe172`.

## K1 Baseline — gemessen 2026-11-29T16:18Z (Beleg: `~/.evidence/m11-ladezeit-geraet/baseline.json` + `meta-baseline.json`)

- Gerät: Redmi Pad Pro (Android 16, SM7435), Thermal Status 0, Gerät frei (`dom_playing=false` vor Messung).
- Build am Gerät: **44020b0d 2026-11-29T15:03:51Z** (Telemetrie `/latest`, scene=title) = Release latest-build
  `20261129-1504-44020b0` (37,5 MB, Schmiede-Props enthalten). APK sha256 `a5d1bc89…20fe172`.
- Renderer: **Adreno (TM) 710** (Qualcomm) — je Lauf im JSON. JS-Fehler: 0 nach CDP-Attach in allen Läufen
  (Handler laufen erst ab Attach ≈ 7 s an; der frühe Boot ist nicht überwacht — ein fataler Boot-Fehler
  wäre aber am fehlenden `titleRendered`/Timeout sichtbar gewesen, alle 6 Läufe erreichten den Titel).
  Texturen: 2729, Warmup-Tasks: 53.
- **Kaltstart (App-Start → Titel interaktiv): 3 Läufe 7259 / 8415 / 8545 ms → Median 8415 ms, p95 8545 ms — ZIEL < 15 s ERFÜLLT.**

| Stufe (frozen Protocol) | Median | max | Anteil |
|---|---|---|---|
| schwarz → Vor-Text (`js_bis_vortext`, JS/Engine-Start bis Boot-preload) | 718 ms | 730 ms | 9 % |
| Vor-Text (LADE MOOR… + WAV-Loader-Balken, Boot-Vor-Phase) | 477 ms | 501 ms | 6 % |
| **Ladescreen (gewichtete Warmup-Tasks)** | **4697 ms** | 4707 ms | **56 %** |
| Titel-Start (loadingDone → erster Titel-Frame) | 53 ms | 72 ms | 1 % |
| App-Overhead extern (launch → WebView-JS-Start; ≈ total − intern) | ~2480 ms | — | 30 % |

Hinweis zur Messung: `app_overhead_ms` im JSON (= attachMs − preloadStart) ist durch die CDP-Attach-Latenz
verzerrt; der wahre launch→JS-Start ergibt sich als total − intern_bis_titel ≈ 2,5 s. Die internen Stufen
kommen aus `window.__bootTimings` (performance.now) und sind exakt.

**Stufen-Dominanz: Ladescreen 56 % > 1/3 → K2 greift formal.** Innerhalb der Stufe (Task-Summe 4583 ms,
zitiert aus Lauf 1; Median-Lauf: 4665 ms):
`runtime-atlas` 1788 ms + `fx` 1751 ms = 77 % der Stufe (aus `__bootTimings.tasks`).

## K3 Nachmessung + Zusammenfassung

**Es wurde KEIN Fix gebaut** (Top-Hebel außerhalb des Datei-Claims, siehe K2). Die Nachmessung im selben
Protokoll (16:31Z, `stabilitaet.json`) bestätigt die Baseline:

| Stufe | Baseline 16:18Z (Median) | Stabilität 16:31Z (Median) | Δ |
|---|---|---|---|
| schwarz → Vor-Text | 718 ms | 713 ms | ±0 |
| Vor-Text (WAV) | 477 ms | 463 ms | ±0 |
| Ladescreen (Warmup-Tasks) | 4697 ms | 4640 ms | ±1 % |
| Titel-Start | 53 ms | 43 ms | ±0 |
| **Kaltstart gesamt (Median)** | **8415 ms** | **7341 ms** | −13 % (Gerätestreuung) |
| Kaltstart gesamt (p95) | 8545 ms | 8148 ms | −5 % |

Abnahme-Kette:
- Belege vollständig: `~/.evidence/m11-ladezeit-geraet/{baseline,stabilitaet,meta-baseline}.json`
  (Build-Hash 44020b0d + Renderer Adreno (TM) 710 + Stufen + Tasks je Lauf; JS-Fehler-Überwachung ab
  CDP-Attach — 0 Fehler in allen Läufen, alle erreichten den Titel).
- Ladescreen zeigt weiterhin echten Fortschritt: loading-Tests grün
  (36 Tests: loading-progress, loading-warmup, loadscreen-continuity, boot-preload), `npx tsc --noEmit` sauber.
- Kein Code-Change → keine optische Änderung (kein Screenshot-Regressionsthema).
- Ziel „Kaltstart < 15 s auf dem Redmi Pad" ist mit 8,4 s (p95 8,5 s) **erfüllt und reproduziert**.

**Offene Punkte / Empfehlungen (Fix-Karten bei Bedarf, aus der Top-3-Liste):**
1. `runtime-atlas` (src/gfx/atlas.ts): Pixel-Hash je Kaltstart → Build-Bake oder Inventar-Hash, ~1,7 s.
2. `fx` (src/gfx/gen-fx.ts): FX-Generierung je Kaltstart → Build-Bake, ~1,7 s.
3. App-Overhead/Splash (~2,5 s, APK-Theme): liegt bei Vera (bereits eskaliert).
Mit 1+2: Kaltstart ~8,4 s → ~5 s. Nicht dringend (Ziel erfüllt), aber der größte verbleibende Hebel
für den Moment, in dem die APK durch weitere Assets wächst.

## K2 Top-Hebel-Analyse (Ergebnis: Top-Hebel liegt außerhalb des Datei-Claims)

Der größte gemessene Hebel ist die **Ladescreen-Stufe**; ihre zwei dominierenden Tasks sind:

1. **`runtime-atlas` 1788 ms** — `src/gfx/atlas.ts` `buildRuntimeAtlas`: bei JEDEM Kaltstart werden alle
   2729 Texturen per `sourceHash` pixelweise gehasht (`getImageData` je Textur) und neu gepackt.
   Fix-Ansätze: Inventar-Hash (Keys+Größen) statt Pixel-Hash; oder Build-Time-Bake analog
   `bakeStaticAtlas`; oder Split in Häppchen. Erwarteter Gewinn: bis ~1,7 s.
2. **`fx` 1751 ms** — `src/gfx/gen-fx.ts` `createFxTextures`: prozedurale FX-Frames werden bei jedem
   Kaltstart neu gerechnet. Fix: Build-Time-Bake oder Verschiebung hinter den Titel (Achtung:
   Dom-Ziel „kein Nachladen hinter dem Titel" — nur Build-Bake ist frei von dem Konflikt).
   Erwarteter Gewinn: bis ~1,7 s.
3. **App-Overhead ~2,5 s** (launch → erster JS-Frame): APK-Splash/Theme + WebView-Kaltstart, kein
   Spielcode — der schwarze Splash (3,6 s) ist bereits an Vera eskaliert (Infrastruktur-Protokoll
   13:45Z, m10-loadscreen-pretext). Erwarteter Gewinn: bis ~2 s (außerhalb der Lane).

Beide Top-Hebel liegen in `src/gfx/atlas.ts` / `src/gfx/gen-fx.ts` — NICHT im Claim dieser Lane
(Boot.ts, Loading.ts). File-Request an den Disponenten gestellt (`.dispatch/requests.md`), Karte
#21456 mit Begründung auf `blocked`. In Boot.ts/Loading.ts gibt es keinen dominierenden Hebel:
Vor-Text 0,48 s, Titel-Start 0,05 s — eine Optimierung dort wäre unter dem Messrauschen.

**Parallele Lane beachten:** m11-render3d-ladezeit-v2 (#21332) optimiert den Three.js-Pfad
(`src/render3d/propsGltf.ts`, 15 GLBs/30 MB sequenziell) — das betrifft `?r=three`, nicht den hier
gemessenen Phaser-Kaltstart (keine Überlappung, aber dasselbe Gerät = Single-Resource).
