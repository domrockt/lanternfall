# Lane m11-render3d-boss-presenz

Ziel (Dom): Bosse im 3D-Proto lebendig — „Bosse ausdrucksvoll, alle 5 min ein Boss".
2-Frame-Idle-/Präsenz-Bob + Spawn-Einblend-Kurve für die Boss-Billboards. Frames
kommen aus der bestehenden Billboard-Quelle (`public/v2/bosses/<id>/atlas.png`,
Bridge-Atlas: 3 v1-Frames, Forge-Atlas: 8 Frames je Richtung). KEIN Rezept-Edit,
kein main.ts-Edit. Karten #19099 (K1) – #19102 (K4).

## K1 — Ist-Aufnahme (#19099, Baseline vor Fix)

Probe: `node scripts/m11-boss-presenz-probe.mjs --tag before` → rc=0,
Belege `~/games/.evidence/m11-render3d-boss-presenz/` (presenz-before.json +
2 Shots 640×360).

IST-Befund (Renderer: Mesa Intel(R) Graphics (RPL-S), iGPU-Pflicht erfüllt):
- `spawnIntro=false` (Default) → Spawn ohne jede Einblendung: Boss erscheint im
  Frame der Aktivierung voll auf der Mirror-Position (kein Scale-, kein Alpha-Ramp).
- Bridge-Bosse (moor_queen, bell_golem, coven) statisch auf Atlas-Frame 0
  (uvBase [0,0] über 305 s Fast-Forward konstant) — keine Idle-Animation.
- Forge-Bosse zyklieren ihre 8 Frames (tick-gebunden, Vertrag
  render3d-boss-sim-bind — bleibt unverändert).
- Kein Präsenz-Bob: Position/Skalierung konstant zwischen den Frames.

## K2 — Präsenz-Bob (#19100, Commit 4f45919e)

Rein logisch in `src/render3d/bosses.ts`:
- `BOSS_PRESENZ_TICKS = 30` (0,5 s je Frame bei 60 Hz → 1,0 s Zyklus),
  `bossPresenzFrame(tick)` / `bossPresenzPose(tick)` — deterministisch an den
  Sim-Tick gebunden, KEINE Wanduhr (FPS-konstant: der Tick ist die Zeit).
- Bob-Lift `BOSS_PRESENZ_BOB_PX = 2` (2 px @ 32 Texel/m = 0,0625 m) hebt im
  Bob-Frame NUR den Mesh-Fußpunkt; Schatten bleibt am Boden.
- Atem `BOSS_PRESENZ_SCALE_STEP = 0.02` wirkt NUR auf scale.y — scale.x/z
  bleiben exakt Bestandsvertrag (`render3d-boss-stage`/`-sim-bind` pins).
- 2-Frame-Zyklus aus der BESTEHENDEN Billboard-Quelle: Bridge-Bosse (statisch
  Frame 0 im IST) wechseln die Bridge-Atlas-Frames 0/1 (cols = 3 v1-Frames);
  Forge-Bosse behalten ihren gepinnten 8-Frame-Zyklus und bekommen nur Lift/Atem.
- Probe-Messung (presenz-after.json, `presenzSample` über 60 Ticks): y
  0,19278 ↔ 0,25528 (Δ exakt 0,0625 m), scaleY 1 ↔ 1,02, scaleX konstant 1,
  Frame-Wechsel exakt an den 30-Tick-Grenzen.

## K3 — Spawn-Einblend-Kurve (#19101, Commit 9378f230)

- Scale-Ramp = Bestand `bossSpawnRise` (0,35 → Overshoot 1,057 → exakt 1,
  60 Ticks, opt-in `spawnIntro=true`).
- NEU Alpha-Ramp `bossSpawnAlpha` (easeOutQuad, `BOSS_SPAWN_ALPHA_START = 0.15`
  → exakt 1 am Intro-Ende) als **Bayer-4×4-Screen-Door-Dither** im Boss-Shader
  (`uAlpha`): Alpha-Test-Semantik und Tiefenschreiben bleiben intakt — kein
  transparent-Blending, keine Sortier-Artefakte, pixel-art-konsistent.
- `uAlpha` Default 1 → Bestandsvertrag (spawnIntro=false) unangetastet; main.ts
  NICHT berührt (Verkabelung bleibt bei m11-render3d-scene-abnahme).
- BossMirror-SoA-Sicht beweisbar unberührt (Pin: syncMirror schreibt nicht in
  bossView). Probe-Messung (spawnCurveSample): alpha 0,15 → 0,52 → 0,79 → 0,95
  → 1,00 bei elapsed 0/15/30/45/60; grow 0,35 → 0,88 → 1,06 → 1,04 → 1,00.

## K4 — Vorher/Nachher + Abnahme (#19102)

Belege:
- Vorher: `~/games/.evidence/m11-render3d-boss-presenz/m11-boss-presenz-before-*.png`
  + `presenz-before.json` (K1).
- Nachher (Abnahme, in git): `shots/abnahme/m11-boss-presenz-after-*.png`
  (moor_queen idle, bone_lord idle, bell_golem spawn-mid, bone_lord spawn) +
  `~/games/.evidence/m11-render3d-boss-presenz/presenz-after.json`.
- Tests: `tests/render3d-boss-presenz.test.ts`, 8 Pins:
  1. Zyklus-Timing deterministisch (Frame-Wechsel an 30-Tick-Grenzen, Periode 60),
  2. Rückkehr zu Ruhelage (lift 0 / scale 1 nach vollem Zyklus),
  3. FPS-Konstante (Pose reine Tick-Funktion),
  4. Bridge-Boss wechselt Atlas-Frames 0/1 + Lift/Atem, Schatten am Boden,
  5. Forge-8-Frame-Vertrag unangetastet,
  6. Alpha-Kurve deterministisch, endet exakt 1,
  7. Layer opt-in: Start 0,15 / Mitte gestiegen / Ende exakt 1; ohne spawnIntro 1,
  8. BossMirror unberührt.
- `npm run build` rc=0; `npm test`: 3578/3579 grün — einziger Rotehr ist
  `tests/bog-rat-toad-proc.test.ts` (Toad-Dreiecksbudget), AUF CLEAN HEAD SCHON
  ROT (Fremd-Lane, mit stash gegen 303eb16a verifiziert), kein Boss-Bezug.

Rahmenbedingung Vorher/Nachher (bewusst, nicht ein Mangel): Vorher = IST mit
`spawnIntro=false` → Boss auf Mirror-Position (weit von der Laterne → dunkel);
Nachher = SOLL mit `spawnIntro=true` → Boss erscheint am Spawn-Anker vor dem
Spieler nahe der Laterne. Die Beleuchtungsdifferenz kommt aus dem
Spawn-Anker-Feature (Lane m11-render3d-boss-stage), nicht aus dieser Lane.

art-director-Urteil (Runde 1): **FAIL 3/5** — 3 Muss-Punkte:
1. Bayer-Maske aliasierte zu 1-px-Vertikalstreifen (float-Trick fract(a.x/2 +
   a.y²·0.75) ist nicht 4-periodisch) → ersetzt durch **exakte rekursive
   4×4-Bayer-Maske** (M4 = 4·B2(lo) + B2(hi), Kleinzahlen, 4-periodisch).
2. Einblendung dunkel-auf-dunkel unlesbar → überlebende Dither-Pixel glimmen
   auf: Farbfaktor `1 + 0.3·(1−uAlpha)` (bei uAlpha=1 exakt 1 → Idle unberührt).
3. Kopf-Anschnitt in beiden Spawn-Shots → Probe-Kamera weiter weg
   (h·1,6 / h·1,35 / h·2,2, Blick h·0,55): Boss auch im Grow-Overshoot komplett.

Farbzahlen-Frage (626–691 vs. 146–155 eindeutige Farben): NICHT die Dither-
strecke — Dither verwirft nur Pixel (discard, keine Zwischenfarben). Ursache
ist das Bestand-Lichtmodell (pow(c.rgb, 2.2) · Toon-/Lantern-Tint, kontinuier-
lich): Vorher-Shots weit von der Laterne (dunkel → wenige Stufen), Nachher
nahe (mehr Stufen).

art-director-Urteil (Runde 2): **PASS 4/5** (Abnahme, mit einer nicht blockierenden
Auflage): Bayer-Maske streifenfrei (5/5, Glockenregion), Golem-Mid-Fade liest
sich als bewusster karierter Pixel-Dissolve mit gold Aufglimmen (4/5),
Farbzahlen-Befund bestätigt (741 vs. 691 bei uAlpha=1 → Bestand-Lichtmodell,
nicht Dither). Auflage „Kopf ~2–3 px angeschnitten" → Probe-Kamera eine Stufe
weiter (h·1,7 / h·1,4 / h·2,4) und Probe erneut: **Reihen 0–3 beider Spawn-Shots
0 helle Pixel** (grau>110, convert-Messung) — Auflage erledigt, Shots ersetzt.

