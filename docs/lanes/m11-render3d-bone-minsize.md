# Lane m11-render3d-bone-minsize

**Bedarf** (docs/lanes/m11-render3d-ground-detail.md, Offener Punkt 3, art-director R3):
Knochen-Detail (`detail_bone`) liest sich an game-Distanz (dist 14) nur als 3-px-Sprenkel;
Ziel ist ≥ 4 px heller Kern („borderline-klein, aber identifizierbar“). Hebel laut Befund:
+0.05 m Größe ODER Nah-Ring-Faktor. Nur `src/render3d/details.ts` (Darstellungsgröße) —
Platzierung/Seed/Verteilung bleiben bitgleich.

**Karten:** K1 Vorher-Beleg (Probe) · K2 Fix in details.ts · K3 Guard-Test ·
K4 art-director-Sichtung + Klumpen-Farbton-Befund · K5 Doku + .lane-done.

## K1 — Vorher-Beleg (#17891)

- `scripts/m11-render3d-boneminsize-probe.mjs` (NEU, Muster `m11-render3d-detail-probe.mjs`
  gelesen, nicht geändert): rendert die Szene (640×360 @ 32 Texel/m) und postet die Kamera
  auf alle 3 deterministischen `detail_bone`-Sample-Instanzen (Seed 1234, 3×3, gleiche
  Platzierungslogik wie details.ts via Rolldown-Bundle). Messung in Node auf den PNGs:
  längster zusammenhängender Lauf heller Pixel (Luminanz ≥ 180) über Zeilen/Spalten im
  zentralen 96×96-Fenster um die gepostete Instanz. Grund fürs Multi-Sample: Fallback-Props
  können eine Pose verdecken (Pose s0 lag unter einem Fallback-Monolith) — gemessen wird
  die beste (max.) Kern-Größe; alle Sample-Shots und -Posen liegen im Beleg.
- Lauf unter Mess-Sperre: `flock /home/ai/games/.lf-perf.lock node
  scripts/m11-render3d-boneminsize-probe.mjs --label before`
- **Vorher** (Belege `~/games/.evidence/m11-render3d-bone-minsize/`): `boneminsize-before.json`
  (pass, Renderer `Mesa Intel(R) Graphics (RPL-S)` — gültig, kein SwiftShader) +
  `boneminsize-before-{game,nah}-s{0,1,2}.png`.
  **Messwert: Kern-Größe an game-Distanz (dist 14) = 3 px** (`corePx: 3, brightCount: 7`,
  bestes Sample s2, Pose 46.36/46.32) — deckungsgleich mit dem art-director-Befund
  „3-px-Sprenkel“. Nah-Shots (s0–s2) waren durch Fallback-Props verdeckt (corePx 0),
  für das Kriterium (game-Distanz) irrelevant; Sample s2 zeigt den Knochen sichtbar.

## K2 — Fix (#TBD)

- `src/render3d/details.ts`: Mindest-Screensize des Knochen-Kerns — nur Darstellungsgröße
  (Größen-Faktor im Instanzdaten-Bau/Shader für `detail_bone`), Instanzenzahl/Positionen
  bitgleich.

## K3 — Guard-Test (#TBD)

- `tests/render3d-bone-minsize.test.ts`: Kern-Größe ≥ 4 px an game-Distanz (Berechnung aus
  Konstanten, Canvas-Stub-Muster); Nachbar-Details (clod, mushlight) unverändert.

## K4 — art-director-Sichtung (#TBD)

- After-Shots (game-Distanz Nah-Ausschnitt) + Pixel-Messung; daneben Klumpen-Farbton-Frage
  (Offener Punkt 2 ground-detail) NUR beurteilen und belegen (Mud-Tint liegt in
  worldfield.ts und ist NICHT Teil dieser Lane — Bedarfsmeldung falls nötig).

## K5 — Doku + Abschluss (#TBD)

- Lane-Doku final, `.lane-done`.

## Belege

(siehe `~/games/.evidence/m11-render3d-bone-minsize/`, Renderer-String je JSON)
