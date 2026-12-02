# Lane m11-render3d-horror-nacht-kontrast

Ziel: Der `horror`-Gegner soll nachts nicht mehr als eine einzige Navy-Wertstufe
(`#1B212D`) mit dem Pond (`#17202e-#1e2a3a`) verschmelzen. Hebel: **klassen-
spezifischer Nacht-Kontrast im bestehenden Billboard-Pfad** (`src/render3d/billboards.ts`),
alle anderen Klassen bytegleich. Kein Eingriff in `worldfield.ts`/`water.ts`.

Gates (vor der Messung fixiert, aus dem Briefing):
G1 Körper-Luma − Pond-Luma ≥ 8 · G2 ≥ 6/8 Facings als Kreatur lesbar (AD) ·
G3 andere Klassen bytegleich, Pond unverändert · G4 Draw-Calls +0, p95-CPU ≤ +0,2 ms
(Renderer Mesa Intel) · G5 0 JS-Fehler, tsc/build/test grün · G6 AD ≥ 3,5/5.

## K0 — Ist-Beleg (vor dem Fix)

Probe: `scripts/m11-horror-nacht-kontrast-probe.mjs`, eingefrorener Frame
(`dt=0`), `?res=host&sim=bind`, Kamera `game`, horror per `setInstanceOverride`
an die tiefste Feldstelle im 3–14-m-Ring um den Anker, 8 Facings,
A = mit Figur / B = ohne Figur (`mesh.visible=false`, Schatten aus),
Maske = |A−B| > 0 (1 px erodiert).
Belege: `~/games/.evidence/m11-render3d-horror-nacht-kontrast/vorher/`
(`messung.json`, `horror-f0..f7-640x360-A/B.png`).
Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig, kein SwiftShader). JS-Fehler: 0.

Ist-Werte 640x360 (aus `vorher/messung.json`, Facing f0; Bereich über 8 Facings):

| Größe | Ist |
|---|---|
| Körper-Mittel (bodyMean) | 27,3 … 30,4 (f0 27,28) |
| Körper-Modus-Wertstufe (bodyMode) | **11,8** (f0; 11,7–35,5 je Facing) |
| Median (bodyMed) | 23,1 … 31,4 |
| Wertstufen ≥ 2 % Fläche (`stufen`) | **7–8** (Kollaps auf wenige Flächen) |
| Augenpixel-Anteil (`eyePct`) | **3,3–7,2 %** (nur schwacher Akzent) |
| Maskenfläche | 1146–1308 px |
| Pond-Referenz im selben B-Frame | 55,85 (`pondLuma`, Modus-Bin der navy-dunklen Boden-Pixel) |

Damit ist der AD-Befund reproduziert: der Körper liegt bei ~12–35 Luma in
2–3 Flächen, die Augen sind mit 3–7 % nur ein kleiner Anteil — bei 640 px ist
das von einer Wasser-/Bodenfläche nicht sicher zu trennen.

## K1 — Fix (SSOT-Tabelle + Luma-Knie + G4-Deckel)

`src/render3d/billboards.ts`, alles über die bestehende Uniform-Kette, **kein
zusätzlicher Draw-Call**:

- `BILLBOARD_NIGHT_CLASS_LIFT = { horror: 1.9 }` (SSOT),
  `BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT = 1`.
  Faktor aus der Palette hergeleitet, nicht gedreht: nächste Stufe über dem
  hellsten Pond-Ton `#1e2a3a` ist `#2a3547`; durch die Post-Kette
  (`GRADE_CONTRAST 1,25` um 0,5 in `post.ts`) ergibt das linear 0,0574 / 0,0297 ≈ 1,93 → 1,9.
- `BILLBOARD_NIGHT_CLASS_KNEE_LO/HI = 0.06/0.14`: multiplikativer Lift nur auf
  dunklen Körper-Pixeln (`lfBaseLuma`); Augen/Akzente (≥ 0,14 linear) bleiben
  unangetastet — der Körper steigt, der Akzent bleibt eigene Tonstufe.
- Uniform `uNightClassLift[BILLBOARD_CLASS_LUMA_MAX]` je Atlas-Block, CPU-Werte
  aus der SSOT (`computeNightLift()`, nach Atlas-Rebuild in `bindSheets()` erneut).
  Für jede Klasse ohne Eintrag ist der Block-Wert **exakt 1.0** →
  `mix(1.0, 1.0, knee) = 1.0` → bytegleich.
- G4-Deckel (dieser Commit): `lfNightLift = min(lfNightLift, (140/255 linear) /
  (lfBaseLuma·lfDarkLift))` — derselbe Deckel wie beim Klassen-Darklift; der
  Nacht-Lift kann den Körper nicht ins Neon heben. Reine Spiegel-Funktion
  `billboardNightClassBodyLift(baseLuma, classLift, ceilingLuma?)`.
- Debug-/Probe-Hooks `nightLiftForType/Block` für Messung und Test.
- Test-Pin: `tests/m11-horror-nacht-kontrast.test.ts` (SSOT-Schlüssel, Default
  1.0, Knie-Monotonie, G4-Deckel, Unsinn-Eingaben) — 9 Tests grün.
