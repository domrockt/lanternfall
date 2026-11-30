# Lane m11-render3d-moorkoenig-procanim-bind — Moorkönigin als Prop-GLB (ohne Rig) + proc-Anim an den Boss-Render-Pfad

**Auftrag:** Moorkönigin (moor_queen, B1) nach dem verbindlichen bell_golem-Muster
(Dom 16:35Z zu bell_golem; Präzedenz-Lane m11-render3d-bell-golem-procanim, geliefert +
gemerged) an den Boss-Render-Pfad binden: **Prop OHNE Rig + prozedurale Animation.**
Prop-Assets aus Lane m11-assets-moorkoenig-prop-anim (after-Abhängigkeit, dort geliefert:
Forge-Job 20261130-115630-moor-queen-85e3, Konzept bc29 v1, AD PASS 4,25/5).
**Branch:** `m11-render3d-moorkoenig-procanim-bind` · **Karten:** #25645–#25649
(Reserve-Block #25645–#25664)

**Asset-Quelle / Merge-Hinweis:** Die Asset-Dateien
(`public/v2/enemies/moor-queen/{model.glb,atlas.png,sheet.json}`) liegen committed auf dem
Branch `m11-assets-moorkoenig-prop-anim` (Commit `97c140f1`, Lane abgeschlossen mit
`.lane-done`), sind aber zum Lane-Start noch NICHT in main gemerged. Diese Lane hat sie
**untracked** aus dem Asset-Worktree kopiert (read-only, cp — kein git checkout fremder
Branches), um Probe und Shots fahren zu können, und committet sie NICHT (fremder Claim der
Asset-Lane). **Merge-Reihenfolge: Asset-Lane VOR dieser Lane** — dann enthält main die
Assets, diese Lane nur Bindung/Anim/Probe/Tests/Shots.

**AD-Auflage aus der Asset-Lane (adRestpunkt in sheet.json, Note 4,25/5):** Die türkis-
Leuchtakzente des Konzepts (ZIELBILD REF-boss-moorkoenigin) backen in der GLB-Textur
NICHT (2 Forge-Bakes, 212/277 türkis px von 4,2 M — Bremse nach 2 Anläufen). Der Bind-Job
liefert den türkis GLOW daher **prozedural** in `bosses.ts` (procAkzent, Muster Klöppel
bell_golem, Farbe SSOT 0x59ffe6). Liefert diese Lane ohne Türkis-Glow aus, fällt die
nächste Boss-/Szenen-Abnahme auf K2 durch (AD-Text).

## Karten

- **K1 Bindung (#25645):** moor_queen → Prop-GLB `public/v2/enemies/moor-queen/model.glb`
  (Muster bell_golem-Bindung): `MOOR_QUEEN_PROP_URL`, Normierung auf
  `WORLD_HEIGHT_M.moor_queen` = 2,5 m (Rezept advanced.height_m),
  `MoorQueenPropLayer` (Boden-Pivot für Spawn-Rise, Körper-Mitte-Pivot für Schweb-Lesung,
  Kontaktschatten 0,55 × heightM), Fallback `moorQueenRenderSource`, Probe-Entry
  `bootMoorQueenPropProbe` (closeup + game25-Kamera, screenRect für das Dom-Band).
  Größen-Band Dom 12:15Z: >= 15 % Bildhöhe bei dist ~25 m.
- **K2 proc-Anim (#25646):** schwebend/gleitend (KEIN Biped-Gang), Boss-Auftritt-Würde;
  türkis GLOW procAkzent (adRestpunkt); Spawn-Intro (boss-spawn-intro-Präzedenz) intakt.
- **K3 Probe + Shots (#25647):** scripts/m11-moorkoenig-procanim-probe.mjs, Boss-Höhe im
  Frame, Anim-Phasen sichtbar, Spawn-Intro-Moment t045.
- **K4 Abnahme + Tests (#25648):** tests/render3d-moorkoenig-procanim.test.ts,
  art-director >= 4/5, bestehende Boss-Tests grün.
- **K5 Doku + .lane-done (#25649):** diese Datei + Abschluss.

## Belege

- `~/games/.evidence/m11-render3d-moorkoenig-procanim-bind/` (Probe-JSONs)
- `shots/abnahme/m11-moorkoenig-procanim-*.png` (Abnahme, git-tracked)

## Team-Kanal

- Inbox beim Lane-Start: (wird beim Check ergänzt)
