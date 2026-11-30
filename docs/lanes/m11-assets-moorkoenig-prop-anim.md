# Lane m11-assets-moorkoenig-prop-anim — Moorkönigin als Forge-Prop (ohne Rig) + proc-Anim-Vorbereitung

**Auftrag:** Moorkönigin als Forge-Figur ersetzen. Ist-Befund: Konzept v1 (Kröte) gut, aber das
3D/Biped-Rig las als „Krumm-Klotz" — AD FAIL ~2/5 (Belege
`~/games/.evidence/m11-assets-enemies-forge-rest/moor-queen/`). Verbindlicher Weg wie bell_golem
(Dom 16:35Z, 2026-11-29): **Prop ohne Rig aus dem guten Konzept + prozedurale Animation.**
Die proc-Anim-BINDUNG an den Boss-Render-Pfad (`bosses.ts`) ist **nicht** Teil dieser Lane
(separater Vorrat-Job `m11-render3d-moorkoenig-procanim-bind`, after: dieser Job).
**Branch:** `m11-assets-moorkoenig-prop-anim` · **Karten:** #25376–#25379 (Reserve-Block #25376–#25395)

## Karte 1 — Konzept v2 (#25376)

- Rezept: `assets/recipes/enemies/moor-queen-prop-konzept.json` (kind picture, 4 Varianten,
  SHORT-Basisform ~370 Zeichen, px 512).
- Job: `20261130-115233-moor-queen-prop-konzept-bc29` (done in 38 s, 1 Anlauf — Bremse nicht berührt).
- **Hebel gegen die Klotz-Lesung:** hohe schlanke, aufrechte Silhouette (statt kugelig-breite Kröte),
  Krone + dunkler Umhang als klare Akzente, türkis-Leuchtspots wie ZIELBILD
  (`~/games/coding-brain/Wissen/zielbild/REF-boss-moorkoenigin.png` — türkis-Leuchtpilze),
  Nacht-Moor-Palette (Moos-Grün, dunkler Boden).
- **Wahl: v1** (frontal, symmetrisch, Krone zentriert, Bernstein-Augen, Umhang, türkis-Spots,
  Moos-Sockel). Begründung wie bei der alten Varianten-Wahl: Front-Bild = beste Basis für den
  3D-Bake. v2 seitlich, v3 fast identisch zu v1, v4 3/4-Ansicht.
- Belege: `~/games/.evidence/m11-assets-moorkoenig-prop-anim/k1-konzept/` (4 Varianten,
  `result.json`, `varianten-wahl.json`).
- Lane-Doku-Deliverable (Rezept bleibt auch committed): Rezept-JSON im Repo
  `assets/recipes/enemies/moor-queen-prop-konzept.json` (Reproduzierbarkeit, wie bei den
  anderen Konzept-Rezepten).

## Karte 2 — Rezept kind:prop (#25377) ✅

- `assets/recipes/enemies/moor-queen.json` auf **kind:prop ohne Rig** umgestellt (Muster
  `assets/recipes/bosses/bell_golem.json`, Dom 16:35Z): `image` = Konzept v1 (Job bc29),
  `finish: 20000`, `px: 512`, `advanced: {cleanup: "rebuild", surface_maps: false, height_m: 2.5}`,
  `pin_colors: ["#ffd77a" (Krone), "#ffb84d" (Bernstein-Augen), "#59ffe6" (Türkis-Spots,
  SSOT aus props.ts 0x59ffe6), "#4a6b3a" (Moos)]`, `emissive` bewusst NICHT false
  (Türkis-Spots sollen backen, ZIELBILD).
- `move: "hover"` + `dirs: 8` + `frames: 8` laut Lane-Briefing (die proc-Anim-BINDUNG liest
  diese Felder; Bewegung selbst kommt prozedural im Bindungs-Job).
- **FAIL-Historie im Rezept erhalten** (`_historie`): character-Job
  20261130-084034-moor-queen-70bf, Krumm-Klotz-AD-FAIL ~2/5, Belege im alten Lane-Ordner.
- Commit: `0b4b61b2`.

## Karte 3 — Bake + Import + Probe + Tests (#25378) ✅

- **Forge-Bake:** Job `20261130-115630-moor-queen-85e3`, done in 166 s, **1 Anlauf** (Bremse
  nicht berührt). `clean`: 19.660 Tris (finish 20000 greift), Tilt-Fix 18,6°, 331 Platten-Faces
  entfernt. Deliverables der Forge: `moor-queen.glb` (2,68 MB) + Kontaktbogen (FARBE/LICHT).
  Sichtprüfung Vorab (asset-smith): schlanke aufrechte Silhouette, Krone, Umhang, Moos-Sockel —
  **KEINE Klotz-Lesung** (Gegenstück zum alten FAIL-Kontaktbogen im selben Ordner).
- **Werkzeug-Befund (wichtig für Folge-Lanes):** die Forge liefert für `kind:"prop"` **nur
  GLB + Kontaktbogen, kein sheet_post/Albedo-Sheet** (Props ohne Rig). Der im Briefing
  erwartete "Sheet-Bake über die Forge" ist für Props nicht verfügbar — der Figuren-Atlas wurde
  deshalb **aus der Prop-GLB nachgebacken** (nicht aus der Forge): orthographischer Render
  8 dirs × 8 frames Hover-Bob (Amplitude 0,15 m — Bake-Entscheidung, bildlesbar ~6 px auf
  128-px-Zellen), 128-px-Zellen (Boss-Band, m11-render3d-boss-atlas-rerender), Lambert +
  Hemisphäre/Directional (matte Lesung, bell_golem-Weiß-Streak-Lektion), adaptive
  64-Farb-Quantisierung (`+dither -colors 64`), kein Outline-/sheet_post-Schritt.
- **Import:** `public/v2/enemies/moor-queen/{model.glb, atlas.png, sheet.json}`.
  GLB 2,68 MB <= 8 MB (Hygiene-Regel Wünsche 14:10Z), glTF-Magic valid.
  `bosses.ts` bewusst NICHT angefasst (FREMD/after-Kette) — Bindung + proc-Anim kommen im
  separaten Job `m11-render3d-moorkoenig-procanim-bind` (dort GLB-Pfad wie bell_golem:
  1 Mesh, 0 Skins/0 Animationen, auf height_m 2,5 normiert; der Atlas ist Fallback/Vorrat,
  sheet.json dokumentiert Spalten-/Reihenkonvention + Quelle/Herkunft).
- **Probe** `scripts/m11-moorkoenig-prop-probe.mjs` (--bake = Atlas-Bake, default = unabhängige
  Nachmessung der committeden Artefakte): **PASS** — 64/64 Zellen mit Sprite (alpha > 10),
  0 Rand-Clips, mediane Zelldeckung 41,1 %, 61 Farben nach Quantisierung, Dims 1024×1024 =
  cols×cell × rows×cell, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (kein SwiftShader), 0 JS-Fehler. Beleg: `~/games/.evidence/m11-assets-moorkoenig-prop-anim/probe.json`.
- **Unit-Pins** `tests/moorkoenig-prop.test.ts` (12 Tests): kind:prop/kein Rig, Konzept-Quelle,
  px/dirs/frames, height_m im Dom-Band 2,4–3,0, finish/surface_maps, cleanup rebuild,
  pin_colors inkl. SSOT-Türkis, FAIL-Historie erhalten; Deliverables: GLB <= 8 MB + Magic,
  sheet.json-Felder, Atlas-Dims ganzzahlig (1024×1024).
- `npx tsc --noEmit` rc=0 · `npm test` 467 Files / 4748 Tests grün · `npm run build` rc=0.
- Commit: `97c140f1` (+ Shots `ac0f8928`).
- Skript-Fixes (dokumentiert, Argus-Messregel): 2 Edit-Iterationen + 1 Ursachen-Fix nach
  Diagnose (relative Importmap-URLs unter about:blank/origin null → absolute URLs;
  `GLTFLoader.parse` ist Callback-API → Promise-Wrapper). Danach kein weiteres Edit.

## Karte 4 — Abnahme (#25379)

- Kontaktbogen (git-tracked, 2x nearest aus den 128-px-Zellen):
  `shots/abnahme/m11-moorkoenig-prop-{front,seite,rueck,kontaktbogen}.png`.
- **art-director Runde 1: FAIL, Note 3,5/5** (Subagent, 2026-11-30). K1 Silhouette 4,5 ✅
  (schlank/aufrecht, Krone, Umhang, keine Klotz-Lesung — Alter FAIL überwunden), K4
  Sprite-Technik 4,5 ✅ (128-px-Zellen, nearest, 0 Rand-Clips). Defekte:
  - **K2 (Note 2,5): 0 türkise Pixel** — K1-Konzept hat prominente türkis-Leuchtspots
    (ZIELBILD-Merkmal), im Atlas/Sheet nicht vorhanden.
  - **K3 (Note 3,5): Amber-Auge auf Hinterkopf** — Augen-Textur wickelt um den Hinterkopf,
    Spalten 3/4 lesen wie „drittes Auge“.
- **K2-Fix-Anlauf (2. Forge-Bake, Hebel `pin_radius: 36` laut forge-results-review):**
  Job `20261130-121912-moor-queen-7273` (166 s): Türkis weiterhin weg — GLB-Textur 212
  Türkis-px von 4,2 M. **Werkzeug-Befund:** die 3D-/Textur-Stufe verwirft die Leuchtfarbe des
  Konzepts komplett (Pin-Radius hilft nicht). **Bremse nach 2 Anläufen gezogen** (Briefing);
  Bake 1 (85e3) bleibt Deliverable (AD: „muss neu: nichts — kein Re-Forge der Geometrie nötig“).
  Werkzeug-Meldung in `~/games/.assetforge/requests.md` (Emission aus Konzept-Leuchtfarben);
  Restpunkt an den Bind-Job übergeben: Emissive-Maske + türkis GLOW in `bosses.ts`
  (Muster procAkzent/Klöppel) — dort als `adRestpunkt` in sheet.json + Lane-Doku dokumentiert.
  Keine gefakten Spots in den Atlas gemalt (würden von der GLB des Bind-Jobs abweichen).
- **K3-Fix umgesetzt (AD-Vorschlag „Atlas-Retouch genügt“):** Rück-Ansichten col3/col4,
  Kopfbereich aller 8 Reihen: Amber-Braun-Pixel (`r-g >= 11 UND r-b > 18`) auf Kopf-Grün
  remappt; Krone (`r-g < 11`, Khaki/Palette) unberührt. Beleg: 312 px in Reihen 1–7
  (+ ~96 px Reihe 0), Rest-Scan Kopfregionen = 0 Amber-Braun-Pixel; die 12 verbleibenden
  hellen Pixel an den Zell-Top-Kanten sind Kronen-Schattierung (8x-Zoom-Beleg
  `~/tmp/m11-assets-moorkoenig-prop-anim/heads4-8x.png`, Kopie im Evidence-Ordner).
- Probe nach Retouch erneut **PASS** (64/64 Zellen, 0 Rand-Clips, 62 Farben, Mesa Intel RPL-S).
- **art-director Runde 2: PASS, Note 4,25/5** (Subagent, 2026-11-30, mit eigener Pixel-
  Nachmessung). K1 Silhouette 4,5 ✅ · K2 Identität 4,0 (PASS mit Auflage) · K3 8 Richtungen
  4,5 ✅ (Hinterkopf-Fix eigenständig verifiziert: 0 Amber-px auf dem Kopf-Grün col3/col4,
  verbleibende Warm-px nur Kronen-Zacken y<=3 % und Moos-Basis y>=93 %) · K4 Sprite-Technik
  4,0 ✅. **Auflage (nicht blockend für diese Lane):** der Türkis-Restpunkt muss im Bind-Job
  `m11-render3d-moorkoenig-procanim-bind` als Emissive-Maske + türkis GLOW in `bosses.ts`
  landen — liefert der Bind-Job ohne Türkis-Glow aus, fällt die nächste Boss-/Szenen-Abnahme
  auf K2 durch. Hebel dort: procAkzent (Muster Klöppel bell_golem), kein dritter Bake.

## Belege
- `~/games/.evidence/m11-assets-moorkoenig-prop-anim/`:
  `k1-konzept/` (4 Varianten + `varianten-wahl.json`), `forge-kontaktbogen-85e3.png` (Bake 1),
  `forge-kontaktbogen-7273-bake2.png` (Bake 2, pin_radius 36), `atlas-committed.png` /
  `atlas-nach-retouch.png` (vorher/nachher Retouch), `bake-bboxes.json`, `probe.json`
  (Probe PASS, Renderer Mesa Intel RPL-S), `heads4-8x.png` (Retouch-Beleg Kopie).
- Git-getrackt: `shots/abnahme/m11-moorkoenig-prop-{front,seite,rueck,kontaktbogen}.png`.
- Werkzeug-Meldung: `~/games/.assetforge/requests.md` (2026-11-30: Prop-Bake verwirft
  Konzept-Leuchtfarben; 2 Bakes belegt, pin_radius half nicht).
- Team-Kanal: Inbox gelesen (Start + vor `.lane-done`) — keine an asset-smith adressierten
  offenen Nachrichten.

## Bilanz / Übergaben
- **Deliverables:** `assets/recipes/enemies/moor-queen.json` (kind:prop + Historie + Bake-2-
  Befund), `public/v2/enemies/moor-queen/{model.glb (2,68 MB), atlas.png (8 dirs x 8 frames,
  128 px), sheet.json}`, `scripts/m11-moorkoenig-prop-probe.mjs` (--bake/--probe),
  `tests/moorkoenig-prop.test.ts` (12 Pins), Abnahme-Shots.
- **An `m11-render3d-moorkoenig-procanim-bind` (after: diese Lane):** GLB-Pfad
  `public/v2/enemies/moor-queen/model.glb` (1 Mesh, 0 Skins/0 Animationen, auf 2,5 m normiert;
  Bindung wie bell_golem: loadProp + Toon + nightAmbient + procPose, v1-Sprite-Fallback).
  **AUFLAGE des AD-PASS:** prozedurale türkis Emissive-Akzente (Spots, #59ffe6 = SSOT) —
  statische Atlas-Spots existieren nicht (Forge-Werkzeuggrenze, belegt).
- **An Schmiede/Werkzeug (Claude):** requests.md-Eintrag Prop-Bake vs. Konzept-Leuchtfarben.
- **Offen (nicht diese Lane):** bosses.ts-Bindung; Boss-Höhe 10,72 % über Band
  (Grafik-Todo 0.3, kamera-zielbild-Folgekarte).

## Commits (eine Karte = ein Commit)
- `e3ce2120` #25376 K1 Konzept v2 (Wahl v1)
- `0b4b61b2` #25377 K2 Rezept kind:prop
- `97c140f1` #25378 K3 Bake+Import+Probe+Tests (+ Shots `ac0f8928` #25379)
- K4-Commit: siehe git log (AD-Urteil R2 + Retouch + sheet.json adRestpunkt)


