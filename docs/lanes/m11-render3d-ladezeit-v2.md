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

- [ ] TBD

## Offene Punkte / Rest-Hebel (Folge-Karten-Vorschlag)

- TBD
