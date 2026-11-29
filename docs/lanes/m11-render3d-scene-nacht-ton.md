# Lane m11-render3d-scene-nacht-ton — Muss 1 + Muss 2 (Folgeabnahme-Fixes)

Owner: coder (Spielcode-Fixes aus der FAIL-Folgeabnahme, docs/lanes/m11-scene-
folgeabnahme.md auf main). Kontrolle: art-director bei der späteren erneuten
Folgeabnahme (NICHT Aufgabe dieser Lane — 3-FAIL-Regel, kein Doppelbau).
Karten: #19816 (K1), #19817 (K2), #19818 (K3), #19819 (K4) — Block #19816–#19835
(Disponent). Hinweis Supervisor-Steer 12:0xZ: dort wurde „#19504" genannt; das ist
eine fremde Lane (merge-hud-icons-bind) — Commits referenzieren die eigenen IDs
#19816 ff. Worktree: lf-lanes/m11-render3d-scene-nacht-ton, Branch gleichnamig.

## K1 (#19816) — Probe + Baseline „vorher" — FERTIG (Commit 5ff0c932)

`scripts/m11-scene-nacht-ton-probe.mjs` (Muster m11-scene-folgeabnahme-probe.mjs):
echter Game-Entry `render3d/index.html?res=host&sim=bind` (Seed 90210), nativ
1280×720, Shots gameentry/nah/kontakt; p95 JS-Frame-Zeit (update+render) via
rAF-Wrap (addInitScript, 240-Frame-Fenster je Shot); lumaBottomMean (untere
45 % = Boden-Region) zusätzlich zu den Folgeabnahme-Metriken.
Probe rc=0: **Renderer „ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES
3.2)"** ✓ (iGPU, kein SwiftShader), **0 JS-Fehler** ✓, moodBound true.

| Shot | lumaMean | lumaBottomMean | p95 JS-Frame |
|---|---|---|---|
| gameentry | 55,23 | 56,44 | 1,3 ms |
| nah | 65,24 | 78,52 | 1,2 ms |
| kontakt | 54,31 | 55,54 | 1,2 ms |

Vorher-Shots in git: `shots/abnahme/m11-scene-nacht-ton-vorher-{gameentry,nah,kontakt}.png`.
Belege: `~/games/.evidence/m11-render3d-scene-nacht-ton/nacht-ton-vorher.json`.

**Sichtbefund Ist-Stand (nach boden-licht-zielbild-Merge):** Boden im Nahkern
bereits torfig-braun (TORF_TINT), das Taggrün der Folgeabnahme-R2-Shots ist im
Nahband weg; hell und großflächig ist der Laternen-Boden-Pool (worldfield
LANTERN_GROUND R 2,45 m / GAIN 1,75 — ~60 % Bildfläche im gameentry). Das
verbleibende Tag-Grün sitzt in den Gras-Tuft-Props (props.ts, fremd).

## K2 (#19817) — Muss 1 Moor-Nacht-Boden — BLOCKED (Abbruchkriterium Supervisor)

Umgesetzt (Commit siehe unten, WIP-Stand):
- `src/render3d/terrain.ts`: `BIOME_TINTS` [PAL30 marsh, PAL31 marshLight, PAL6]
  → **[PAL29 mossDark, PAL28 mossNight, PAL6 fogBlue]** (Luma 50/34/78 statt
  79/133/78 — ~×0,63/×0,26, entsättigt-kühl, kein Taggrün). Biom-Splat
  (buildChunk) konsumiert die Tints unverändert.
- `src/render3d/lights.ts`: `BIOME_SKY` einen Schritt dunkler
  ([PAL3, PAL4, PAL2]), `BIOME_GROUND` Moor-Bounce ([PAL28, PAL2, PAL1]);
  neu `MOOR_MARSH_NIGHT = PAL[29]` + Bind des WorldField-Bandrand-Tints
  `uMoorMarsh` auf diesen Wert über die bestehende Mood-Bind (bindAccents,
  wie uFog/uMist — worldfield.ts selbst ist fremder Claim, nicht editiert).
- tsc rc=0, Build rc=0, Probe rc=0 (Renderer RPL-S, 0 JS-Fehler, p95 1,2–1,4 ms).

**Messergebnis (verbindlich, 1 Tuning-Durchlauf — kein weiterer):**

| Shot | lumaBottomMean vorher → nachher | Δ |
|---|---|---|
| gameentry | 56,44 → 56,48 | +0,04 |
| nah | 78,52 → 78,72 | +0,20 |
| kontakt | 55,54 → 55,55 | +0,01 |

**Nicht messbar dunkler** (Δ ≤ 0,2 = Rauschen). Grund (analysiert, belegt):
1. Der sichtbare Spiel-Boden ist WorldField (ShaderMaterial): im Nahkern dominiert
   `TORF_TINT.tone` (bereits torf-dunkel); `uMoorMarsh` geht nur mit Gewicht
   `MOOR_MARSH_BAND 0,35 × (1−moorW)` ein — im Nahkern ≈ 0, am Bandrand ein
   schmaler Ring. Der Hebel ist zu schwach für „messbar".
2. `HemisphereLight` wirkt nicht auf das Terrain (ShaderMaterial), nur auf Props
   (Toon/Standard) — kleiner Pixelanteil, zudem Muss-3-Territorium.
3. Die helle Fläche im Boden-Region-Maß ist der Laternen-Pool (worldfield
   `LANTERN_GROUND_RADIUS_M 2,45` / `LANTERN_GROUND_GAIN 1,75`) — genau der
   „Radius"-Hebel, den Muss 2 nennt; er liegt in worldfield.ts (fremd).
→ **K2 blocked**: Der wirksame Muss-1-Hebel (Boden-Luma) liegt in
`src/render3d/worldfield.ts` — Bedarf in `~/games/.dispatch/requests.md`
eingetragen. Die Tint-Grundlagen (terrain.ts/lights.ts) sind gesetzt und
committet; die Zonen-Tints sind korrekt auf Moor-Nacht, falls Muss 1 über
worldfield (TORF/Marsh-Band) nachzieht. lumaMean gameentry 55,26 ≤ 110 ✓
(Kriterium bereits auf Ist-Stand erfüllt — der „Taggrün"-Anteil des Bodens ist
seit dem boden-licht-Merge kein messbarer Luma-Faktor mehr).

Belege: `~/games/.evidence/m11-render3d-scene-nacht-ton/nacht-ton-nachher.json`,
Shots `shots/abnahme/m11-scene-nacht-ton-nachher-*.png` (in git).

## K3 (#19818) — Muss 2 Held vs. Lichtpool — offen

Geplant: lights.ts Glow-Decal (Radius/Innen-Alpha/Dither-Saum) + Render-Order
Held über Decal (hero.ts). Hinweis (aus K2-Analyse): der GROSSE Boden-Pool ist
worldfield (fremd) — der in lights.ts/hero.ts liegende Anteil ist Glow-Sprite
(lanternGlow/lanternBody) + Hero-Billboard-Order.

## K4 (#19819) — Tests + Abschluss — offen
