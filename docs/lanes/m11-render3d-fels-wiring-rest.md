# Lane m11-render3d-fels-wiring-rest

Fortsetzung der Lane m11-render3d-fels-wiring, die nach Abschlussbudget nur K1+K2
fertigstellte (lane-done 06:20:10, Merge 6649561e in main 06:23:58; K3-Halbearbeit
da3c73db zurückgerollt — K2-Stand **5463dab2 ist die Basis**). Restpunkte stehen in
`docs/lanes/m11-render3d-fels-wiring.md` (Kapitel „Offene Restpunkte“). NICHT neu
vermessen: die K1-Probe (ebcfc41f, `scripts/m11-fels-wiring-probe.mjs`) wird
wiederverwendet (`--tag=nachher`, Seed fix). Gates G1–G5 der Lane-Doku fels-wiring
sind die Tore.

**Karten:** #25142 K1 N-Kronen-Geometrie-Bug · #25143 K2 Band-Tints + Jitter/Licht ·
#25144 K2b Fels-Wandtextur · #25145 K3 Geröll-Props Wandfuß · #25146 K4 AD-Abnahme.

## Merge-Status (REBASE-PFLICHT geprüft, vor dem ersten worldfield-Edit)

- K2-Basis **5463dab2 ist Vorfahre von HEAD** (`git merge-base --is-ancestor` rc=0)
  → `after` entriegelt, kein Rebase nötig.
- `m11-render3d-kulisse-fix-sued` ist **NICHT auf main** (`git merge-base --is-ancestor`
  rc=1; Lane intern abgeschlossen a28434b1, Merge steht aus). Gemäß REBASE-PFLICHT
  wird deren unveröffentlichter worldfield.ts-Stand NICHT genutzt (keine Doppelarbeit,
  kein merge/rebase per Parallel-Lane-Regeln). Diese Lane arbeitet auf dem
  fels-wiring-K2-Stand; der kulisse-fix-sued-Merge-Job löst worldfield.ts-Konflikte
  beim Merge. Dessen Gates G1–G6 betreffen seine eigene Branch-Basis — hier nicht
  messbar, Erhalt-Pflicht wird im Merge geprüft (dokumentiert, nicht heimlich ignoriert).
- `m11-render3d-geroell-bindung` **IST auf main** (PROP_GLB_BINDINGS moor_geroell_*
  966/994 Tris verfügbar, K3 prüfbar).
- `m11-assets-fels-wandtextur` **IST auf main** (K4-Handover #23833, finale Textur
  v3-aa5b-fix AD 4/5).

## K2b-Check beim Start (Briefing-Zusatz 2026-11-30T07:15Z)

kulisse-fix-sued übernimmt die Wandtextur-Integration NICHT: deren worldfield-Diff
(main…045efc54, +311 Zeilen) berührt Sued-Bäume/Kulisse, keine Wandtextur (keine
Änderung an public/v2/textures, kein fels-wandtextur-Bezug im Diff). Argus 8a9dac
bestätigt K2b als K2b „im wartenden fels-wiring-rest“. → **K2b wird ausgeführt.**
Backlog #23834 (v3-Restpolitur) gehört NICHT zu dieser Lane.

## K1 — N-Kronen-Geometrie-Bug (#25142)

Befund aus K2-Review (Restpunkt 2): die Krone der N-Wand (axis-"z"-Zweig in
`buildBarrierGeometry`) ist ein VERTIKALES Quad in der Wandebene (extends entlang
x, alle Ecken z=at) statt einer horizontalen Krone nach außen — gleiches Muster im
z-Backdrop-Zweig. Fix: Kronen-Quad im axis-"z"-Zweig erstreckt sich in z
(z + outward·CROWN), Windung/Ansicht wie axis-"x" (oben sichtbar).

## K2 — Band-Tints Fuß/Krone + Jitter/Licht (#25143)

- Band-Tints aus `ROCK_WALL_BANDS` (assets/world/rock-set.ts): crown mossDark
  (PAL 29) α 0.08, foot nightDeep (PAL 1) α 0.10 — Hex per Template injiziert.
- Fuß-Messdefinition (Probe): hMax-Scan an der Wandebene (±0.1 statt 1.2 m innen)
  — die Terrainkante verdeckt sonst das Fuß-Band an O (Restpunkt 1).
- Jitter: Vertex-Versatz nur nach außen/Y (BARRIER_REACH_GAP_M-Pin unverletzt).
- Licht: ROCK_LIGHT_RAMP gegen G4/G5 verbindlich gemessen; West-G1 (0.025 < 0.04,
  Nebel/Streifblick) wird per AD-Sicht bewertet, nicht per Messloop (Restpunkt 1).

## K2b — Fels-Wandtextur (#25144, K4-Handover #23833)

Finale Textur `~/games/.evidence/m11-assets-fels-wandtextur/v3-aa5b-fix.png`
(AD PASS 4/5) → `public/v2/textures/fels-wandtextur.png`. Integration in
worldfield.ts: Wand-Körper (uRockWall-Sampler) triplanar, V-Achse = Welthöhe
(Schichten horizontal), 32 Texel/m (512 px Tile = 16 m), Krone = oberste ~15 %
Moos/Gras-Tint (PAL 29 via ROCK_WALL_BANDS), AO-Band unterste ~5 % zweistufig
(α 0.47/0.55). Bis zum Ladungs-Abschluss (TextureLoader, async) läuft der
K2-Stand bitgleich weiter (uRockWallMix 0 → fels_basis-Kachel).

## K3 — Geröll-Props an echten Wandfuß (#25145)

Vertrag aus m11-render3d-geroell-bindung (teamchat 3d80dc/70da0c): die Bindungen
moor_geroell_steine/-platte (966/994 Tris) ersetzen die EXTRAS-Übergangs-Ring-
platzierung. **Achtung:** die EXTRAS-Liste/PROP_GLB_EXTRAS liegt in
`src/render3d/propsGltf.ts` — NICHT in dieser Area (Claim
m11-render3d-propsgltf-anker-jitter). Falls der Eintrag dort nötig ist: blocked
melden statt fremd claimen. → Stand s. u.

## K4 — AD-Abnahme (#25146)

art-director ≥ 4/5 gegen ZIELBILD (skill scene-review-vs-target), inkl. Kacheln-
Re-Abnahme (fels-tex-Stand 05:27Z „gestreifte Tapete“ muss überholt sein),
Kontaktbögen je Wandseite vor/nach → shots/abnahme/m11-fels-wiring-rest-*.png.

## ERHALT-Pfllicht (geprüft am Ende)

- boden-flatgreen Pin: litHighpass ≥ 10,0 (K4) — Boden-Pfad bitgleich hinter dem
  Rock-Return (Reihenfolge-Pin tests/render3d-fels-wiring.test.ts).
- fels-wiring Fels-Material-Pins (6 Tests) grün.
- BARRIER_REACH_GAP_M unverletzt (Jitter nur nach außen/Y).

## Belege

- `~/games/.evidence/m11-render3d-fels-wiring-rest/` (Probe-JSON/PNGs je Karte)
- Abnahme-Bilder: `shots/abnahme/m11-fels-wiring-rest-*.png` (git)
