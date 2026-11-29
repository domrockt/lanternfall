# Lane m11-render3d-water-glint (Versuch 2)

Setzt Restlücke 1 aus `docs/lanes/m11-render3d-water-zielbild.md` um: Mondpfad
liest sich im Nahbild als Platten-/Keil-Anordnung; Ziel ist ein weicher, aber
HELLER Glint nahe der Glanzmitte (ZIELBILD: Glint-luma bis ~197, Patches
44–57 px) plus dezentem Schimmer. Scope: nur `src/render3d/water.ts` + Probe/
Test/Doku/Shots (worldgen/terrain, lights, post NICHT angefasst).

## K1 — Baseline-Probe (#20146)

`scripts/m11-water-glint-probe.mjs` (Muster `m11-water-zielbild-probe.mjs`,
gleicher Anker/Mondpfad-Staging: Uferpunkt Wasser im Westen, Kamera auf Land,
T = 7.25, Laterne hinter der Kamera). Messung im Pfadkorridor (lateral um die
Pfadachse latK ≥ 0.05, hinter dem Anlauf, ≤ 70 m) über **dichte Screen-Space-
Abtastung** (Ray pro Pixel auf y = 0, Wasserpixel via Maske): im streifenden
Winkel projiziert 1 Masken-Zelle ≈ 24 Screen-Pixel — Cell-Sampling war zu grob
(76 verstreute Pixel, Kanten-Score 0). Glanzmitte-Subset dc ±1.5σ separat.

Belege (außerhalb git, `~/games/.evidence/m11-render3d-water-glint/`):
`before-probe.json`, `before-shore.png`, `before-overview.png`.

Baseline (tag=before, phase=night, iGPU `Mesa Intel(R) Graphics (RPL-S)`,
kein SwiftShader, 0 JS-Fehler, 2× frameAt bitgleich, 2 Läufe PNG-md5
bitgleich `6e6d4a6d…` / `95a76227…`):

| Metrik | before | Zielband |
|---|---|---|
| Korridor-Pixel | 89 466 | – |
| Glint-Luma-Max (255) | **153** | bis ~197 |
| Glint-Luma-Mean (Korridor) | 0.281 | – |
| Patches (lum ≥ 0.7) | **0** | Patch-Breite 44–57 px |
| Kanten-Score (|ΔLum|>0.12, je 1000 px) | **45.3** | deutlich gesenkt |
| deep meanLum | 0.0933 | 0.087–0.10 (unverschlechtert) |
| shoreBand meanLum | 0.507 | unverschlechtert |

Sichtprüfung before-shore (2×): Pfad rechts als helle Platten-/Keil-Anordnung
mit harten Kanten — passt zum gemessenen Kanten-Score.

Regel-Note: Belege liegen nach `~/games/.evidence/` (Argus-Regel 27./28.11.,
neuer als die Briefing-Zeile „Vorher-Shots + JSON committen“); nur
Abnahme-Bilder wandern in `shots/abnahme/`.
