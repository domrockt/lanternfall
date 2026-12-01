# Lane m11-look-toon-lichtbaender (Hebel 2 der Lookdev-Leiter)

**Auftrag:** Die riesige weiche Orange-Scheibe um den Helden wird ein Laternen-LICHTPOOL mit drei
harten Ringen (Toon-Lichtbänder), Mond in 3 Bändern, Ambient ~(0.10,0.12,0.19). Gilt für Boden UND
Props. **Kein** Extra-Glow-Disc unter dem Helden.

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`, Hebel 2 aus
`~/games/.lookdev/lookdev.js` (`LIGHT_GLSL` → `lightAt` + `band3`). Zielbild der Abnahme ist
`~/games/.lookdev/shots/lookdev-stage2.png` (Stufe 2 = Toon-Lichtbänder), NICHT das KI-Zielbild.

**Claims:** `src/render3d/lights.ts`, `src/render3d/materials.ts` (+ Test, Probe, diese Doku).

---

## K0 — Vorher-Messung und Ursache der Scheibe (#33997)

**Probe:** `scripts/m11-look-toon-probe.mjs` (Werkzeug, kein Deliverable). Echter Spiel-Renderpfad
`src/render3d/index.html?mock=1`, Spiel-Kamera `sight.setCamera("game")`, 1280x720, Player-Anker
(seed=1337, Welt-Seed 1234) + 2 Nachbarposen.

> Hinweis Ist-Briefing vs. Messung: der Brief nennt warm_pct 36 %. Am 01.12. (main 762efcf7c) misst
> der Spiel-Pfad **16,9 %** — die 36 % stammen aus dem älteren APK/Lookdev-Stand. Die 3 Posen
> streuen nur ±1,3 pp, der Wert ist stabil.

| Messung | palette | luma_mean | warm_pct | green_pct | value_steps | edge_pct | focal_ratio |
|---|---|---|---|---|---|---|---|
| default p0 (Spiel heute) | 0,7 | 58,4 | **16,9** | 4,6 | 6 | 4,3 | 1,22 |
| default p1 | 0,7 | 58,1 | 18,7 | 4,4 | 6 | 3,9 | 1,26 |
| default p2 | 0,7 | 59,0 | 16,1 | 5,8 | 6 | 3,3 | 1,27 |
| `?post=0` (Post-Kette aus) | 0,7 | 21,4 | 5,5 | 4,4 | 4 | 3,7 | 1,27 |
| `?dbg=albedo` (Welt ohne Licht-Term) | 0,7 | 48,7 | 3,5 | 67,8 | 6 | 6,8 | 0,74 |

Vergleich Lookdev Stufe 2/6: palette 100 %, warm 7 %, green 19 %, edge 6,9 %.

**Woher kommt die Scheibe? (belegt, kein Mesh, keine Post-Disc):**
1. **Licht:** Laternen-`PointLight` `lights.ts:1027` — `LANTERN_INTENSITY = 4.5`, `LANTERN_DIST = 15`,
   `LANTERN_DECAY = 1.6` (`lights.ts:149-153`) leuchtet die `MeshToonMaterial`-Bodenkacheln
   (`terrain.ts:216-222`, `gradientMap: toonGradientMap()` aus `materials.ts:25`) mit glattem
   Abstand-Falloff über ~15 m. Das ist die grosse weiche Fläche. Ohne Licht-Term (albedo) bleiben
   nur **3,5 %** warm.
2. **Post:** `?post=0` fällt warm auf 5,5 % — die Grade-/Bloom-Stufen der Post-Kette
   (`post.ts`) verbreitern den warmen Kern um **+11,4 pp** auf 16,9 %.
3. **Mesh-Disc:** ausgeschlossen — im albedo-Lauf (Welt ohne Licht) ist um den Helden keine warme
   Fläche; der worldfield-Bodenkreis (`worldfield.ts:620 lanternTerm`, R **2,45 m**,
   `LANTERN_GROUND_MULT 2,1`) ist nur der kleine heisse Kern in der Mitte.

**Folgerung für den Hebel:** Die Bänder müssen auf jedes `MeshToonMaterial` mit
`materials.ts toonGradientMap()` (Boden + Props), und der breite glatte PointLight-Anteil auf genau
diesen Materialien muss weg — sonst bleibt die 15-m-Scheibe unter den Ringen stehen.

Belege: `~/games/.evidence/m11-look-toon-lichtbaender/looktone-vorher.json` + 5 PNGs
(`looktoon-vorher-{default-p0,p1,p2,postoff-p0,albedo-p0}.png`). Renderer: Mesa Intel iGPU (RPL-S),
Draw-Calls 37-39/Frame, 0 JS-Fehler.

**Abnahme-Grenzen (VOR der Messung fixiert):** warm_pct 4-12 (Gate des Hebels), Draw-Calls
≤ Vorher + 2, fpsMin Tablet ≤ 2 unter Vorher, 0 JS-Fehler, AD ≥ 4/5 gegen `lookdev-stage2.png`.

---

## K1/K2 — Band-Licht (folgt)
## K3 — Nachher + Kontaktbogen (folgt)
## K4 — Doku + .lane-done (folgt)
