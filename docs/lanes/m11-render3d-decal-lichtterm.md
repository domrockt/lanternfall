# Lane m11-render3d-decal-lichtterm — Mondlicht-Term für die Boden-Decals

**Anlass (Dora 2026-12-01):** Folgebefund der Vorlane
`m11-render3d-boden-stempel-dichte` — `DETAIL_FRAG` in
`src/render3d/details.ts` (Z. ~641 ff.) hat **keinen Lichtterm**. Flache
Boden-Decals (Kiesel, Laub, Halme, Rinnen, Moos-Insel) bekommen ihre Farbe
ausschließlich aus dem Atlas und werden danach nur mit Nebel/Mist gemischt.
Nachts außerhalb des Laternenkreises bleiben sie dunkel-auf-dunkel
(AD 1,8/5, Kriterien 1+4). Ursache ist das fehlende Licht, nicht die Menge
(Vorlane hat die Dichte bereits halbiert).

**Claim:** nur `src/render3d/details.ts`, `tests/m11-decal-lichtterm.test.ts`,
`scripts/m11-decal-lichtterm-probe.mjs`, `docs/lanes/m11-render3d-decal-lichtterm.md`,
`shots/abnahme/m11-decal-lichtterm-*`, `.lane-done`. **Tabu:** `lights.ts`
(Claim mondboden-hemm), `worldfield.ts`, `terrain.ts`, `groundtex.ts`,
`preview/textures.ts`, `detail-set.ts`, `public/v2/**`, Palette, `post.ts`.

---

## K0 (#33547) — VERIFY-FIRST: Werte-Herkunft + Probe + Baseline

### Werte-Herkunft (gelesen, nicht geändert)

| Wert | Quelle | Verwendung hier |
|---|---|---|
| Mondrichtung `(-0.8, 0.3, -0.52)` | `lights.ts:82` `MOON_DIR` (nicht exportiert) | als **Uniform `uLightDir`** konsumiert (SSOT zur Laufzeit: `lights.ts:1506` schreibt `MOON_DIR` in jedes Material mit `uLightDir`) — keine Kopie |
| Mondfarbe `PAL[9]` (`0.9`) / Hemisphere `PAL[2]`×`PAL[1]` `0.55` | `lights.ts:993-994`, `lights.ts:990` | Charakter des Ambient-Anteils |
| Mond-Grundtint `[1.02, 1.00, 0.93]` | `worldfield.ts:381` `MOON_GROUND_TINT` (exportiert) | **importiert** (SSOT, keine Kopie) |
| Toon-Stufen `d>0.35 → 1.0`, `d>0.05 → mid`, sonst `low`; flach = `low 0.45` | `worldfield.ts:629` `applyToonRamp` | flache Decals `n = up` → `dot ≈ 0.30` = dieselbe Stufe wie der Boden daneben |
| Laternen-Grundkreis `r = 2.45 m` | `worldfield.ts:237` `LANTERN_GROUND_RADIUS_M` (exportiert) | **importiert** als Masken-Innenkante |
| Laternen-Reaktion `r = 12 m`, `gain = 0.85` | `lights.ts:143`, `lights.ts:186` | Masken-Außenkante/Halbwertsbreite (Kopie mit Quellangabe; Import scheidet aus: `details.ts → lights.ts` wäre ein Import-Zyklus, `lights.ts` importiert bereits `details.ts`) |
| Pilzlicht-Emissive (`Sprite 6`, `isMush`) | `details.ts` `DETAIL_FRAG` (5.5…6.5, ×1.1) | bleibt unverändert (`moonTerm *= 1-isMush`) |

### Probe (vorab fixierte Gates)

`scripts/m11-decal-lichtterm-probe.mjs` — echte Renderer-Module
(`LightsRig` + `WorldField` + `DetailLayer`), Kamera-Mathe 1:1 aus `main.ts`,
feste Sim-Zeit `T = 7.25`, Isolation je Sprite über `iPos.w`, Boden-Referenz =
derselbe Frame mit allen Detail-Breiten 0, Luma display-kodiert (`v^(1/2.2)`).
Posen: `game` (14 m/tilt 50), `boden` (9 m/tilt 62), `outside` (Ziel 7 m neben
der Laterne), `ufer` (nächster Schilf-Halm — G3 braucht Reed-Pixel).

Gates (im Skriptkopf, VOR der Messung fixiert):

| Gate | Kriterium |
|---|---|
| G1 | dLuma Decal − Boden **außerhalb** (≥ 6 m zur Laterne) `≥ +6` in `≥ 60 %` der Decal-Pixel |
| G2 | dLuma **innerhalb** (`≤ LANTERN_GROUND_RADIUS_M`) ändert sich `≤ ±1` Luma gegen VORHER |
| G3 | Gras/Schilf-Sprite-Luma NACHHER/VORHER `−10 % … +15 %` |
| G4 | Pilzlicht (Sprite 6) `±1` Luma |
| G5 | Draw-Calls/Frame `+0` |
| G6 | neue Uniforms/Material `≤ 2` |
| G7 | p95 Frame-Zeit `+≤ 0,1 ms` |
| G8 | 0 JS-Fehler, gültiger Renderer (kein SwiftShader/llvmpipe) |

### VORHER-Messung (Baseline, `label=before`)

Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(gültig), 0 JS-Fehler, Determinismus `same: true` (diffPx 0),
Draw-Calls 10, p95 0,2 ms, Uniforms/Material 15.

| Pose | Gruppe | px | Sprite-Luma | Boden-Luma | dLuma | Anteil `≥ +6` |
|---|---|---:|---:|---:|---:|---:|
| game | außen (≥6 m) | 2 887 | 29,23 | 65,64 | **−36,41** | 1,6 % |
| game | innen (≤2,45 m) | 7 947 | 51,65 | 111,78 | **−60,13** | 5,6 % |
| boden | außen | 797 | 23,00 | 108,77 | −85,77 | 5,6 % |
| ufer | außen | 930 | 30,44 | 51,14 | −20,69 | 25,1 % |

Arten (game, `all`): Riss −53,7 · Pfütze −50,8 · Tritte −61,6 · Rinne −54,1 ·
Moos-Insel −28,0 · Wurzel −38,8 · Gras −19,6 · Pilzlicht +124,4 (emissiv).
G3-Ist (ufer): Gras 52,18 · Schilf 55,8. G4-Ist: Pilzlicht 217,59 (game).

**Befund:** alle flachen Decals liegen deutlich **unter** dem Boden-Luma
(negatives dLuma, Anteil `≥ +6` fast 0) — genau der Befund aus Dora/AD.

Belege (außerhalb git):
`~/games/.evidence/m11-render3d-decal-lichtterm/probe.json` +
`before-{game,boden,outside,ufer}-1280x720.png`.
Abnahme-Bilder in git:
`shots/abnahme/m11-decal-lichtterm-before-{game,boden,outside,ufer}-1280x720.png`.

---

## K1 (#33548) — Fix (folgt)

## K2 (#33549) — Gates (folgt)

## K3 (#33550) — Tests (folgt)

## K4 (#33551) — NACHHER + AD (folgt)

## K5 (#33552) — Doku + .lane-done (folgt)
