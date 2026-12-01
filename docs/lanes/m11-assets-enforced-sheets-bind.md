# Lane m11-assets-enforced-sheets-bind (Karten #33589–#33593)

**Auftrag (Argus 2026-12-01T19:16Z):** Die in der Vorgänger-Lane
`m11-assets-enforced-sheets-import-ad` importierten enforced Forge-Sheets Runde 3
(horror 5390, toad de5c, wolf a3f4, mudling bd19) im 3D-Pfad **wirklich binden**
— sie standen dort noch als Runtime-Proc-Bake (`RECIPE_CLASS_IDS`). Kein neuer
Forge-Bake, kein Blender, kein Redesign.

- Worktree/Branch: `lf-lanes/m11-assets-enforced-sheets-bind` / `m11-assets-enforced-sheets-bind`
- Geänderte Produktionsdatei: nur `src/render3d/billboards.ts` (+2 Debug-Read-Hooks)
- Neues Werkzeug: `scripts/m11-enforced-sheets-probe.mjs`
- Belege (außerhalb git): `~/games/.evidence/m11-assets-enforced-sheets-bind/`
- Abnahme-Bilder in git: `shots/abnahme/m11-enforced-sheets-*-bind-ingame-{640,1280}.png`,
  `shots/abnahme/m11-enforced-sheets-bind-probe-{640,1280}.png`

## K0 — Merge + Ist (#33589)

`git merge --no-ff m11-assets-enforced-sheets-import-ad` (Merge-Commit `507751018`).
Konflikt **nur** in `.opencode/board.json` (Board-Hygiene): main-Board behalten, der
erwartete Konflikt in `tests/m11-gegner-harpy-imp-groesse.test.ts` **trat nicht auf**
— main hatte die Datei seit dem Import nicht angefasst, der Merge war dort sauber und
beide Fassungen sind inhaltlich identisch (mit der Import-Fassung übernommen, 37/37
Tests der 3 berührten Dateien grün).

**Ist-Probe VOR dem Bind** (`probe-k0c-1280x720.json`, gleicher Aufbau wie K2):

| Typ | Block | Sheet-Atlas? | Farben außerhalb Sheet-Palette | heightM | hover | Draw-Calls |
|---|---|---|---|---|---|---|
| horror | 5 | **nein (Proc-Bake)** | 11 | 1,35 | true | 33 (Layer-Delta 2) |
| toad | 2 | **nein** | 9 | 0,74 | false | 33 (2) |
| wolf | 0 | **nein** | 10 | 0,72 | false | 33 (2) |
| mudling | 4 | **nein** | 8 | 0,94 | false | 33 (2) |

`heightM` war schon vor dem Bind korrekt (SSOT Rezept-heightM) — der Unterschied
ist ausschließlich das **Atlas**: Proc-Bake-Farben liegen nicht in der importierten
Sheet-Palette. 0 JS-Fehler, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

## K1 — Bindung (#33590, Commit `386560ca2`)

`git apply --check` + `git apply` des vorbereiteten Patches
(`~/games/.evidence/m11-enforced-sheets-import/billboards-sheet-bind.patch`) — griff
sauber, keine Handarbeit nötig. Inhalt:

```ts
// SHEET_CLASSES (neu, heightM = -prop-Rezept, SSOT)
{ classId: "horror",  heightM: 1.35, hover: true },
{ classId: "toad",    heightM: 0.74 },
{ classId: "wolf",    heightM: 0.72 },
{ classId: "mudling", heightM: 0.94 },
// RECIPE_CLASS_IDS: nur noch slime, centipede, bomber, treant (4 statt 8)
```

`bindSheets()` lädt damit `public/v2/enemies/<id>/atlas.png` (384², 4×4 à 96 px).
Zusätzlich zwei **Lese**-Hooks für die Probe (kein Frame-Pfad):
`__lf3dBillboards.worldHeightForType()` (Klassen-heightM aus dem Atlas-Lookup) und
die Draw-Call-Attribution im Probe-Skript.

**Kein KTX2-Rebake in dieser Lane** — `public/v2/enemies/atlas-combined.*` ist nicht
meine area und der ASTC-Atlas wird vom Job `m11-render3d-atlas-ktx2-rebake` gebacken
(siehe „Offene Punkte 1"). Das Repo-Werkzeug wäre `node scripts/m11-atlas-ktx2-bake.mjs`.

## K2 — Nachher-Probe (#33591, Commit `11ff40d74`)

`scripts/m11-enforced-sheets-probe.mjs` — `?sim=bind` (Seed 90210 fest in
`simSource.ts`), gepinnte Instanzen (`setInstanceOverride`, alle Felder fix),
GPU-Truth aus der RGBA8-Atlas-DataTexture (`?noastc=1`), beide Viewports:

| Typ | Block | Sheet-Atlas? | Block-Farben (Palette) | off-palette | Alpha-Pixel | heightM | hover |
|---|---|---|---|---|---|---|---|
| horror | 30 | **ja** | 10 | **0** | 62 027 | 1,35 | true |
| toad | 31 | **ja** | 8 | **0** | 45 936 | 0,74 | false |
| wolf | 32 | **ja** | 10 | **0** | 43 358 | 0,72 | false |
| mudling | 33 | **ja** | 7 | **0** | 74 583 | 0,94 | false |

Die Block-Farbzahlen 10/8/10/7 und die Alpha-Pixel-Zahlen sind **exakt** die Werte
der Import-Lane (`docs/lanes/m11-assets-enforced-sheets-import-ad.md` K1/K2-Tabelle)
→ im 3D-Pfad liegt dasselbe Sheet wie im Asset, kein Proc-Bake mehr
(`RECIPE_CLASS_IDS` enthält die 4 Typen nicht mehr, Probe-Selbsttest
`statik.inRecipeClassIds = []`). `PASS=true` für beide Viewports (1280×720, 640×360),
0 JS-Fehler, Mesa-Renderer (kein SwiftShader).

**Draw-Calls:** die Gesamt-Calls eines Frames schwanken mit der Culling-Lage der
Welt (33 vs 35 **auch innerhalb eines Standes**: K0c 33, K2b 35) — deshalb wird der
dem Billboard-Layer zuordenbare Anteil gemessen (Mesh + Shadow ausblenden, 2 Frames
differenzieren): **Layer-Delta = 2 vor und nach dem Bind (±0)**.

**Determinismus:** zwei 1280-Läufe (`probe-k2720*.json`) sind in allen
bindungsrelevanten Feldern identisch (Block, Palette, Alpha-Pixel, heightM, hover,
Layer-Delta). Nur die Gesamt-Welt-Calls und der Screenshot-Hash differieren, weil
Wasser/Props/FX der Live-Welt weiter animieren — nicht bindungsrelevant und im
Ist-Stand genauso vorhanden.

## K3 — Tests, Build, AD (#33592)

- Der Bind lässt 5 Pins in **3 ungeclaimten** Testdateien rot werden (reine
  Zahl-/Listen-Pins, kein Vertragswechsel), nachgezogen **mit Zahl im Commit**:
  `tests/render3d-atlas-humanoid.test.ts` (SHEET_CLASSES 22 → 26 + 4 Ids),
  `tests/render3d-gegner-klassen-bind-rest.test.ts` (22/8 → **26 Sheets / 4 Proc**,
  Hover-Liste `["wisp","horror"]`, FILL-Pin +4 **gemessene** Werte
  horror 0,8438 / toad 0,875 / wolf 0,8854 / mudling 0,8438),
  `tests/render3d-zielgroesse-klassen.test.ts` (Pre-Bind-Klassen 22 → 26).
  Die 3 Dateien sind im Briefing nicht genannt, aber von niemandem geclaimt; die
  Änderung ist in `.dispatch/requests.md` begründet.
- Die **3 Dateien aus meiner area** bleiben grün: `tests/m11-enforced-sheets-import.test.ts`
  (25 Tests), `tests/enemies-figures-coverage.test.ts` (COVERAGE_PIN 25),
  `tests/m11-gegner-harpy-imp-groesse.test.ts` — keine Änderung nötig, weil der
  Import sie schon nachgezogen hat.
- **Bewusste Divergenz, gepinnt:** das Basis-Rezept `assets/recipes/enemies/mudling.json`
  trägt `move: "hover"` (Proc-Anim-Kind der alten Runtime-Bake), im Sheet-Pfad
  entscheidet die `hover`-Marke in `SHEET_CLASSES` — laut Briefing/AD ist nur horror
  Schweber. Der Test pinnt beides explizit, damit die Abweichung sichtbar bleibt.
- `npx tsc --noEmit` rc=0 · `npm test` **554 Dateien / 5998 Tests grün** ·
  `npm run build` rc=0.
- AD-Abnahme: siehe Abschnitt „AD" unten.

## K4 — Doku + Abschluss (#33593)

Diese Datei + `.lane-done`.

## Offene Punkte

1. **KTX2/ASTC-Atlas stale** (`public/v2/enemies/atlas-combined.{json,ktx2}`, gebacken
   vor dem Bind auf 30 reale Klassen). Der FNV-Stale-Guard in `src/render3d/sprites.ts`
   fällt deshalb auf den RGBA8-Atlas zurück — funktional korrekt (die Probe oben misst
   genau diesen Pfad), aber ~28 MB statt 3–7 MB VRAM. Bedarf steht in
   `.dispatch/requests.md`; Werkzeug `scripts/m11-atlas-ktx2-bake.mjs`, Datei gehört
   in den Job `m11-render3d-atlas-ktx2-rebake`, nicht in diese Lane.
2. **wolf 3,5/5** — bekannter Bake-Modell-Rest (flache Flügelarme, 1-px-Schlitz,
   Scheibenschwanz), vom AD der Import-Lane ausdrücklich **nicht** dem Import
   zugeordnet. Re-Forge-Bitte steht in `~/games/.assetforge/requests.md`; blockiert
   diese Lane nicht (Briefing).
3. **Rim-Stack in `billboards.ts`** (2–3 Screen-px heller Rand über der Sheet-Kontur)
   und **Frame-Baseline je Richtung** (horror Rückenzeile 81 px vs. Front 66 px) sind
   AD-Hebel aus der Import-Lane, hier nicht angefasst (Animations-/Optikrisiko,
   eigenes Thema).
4. **mudling `move: "hover"` im Basis-Rezept** vs. `hover: false` in `SHEET_CLASSES`
   (siehe K3). Wenn der AD mudling schweben will, ist das eine 1-Zeilen-Änderung +
   neuer Probe-Lauf — hier bewusst Bodenklasse (Briefing: hover nur horror).
