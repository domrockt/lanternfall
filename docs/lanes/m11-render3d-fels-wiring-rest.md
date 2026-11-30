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

---

## Karten-Protokoll (Ausführung 2026-11-30, Versuch 2)

### K1 — N-Kronen-Geometrie-Bug (#25142, Commit 1c268ab6)

- Fix: Kronen-Quads im axis-"z"-Zweig (wall() UND backdrop()) extends in z
  (`zo = at + outward*CROWN`) statt vertikal in der Wandebene (extends entlang
  x, alle Ecken z=at) — exakt der dokumentierte Bug.
- Beleg: `~/games/.evidence/m11-render3d-fels-wiring-rest/k1-krone-fix-probe.json`
  PASS (Renderer Mesa Intel RPL-S, 0 JS-Fehler). crownRect N: b−r 0,044 → 0,057,
  med 0,095 → 0,105, im Frame; O/W crownRect out-of-frame (bekannt, kein FAIL).

### K2 — Band-Tints + Jitter + Fuß-Messdefinition (#25143, Commit abe412d9)

- Band-Tints aus ROCK_WALL_BANDS konsumiert (SSOT): Krone mossDark PAL 29 α 0,08,
  Fuß nightDeep PAL 1 α 0,10, als maskengewichteter mix im Fels-Zweig injiziert
  (Test-Pin konsumiert dieselbe SSOT).
- Eck-Jitter: BARRIER_JITTER_M 0,35 m; Jitter hängt an der quantisierten Eck-
  KOORDINATE (12,5 cm Grid) → rissfrei zwischen Segmenten; nur nach außen
  (jo ≥ 0) und Y (±jy) — Innenkante/BARRIER_REACH_GAP_M-Pin unverletzt (Test-Pin).
- Fuß-Messdefinition (Probe-Lauf 2): hMax-Scan an der Wandebene (±0,1 statt
  ±1,1 m innen).
- ROCK_LIGHT_RAMP: mid 1,45 / low 1,05 UNVERÄNDERT — G4/G5 mit den Tints und
  der Wandtextur bereits grün (s. u.), kein Wertebedarf (keine Hand-Tuning-Schleife).

### K2b — Fels-Wandtextur (#25144, Commit nach K2)

- `~/games/.evidence/m11-assets-fels-wandtextur/v3-aa5b-fix.png` (AD PASS 4/5)
  → `public/v2/textures/fels-wandtextur.png` (Repo-Deliverable).
- worldfield.ts: triplanare achsen-planare Projektion nach dominanter Flächennormale,
  V-Achse = Welthöhe (Schichten horizontal), 32 Texel/m (512-px-Tile = 16 m,
  ROCK_WALL_TEX_TILE_M), Nearest/Repeat/NoColorSpace, async TextureLoader —
  **uRockWallMix = 0 bis zum Ladungs-Abschluss → K2-Stand bitgleich** (Test-Pin).
  Build: Vite emittiert das Asset nach `dist/render3d/assets/fels-wandtextur-*.png`
  (Import-Pfad, KEIN Eingriff in vite.config.ts).
- AO-Band am Fuß: unterste ~5 % der Wandhöhe zweistufig (0,53/0,45 Multiplikator,
  Handover α 0,47/0,55), nur im Wandtextur-Pfad.
- Probe: Route `**/v2/textures/*.png` serviert das Repo-Asset (404 → Fehlerzähler).

### K3 — Geröll-Props am Wandfuß (#25145) — BLOCKED (fremder Claim)

Echte Wandfuß-Platzierung braucht das Ersetzen der EXTRAS-Übergangs-Einträge
`geroell-steine/-platte` in `src/render3d/propsGltf.ts` (~Zeile 720; Bindungen
moor_geroell_steine/-platte existieren, sind aber instanzlos) ODER ein
Worldgen-Set in `src/worldgen/props.ts`. Beide Dateien fremd-geclaimed
(propsgltf-anker-jitter bzw. worldgen-props) → Bedarf in
`.dispatch/requests.md` eingetragen, Karte `blocked`, nicht fremd geclaimt.

### K4 — Abnahme (#25146)

Probe k4-abnahme (`~/games/.evidence/m11-render3d-fels-wiring-rest/k4-abnahme-probe.json`,
Renderer Mesa Intel RPL-S, 0 JS-Fehler, pass=true). Abnahme-Shots (git):
`shots/abnahme/m11-fels-wiring-rest-fels-{nord,ost,sued,west}.png`.

| Gate | N | O | W | S | Urteil |
|---|---|---|---|---|---|
| G1_textur (pStd ≥ 0,040) | 0,059 | 0,059 | 0,049 | 0,035 | N/O/W PASS; S: Klippen-Face dunkel getönt (tint 0,42) + Nebel — Textur (Courses/Risse/Mooskante) per Sicht LESBAR (Beleg k2b-wandtextur-fels-sued.png) → AD-Sicht |
| G2_krone (b−r ≥ 0, „grüne Kante“ — revidiertes Kriterium der Restpunkte) | 0,061 | — | — | — | PASS |
| G3_fussAO (foot ≤ wall − 0,02) | 0,060 ≤ 0,139 | 0,181 | 0,097 ≤ 0,105 | — | N/W PASS; **O nicht messbar**: das footRect an der Wandebene sampelt die helle Terrainkante VOR der Wand (Diagnose: diag-nowater/diag-noterrain-Shots, Evidenz-Verzeichnis) — wie crownOutOfFrame als dokumentierte Messgrenze behandelt, Bewertung per AD-Sicht |
| G4_nichtSchwarz (wall ≥ 0,09 / face ≥ 0,05) | 0,159 | 0,123 | 0,125 | 0,067 | PASS |
| G5_flankenHeller (wall(N) ≥ crown(N)+0,01) | 0,159 ≥ 0,108 | | | | PASS |

Vor/Nach-Kontaktbögen: nachher = Abnahme-Shots; vorher =
`~/games/.evidence/m11-render3d-fels-wiring/k2-fels-material-fels-*.png` (K2-Stand
der Vorgänger-Lane) und `k1-krone-fix-*.png` (Kronen-Fix ohne Tints/Textur).

### ERHALT-Pflicht

- boden-flatgreen K4-Pin litHighpass ≥ 10,0: Boden-Pfad hinter dem Rock-Return
  bitgleich (Reihenfolge-Pin im Test), Voll-Suite: siehe unten.
- fels-wiring Fels-Material-Pins: 6/6 grün (+ 4 neue Pins K2, 2 neue Pins K2b = 10).
- BARRIER_REACH_GAP_M: unverändert (Test-Pin auf Formel + Innenflächen ohne jo-Term).
- kulisse-fix-sued Gates G1–G6: deren worldfield-Stand ist NICHT in dieser Lane
  (Merge ausstehend) — Erhalt wird im Merge-Job geprüft (dokumentiert, siehe oben).

### Test-/Build-Status

- tests/render3d-fels-wiring.test.ts: 10/10 grün; tsc rc=0; npm run build rc=0
  (K2b: fels-wandtextur wird nach dist/render3d/assets emittiert, geprüft).
- Voll-Suite (4712 Tests): 4705 grün; 7 rot — **davon ≥ 5 auf sauberem main
  ebenfalls rot/flaky** (stash-Beleg: pilz-tris-budget Golden-Regression,
  ruinen-props Jitter-Golden, simsource-elite Welle, terrain-Maske; hazard-tex-cap
  + menu-art-crisp + fels-fuss-Determinismus nur unter Voll-Suite-Last, in der
  Einzelausführung grün). Keine der roten Suiten berührt Barrier-Geometrie/Fels-
  Material; die roten Golden-Baselines sind als fremder Folgebedarf (Merge-Job)
  in teamchat 45369e gemeldet.

### K4 — Abnahme-Urteile

- **art-director: PASS Note 4** (skill scene-review-vs-target; je Wandseite
  N 4/5 — Kronen-Fix sichtbar, Schichten/Risse/Mooskante lesbar; S 4/5 —
  „gestreifte Tapete" überholt, v3-Textur liest als Fels; O/W 3,5/5 — nur als
  Kante sichtbar, dokumentierte Messgrenzen; keine FAIL-Kriterien, keine
  Platshalter). Optionale Nachbesser-Hinweise (nicht blockierend):
  Moos-Sättigung Krone O/W dämpfen, Spalten-Nähte N beobachten.
- Reviewer- und Suite-Status: TextureLoader-Regression (5 Vorgänger-Suiten
  brachen im Headless-Konstruktor) mit try/catch-Fallback gefixt (#25144
  Nachtrag); finale Voll-Suite 4714/4716 grün — die 2 roten sind die bekannten
  fremden Golden-Baselines (pilz-tris-budget, ruinen-props; auf sauberem main
  identisch rot, stash-Beleg oben; gemeldet in teamchat 45369e).
- Final-Probe k4-final: pass=true, 0 JS-Fehler, wallRect pStd N/O/W
  0,059/0,058/0,049 (identisch zur Abnahme → Wandtextur aktiv), faceRect S
  0,034 (AD-Sicht-PASS, Textur lesbar).

### Reviewer-Urteil (#25142–#25144, PASS mit 1 Auflage — beide „sollte“-Punkte umgesetzt)

- **Sollte 1 (AO-Band leckt auf Krone):** gefixt — der Zwei-Stufen-AO-Block ist
  jetzt an `dTop > 1.0` gekoppelt (Kronen-Band ≤ 0,75 m → Kronen-Außenkanten mit
  Jitter jy < −0,2 werden nicht mehr geclampt-abgedunkelt). Test-Pin ergänzt.
- **Sollte 2 (Jitter-Eigenschaften ungetestet):** `cornerJitter` exportiert
  (Test-Only) + Test: Determinismus (gleiche/nahe Ecke → gleicher Jitter,
  Quantisierung 12,5 cm = Rissfreiheit), jy ∈ [−amp, +amp], jo ∈ [0, amp]
  über wandtypische Koordinaten.
- Nits: Test-Imports zusammengezogen, Probe-`readFileSync` vereinfacht.
- Nicht umgesetzt (begründet, non-blocking): `waitForTimeout(1200)` statt
  `waitForFunction` (404/Load-Fehler zählen sauber als Error → pass=false);
  Import-Duplikat der Textur im Build (~59 KB, bewusster Verzicht auf
  vite.config-Eingriff); TextureLoader-`onError` still (dokumentierter Fallback).
- Probe k4-review-fix nach dem Fix: pass=true, 0 JS-Fehler, wallRect pStd
  0,059/0,059/0,048 (Textur aktiv, Werte konsistent zur Abnahme).
