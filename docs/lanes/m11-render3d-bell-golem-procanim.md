# Lane m11-render3d-bell-golem-procanim

**Auftrag:** Dom 16:35Z (Wünsche von Dom.md): „die Bell sieht aus wie ein Kleid" — das geriggte
Modell ist nicht abnahmefähig. Verbindlicher Weg: bell_golem als Prop OHNE Rig aus Konzept 53f7
(Lane m11-assets-bell-golem-prop, gemerged) + prozedurale Boss-Animation in der Boss-Darstellung
(`src/render3d/bosses.ts`).
**Branch:** `m11-render3d-bell-golem-procanim` · **Karten:** #21985–#21989

## Karte 1 — Vorher-Probe (#21985) ✅
- `scripts/m11-bell-golem-procanim-probe.mjs` (--before): Ist-Stand bell_golem =
  v1-Sprite-Billboard (bootBossesProbe, setView("bell_golem")) — statisch, keine Animation.
- Belege: `~/games/.evidence/m11-render3d-bell-golem-procanim/before-v1-sprite.png` +
  `procanim-probe-before.json` (Renderer Mesa Intel RPL-S — kein SwiftShader).
- Commit: `613d643f`.

## Karte 2 — Prop-GLB-Bindung + Prozedural-Pose (#21986) ✅
- **Bindung** (`src/render3d/bosses.ts`): `loadBellGolemProp()` lädt
  `public/v2/bosses/bell_golem/model.glb` (Prop aus Lane m11-assets-bell-golem-prop:
  1 Mesh, 0 Skins/0 Animationen, native 2,8 m, BasisColor-Textur → sRGB-Markierung, sonst
  überstrahlt die Glocke zu Weiß-Gelb) und normiert auf den Bestandsvertrag
  `WORLD_HEIGHT_M.bell_golem` = 2,7 m. `BellGolemPropLayer`: Pivot-Gruppe am Scheitel
  (Aufhängepunkt), Mesh hängt darunter (Füße am Boden), Klöppel als prozedurales Akzent-Mesh
  (Stange + Kugel, eigenes Pivot), Kontaktschatten 0,55 × heightM (Muster Billboard-Layer).
- **Prozedural-Pose** `bellGolemPose(tick)` — deterministisch aus dem Sim-Tick, KEINE Wanduhr
  (Muster `bossPresenzPose`):
  - Glocke schwingt als GANZES: `swayRad = sin(2π·t/120) · 0,07` (±4°, Periode 2,0 s @60 Hz)
    um den Aufhängepunkt am Scheitel.
  - Stampfen/Wippen: Kosinus-Lift 0 → 0,0625 m (2 Weltpixel) → 0 über 30 Ticks, Wippen
    (±0,02 rad) in Anti-Phase.
  - Klöppel-Akzent: `clapperRad = -sin(2π·(t−12)/120) · 0,18` — entgegen dem Schwung, mit
    12-Tick-Nachlauf, ±10° (deutlich mehr als die Glocke).
- **Allokationsfrei im Frame-Pfad:** Pose beschreibt ein vorab allokiertes Scratch-Objekt
  (vertraglich: gilt bis zum nächsten Aufruf), Layer-Update schreibt nur Scratch-Vektoren.
- **v1-Sprite-Fallback:** `bellGolemRenderSource(glbLoaded)` — fehlgeschlagene Ladung läuft auf
  den Bestandsvertrag zurück (kein Crash, Muster Mock-Fallback).
- **Hebel-Iterationen (belegt, 2/2 nach Mess-Regel):**
  1. Probe 1: Klöppel-Stange ragte am Scheitel aus dem Prop → `BELL_GOLEM_CLAPPER_ROD_TOP_FRAC`
     = 0,82 (Top unterm Glockenkranz, im Körper verdeckt).
  2. Probe 2: Klöppel unlesbar (dunkles Eisen vor dunklem Boden, zwischen den Beinen) →
     Stahlfarbe 0x8d939c, Ball r 0,11, Vorverlagerung z +0,12 m (Mundsaum-Ebene).
- **art-director-Runde 1 (Note 3, FAIL → behoben in Commit `e6100c9d`):**
  - Weiß-Streak auf der Glocken-Schulter + „leuchtende Laterne"-Lesung: Ursache war das
    nackte Toon-Material (kein Gradient, keine Nacht-Dämpfung). Fix = exaktes GLB-Prop-
    Material-Muster der propsGltf-Bindung: `MeshToonMaterial + toonGradientMap() +
    applyPropsNightAmbient()` — Glocke liest sich jetzt matt-golden, Streak weg.
  - Klöppel unlesbar (cremeweiß, Gegenbewegung nicht verifizierbar): Klöppel tritt jetzt am
    Mundsaum aus (`ROD_TOP_FRAC` 0,82 → 0,50), Ball deutlich darunter (`BALL_FRAC` 0,34 → 0,20,
    r 0,13), dunkelgrauer Stahl 0x565c66, Ausschlag 0,18 → 0,22 rad (≈ 12,6°). Test-Pins
    angepasst (13/13 grün).
- Commit: `4559711d` (+ Fixes `e6100c9d`).

## Karte 3 — Gepinnte Tests (#21987) ✅
- `tests/render3d-bell-golem-procanim.test.ts`, 13 Tests:
  Determinismus (gleicher Tick ⇒ identische Werte, Periodizität, keine Wanduhr bei großen
  Ticks), Scratch-Vertrag (identische Referenz = keine Per-Frame-Allokation, vollständiges
  Überschreiben), Phasen-Samples (Ruhelage t=0, ±BELL_GOLEM_SWAY_RAD an der Viertelperiode,
  Schwung < 5°-Latte, Klöppel entgegen + stärker, Bob-Band [0, BOB_M] mit exakter
  Rückkehr), Klöppel-Geometrie-Pins (ROD_TOP_FRAC 0,82 unter dem Kranz, BALL_FRAC 0,34 unter
  dem Mundsaum), Fallback-Pin, Boss-Höhe im 2,4–3,0-m-Band.
- Gezielt 13/13 grün · Full-Suite 394 Files / 4159 Tests grün · `npm run build` rc=0.
- Commit: `fcb81b1a`.

## Karte 4 — Probe-Shots + art-director (#21988)
- 4 Bewegungsphasen (Sim-Ticks 0/30/60/90 = Ruhelage / Schwung max rechts / Bob-Mitte /
  Schwung max links): `shots/abnahme/m11-bell-golem-procanim-phase-{0,30,60,90}.png`
  (git-tracked) + Mess-JSON `~/games/.evidence/m11-render3d-bell-golem-procanim/
  procanim-probe-after.json` (Renderer Mesa Intel RPL-S, Prop-Quelle = prop, 0 JS-Fehler).
- Commit der Shots: `0bed69f3`; Fix-Runde nach art-director-Runde 1: `e6100c9d`.
- **art-director-Runde 1:** Note 3 (FAIL) — Kernkriterium „kein Kleid" erfüllt, aber
  Weiß-Streak + unlesbarer Klöppel → Fixes siehe Karte 2, neue Shots oben.
- **art-director-Runde 2 (Commit `e6100c9d`): PASS, Note 4/5** — Weiß-Streak in allen
  Phasen weg (mattes Gold, keine „Laterne"), Kernkriterium „kein Kleid" eindeutig erfüllt,
  Klöppel-Akzent animiert und in 3/4 Phasen sichtbar (Richtung folgt dem Nachläufer),
  Ruhelage konsistent (phase-0 ≡ phase-60), nichts clippt/schwebt.
  Nicht-blockierende Nachbesserungen (für 4,5+, hier dokumentiert, NICHT umgesetzt):
  1. Klöppel-Stahl etwas heller oder schmale warme Rim-Kante (verschmilzt in phase-30/60
     mit schattigem Stein).
  2. Stange am Mundsaum in einer Ruhelage-Kamera sichtbar machen (Klöppel sonst als
     losloser Ball lesbar).

## Karte 5 — Doku + .lane-done (#21989) ✅
- Diese Datei. Vorher/Nachher:
  - **Vorher:** statisches v1-Sprite-Billboard (`before-v1-sprite.png`) — Silhouette mit
    orangem Glocken-Fläckchen, keine Volumen-Lesung, keine Animation.
  - **Nachher:** 3D-Prop (Konzept 53f7) mit massiver Gold-Glocke, Stein-Kopf/Arme/Beinen,
    prozeduraler Schwung + Stampfen/Wippen + Klöppel-Akzent.
- **Hebel** (für spätere Lanes): Amplitude/Perioden liegen als Konstanten in `bosses.ts`
  (`BELL_GOLEM_SWAY_*`, `BELL_GOLEM_*`); Werte nie per Hand im Loop drehen — Sweep mit festem
  Limit oder begründeter Einzel-Entscheidung.
- **Offene Punkte:** Verkabelung in `main.ts` (Spiel-Entry) bleibt der main-Lane — main.ts ist
  fremd-claimed (m11-render3d-mond-rim-anbindung); der Layer ist probe-geprüft und
  main-kompatibel (gleiche Szene/Licht-Welt wie bootBossesProbe). Kein fps/rechtzeitiger
  Messlauf nötig (kein Frame-Budget-Change: 1 Mesh + 2 Primitiven + 1 Schattenplane).

## Belege
- `~/games/.evidence/m11-render3d-bell-golem-procanim/` (Vorher-Shot, Probe-JSONs)
- `shots/abnahme/m11-bell-golem-procanim-phase-*.png` (Abnahme, git-tracked)

## Team-Kanal
- Inbox beim Lane-Start: keine offenen Nachrichten. Vor `.lane-done`: erneuter Check.
