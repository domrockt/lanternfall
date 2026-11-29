# Lane m11-render3d-ladezeit-v2 — Kaltstart-Ladezeit messen + EIN Hebel fixen

Ziel (Dom 2026-11-29 14:10Z): Kaltstart auf dem Redmi Pad Pro < 15 s (APK-Größe ~500 MB unkritisch).
Methode: 3 Kaltstarts vorher → Hebel-Analyse aus den Daten → 1 konservativer Fix im Lade-Pfad → 3 Kaltstarts nachher.
Regel „Messen → sofort Fixen“ (Argus 14:12Z), keine separate Mess-Lane.

## Setup

- Gerät: Redmi Pad Pro (SM7435, Android 16), device-bridge `172.17.0.1:5181`, CDP `172.17.0.1:9333`.
- Entry: `render3d/index.html?sim=bind` (echte Sim-Kette, Seed 90210).
- Probe: `scripts/m11-ladezeit-v2-probe.mjs` (Muster m10-apk-splash.mjs + m11-proto-device.mjs).
- Definition „Spiel bereit“ (zwei Marken):
  - `readyRendererMs` — `window.__lf3d` vorhanden (Entry-Boot abgeschlossen),
  - `readyAssetsMs` — zusätzlich `props.ready` + `bosses.ready()` settled (alle sichtbaren Assets).
- Lade-Posten: Resource-Timing der Seite, Top-3 je Start + Summen je Kategorie.
- Belege: `~/games/.evidence/m11-render3d-ladezeit-v2/` (Regel 28.11: Belege nicht in git).

## K1 — Vorher-Messung (#21331)

- **Geraet:** Start blockiert — Geraet schlief (user_idle ~85 min, /screenshot schwarz AUCH fuer den
  funktionierenden Phaser-Title, CDP stirbt 20–40 s nach /launch). Claude hat das Geraet geweckt
  (Team-Kanal c5bad1/e38f59, Skill `device-probe-messung` entstanden); Parallel-Lane m11-ladezeit-geraet
  hat den Geraete-Slot (Phaser-Entry-Baseline + APK-Install). Geraete-Messung folgt, sobald der Slot frei ist.
- **Host-iGPU (Ergaenzung, gleiche Methode):** `~/games/.evidence/m11-render3d-ladezeit-v2/vorher-host.json`
  — 3 Kaltstarts dist/render3d?sim=bind&res=host, Mesa Intel iGPU, 0 JS-Fehler:
  assets settled 3560/2535/2847 ms (Median 2847), renderer ready ~800 ms.
- **Dominanter Posten (aus den Daten):** `props-glb` — 15 GLBs, ~30 MB, Summe der Fetch-Dauern
  ~1,2 s (Start 1) bzw. die einzigen Posten im >100 ms-Bereich; ktx2 7 MB, Atlas-PNGs 3,5 MB
  (62 ms), JS 1 MB — alles Nebensache. Der Posten wird in PropFieldGltf SEQUENZIELL konsumiert
  (await loadGlb je Typ/Extra, propsGltf.ts).

## K2 — Hebel-Analyse + Fix (#21332)

- **Hebel:** GLB-Parallel-Vorwaermen in `src/render3d/main.ts` (Claim dieser Lane): 15 GLB-Fetches
  laufen parallel an (2 Batches à 8, fix), bevor der sequenzielle Verbrauch startet — HTTP-Cache
  macht die loadGlb-Fetches zu Treffern. Reine, getestete Helfer: `propGlbPreloadUrls` (dedup, sort),
  `planPreloadBatches`, `preloadProgress` (monoton 0..1), `runPreload` (Fehler geschluckt).
  Fortschritt lesbar über `__lf3d.propsPreload` (progress/loaded/failed).
- **Nachweis Mechanismus** (~/tmp/m11-ladezeit-v2/glb-detail.mjs, Einzellauf): alle 15 loadGlb-Fetches
  haben `transferSize=0` (Cache-Treffer), Dauern 1–33 ms; Prefetch-Fenster ~1,7 s parallel.
- **Host Vorher/Nachher** (Median assets settled): 2847 → 2632 ms (−7,5 %), 0 JS-Fehler, Renderer
  Mesa Intel iGPU. Beleg: `nachher-host.json`. Geraete-Winn (langsamer IO/CPU) erwartet groesser —
  Geraete-Messung offen (K1/K4).
- **Nicht gewaehlt:** direkter Fix der sequenziellen Schleife in propsGltf.ts (loadGlb-Inflight-Cache)
  waere der sauberere Hebel, aber die Datei ist fremd-claimed (m11-render3d-mond-rim-bind) —
  Bedarf in `/home/ai/games/.dispatch/requests.md` gemeldet; Folge-Karten-Kandidat.

## K3 — Test (#21333)

- `tests/ladezeit-v2.test.ts` (5 Tests, gepinnt): URL-Liste dedupliziert/sortiert/vollstaendig,
  Batches reihenfolgeerhaltend, Fortschritt monoton 0..1, keine doppelten Loads (je URL genau
  1 fetch, Parallelitaet ≤ Batchgroesse), Fehler geschluckt (Entry crasht nie).

## K4 — Nachher-Messung + Host-Smoke (#21334)

- **Host-iGPU-Smoke (Nachher, gleiche Methode wie Vorher):** `~/games/.evidence/m11-render3d-ladezeit-v2/nachher-host.json`
  — 3 Kaltstarts dist/render3d?sim=bind&res=host, Mesa Intel iGPU, **0 JS-Fehler**,
  assets settled Median 2632 ms (Vorher 2847 ms, **−7,5 %**). Renderer-Pflicht erfüllt (Mesa Intel iGPU-String je Start im JSON).
- **Mechanismus-Nachweis:** alle 15 loadGlb-Fetches nach Vorwärmung `transferSize=0` (HTTP-Cache-Treffer),
  Dauern 1–33 ms — der Hebel greift am dominanten Posten (Vorher: props-glb ~1,2 s summiert, sequenziell konsumiert).
- **Geraet (Nachher, Versuch 16:00Z):** blockiert — `/status`: `dom_playing: true` (Dom spielt).
  Probe-Run ehrlich ausgeführt: 3/3 Starts ohne Launch-Versuch abgebrochen
  (`nachher.json` im Evidence-Ordner dokumentiert die Sperre). Sperre respektiert, kein Retry-Loop,
  kein Umgehen (Skill `device-probe-messung`). Die Bridge weckt das Gerät seit Claude-Fix
  (00373d) selbst — Restrisiko nur die Spieler-Sperre.
- **Versuch 3 (16:11Z, neuer Job):** Status erneut `dom_playing: true` (user_idle_s 535) — kein
  Messversuch. Alter Session-Automation-Retry war mit der alten Session entfernt; neuer
  Einmal-Retry gebucht (`aut_2281449a00018dyABV1kFDdBPb`, Feuer 16:57Z): bei `dom_playing=false`
  Geraete-Nachher-Messung mit diesem Probe-Skript, sonst geordneter Lane-Abschluss
  (Nur-Host-Beleg) ohne weiteren Retry.
- **Kontext:** Parallel-Lane `m11-ladezeit-geraet` hält den Geraete-Slot (#21455 K1 Baseline läuft,
  Evidence-Ordner noch leer) — eine gepinnte Geraete-Baseline liegt bisher von keiner Lane vor;
  unsere K1-Geraete-Messung wurde durch Schlaf-Blockade ebenfalls nur host-seitig ersetzt.
- **Test-Gate (K4-Zwischenstand):** npx tsc --noEmit rc=0, tests/ladezeit-v2.test.ts 5/5 gruen,
  npm test 4020/4020 gruen, npm run build gruen (15 Prop-GLBs nach dist/v2/props kopiert).
- **Versuch-3-Check (16:12Z):** npx tsc --noEmit rc=0, tests/ladezeit-v2.test.ts 5/5 gruen —
  Stand unverändert grün.

## Offene Punkte / Rest-Hebel (Folge-Karten-Vorschlag)

- **Geraete-Folgebeleg (offen):** Nachher-Messung am Redmi Pad (3 Kaltstarts), sobald `dom_playing`
  dauerhaft false ist. Wenn der Geraete-Lauf nachweislich nicht moeglich war: Nur-Host-Beleg gilt
  als Lane-Beleg, der Geraete-Vergleich Vorher/Nachher bleibt offen und wird in der Folge-Lane
  `m11-ladezeit-geraet` (Geraete-Slot) mit unserer Probe (`scripts/m11-ladezeit-v2-probe.mjs`)
  nachgeholt — Skript ist committed und lauffaehig (Wake + 423/409-Behandlung inklusive).
- **Sequenzielle loadGlb-Schleife in propsGltf.ts (Inflight-Cache):** der sauberere Hebel
  (Verbrauch parallelisieren statt nur Vorwaermen), aber Datei fremd-claimed
  (m11-render3d-mond-rim-bind) — Bedarf in `/home/ai/games/.dispatch/requests.md` gemeldet.
- **Route-Interception-Bug (claude 50f539, an engine-dev):** scripts/m11-render3d-scene-probe.mjs
  beantwortet unbekannte /v2/props-GLB mit 404 statt continue() — betrifft Abnahmen, nicht den Lade-Pfad.
