# Lane m11-render3d-props-rim-fix

**Auftrag (Briefing 2026-12-01, Argus 13:40Z):** Der helle blass-cyane
Rim-Strich im Nahband ist in der Vorlane `m11-render3d-props-rim-nahband`
(K1, Commits 175c1532/e393bdd8/f1b4ccc3, Doku
`docs/lanes/m11-render3d-props-rim-nahband.md` auf dem gleichnamigen Branch)
sauber zerlegt: **100 % `moonRimSilStatic`, 0 % Mesh-Albedo**
(Zerlegung `meshaus`/`silrim`/`alleaus` + Albedo-Negativkontrolle). G1 der
Vorlane war halb erfüllt: „Rim-aus entfernt ≥ 90 %" ja, „genau EIN Rezept
≥ 60 %" im Bake-Pfad nicht belegbar (kein Typ-Ausblenden). Diese Zahlen sind
Briefing-Input und werden hier **übernommen, nicht nachgemessen**.

Damit ist der Fix-Hebel `src/render3d/eliteRim.ts` (Sil-Rim-Shader bzw.
`attachStatic`/`moonRimSilStatic`), NICHT `props.ts`. Zielbild (AD-Befund
entry-spielerkampf): **dunkle Kontur statt hellblauem Streifen.**

**Dateien (Disponent):** `src/render3d/eliteRim.ts`,
`src/render3d/propsGltf.ts`, `tests/render3d-props-rim-fix.test.ts`,
`scripts/m11-props-rim-fix-probe.mjs`, diese Doku,
`shots/abnahme/m11-props-rim-fix-*.png`.
**Tabu:** `src/render3d/props.ts` (nur lesen), `src/render3d/main.ts`,
`src/render3d/worldfield.ts`, `src/render3d/post.ts`, `public/v2/**`, `GAME.md`.

Karten: #32254 K1 Vorher · #32255 K2 Fix · #32256 K3 Test · #32257 K4
Nachher/AD · #32258 K5 Doku/lane-done.

## K1 — Grenzen VOR der Messung (fixiert, vor dem ersten Lauf)

Probe `scripts/m11-props-rim-fix-probe.mjs` (Muster der Vorlane-Probe,
fremde Skripte unangetastet), echter Spiel-Entry `?res=host&mock=1`,
1280×720, eingefrorener Frame (rAF-Queue, konstanter `t` → `dt = 0`), A/B
über die Rim-Layer (`moonRimSil` + `moonRimSilPilz`, `group.visible=false`)
wie in der Vorlane.

Zwei world-fixed Kameras (Distanz ist damit objektiv, nicht pose-abhängig):

| Pose | Kamera | Auge → Ziel | Kameraabstand |
|---|---|---|---|
| **NAH** | `CAM_SETUP.ground` | 40,3/3,2/49,9 → 52,8/0,6/57,6 | ≈ 14,9 m |
| **FERN** | `CAM_SETUP.shore` | 26,9/26/81,6 → 32,6/0/57,6 | ≈ 35,8 m |

Definitionen (in der Probe als `PIN` festgeschrieben):

- **Objekt-Maske** = Pixel, die sich ändern, wenn die Requisiten-Meshes aus
  gehen (Rim aus, Mesh an vs. alles aus).
- **Rim-Maske** = Pixel, die sich ändern, wenn die Rim-Layer aus gehen.
- **Band-Region** (deterministisch, grain-fest): je Prop-Instanz des Bandes
  4 Höhenproben (Sockel…Krone) per Kamera projiziert, Scheibe R = 70 px; alle
  Pixel darin sind „im Band". Die Zuordnung kann zwischen Läufen nicht
  umspringen (Vorversuch mit Komponenten-Zuordnung war grain-anfällig).
- **Nahband** = Instanzen mit Kameraabstand **≤ 24 m**, **Fernband** =
  **≥ 27 m**.
- **Strich-Pixel** = sichtbarer Rim-**Beitrag** `Luma(ref) − Luma(rim-aus)
  ≥ 25` (der „hellblaue Strich"; absolute Luma ≥ 90 wird zusätzlich als
  Kontrollmaß berichtet).
- **Rim-Pixel-Anteil** = Strich-Pixel am Band-Objekt / Band-Objekt-Pixel.
- **Rim-Breite** = je Strich-Komponente `area / max(bboxBreite,bboxHöhe)`,
  flächengewichtet gemittelt (px).
- **Silhouetten-Kontrast** = meanLuma(Band-Objekt **+ Rim-Saum**) −
  meanLuma(2–6 px außerhalb der Silhouette), gemessen auf ref; Kriterium ist
  der **Betrag** („Objekt hebt sich ab", Vorzeichen wird mitberichtet).

**Gates K4 (verbindlich, relativ):**

| # | Kriterium | Gate |
|---|---|---|
| G1 | Strich-Anteil Nahband (`stripeShare`) | **−40 %** relativ |
| G2 | mittlere Strich-Breite Nahband (`stripeWidth`) | **−30 %** relativ |
| G3 | Fernband-Rim-Pixel (`far`-Pose, 31–42 m) | **±10 %** (Erhalt) |
| G4 | Silhouetten-Kontrast-Betrag Nahband | **+15 %** relativ zum Vorher-Betrag |
| G5 | 0 JS-Fehler, tsc rc=0, build rc=0, Suite grün, Renderer kein SwiftShader | hart |
| G6 | art-director-Urteil Nahband-Shot | **≥ 3,5/5** (dunkle Kontur, kein hellblauer Saum) |

## K1 — Messung VORHER (finaler Stand; Beleg `vorher.json`)

`~/games/.evidence/m11-render3d-props-rim-fix/vorher.json`,
Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** —
kein SwiftShader, 0 JS-Fehler, Boot-Gate nur die dokumentierte
Konfig-Meldung („Keine Quelle beim Boot … erforderlich“).
Stabilitäts-Gate (`refStablePx`, zwei Snapshots ohne Zustandswechsel):
**239 px nah / 294 px fern** von 921 600 (0,026 / 0,032 %) — reines
Grain-Rauschen.

| Metrik | NAH (≤24 m) | FERN (`far`-Pose, 31–42 m) | FERN im Nah-Frame (≥27 m) |
|---|---|---|---|
| Objekt-Pixel (Band) | 71 397 | 57 849 | 53 722 |
| Strich-Pixel (Rim-Beitrag ≥25) | 1 470 | 1 022 | 1 231 |
| **Strich-Anteil** | **2,059 %** | 1,767 % | 2,291 % |
| **mittlere Strich-Breite** | **2,31 px** | 1,79 px | 2,25 px |
| Kontrollmaß: helle Rim-Pixel (Luma ≥90) | 2 660 (3,726 %) | 793 (1,371 %) | 939 (1,748 %) |
| Objekt-Luma | 44,66 | 28,35 | 39,41 |
| Ring-Luma (1–4 px) | 66,88 | 56,50 | 54,39 |
| **Silhouetten-Kontrast-Betrag** | **15,57** (−15,57) | 24,32 | 12,41 |
| Kameraabstände im Band | 0,1–23,9 m | 31,1–41,6 m | 27,4–40,9 m |
| Rezepte (Projektion) | moor-leuchtpilz, moor-mooskissen/-kiesel, ruinen-…, moor-baum-totholz, … | moor-baum-totholz, ruinen-torbogen, moor-laternenpfahl, … | dieselben | 

Belege: volle Nah-/Fern-Frames als PNG in
`~/games/.evidence/m11-render3d-props-rim-fix/`; AD-Crop 4× nearest um die
stärkste helle Rim-Komponente (`bbox [251,338,335,367]`, der horizontale
Strich auf der Pilzkappe): `shots/abnahme/m11-props-rim-fix-vorher-near-crop.png`,
Rim-aus dazu `…-vorher-near-rimOff.png`, Vergleich
`…-near-vergleich.png` (links vorher, rechts nachher).

**Lesart.** Der Strich ist ein Nahband-Phänomen: bei ≤24 m steht 2,06 %
Strich-Anteil (2,31 px breit), im Fernband 1,77 % / 1,79 px. Im AD-Crop ist
der horizontale blass-cyane Saum auf der Pilzkappe klar sichtbar; die
Rim-aus-Referenz zeigt, dass dieselbe Kante ohne Rim dunkel bleibt.

### Nachtrag Messdefinition (VOR der Nachher-Messung, transparent)

Die zuerst umgesetzte Strich-Klasse „absolute Luma ≥ 90" und der
Objekt/Hintergrund-Kontrast über den 4-px-Ringmittelwert wurden mit dem
Vorher-Stand gemessen und erwiesen sich als **unsensibel** gegenüber dem
Strich: der Rim-Saum ist nur ~4 % der Objektfläche und ~15 % des Rings; eine
helle Untergrundfläche zählt bei absoluter Luma fälschlich als „Rim", und der
Ringmittelwert wird vom Hintergrund dominiert (Ring-Luma 65,8 vs. Objekt
44,7). Deshalb wurde **vor** der Nachher-Messung auf zwei direktere Maße
umgestellt (beide Werte bleiben im JSON als Kontrollmaß erhalten):
Strich = Rim-**Beitrag** `Luma(an) − Luma(aus) ≥ 25` (die Helligkeit, die der
Rim selbst hinzufügt), und Silhouetten-Kontrast = Objekt **+ Rim-Saum** gegen
den Grund 2–6 px außerhalb (das, was der Spieler als Objekt sieht), Kriterium
als Betrag. Die Gates selbst (‑40 % / ‑30 % / ±10 % / +15 %) sind unverändert
die des Briefings.

### Weg-Entscheidung K2 (vor dem Fix festgelegt)

Weg A (`aRimGain` je Typ als Vertex-Attribut) adressiert einen *Rezept*-Typ;
das Messbild zeigt eine *Distanz*-Eigenschaft, und dieselben Holz-/Pilz-Typen
stehen auch im Fernband (moor-laternenpfahl/moor-wurzel/moor-leuchtpilz in der
Fern-Pose). Eine Typ-Tabelle würde dort den Rim mitdämpfen und G3
(Fernband ±10 %) für diese Typen verletzen. Deshalb **Weg B** (im Briefing
als Fallback genannt): distanzbandweise Dämpfung im Sil-Shader in
`eliteRim.ts`, Nahband-Faktor 0,18 bis 24 m, Rampe 24→27 m, Fernband
**exakt 1,0**. Damit gilt G3 strukturell für Objekte > 27 m.

## K2 — Fix (eliteRim.ts, Weg B)

`src/render3d/eliteRim.ts` (einzige Src-Datei, `propsGltf.ts`/`props.ts`
unangetastet):

- Konstanten `MOON_RIM_SIL_NEAR_GAIN = 0,18`, `MOON_RIM_SIL_NEAR_FULL_M = 24`,
  `MOON_RIM_SIL_NEAR_END_M = 27`.
- Reine Funktion `moonRimSilNearGain(dist, gain?, full?, end?)` = Spaltbild
  des Shader-Terms (smoothstep, Klemmung, deterministisch).
- `MoonRimSilOptions` + Uniforms `uNearGain/uNearFull/uNearEnd`
  (sweepbar ohne Recompile); Shader multipliziert den Rim-Beitrag mit
  `mix(uNearGain, 1.0, smoothstep(uNearFull, uNearEnd, dist))`.
- Der Term greift auf BEIDEN Pfaden (statisches Bake-Mesh und Instanced-
  Fallback), weil er im Fragment-Shader nach `dist` sitzt; `uCamPos` wird
  weiterhin per `updateMoonRim(camera)` geschrieben (kein neues Wiring).

Wirkung: Rim-Beitrag im Nahband ×0,18, Übergang 24–27 m, ab 27 m ×1,0
(bitgleich). Kein neuer Draw, keine Allokation im Frame, kein Eingriff in
Mesh/Albedo/Post.

## K4 — NACHHER: Gates + AD

(offen)

## K5 — Bilanz / Hebelliste

(offen)
