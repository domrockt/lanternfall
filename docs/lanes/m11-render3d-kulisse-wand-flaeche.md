# Lane m11-render3d-kulisse-wand-flaeche — Wand-Auswasch (O/W) + Boden-Rechteck am Spawn

**Auftrag:** Zwei belegte Reste der Welt-Lane in EINEM Job:
1. **O/W-Mauerfläche wirkt ausgewaschen hell** — AD-Nachbesserung aus
   `docs/lanes/m11-render3d-geroell-wandfuss.md` „Offene Punkte" (AD R2 #25556 PASS 4/5,
   Side-by-Sides `~/games/.evidence/m11-render3d-geroell-wandfuss/`); dort ausdrücklich
   „als Bedarf an die Kulisse-/Wall-Lane melden".
2. **Dunkles Boden-Rechteck hinter dem Spawn (game25)** — Befund des env-artist
   (Team-Kanal 8cd093), gemeldet in `docs/lanes/m11-render3d-moorkoenig-procanim-bind.md`
   „Offene Punkte" Punkt 3.

**Owner:** env-artist (Theo) · **Kontrolleure:** art-director, reviewer/test-auditor
**Karten:** #26227 K1 Vorher-Probe · #26228 K2 Mauerfläche · #26229 K3 Boden-Rechteck ·
#26230 K4 Nachweis + Doku (ID-Block #26227–#26246, Disponent).

**Dateien (Disponent):** `src/render3d/worldfield.ts`, diese Doku,
`shots/abnahme/m11-kulisse-wand-flaeche-*.png`. Probe-Skripte laufen als Werkzeuge aus
`~/tmp/m11-render3d-kulisse-wand-flaeche/` (kein Repo-Claim für `scripts/`).
`terrain.ts` UNANGETASTET (bodenhoehe-Job). Serialisierung nach dem bodenhoehe-Merge
(`5d956453` in diesem Worktree) — worldfield.ts frei, Konflikt-Kette pool-wasch →
bodenhoehe aufgelöst.

**Regel-Hinweis:** `~/lf-runs/lanes/common.md` existiert im Sandbox-Home nicht
(find /home/ai ohne Treffer) — die Parallel-Lane-Regeln wurden aus dem Briefing-Header
übernommen (identischer Inhalt). teamchat-Startpost `f08ad3` (argus), reply info gesetzt.

## Erhalt-Pflichten (gepinnt)

- Krone/Fuß-Optik der Wand (kulisse-fix-sued): `WALL_FACE_GRAD` 0.55/5.2,
  `WALL_CROWN_TINT_CAP` 2.7, `WALL_SEG_WIDTH` 1.2–2.8 — Tests
  `tests/render3d-kulisse-kante-sued.test.ts` (G1–G6-Constanten-Pins) bleiben grün.
- Süd-Faktor 3.9: `PROP_GEROELL_LICHT` (propsGltf.ts, FREMD) nicht erhöhen — K2-Hebel
  liegt bewusst NICHT im Prop-Licht, sondern im Wand-Vertexfarbe-Pfad (worldfield.ts).
- fels-wiring / fels-wiring-rest Pins (Wandtextur uRockWallMix-Pfad, AO-Fußband),
  boden-flatgreen (MOOR_NEAR/FAR 36/88, MOOR_CHROMA_KEEP 0.65), bodenhoehe
  (heightNearest-Vertrag 11 Tests), matschpfad-Pins (`tests/worldgen-matschpfad.test.ts`).

---

## K1 — Vorher-Probe (#26227)

**Probe:** `~/tmp/m11-render3d-kulisse-wand-flaeche/probe.mjs` (Muster
`scripts/m11-geroell-wandfuss-probe.mjs`: vite dev + GLB-Route-Interception, kein
Spiel-Edit, keine FPS-Messung → kein flock; 2 Edit-Iterationen, verbraucht).
**Belege:** `~/games/.evidence/m11-render3d-kulisse-wand-flaeche/` —
`kulisse-wand-flaeche-vorher.json` + 6 Shots (`*-vorher-*.png`).
**Renderer:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig,
kein SwiftShader. 0 JS-Fehler, pass=true.

### Posen (fix, identisch vorher/nachher)

| Shot | Boot | Kamera | Pose |
|---|---|---|---|
| wand-ost | mock | game (dist 25) | (122.5, 64) |
| wand-west | mock | game | (5.5, 64) |
| wand-nord | mock | game | (64, 122.5) — Referenz-Wand |
| spawn-game25 | mock | game | Mock-Anker (64.54, 69.98) |
| overview | mock | overview | — |
| spawn-rueckraum-game25 | **propProbe=moor-queen** | game25 | beginSpawn(0) + Tick 27 (t045) |

Screen-right = −x (three.js lookAt-Basis bei Blick +z; Beleg: O-Wand links im Shot).

### Mauerfläche O/W — Luma (sRGB, Regionen aus dem Vorher-Shot abgeleitet und FEST)

Regionen (px, 1280×720; Herleitung über 8×8-Zellenraster der Shots):
ost Krone [192–358]×[14–86], ost Mid-Face [192–294]×[252–432], ost Fuß [128–256]×[504–662];
west Krone [928–1056]×[14–86], west Mid-Face [992–1120]×[252–432], west Fuß [1024–1152]×[504–662]
(ImageMagick `-colorspace Gray -format %[fx:mean*255]`).

| Region | ost | west | ZIELBILD-Referenz |
|---|---|---|---|
| **Mid-Face** | **121.9** | **121.3** | **63.0** |
| Fuß (Wandband) | 112.2 | 119.1 | 75.1 |
| Krone (Wandband) | 68.2 | 104.8 | — |

ZIELBILD-Referenz (rechte Bildhälfte von `r2-ost-vs-target.png`, Kapellenwand:
`convert … -crop 150x110+1215+30 -colorspace Gray` → 63.03; Mauerfuß-Band 120x40+1230+150
→ 75.12; Friedhofsmauer 90x50+1035+170 → 63.60).

**Befund:** Die O/W-Wandflanken (Fels-Textur fels-wandtextur × vTint-Gradient
`WALL_FACE_GRAD.top` 5.2, Mid-Face vTint ≈ 2–3) rendern ~122 sRGB — **~2× zu hell**
gegen das ZIELBILD (63). Die R4-Entfärbung (`rockLuma·0.85`, kulisse-fix-sued) erhält die
Luminanz und erklärt den cremefarbenen „ausgewaschen"-Look. Der Fuß liest mit 112–119
ebenfalls zu hell (Ziel 75–80); die Fuß-AO-Kante selbst (schmaler dunkler Saum) ist da.

### Boden-Rechteck hinter dem Spawn — Befund reproduziert

`spawn-rueckraum-game25` (propProbe-Boot, t045) ist **pixelgleich zum Befund-Shot**
`shots/abnahme/m11-moorkoenig-procanim-spawn-t045-game25.png`: dunkles Braun-Rot-
Rechteck hinter dem Boss-Spawn, px-BBox ≈ x [490, 760], y [0, 460] (oben aus dem Frame
laufend, unten am Boss auslaufend).

**Welt-Ausdehnung (Approximation, flacher Boden, Screen-right=−x):** x ∈ [63.0, 66.4],
z ∈ [68.5, ≥79.7] (läuft oben aus dem Sichtfeld).

**Root-Cause-Hypothese (K3, mit Zahlen belegt):** Der **Matschpfad** (Lane
m11-worldgen-matschpfad, `src/worldgen/worldfield.ts`, Seed 1234): `pathMainPoint`
startet exakt am Spawn (64, 64) und läuft nach +z (t=0.1 → 64.74/70.18, t=0.2 →
66.04/76.10 — Vite-Node-Scan `~/tmp/m11-render3d-kulisse-wand-flaeche/pathscan.ts`).
`pathWeight > 0.5`-Band um die Spine deckt die gemessene Rechteck-Ausdehnung
(x 62.5–68.9 im Fenster z 68–80). Material: `brownTone` (0.38/0.25/0.14, Mix 0.9·pw) +
Abdunkelung [0/0.04/0.10] — in der dunklen game25-Nachtszene liest das als dunkles
Braun-Rot-Slab mit geraden Kanten = „Rechteck". Bestätigung per `?dbg=path`-Maske in K3.

### Gates für K2 (VOR dem Edit fixiert — verbindlich, höchstens eine Wiederholung)

1. **ZIELBAND Mid-Face:** ost UND west Mid-Face im Band **45–85 sRGB** (Referenz 63 ±22;
   „klar dunkler als vorher 121.9/121.3, kein Schwarz-Blob" — Untergrenze 45).
2. **ERHALT Krone/Fuß-Bänder:** `WALL_FACE_GRAD`/`WALL_CROWN_TINT_CAP`/`WALL_SEG_WIDTH`
   unverändert (Suite-Pins grün); Kronen-Band optisch unangetastet (crownMask-Pfad
   bleibt außerhalb der Dämpfung), Fuß-AO-Kante bleibt sichtbar.
3. **ERHALT Boden:** bodenRef-Regionen (ost [0.45–0.65]×[0.75–0.95] = 44.5; west
   [0.35–0.55]×[0.75–0.95] = 18.8) Δ ≤ ±10 %.
4. **ERHALT Suite:** npm test grün (insbesondere kulisse-kante-sued, fels-wiring(-rest),
   boden-flatgreen, geroell-wandfuss, bodenhoehe, matschpfad).
5. Renderer-String in jedem Beleg (SwiftShader = FAIL).
