# Lane m11-render3d-sight-hidehero

Bedarf (requests.md 2026-11-30, aus Lane m11-render3d-wisp-ruinen-anker K4 /
Offener Punkt 1): Der sight-lookat-Hook framet das Ziel-Prop korrekt, aber der
Held (Billboard am Sicht-Anker) verdeckt den Ankerpunkt im Closeup —
AD-FAIL 2/5 auf dem Kontaktbogen "Prop + Effekt" (3 Framing-Versuche dort
dokumentiert). Diese Lane: den Held im Sight-/Probe-Pfad versteckbar machen
(?sightHideHero=1), Spielverhalten unverändert.

Karten: #24193 K1 Vorher-Beleg · #24194 K2 Option · #24195 K3 Nachher + Tests.
Commits: a53f5c0e (K1), 15a3671a (K2).

## K2 — ?sightHideHero=1 (#24194, Commit 15a3671a)

`src/render3d/main.ts` (Claim, hero.ts NICHT angefasst):

- **Option:** `?sightHideHero=1` (URL) / `RendererOptions.sightHideHero`
  (programmatisch) / Probe-API `sight.setHideHero(true)` + `sight.hideHero()`.
  Reine Helfer exportiert: `sightHideHeroEnabled` (URL-Param ODER Option),
  `sightHeroVisibleForCamera` (Hide wirkt NUR an der Sight-Kamera closeup).
- **Frame-Loop:** direkt nach `heroLayer.update(...)` (das je Frame
  mesh/shadow.visible=true setzt) — mit Option + closeup werden mesh+shadow
  des aktiven HeroBillboards unsichtbar gesetzt. Kein Zustands-Leak
  (update() setzt je Frame neu), kein Umbau der Kamera-Pipeline, Sim/Pickups/
  Kampf unberührt; Spiel-Kamera (game) und Welt-Kameras zeigen den Held
  WEITERHIN — auch mit Option.
- **Hero-Hook** (`__lf3d.kamera.hero()`) meldet zusätzlich `visible`
  (Probe-Abgleich „Option wirkt“).
- Default (ohne Option) bitgleich: Helfer-Pins (K3-Tests) + Vorgänger-Suiten
  grün (sight-lookat 12, wisp-ruinen-anker 5) + tsc rc=0, build rc=0.

## K3 — Nachher-Probe + Test-Pins + Kontaktbogen (#24195)

Probe: `scripts/m11-sight-hidehero-probe.mjs --label nachher --hide 1`
(dasselbe eingefrorene Skript, derselbe Seed, EIN Frame je Anker):

| Anker | heroCoverPct vorher → nachher | visible (Hook) | removedPct (Pixel) |
|---|---|---|---|
| ruin_well | 54.37 % → **0 %** | false | 13.16 % |
| ruin_statue | 56.10 % → **0 %** | false | 1.85 % |
| ruin_fallen_arch | 54.00 % → **0 %** | false | 14.62 % |
| ruin_stairs | 54.76 % → **0 %** | false | 23.44 % |

- **Überdeckung 54,0–56,1 % → 0 %** (Held im Sight-Belegframe unsichtbar,
  Gate: exakt 0). `removedPct` = |hide OFF − hide ON| im Anker-Fenster
  (zwei Frames desselben Pages — Laterne/Glow/Terrain identisch): die
  entfernten Pixel SIND der ehemaligen Held-Überdeckung → „Option wirkt“.
- **Geometrie bitgleich:** heightFrac je Anker vorher/nachher
  bitgleich (0.39327 / 0.39947 / 0.39191 / 0.39466) — die Kamera-/Anker-Mathematik
  ist von der Option unberührt; Anker→Cluster-Band unverletzt (0.355/0.481/
  0.418/0.338 m, Gate ±0.001).
- Tests: `tests/render3d-sight-hidehero.test.ts` (7 Pins): Options-Pin
  (nur exakt „1“/true, Default aus), Kamera-Pin (nur closeup versteckt,
  game/overview/shore/ground zeigen den Held weiterhin — Default bitgleich).
- Suite 4575/4575 grün (447 Dateien inkl. Vorgänger-Suiten), tsc rc=0,
  build rc=0, 0 JS-Fehler (RPL-S).
- Abnahme-Bilder: `shots/abnahme/m11-sight-hidehero-nachher-*.png` +
  `m11-sight-hidehero-nachher-kontaktbogen.png` (2×2, nearest) — alle 4
  Ruinen-Props ohne Held-Verdeckung erkennbar (die schwebende Laternen-Kugel
  bleibt — Licht-Ebene, bewusst unverändert).
- Belege: `~/games/.evidence/m11-render3d-sight-hidehero/sight-hidehero-nachher.json`.

## AD-Urteil Nachher-Kontaktbogen (Subagent, 2026-11-30)

**FAIL ≈ 3/5** — aber mit klarer Trennung:

- **Kern-Fix dieser Lane: gelungen.** „Der Kern-Fix der Lane (verdeckender
  Held weg) ist sauber gelungen“ — Kriterium c (kein verdeckender Held) in
  allen 4 Shots erfüllt; Brunnen-/Statuen-Geometrie und Licht als
  Belegshot-Qualität ok.
- **Muss/Nachbessern — betrifft NICHT diese Lane (details.ts/Licht, fremd):**
  1. ruin_stairs: großer opaker türkiser Quader am Treppenfuß (verdacht:
     Wisp-Billboard in Nahaufnahme bzw. WISP-VERT-Form — liest sich als
     Platzhalter) — Muss.
  2. Wisp-Sichtbarkeit/-Farbe an allen 4 Ankern (teal, klein + glimmernd;
     an Brunnen/Bogen im Frame fehlend, an der Statue weiß-blau statt türkis).
  3. Bogen: Laternen-Kugel sitzt auf der Bogenkrone (Laternen-Position =
     Sim-Spieler, bewusst unverändert in dieser Lane).
- Konsequenz: Karte #24195 bleibt **blocked** (Grund s. Board) — die AD-Musts
  liegen in der Wisp-/details.ts-Schicht (fremd-Claim); Bedarf wird über
  Team-Kanal an art-producer/AD gemeldet. Die technischen AKs dieser Lane
  (0 % Überdeckung, Band, Tests, Bitgleichheit, build) sind erfüllt und
  committet.

## Offene Punkte

1. **AD-Musts Wisp-Darstellung in Nahaufnahme** (s. AD-Urteil) — Hebel liegt
   bei details.ts (WISP-Formen/Alpha/Tint) bzw. Licht-Ebene; NICHT main.ts.
   Der beweiskräftige Ruinen-Kontaktbogen für #23725 (wisp-ruinen-anker)
   hängt daran; das Framing-Rezept dieser Lane (setLookAt-Rezept + Held
   verstecken via ?sightHideHero=1) steht bereit und ist reproduzierbar.
2. K3-Probe-Iterationen: 2 weitere Edits nach dem Freeze (sichtbar-Flag aus
   dem Hook übernehmen; sonst nichts).


## K1 — Vorher-Beleg (#24193)

Probe: `scripts/m11-sight-hidehero-probe.mjs --label vorher` (OHNE flock — nur
Screenshots/Geometrie, keine FPS). **Eingefroren nach Supervisor-Steuerung**
(Seed fix, EIN Frame je Anker, roher Messwert, kein Route-Mocking):

- Setup: Mock-Entry `?res=host&mock=1` (deterministisch), `sight.setPose`
  am LOOK-AT-ZIEL − 1 m kameraseitig (dieselbe Quelle wie die Kamera —
  samples; die ruinAnchors-Koordinaten des details-Layers weichen davon
  ~2,5 m ab, erster Setup-Versuch lieferte den Held am Bildrand statt am
  Anker), closeup + `sight.setLookAt(Rezept)`.
- Rezept-Mapping gepinnt (PROP_GLB_BINDINGS): ruin_statue→ruinen-statue,
  ruin_well→ruinen-brunnen, ruin_stairs→ruinen-treppe,
  ruin_fallen_arch→ruinen-bogen-gestuerzt. (Die Vorher-Lane rief setLookAt
  mit der TypeId auf — löste zu null auf → Kamera blieb auf der Spieler-Pose;
  das war ihr Framing-Fehler.)
- **Messwert (gepinnt):** Held-Überdeckung des Anker-Fensters in % —
  HeroBillboard-Quad (1×1, uniform skaliert → quadratisch, Seite
  s = heightFrac × 720 px aus dem kamera.hero()-Hook) mittig im Frame,
  Anker-Fenster = zentrales 512×288 (40 % × 40 % von 1280×720);
  heroCoverPct = Fläche(Quad ∩ Fenster) / Fensterfläche × 100.

**Ergebnis Vorher (Seed fix, 1 Frame je Anker):**

| Anker | Rezept | heightFrac | heroCoverPct |
|---|---|---|---|
| ruin_well | ruinen-brunnen | 0.393 | **54.37 %** |
| ruin_statue | ruinen-statue | 0.399 | **56.10 %** |
| ruin_fallen_arch | ruinen-bogen-gestuerzt | 0.392 | **54.00 %** |
| ruin_stairs | ruinen-treppe | 0.395 | **54.76 %** |

Der Held (+ Laternen-Glow) verdeckt in allen 4 Closeups die Anker-Mitte —
deckt den AD-Befund („Held verdeckt den Ankerpunkt", Ruine nicht erkennbar).

- Anker→Cluster-Zentrum bitgleich zur Vorher-Lane (wisp-ruinen-anker-after.json):
  0.355 / 0.481 / 0.418 / 0.338 m — Band „0,34–0,48 m" unverändert (Gate:
  Bitgleichheit ±0.001 m).
- Renderer: ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) —
  kein SwiftShader. 0 JS-Fehler.
- Belege: `~/games/.evidence/m11-render3d-sight-hidehero/sight-hidehero-vorher.json`
  + Belegframes/Zooms im selben Verzeichnis.
- Abnahme-Bilder (git): `shots/abnahme/m11-sight-hidehero-vorher-<typ>.png`,
  `-<typ>-zoom.png` (3× nearest) + `m11-sight-hidehero-vorher-kontaktbogen.png`
  (2×2, nearest).

Probe-Iterationen (ehrlich): 4 Edits am Skript vor dem ersten grünen Lauf
(2 Hook-Pfad-Bugs — Hero-Hook lebt im kamera-Namespace, Fenster-Args —,
1 Gate-Pin auf Bitgleichheit statt Rundungsband, 1 Pose-Quelle auf das
Look-at-Ziel). Danach eingefroren; der Lauf ist deterministisch reproduzierbar.
