# Lane m11-assets-mira-albedo — Mira Albedo-Retouch am v5-Sheet (Karte #15916)

Stand: 2026-11-29. Worktree `/home/ai/games/lf-lanes/m11-assets-mira-albedo` (Branch
`m11-assets-mira-albedo`). Owner: asset-smith (Retouch), Kontrolleur: art-director.
Briefing: Backlog-Karte **#15916 (m11-mira-albedo-skin-patch)** — Folge aus `m11-assets-figures-r3`
und Lane `m11-assets-mira-rerender` (Merge 5861731a, K3-Urteil FAIL 3/5).

## Kontext (belegt, nicht neu prüft)

- Haut-FAILs (Salmon-Patches, Sprenkel) sind über 4 Rezept-Varianten (v1–v5) prompt-resistent —
  der Defekt sitzt im Render-/Finish-Pass, nicht im Prompt. Kontrolleur-Entscheidung der Mira-Lane:
  **kein Re-Render, gezielte Albedo-Retouch** (siehe `docs/lanes/m11-assets-mira-rerender.md` K3,
  Zeilen 76–82).
- **Basis ist das v5-Sheet** (Schmiede-Job `20261129-050212-mira-cd18`,
  `~/games/.evidence/m11-assets-mira-rerender/mira_albedo.png`, 2224×2224 RGBA = 8 dirs × 8 frames
  à 278 px) — NICHT das v4-Sheet; v5 ist in allen übrigen Kriterien PASS.
- Retouch-Scope = exakt die 4 im art-director-Urteil benannten Punkte:
  1. Rosa Wangenfleck (diag-Reihe, alle Frames) → Hautbasiston.
  2. Lachsfarbener Streifen über dem Stiefschaft (front + letzte Reihe) → Haut-/Stiefelton.
  3. Braune Kontaminationspixel + graue Rand-Sprenkel auf Handrücken (Side-Reihe) entfernen.
  4. Side-Auge: 1–2 px nachzeichnen, lesbar im 56-px-Sim (Kriterium 2b).
- Alles andere unangetastet (Kriterien 1/2a/3d/4 sind PASS — keine Verbesserungen über das Ziel hinaus).
- Außerhalb des Jobs: Sheet-px-Drift (278 statt 512) ist Lead-/Infra-Hebel
  (`sheet_post.py`/`blender_pixel_sheet.py`, Eskalation läuft bei Vera) — hier nicht gefixt.

## Bind-Pfad (verifiziert, K4-Pflichtpunkt)

- `public/v2/figures/**` existiert auf diesem Stand **nicht** — geladen wird dort nichts.
- Tatsächlicher Stand der Kette: Bosse laden Atlanten aus `public/v2/bosses/<id>/` via
  `loadBossTextures("/v2/bosses/")` (`src/render3d/bosses.ts`); Gegner nutzen den prozeduralen
  Atlas (`src/render3d/sprites.ts`, `makeEnemyAtlas`); der **Spieler** läuft im Render-3D-Pfad
  bisher nur als Anker (`sim.playerX/Z`) ohne Figuren-Sheet.
- Damit gibt es aktuell **keinen Bind-Pfad, der das Figuren-Sheet lädt**. Das retouchierte Sheet
  wird als Mira-Deliverable nach `public/v2/figures/mira/` abgelegt (`mira_albedo.png` + `mira.json`),
  damit die spätere Bind-Lane (billboards.ts/Atlas-Kette, fremde Dateien) es anbinden kann.
  Keine fremden Dateien (billboards.ts/Atlanten) angefasst.

## K1 — Retouch (asset-smith)

Retouch-Skript deterministisch (`~/tmp/m11-assets-mira-albedo/retouch.py`, nicht im Worktree),
Inpainting aus der lokalen Original-Umgebung, Konturfarben (6,7,12)/(43,20,16) nie angetastet.
Defektanalyse: Salmon-Defektfarbe durchgehend exakt (255,138,107); Hand-Kontamination Brauntöne
(168,74,33)/(207,107,38) + Grau (107,124,134)/(143,160,166)/(78,95,110) im Weiß-Kontext.

| Punkt | Fix | Geänderte px |
|---|---|---|
| 3a Wangenfleck (diag-Reihe + front) | Salmon im Hautkontext → Hautbasiston | 2.790 |
| 3b Stiefel-Salmon-Streifen (front + letzte Reihe, y 185–226) | Salmon im Beinband → umgebender Ton | 3.136 |
| 3c Handrücken-Kontamination (rows 2+6, y≥112) | Braun/Grau im Weiß-Kontext → Hautton, 2 Pässe | 338 |
| 2b Side-Auge | row2: Iris über Mund-Anker (fast-schwarz + Glanzpunkt); row6: 4×5-Auge an Hautkante/Haaransatz | 499 |

Gesamt ~3.631 px von 2224×2224×64 Zellen; Alpha-Differenzen = 0; Sheet-Vertrag intakt
(2224×2224 RGBA, 8 dirs × 8 frames à 278 px). Befund der Analyse: row 6 ist **kein** Spiegel
von row 2 (verifiziert) — beide Side-Reihen separat behandelt. Sheet-px-Drift (278 statt 512)
unangetastet (Lead-/Infra-Hebel).

Belege Vorher/Nachher: `~/games/.evidence/m11-assets-mira-albedo/before-*.png` / `after-*.png`,
`contact-before-after-rows-0-1-2-6-7@2x.png` (alle 64 Zellen der betroffenen Reihen),
`after-eyes-zoom.png`, `retouch-overlay.png`.

## K2 — Probe/Belege

- Probe `node scripts/m11-mira-figures-probe.mjs ~/games/.evidence/m11-assets-mira-albedo/job-patched`
  → **rc=0**, „OK: 5 View-Shots + Kontakt-Bogen in shots/" (Outputs `shots/m11-assets-mira-*`,
  Kopien im Evidence-Dir).
- Rezept-Pin `tests/mira-figures.test.ts` **5/5 grün** (Rezept v5 unverändert — nur Sheet gepatcht).
- Suite: 3281/3282 PASS; einziger FAIL `tests/sim-parity-guard.test.ts` = Temp-Kollision im geteilten
  `~/tmp/m11-sim-parity-guard/` (ENOENT auf Dump-File, Parallel-Lane), Einzellauf danach **1/1 PASS** —
  Flaky, nicht änderungsbedingt (Änderung ist rein Asset-/Doku-seitig).
- `npm run build` rc=0.
- Deliverable: `public/v2/figures/mira/mira_albedo.png` + `mira.json` (siehe Bind-Pfad oben).

## K3 — art-director-Abnahme

**Runde 1: FAIL — Note 3/5** (art-director, 2026-11-29; Prüfmaterial inkl. Zooms in
`~/games/.evidence/m11-assets-mira-albedo/k3check/`).

| Kriterium | Urteil | Befund |
|---|---|---|
| 3a Wangenfleck diag | **PASS** | Salmon im Gesicht 88 → ~3 px/Frame |
| 3b Stiefel front + letzte Reihe | **FAIL (teilw.)** | Row 0 117→5 px, aber Reste: row 7 f0 ~98 px (Zehen-Cluster), row 6 f0 63 px, row 1 46 px (Schienbein, gar nicht angefasst) |
| 3c Hand-Kontamination Side | **PASS** | braune Streifen weg, Hautpartie sauber |
| 2b Side-Auge @56 px | **FAIL** | 4×5-px-Auge stirbt im 56-px-Downsample (f≈4,964) — „kann das Kriterium rechnerisch nie erfüllen" |
| 1/2a/3d/4 unverändert | **PASS** | rows 3–5 Diff 0–5 px, Konturen/Palette/Stipple intakt |
| Keine neuen Defekte | **FAIL** | **Regression:** Front-Mundlinie + Brauen-Akzent (original Salmon-Farbe) wurden mit-geinpaintet |

Lehren aus Runde 1: Salmon (255,138,107) ist im Sheet zugleich legitime Haar-/Umhang-/Schnallen-
Highlight-Farbe → lagebasierte Ersetzung ist Pflicht; Gesichts-Akzente (Mund/Braue) wurden in
dieser Farbe gezeichnet und müssen in der Lippen-Familie (122,31,46) statt Salmon zurückkommen.
Side-Auge: für das 56-px-Zielfenster entwerfen (Verifikation gegen die exakte Probe-Sampling-Logik),
nicht nur auf Sheet-Ebene zeichnen.

**Nach-Iteration (Runde 2, letzte erlaubte):** läuft — Fix 1 Mund/Braue (Lippen-Familie, Formvorlage
v5-Basis), Fix 2 Stiefel-Reste (art-director-Koordinaten rows 0/1/6/7), Fix 3 Side-Auge mit
56-px-Sampling-Verifikation. Ergebnis + ggf. Runde-2-Urteil folgen unten.

(Runde 2: Platzhalter.)

## K4 — Fazit

(Platzhalter.)
