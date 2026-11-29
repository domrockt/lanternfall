# Lane m11-render3d-water-zielbild

Ziel (Dom 09:45Z, Wünsche von Dom.md Punkt 5 — ZIELBILD verbindlich):
**„Wasser: dunkle Teiche mit heller Uferkante und Spiegelung.“**

Referenz: `~/games/coding-brain/Wissen/zielbild/ZIELBILD.png` (FLUX, 1024×1024).
Abnahme-Regel: Spiel-Shot NEBEN ZIELBILD.png (Kontaktbogen in
`shots/abnahme/`), Note ≥ 4/5 erst, wenn ein Laie beide Bilder als
„gleiche Welt“ erkennt.

Karten: #19390 K1 Baseline + Bildmessung, #19391 K2 Dunkle Teiche,
#19392 K3 Helle Uferkante, #19393 K4 Spiegelung/Mondpfad-Kopplung,
#19394 K5 Abnahme + .lane-done.

Grundlage: die gemergte Mondpfad-Lane (docs/lanes/m11-render3d-water-mondpfad.md)
— Streak-Term, Tageszeit-Kopplung (`MOON_PATH_DAWN_KEEP`) und ihre
docs sind Bestandteil dieser Lane, nicht Ersatz.

## Messwerkzeug (K1)

`scripts/m11-water-zielbild-probe.mjs` (KEIN FPS-Skript → ohne flock):
rendert TerrainRing + WaterSurface headless (echte 3D-Pipeline, LightsRig nur
gelesen), gleiche Kameras/Zeit wie die Mondpfad-Probe (shore/overview, T=7.25).

Bildmessung:
- **Spiel-Seite:** Wasser-Maske (`computeWaterMaskForChunks(0,0,3,3)`) wird
  per Zelle auf den Screen projiziert; je Pixel-Sample Luminanz/Farbe,
  gebündelt in Tiefen-Bänder: `deep` (shoreDistance ≤ −2.5), `mid` (≤ −0.75),
  `shoreBand` (Uferband > −0.75) + `brightFrac` (Anteil Wasser-Pixel mit
  Luminanz > 0.55, Uferkanten-Proxy).
- **ZIELBILD-Seite** (ImageMagick, Kalibrierung Threshold-Sweep 45–70 %):
  Teich-Innenraum rechts `150x150+770+730` (dunkle Tiefe, ohne Rim/Pilze),
  Teich-Box unten links `300x280+170+740` → `brightFrac55` (Rim-Proxy).

## K1 — Baseline (tag=before, phase=night, Probe rc=0)

Belege: `~/games/.evidence/m11-render3d-water-zielbild/before-{shore,overview}.png`,
`before-probe.json`. Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — **iGPU, kein SwiftShader**. Determinismus 2× bitgleich.

| Metrik | Spiel (IST, before) | ZIELBILD (Soll) | Lücke |
|---|---|---|---|
| Tiefe meanLum | **0.153** (rgb 31,40,53) | **0.087** (rgb 16,22,28) | ~1.8× zu hell, zu blau (ZIELBILD fast schwarz-neutral) |
| Mittel meanLum | 0.221 (rgb 47,58,68) | — (ZIELBILD: Teich ohne Mittel-Zone) | Verlauf zu flach |
| Uferband meanLum | 0.379 (rgb 87,99,106) | heller Saal, geschlossen | Schaum lückig (Blobs), kein durchgehender Saum |
| brightFrac (Lum > 0.55) | 0.0077 | 0.0144 (Rim-Proxy Teich-Box) | ~halbe helle Abdeckung, verteilt statt Ring |

Sichtprüfung (before-shore.png, 2×): Wasser liest sich als **flächiges Blau-
Grau mit dunklen Ellipsen**, nicht als dunkler Teich; der Mondpfad steht als
graue Keil-Fläche, die Fläche wirkt nicht spiegelnd; der Schaum ist lückige
weiße Blobs statt heller Uferkante (ZIELBILD: geschlossener, 1–2 px heller
Saal um jeden Teich).

Soll daraus:
- **K2 (#19391):** Tiefen-Farbe/Abdunklung — Tiefe Richtung fast-schwarz-
  neutral (ZIELBILD rgb ~16,22,28), Grundhelligkeit des Wasser-Terms senken,
  Wellen-Band in der Tiefe behutsam dämpfen. Verträglich mit Schaum-/Ufer-/
  Schilf-Termen und Mondpfad-Streak; KEIN Edit an worldfield.ts, daynight.ts,
  terrain.ts.
- **K3 (#19392):** helle, geschlossene Uferkante (1-px-Saal) aus dem
  Ufer-Band der Maske; Schilf unangetastet.
- **K4 (#19393):** Spiegelung verknüpft mit dem Mondpfad (nachts dominant,
  tags via daynight-Kopplung abgeschwächt); ≥ 3 Test-Pins.

## K2 — Dunkle Teiche (tag=after, phase=night)

…folgt

## K3 — Helle Uferkante

…folgt

## K4 — Spiegelung / Mondpfad-Kopplung

…folgt

## K5 — Abnahme

…folgt
