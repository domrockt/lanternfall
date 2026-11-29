# Lane m11-ladezeit-geraet — Ladezeit-Ziel auf Doms Redmi Pad

**Ziel (Dom 2026-11-29T14:10Z, verbindlich):** Kaltstart auf dem Redmi Pad < 15 s
(App-Icon-Tap → Titel interaktiv). Zählen Ladezeit und VRAM/Frame-Budget, NICHT APK-Größe (~500 MB unkritisch).

**Board:** #21455 K1 Baseline (doing) · #21456 K2 Fix am Top-Hebel (conditional) · #21457 K3 Nachher + Doku.

## Messprotokoll (frozen)

- Skript: `scripts/m11-ladezeit-probe.mjs` (EINMAL geschrieben, 1 Fix-Iteration nach Lauf-1:
  Attach nur an frische CDP-Targets, da das alte Target beim Force-Stop stirbt — danach frozen).
- Ablauf je Lauf: `POST /launch?q=debug=1` (Bridge force-stoppt + startet die App) → CDP-Attach
  (nur Targets mit `performance.timeOrigin >= t0`) → `window.__bootTimings.titleRendered` gesetzt.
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

## K1 Baseline (läuft)

(wird nach Messung eingetragen)

## K2 Top-Hebel-Analyse

(wird nach Baseline eingetragen — nur falls Median ≥ 15 s oder eine Stufe > 1/3)
