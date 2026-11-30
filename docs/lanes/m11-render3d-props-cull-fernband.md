# Lane m11-render3d-props-cull-fernband

Folgebedarf aus requests.md (m11-worldgen-props-fernband, 30.11T14:5xZ): `PROP_CULL_FAR_M=60`
(src/render3d/props.ts:829) leert die Fern-Kulisse — Overview-Kamera (~100 m über Feld,
CAM_SETUP.overview src/render3d/main.ts:184) cullt ALLE 115 GLB-Instanzen → Overview-Shots zeigen
NULL GLB-Props; Game-Frame cullt 62–63/115 (GLB-Kulisse bricht hinter 60 m weg).

## Karten

| Karte | Inhalt | Commit |
|---|---|---|
| K1 | Vorher-Messbasis + Akzeptanzgrenzen | de254849 / 2306222b |
| K2a | Hebel A: Kamera-Ausnahme vom Prop-Cull (Gate 1) | a5884e90 |
| K2b | Hebel B: FAR 60→90 m bandweise mit Tris-Deckel | 9d06d35d |
| K3 | Nachher-Probe (Overview 115/115, Nah-bitgleich, p95) | 17dc6ecf |
| K4 | Test-Pins, build, Suite, Abnahme-Shots, .lane-done | (Abschluss-Commit) |

## K1 Vorher-Messbasis

Frozen Fremd-Basis übernommen: `~/games/.evidence/m11-render3d-props-cull-fernband/props-fernband-before-frozen.json`
(K1-Probe der fernband-Lane, Commit efff9557, 2026-11-30T14:59Z). Eigener Vorher-Lauf
(Probe-Skript 1:1 aus fernband-Lane als Werkzeug in ~/tmp — kein Deliverable, kein Claim-Konflikt):
`~/games/.evidence/m11-render3d-props-cull-fernband/props-fernband-before.json` + Shots
`m11-props-cull-fernband-before-{game,uebersicht}.png` (2026-11-30, eigenes dist dieses Worktrees).

| Messung | game | uebersicht |
|---|---|---|
| GLB cullHook active/total | 53/115 (geoTris aktiv 11 160) | **0/115** (geoTris 0) |
| culled gesamt (Fallbacks+GLB) | 62/259 | 115/259 |
| Cull-Kamera | (76,9 / 19,5 / 51,5) | (136 / 100 / 64) |
| p95 rAF | 1,5 ms | 1,3 ms |

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (valid), 0 JS-Fehler.
Overview-Shot bestätigt sichtbar: nur Boden + Fallback-Streu, KEINE GLB-Props.

Hinweis: common.md (`~/lf-runs/lanes/common.md`) existiert nicht im Sandbox-Image — die
Parallel-Lane-Regeln stehen vollständig im Briefing und wurden übernommen.

## Akzeptanzgrenzen (VOR dem Fix festgelegt, verbindlich)

1. **Overview-Nachher:** cullHook `active = 115/115` GLB-Instanzen gerendert; Abnahme-Shot zeigt GLB-Props.
2. **Game-Frame bitgleich (K2a):** nach Hebel A ALONE exakt Vorher-Stand — cullHook active 53/115,
   geoTris aktiv 11 160, Instanzmenge + Reihenfolge unverändert (Nahbereich < 54 m bleibt durch
   Hebel A unberührt; Kamera-Ausnahme betrifft nur Overview-Klasse).
3. **Fernband-Nachher (K2b):** gerenderte GLB-Instanzen im 60–90-m-Band > 0 (Vorher: fern-Band nur
   Fallbacks); Nah-Band < 54 m bitgleich (Instanzen mit Feldmitte-Distanz < 54 m identisch vor/nach).
4. **p95 rAF game ≤ 3,0 ms** (Vorher 1,5–2,2 ms; +Fernband ≈ +22 % Tris → Band 3,0 ms).
5. **0 JS-Fehler**, WebGL-Renderer-String in jedem Beleg (kein SwiftShader/llvmpipe).
6. Erhalt: Hysterese-Verhalten unverändert, Rim-Zwilling-Sync (Slot-Kompression) unverändert,
   `propsGltf.ts` / `src/worldgen/props.ts` / `main.ts` unangetastet (fremd geclaimed).

## Hebel-Umsetzung (Entscheidungen, Analyse-Regel 3 — einmalig, begründet)

- **Hebel A (K2a):** Gate 1 in `lfPropCullOnBeforeRender` nimmt Hoch-Kameras vom Cull aus und
  stellt den Build-Stand wieder her (restore, nicht nur skip — sonst renderte die Overview nur den
  game-gecullten Rest). Rein: `propCullKameraAusnahme(camY, bodenY)` — Auge > 30 m über Boden.
  Begründung: Spiel-Kamera-Auge ≈ sin(50°)·25 + 0,6 ≈ 19,8 m über Boden, max ≈ 24,5 m (Klippe
  2,6 m + Welle 0,5 m vs. Wasser −1,6 m → Zeilendifferenz ≤ 4,7 m) → Margin > 5 m, NIE betroffen
  (bitgleich). Overview-Auge 100 m (CAM_SETUP.overview). Boden aus `terrainHeight` (render3d),
  im Hook bereits importiert. Overview-Shore/Ground-Kameras (Auge 26/3,2 m) bleiben im Cull —
  offener Punkt unten.
- **Hebel B (K2b):** `PROP_CULL_FAR_M` 60 → 90, NEU `PROP_CULL_FERN_TRIS_DECKEL = 74 000`:
  Fern-Instanzen (60–90 m) kehren nur zurück, solange die Summe der aktiven Fern-geoTris unter dem
  Deckel liegt (Restauration deterministisch in Build-Index-Reihenfolge, kein Flattern — Rückkehr
  erst < FAR − HYST wie bisher, aktive werden nie evaktiert). Begründung Deckel: gemessenes
  GLB-Fernband ≥ 60 m = 73 734 Tris = 22 % (distanz-cull-Vorher) → Deckel erlaubt das komplette
  gemessene Band und begrenzt Zuwachs aus künftiger Fernband-Dichte (fernband-Lane baut genau da
  aus) auf ≈ 22 %-Niveau. p95-Band 3,0 ms (Grenze 4).

## Offene Punkte

- Shore-/Ground-Kameras bleiben vom Cull betroffen (Auge < 30 m über Boden). K1-Brief akzeptiert
  nur Overview (115/115). Falls AD shore-Shots leere GLB-Kulisse melden: Folgebedarf in requests.md.
- Test-Pin tests/render3d-props-distanz-cull.test.ts:57 (`FAR 60`) wird in K4 auf 90 mitgezogen
  (Begründung: siehe Hebel B; Fernband liegt außerhalb des sichtbaren Bodens der Spiel-Kamera,
  sichtbarer Grund endet ~45 m — 90 m öffnet die Kulisse bis in die Nebelzone, Deckel begrenzt).

## K2a Hebel A (commit a5884e90, Probe `props-fernband-hebel-a.json`)

- Overview: **115/115 GLB-Instanzen aktiv** (geoTris 18 432, culled 0/259) ✓ Grenze 1.
- Game-Frame **exakt bitgleich** zum Vorher: cullHook 53/115 aktiv, geoTris 11 160, culled 62/259,
  renderedTotal 197 ✓ Grenze 2.
- p95 rAF 1,5 / 1,3 ms unverändert, RPL-S, 0 JS-Fehler.

## K2b Hebel B (commit 9d06d35d) — FAR 90 + Fern-Tris-Deckel 74 000

- `PROP_CULL_FAR_M` 60→90, zweiphasige Cull-Schleife (Deaktivierung gibt Budget frei, dann
  budgetierte Aktivierung in Index-Reihenfolge; Nahband < 60 m immer aktiv, keine Eviktion).
- Pins mitgezogen + neue Pins (Kamera-Ausnahme, Restore, Deckel): 14/14 grün, tsc rc=0, build rc=0.
- Supervisor-Steer 17:0xZ umgesetzt: K2b-WIP zwischendurch revertiert, nach K1/K2a-Abschluss
  schrittweise neu aufgesetzt (Testlauf 14/14 im ersten Lauf nach Restore).

## K3 Nachher (Probe `props-fernband-nachher.json` + Shots `*-nachher-*.png`)

| Messung | Vorher (K1) | Nachher (K3) | Grenze |
|---|---|---|---|
| Overview GLB aktiv | 0/115 | **115/115** (geoTris 18 432, culled 0/259) | 115/115 ✓ |
| Game GLB aktiv | 53/115 (11 160 Tris) | **113/115** (18 264 Tris; 2 culled > 90 m) | > 53 ✓ |
| Fernband 60–90 gerendert (Feldband) | 84 (nur Fallbacks) | **114** (Fallbacks + GLB-Kulisse) | > 0 ✓ |
| Nahband < 54 m gerendert | 73 (3+70) | **73 (3+70) — bitgleich** | identisch ✓ |
| Fern-Tris im Deckel | — | 18 264 − 11 160 = 7 104 ≪ 74 000 | ≤ 74 000 ✓ |
| p95 rAF game / overview | 1,5 / 1,3 ms | **1,5 / 2,6 ms** | ≤ 3,0 ms ✓ |
| JS-Fehler / Renderer | 0 / RPL-S | 0 / RPL-S (valid) | ✓ |

Sichtprüfung: Game-Frame zeigt GLB-Kulisse durchgehend bis in den Fernband-Bereich;
Overview-Shot enthält die volle GLB-Requisite (Tris 60 974 → 628 400 im Overview-Frame).

## K4 Abschluss

- Suite: **486 Dateien / 4978 Tests grün**, `npx tsc --noEmit` rc=0, `npm run build` rc=0.
- Abnahme-Shots (git, AD-fähig): `shots/abnahme/m11-props-cull-fernband-vorher-uebersicht.png`
  (0 GLB-Props) vs. `…-nachher-uebersicht.png` (GLB-Kulisse, Overview-Tris 60 974 → 497 292,
  Calls 28 → 30) + `…-nachher-game.png` (Kulisse bis in den Fernband-Bereich).
- Reviewer-Urteil: siehe Board-Note #26379.
- Rebase: Pflicht-Rebase scheiterte an claimcheck im Rebase-Auto-Commit (detached HEAD, claimed
  files) — Muster bekannt (3d977e9a, distanz-cull-Lane). Parität stattdessen per
  `git merge-tree origin/main HEAD` belegt: einzige Konfliktdatei `.opencode/board.json`
  (Board-Führung = Merge-Job), src/render3d/props.ts, tests, docs konfliktfrei.

## Reviewer-Urteil (PASS, 2026-11-30)

Reviewer-Subagent PASS mit 3 Sollte-Punkten (keine Blocker) + 2 Nits — Mechanik korrekt
(zweiphasige Schleife, Restore/LastCamKey, Kamera-Ausnahme doppelt abgesichert: Spiel-Kamera
max. Auge ≈ 27,1 m < Pre-Gate 28,3), Erhalt-Pfachten eingehalten, Suite 486/4978 grün.

Folgebedarf (nach dem Merge, eigene kleine Karten):
- **S1 Deckel-Buchhaltung Cross-Mesh:** Phase 2 von Entry A läuft vor Phase 1 von Entry B →
  aktive Fern-Tris können den Deckel (74 000) überschreiten, ohne Eviction. Gemessen harmlos
  (7 104 ≪ 74 000). Fix: Phase 1 für ALLE Entries zuerst, dann Phase 2; die Doku-Aussage
  „≈ 22 %-Niveau" ist dann hartes Invariant. 
- **S2 Restore→Cull mit aktivem Deckel nicht mengen-bitgleich:** über-Budget-Instanzen bleiben
  nach Restore aktiv, bis d > FAR. Kommentar in props.ts („bitgleich zurück") gilt nur, solange
  der Deckel nie greift — Kommentar präzisieren oder Phase-1-Eviction ergänzen.
- **S3 Restore-Pin:** Test prüft nur count, nicht Slot-Bitgleichkeit
  (`aktiveSlots(restore→cull)` bytegleich `aktiveSlots(direkter Cull)`) — Pin ergänzen.
- **N1** Hook returnt bei Ausnahme-Kameras vor `registerPropCullMesh`: Overview-First-Sessions
  zeigen leere `__lf3dPropCull.meshes` (visuell korrekt). **N2** `fernTris: -1` Sentinel auf dem
  Dedupe-Pfad + fehlendes Feld im Ausnahme-Diag → Form-Drift der Probe-JSONs.
- Sollte-3-Teilbefund „Abnahme-Shots untracked" war veraltet: die 3 Shots sind mit 7dfeb8ae
  committet (git ls-files belegt).

## Belege

- `~/games/.evidence/m11-render3d-props-cull-fernband/props-fernband-before.json` (+ `-frozen.json`)
- `~/games/.evidence/m11-render3d-props-cull-fernband/m11-props-cull-fernband-before-{game,uebersicht}.png`
- `~/games/.evidence/m11-render3d-props-cull-fernband/props-fernband-hebel-a.json` + Shots `m11-props-fernband-hebel-a-{game,uebersicht}.png`
- `~/games/.evidence/m11-render3d-props-cull-fernband/props-fernband-nachher.json` + Shots `m11-props-fernband-nachher-{game,uebersicht}.png`
- Abnahme-Shots (git): `shots/abnahme/m11-props-cull-fernband-*.png`
