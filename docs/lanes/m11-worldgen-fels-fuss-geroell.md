# Lane m11-worldgen-fels-fuss-geroell

Offene Punkte der Lane m11-worldgen-fels-tex-generator (K5 art-director 3/5, Ziel ≥ 4/5):
(1) Re-Abnahme der Fels-Kacheln nach der Teilen-Nachbesserung (B−R 29 → ~14, variable
Bankhöhen, Krone-Entregularisierung, Commit in fels-tex-Lane). (2) AD-Punkt 3b: Fuß-Geröll
bündeln — 40–50 Cluster-Zentren mit 3–6 Steinen statt 190 Einzelstreuung in `buildStones`.

## K1 — Vorher-Beleg Cluster-/Stein-Zählung (#23659)

- Probe: `scripts/m11-fels-fuss-probe.mjs` — zählt Connected Components (4-Nachbarn,
  horizontaler Wrap) der `rubble`-Debug-Maske von `makeRockTextureData("fels_fuss", seed)`,
  deterministisch je Seed.
- **Ist-Zustand (VOR Cluster-Umbau):** 190 Stamp-Ellipsen → **142–153 Masken-Komponenten**
  über 5 Seeds (118990/42/7/1337/9001), ø **~1,3 Steine je Komponente** → reine
  Einzelstreuung; Zielband (40–50 Cluster, 3–6 Steine/Cluster) klar verfehlt
  (`inBand: false` für alle 5 Seeds).
- JSON-Beleg: `~/games/.evidence/m11-worldgen-fels-fuss-geroell/fels-fuss-vorher.json`
- Bilder: `fels-fuss-band.png` / `fels-fuss-band-2x.png` (Fuß-Band, 2× nearest),
  `m11-fels-tex-kontaktbogen-fuss-crop.png` (Fuß-Panel aus
  `shots/abnahme/m11-fels-tex-kontaktbogen.png`) — gleiche Evidence-Direktive.
- Auffällig: Stamps liegen mit `yBias^0.6` auch weit OBEN im Basis-Band (bis
  `ROCK_FUSS_M+40` über dem Boden) — deshalb die verstreuten Einzelsteine über der
  ganzen Kachelhöhe im 2×-Crop sichtbar.

## K2 — buildStones auf Cluster umstellen (#23660)

Zielmetrik VOR dem Tuning fixiert (Probe misst dieselbe Größe wie K1):
- Cluster-Zentren: **40–50** (Connected Components der rubble-Maske über alle Seeds im Band)
- Steine je Cluster: **3–6** (Stamp-Gruppen um ein Zentrum)
- Silhouette: Steine konzentriert am Fuß (Kontakt-/Geröll-Band), keine Einzel-Pixelstreuung
  im oberen Kachelbereich; G1–G5 der Basistextur bleiben grün (B−R ≤ ~14, Naht, 128 T/m).

## ERHALT-PFlicht

- Basistextur-Gates der fels-tex-Lane (Kachelung, Naht, 128 T/m, Neutral-Familie
  B−R ≤ ~14) bleiben.
- Exports-Vertrag `ROCK_*` (rocktex.ts) bleibt — wartender Job
  m11-render3d-fels-wiring konsumiert `assets/world/rock-set.ts` / rocktex-Exporte;
  `assets/world/rock-set.ts` bleibt bewusst draußen.
- Bewusst draußen: `src/render3d/worldfield.ts` (Wiring), `propsGltf.ts`,
  Geröll-Prop-GLBs (m11-assets-geroell-fuss gemergt).
