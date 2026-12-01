# Lane m11-render3d-gegner-kante-und-groesse

**Ziel (Briefing 2026-12-01):** Zwei AD-belegte Defekte des Gegner-Billboard-Pfads in einem
Lauf messen und fixen:
1. **Weiche, halbtransparente Kanten** (AD-Nebenbefund zum top6-Kontaktbogen 05:1xZ): banshee
   (Haende/Schweif), skeleton (Arm), scarecrow (Aermel), bogzombie (Bein) haben Bilinear-Raender
   statt harter Pixelstufen; cultist/bogzombie loesen sich vor dunklem Grund fast auf.
2. **Figuren 15–24 % zu klein** (top6-Doku K4, echter Renderpfad) — Zielgroesse bleibt
   `classHeightM x 1,06` (ENEMY_ENVELOPE_TARGET_FACTOR der Lane gegner-klassenband).

**Claim:** `src/render3d/billboards.ts` (eigener Claim). `sprites.ts`, `chest.ts`, `fx.ts`,
`post.ts` nur lesen. Mess-/Probe-Skript `scripts/m11-gegner-kante-groesse-probe.mjs` ist
Werkzeug, kein Deliverable. Belege nach `~/games/.evidence/m11-render3d-gegner-kante-und-groesse/`.

## K1 Vorher-Messung (2026-12-01)

**Probe** (`node scripts/m11-gegner-kante-groesse-probe.mjs --tag vorher --typen banshee,skeleton`)
— echter Renderpfad: `dist/`, `?res=host&sim=bind`, 1280x720, Kamera `CAM_SETUP.game`
(dist 25 / tilt 50 / fov 25), Figur per `setInstanceOverride` allein 2,5 m vor dem Anker,
alle anderen Meshes aus, Shot mit/ohne Figur → Diff-Maske (Schwelle d>18).
Renderer im Lauf: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, **0 JS-Fehler**.

**Messgroessen**
- Silhouette (m) = BBox-Hoehe in px / (projizierte Quad-Hoehe in px / Instanz-Skala) — dieselbe
  Rechnung wie die top6-Probe, damit die Distanznaeherung herausfaellt.
- Soll = `classHeightM x 1,06` = `quadM x fillLaufzeit` (Kette der Engine).
- **Weiche Kantenpixel**: je Zeile der Diff-Maske wird links/rechts der aeusserste Pixel mit
  d>12 bestimmt; `f = d(Rand) / max d(3 px daneben)`. `f >= 0,85` = harte Kante,
  `0,15..0,85` = Mischpixel (= "halbtransparent" im Bild), `< 0,15` zaehlt nicht.
  `alphaStufen` = Anzahl belegter 0,1-Bins von f ueber alle Randpixel.

| Typ | Quad laufzeit | Soll m | Silhouette Huellkurve | Delta | Silhouette frame 0 | Delta | weiche Kantenpixel | Alpha-Stufen |
|---|---|---|---|---|---|---|---|---|
| skeleton | 1,3486 | 1,166 | 1,1384 m | −2,37 % | 1,0496 m | −9,98 % | **45,8 %** | 8 |
| banshee | 1,4537 | 1,272 | 1,2496 m | −1,76 % | 1,1379 m | −10,54 % | **64,3 %** | 8 |

**Befund K1:** Der Kanten-Defekt ist groesser als im AD-Bericht vermutet — 46–64 % aller
Silhouetten-Randpixel sind Mischpixel mit 7–8 unterscheidbaren Alpha-Stufen (harte Pixelkante
waere 1 Stufe und ~0 % Mischpixel). Die Groesse liegt in der **Huellkurven-Pose** schon im Band
(−1,8 … −2,4 %), in der **Bogen-Pose frame 0** dagegen ~10 % zu klein (Pose-Eigenschaft, s. K3).
Roh-Beleg: `~/games/.evidence/m11-render3d-gegner-kante-und-groesse/vorher/probe.json`.
Vorher-Kontaktbogen: `shots/abnahme/m11-gegner-kante-groesse-vorher-kontaktbogen.png`.

**Ursache (K2, belegt):** Der Shader hat den Alpha-Test (`if (c.a < 0,5) discard`) und schreibt
`alpha = 1,0` — die Kante ist also grundsaetzlich binaer. Weich wird sie durch den
**Minifikations-Sampler**: `src/render3d/sprites.ts:143/631` setzt `magFilter = Nearest`, aber
`minFilter = LinearMipmapLinear` mit `generateMipmaps = true`. Eine 96-px-Zelle landet bei
~66 Bild-px; die Mip-Kette mittelt Alpha UND Farbe ueber Nachbartexel, duenne Gliedmassen
fallen unter den Alpha-Test (Silhouette wird duenn), und die Randfarbe ist eine Mischung
(deshalb "halbtransparent"). `sprites.ts` ist fremd geclaimt → der Fix sitzt in
`billboards.ts` auf der zur Laufzeit empfangenen Textur.
