# Lane m11-render3d-props-distanz-cull — Distanz-Cull/Hysterese für ferne Prop-Instanzen

**Quelle:** Lane m11-v2-endurance-guard, K4 Befund B + Fix-Empfehlung 1
(docs/lanes/m11-v2-endurance-guard.md): Props/GLB-Kulisse = 58 % der Calls und
80 % der Dreiecke (33/57 Calls, 290k/364k Tris, Szenen-Kind #20 =
`props.group`). Diese Lane deckt den **Cull-Anteil** in `src/render3d/props.ts`
ab; der Instancing-Hebel läuft als Lane m11-render3d-propsgltf-instancing(-w2).

**Abgrenzung eingehalten:** `propsGltf.ts`, `lights.ts`, `post.ts`, `main.ts`
nicht angefasst (fremd-geclaimed, claims.json 2026-11-30). Dateien dieser
Lane: `src/render3d/props.ts`, `scripts/m11-props-distanz-cull-probe.mjs`,
`tests/render3d-props-distanz-cull.test.ts`, diese Doku,
`shots/abnahme/m11-props-distanz-cull-*.png`.

## Fix (K2)

`src/render3d/props.ts`:

- **Schwellwerte (einmalig gewählt, Analyse-Regel 3 — keine Hand-Loop):**
  `PROP_CULL_FAR_M = 60` (außerhalb des sichtbaren Bodens der Spiel-Kamera:
  dist 25, tilt 50°, fov 25° → sichtbarer Grund endet ~45 m, Margin), 
  `PROP_CULL_HYST_M = 6` (Wiedereinblenden erst < 54 m — kein Flattern an der
  Grenze).
- **Sortierte Slot-Kompression:** gecullte Instanzen werden aus dem aktiven
  Bereich (`mesh.count`) entfernt, aktive bleiben AUFSTEIGEND sortiert — die
  gezeichnete Instanzfolge ist eine Teilfolge der Build-Folge. Draw-Order
  stabil ⇒ Nahbereich bitgleich, auch für den additiven Rim-Zwilling.
- **Rim-Zwilling:** `MoonRimSilLayer.attach` teilt die `instanceMatrix`
  (eliteRim.ts) — der Cull erkennt Zwillinge über das geteilte Attribut und
  führt deren `count` nach (sonst Geister-Slots im Rim).
- **Verkabelung ohne fremden Claim:** `InstancedMesh.onBeforeRender`-Prototyp-
  Hook (einmalig installiert, in dieser Datei). Gates: nur PerspectiveCameras,
  nur Materialien mit `lfPropsNightAmbient`-Kennung (alle Prop-Materialien,
  keine Rim-Meshes). Dedupe auf Kameraposition → 1 Durchlauf je Frame.
- **Statisch-Annahme (dokumentiert):** Instanz-Matrizen sind nach dem
  propsGltf-Build statisch (SSOT Build-Stand, Kopie in `orig`).
- Diag-Hook `globalThis.__lf3dPropCull` (Kamera + Counts je Mesh) für die Probe.

## Messung (K1/K4)

Probe `scripts/m11-props-distanz-cull-probe.mjs` — ECHTER Spiel-Entry
(`?sim=bind`, Seed 90210), feste Sight-Pose, Kamerapresets
game/shore/ground/overview, 1280×720, Renderer **Mesa Intel(R) Graphics
(RPL-S)** (kein SwiftShader), 0 JS-Fehler. props.group-Attribution analytisch
je Distanzband (nah < 25 m, mittel 25–60 m, fern ≥ 60 m): aktive Slots ×
Geometrie-Dreiecke. Call-/Tri-Zählung gesamt als 5er-Stichprobe (Median).

Belege: `~/games/.evidence/m11-render3d-props-distanz-cull/`
(`props-distanz-cull-{vorher,nachher,nachher-paritaet-main}.json` + PNGs).

| Kamera | Props-Tris vorher | nachher | Ersparnis | Frame-Tris vorher→nachher | Calls vorher→nachher |
|---|---|---|---|---|---|
| game (Spiel-Kamera, Minute-25-äquivalent) | 338 978 | 255 452 | **−24,6 %** | 412 984 → 329 458 (−20 %) | 55 → 55 |
| shore | 338 978 | 169 526 | **−50,0 %** | 412 976 → 283 674 | 51 → 50 |
| ground | 338 978 | 243 658 | **−28,1 %** | 480 432 → 375 756 | 60 → 56 |
| overview (Diag-Kamera, 124 m) | 338 978 | 0 | −100 % | 480 444 → 74 018 | 61 → 20 |

Instanzen 418 → 228 (game) / 176 (shore). Call-Ersparnis im Spiel-Fenster
moderat (je Typ bleibt ≥ 1 Instanz im Nahbereich) — der Call-Hebel ist die
Instancing-Lane; der Tris-Hebel sitzt hier.

**Minute-25-Fenster:** die Prop-Last ist sim-unabhängig (statische Kulisse);
das Fenster ist über die Spiel-Kamera (preset `game`, dist 25) abgebildet wie
im endurance-guard.

## Nahbereich bitgleich — Beweisführung

- **Mechanismus (deterministisch, Unit-Pins K3):** Instanzen < 54 m werden
  nie gecullt; Aktiverung/Deaktivierung schreibt Matrizen bitgleich aus dem
  Build-Stand; Slot-Reihenfolge bleibt aufsteigend (Teilfolge-Invariante).
  tests/render3d-props-distanz-cull.test.ts, 11/11 grün.
- **Feste Augen (shore/ground):** Nahband-Multiset-Hash (Matrix-16-Tupel
  < 54 m, sortiert, FNV-1a über Bytes) über ALLE Läufe UND beide Code-Stände
  (Lane-Branch, main + Fix im Paritäts-Worktree) **identisch**
  (ground `d51d40c36d8e1fd9`, n=214; shore `38b6dcb83e470f81`, n=164).
- **game-Auge driftet zwischen Läufen:** der Sim-Spieler wandert
  (~1 m/Lauf; `sight.player()` = Sim-Position), das Auge und damit die
  54-m-Menge verschieben sich — der game-Hash ist deshalb NICHT
  laufübergreifend vergleichbar (nicht ein Cull-Effekt: die totals sind
  identisch, shore/ground beweisen die Bitgleichheit).

## Rebase-Pflicht (Regel 30.11.) — Parität gegen main

Der direkte Merge von main in den Lane-Branch wurde vom claimcheck-Hook
geblockt (propsGltf.ts/eliteRim.ts = aktiver Claim der Lane
m11-render3d-propsgltf-instancing-w2; Umgehen verboten). Konfliktfläche ist
trotzdem null: main ändert propsGltf (nur additive Atlas-Bake-Helfer),
eliteRim (attachStatic, unbenutzt im Build), post/water/rocktex — keine der
Dateien dieser Lane.

**Paritäts-Probe im Temp-Worktree** (`/home/ai/tmp/m11-propsdc-parity`,
main 982452ba + props.ts dieses Branch, --tag nachher-paritaet-main):
PASS, Renderer RPL-S, glbInstances 99 / fallbackInstances 110 (identisch),
Ersparnis game −23,8 % / shore −50 % / ground −28,1 % / overview −100 %,
shore/ground-Nahband-Hashes bitgleich zu vorher. Eine Instanz wandert je
Build zwischen zwei Typ-Meshes (39↔38 beziehungsweise 2↔3), weil die
Budget-Auswahl am driftenden Spieler-Anker hängt (`PropFieldGltf(playerX,
playerZ)`) — Vorher/Nachher-Vergleich je Lauf bleibt innerhalb eines Laufs
konsistent, die Vorgabe „Counts unverändert" (418 gesamt, 99 GLB / 110
Fallback) ist erfüllt.

## Kontaktbogen

`shots/abnahme/m11-props-distanz-cull-kontaktbogen.png` — Vorher|Nachher je
game/shore/ground/overview: Nahbereiche identisch (Laterne, Held, Ruinen,
Zaun, Pilze), keine Löcher im Nahfeld; overview verliert die sub-px/fog-
dominierten fernen Props (erwartet, Diag-Kamera).

## Abnahme

- Messbare Ersparnis im Minute-25-Fenster: **−24,6 % Props-Tris (−20 % Frame-Tris)** ✓
- Nahbereich bitgleich belegt (Unit-Pins + feste-Augen-Hashes) ✓
- Tests: 11/11 neue Pins; Vorgänger-Suiten (pilz-dezim, pilz-tris-budget,
  geroell-props, props-bind, props-nacht-tint) 50/50 grün; Full-Suite + Build
  rc=0 (K4-Abschlusslauf). ✓
- ERHALT: geroell-steine/-platte feldweit 6/4 (EXTRAS-Quelltext-Pin — EXTRAS
  nicht exportiert, propsGltf fremd-Claim), Pilz 17 feldweit, glbTris 966/994/
  600 unverändert ✓
- Offene Punkte für Nachfolge-Lanes:
  - overview-Kamera (124 m) culled ALLE Props — falls die Übersicht für eine
    Abnahme Props braucht: Cull pro Kamera-Preset abschaltbar machen (Hebel
    liegt in props.ts, z. B. Kamera-FOV/Distanz-Gate).
  - Shadow-Pass nutzt den Count des VORFrames (1 Frame lag) — bei statischen
    Props unsichtbar.
  - Produktions-Reset fehlt: bei Szenen-Rebuild bleiben tote Meshes in
    `propCullEntries` (Leak; HMR/Szenen-Neubau baut frische Meshes, deshalb
    folgenlos für die Praxis) — Reviewer-Sollte 4.

## Reviewer (K4)

**PASS** (ses-Review 2026-11-30): Mechanik korrekt (Slot-Kompression, Rim-
Zwilling über geteilte instanceMatrix, Gates), Claims sauber, Tests echt.
Sollte-Punkte 1–3 noch in K4 behoben: (1) `runPropDistanceCull` nutzt jetzt
`propCullSichtbar` (Regel-SSOT, kein Drift zwischen Reinpfad und Hot-Pfad),
(2) Rim-Zwilling-Counts werden am Ende JEDES Cull-Durchlaufs nachgeführt
(`propCullTwins`) — kein 1-Frame-Geist mehr, wenn der Zwilling vor seinem
Prop-Mesh zeichnet, (3) HMR-Kommentar korrigiert (Neuinstallation + Szenen-
Neubau). Nit behoben: Reset-Kommentar, doppelte @ts-ignore. Punkt 4
(Produktions-Reset) als offener Punkt dokumentiert, Punkt 5 (EXTRAS-
Quelltext-Pin) bewusst so — EXTRAS ist nicht exportiert (fremd-Claim).
