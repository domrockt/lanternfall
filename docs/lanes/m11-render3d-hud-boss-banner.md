# Lane m11-render3d-hud-boss-banner — Boss-Banner + HP-Leiste + Countdown im 3D-HUD

Stand: 2026-11-29 (Versuch 1, Fortsetzung nach Pause-Snapshot f27f7fea). Owner: ui-dev (Lea).

## Ziel
Der 2D-HUD hat Boss-HP-Leiste + Banner; das 3D-HUD (`src/render3d/hud.ts`) zeigte Bosse ohne
Anzeige. Diese Lane liefert die HUD-Kern-Seite: Boss-Banner (announce), Boss-HP-Leiste (active,
Block-Glyphen) und Countdown (none/announce) als ViewModel-Erweiterung im Overlay-Plan.
**Konsum-Seite (echte Quelle = BossMirror aus m11-render3d-boss-sim-bind, Verkabelung in main.ts)
ist NICHT Teil dieser Lane** — main.ts/simSource.ts/bosses.ts/billboards.ts/sprites.ts unberührt
(`git diff --name-only 72b259c7..HEAD`: nur hud.ts, Test, Probe-Skript, shots, board.json).

## Karten
| Karte | Inhalt | Commit | Kontrolleur |
|---|---|---|---|
| #17343 K1 | Boss-Felder: `BossBannerPhase` (none/announce/active), `BossBannerFields` (bossName, bossHpRatio, nextBossIn_s), `HudCoreStateWithBoss`; `demoHudCoreState(t, phase?)` für alle 3 Phasen, Legacy `demoHudCoreState(t)` op-identisch | b90b85ba (Basis Pause-WIP f27f7fea) | test-auditor PASS (26/26, tsc rc=0), reviewer PASS |
| #17344 K2 | `bossBannerViewModel` (Platte + Name + HP-Block-Glyphen + Countdown) + Integration in `planHudOverlay` (vm.boss ODER 3. Arg); Banner-Maße als Konstanten; Countdown nur mit `nextBossIn_s` (nie „IN 0S" erfinden) | 2b9020f3 | reviewer-Befunde 3+4 umgesetzt |
| #17345 K3 | 3 Formate crisp + 0 Überlappung: `auditHudOps` leer für 9 Kombis, Boss-Op-Differenz vs. Kern-Plan (robust, keine Heuristik), `hudDisplaySize` ganzzahlig (640→1:1, 780@3→1:1, 1080p→×3) | 556cc075 | reviewer-Befunde 1+2 umgesetzt |
| #17346 K4 | Probe `scripts/m11-render3d-hudboss-probe.mjs` + 12 Abnahme-Shots (4 Phasen × 3 Formate, über echter 3D-Welt) + diese Doku | (finaler Commit) | art-director R1 FAIL 3,8/5 → R2 PASS (siehe unten) |

## Anker (Abweichung von v1-hud-core bewusst)
v1-Anker (hud-core: Platte y=28, Bar-Oberkante 40) kollidieren im 640-Referenz-HUD mit der
Evo-Hint-Zone (y 15..30, x 330..450) — AC K3 verlangt 0 Überlappungen. Neu (nur in
`src/render3d/hud.ts`, hud-core nur gelesen):
- `BOSS_PLATE_Y = 30` (Platte 30..42), `BOSS_BAR_Y = 42` (Bar 42..54),
  `BOSS_COUNTDOWN_Y = 56` (Countdown 56..63), Blöcke bei `BOSS_BAR_Y + BOSS_BLOCK_DY` (48..52).
- X-Geometrie exakt `bossBarGeometry` (barW 236, zentriert; fillX/fillW unverändert).
- Block-Glyphen 4 px + 1 px Lücke, Füllbreite auf Blockanzahl quantisiert (`maxBlocks = 45`
  bei 640) — auditHudOps bleibt 0 fraktionale Kanten.

## Probe (K4)
`node scripts/m11-render3d-hudboss-probe.mjs` (erst `npm run build`) — rendert das HUD-Banner
ÜBER der echten 3D-Welt (art-director R1: Schwarz-Belege sind ungültig): dist/render3d liefert
Welt + Kern-HUD, der Probe legt ein Overlay-Canvas (Backing = HUD-Logik-Auflösung je Format,
CSS exakt wie das Spiel-HUD-Canvas, pixelated) an und rendert den Plan-Pfad
`demoHudCoreState(120.5, phase)` → `hudViewModelWithBoss` → `planHudOverlay` → `applyHudOps`
mit dem echten Glyph-Raster, geladen über den Vite-Dev-Server (TS-Transform, kein
Repo-Build-Eingriff). Die BossMirror-Verkabelung in main.ts bleibt unberührt.
Phasen: none / announce / active (hpRatio ≈ 0,07) / **activeFull** (hpRatio = 1, art-director R1).
Prüft je Phase × Format: Renderer-String des Spiels (**kein** SwiftShader), Ops ganzzahlig,
`auditHudOps` leer, 0 Überlappungen Boss-Ops vs. `hudAnchorBoxes`-Zonen.
- Beleg-JSON: `~/games/.evidence/m11-render3d-hud-boss-banner/hudboss-probe.json`
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig, iGPU)
- Ergebnis: **pass=true, 12/12 Kombis ok** (4 Phasen × 640x360, 780x360x3, 1080p[960×540-Logik])
- Shots: `shots/abnahme/m11-render3d-hud-boss-banner-<phase>-<format>.png` (12) + Kopien in
  `~/games/.evidence/m11-render3d-hud-boss-banner/`

### art-director (AC Lesbarkeit >= 4/5)
- **R1: FAIL 3,8/5** — Belege auf Schwarz ungültig; „KAEL"-Baseline verschmolz mit dem Bar-Stroke
  (0 px Padding); Platte ink auf dunkler Welt nicht trennbar; voller HP-Beleg fehlte.
  Fehltreffer Palette: #FFB84D/#B8303F sind Palette-32-Einträge (src/palette.ts:34,39), kein
  PICO-8-16-Projekt.
- **Umgesetzt:** Belege über laufender 3D-Welt; 2 px Padding (Platte 30..42, Bar 44..56);
  Platte nightSlate (#1E2A3A, idx 4); activeFull-Shots; Platte/Leiste beide 236 px (bossBarGeometry).
- **R2: PASS 4,3/5** (pixel-verifiziert: 2 px Padding exakt, Platte/Leiste je 236 px, 45/3 Blöcke
  korrekt, Palette-Treue belegt). Nicht-blockierende Kleinigkeiten für später: „KAEL" bodenbündig
  in der Platte (1 px Vertikalzentrierung), Font-Kerning „KA|EL" — als optionaler Nachtrag notiert,
  keine Abnahme-Pflicht.

## Tests
`tests/render3d-hud-boss-banner.test.ts` — 14 Tests: K1 (Legacy op-identisch, 3 Phasen
deterministisch, Countdown-Rundung), K2 (je Phase ViewModel-Vertrag, Quantisierung, Null-Semantik),
K3 (9 Kombis: auditHudOps leer, 0 Überlappungen, Display-Skalierung ganzzahlig, Safe-Area-Vertrag).
`npx tsc --noEmit` rc=0; `npx vitest run tests/render3d-hud*.test.ts` 28/28 grün;
Full-Suite (reviewer-Lauf): 3195/3195.

## Offene Punkte (für die Verkabelungs-Lane / Merge)
1. **Safe-Area:** Banner-Anker sind safe-blind (bossBarGeometry/bossNamePlateRect sind hud-core-API
   ohne safe). Vertrag gepinnt: 3D-HUD rendert `safe=undefined` (main.ts-Verkabelung der Bind-Lane).
   Seit-/Boden-Insets brechen den 0-Überlappungs-AC nicht; bei `top > 0` wandert die Evo-Hint-Zone
   in die Platte → die BossMirror-Verkabelung muss `safe=undefined` liefern oder
   `bossBannerViewModel` muss safe-aware werden (Test pinnt das Verhalten).
2. **main.ts-Verkabelung:** `hudSource` liefert aktuell `demoHudCoreState(sim.time)` ohne Phase —
   das Live-Spiel zeigt das Boss-Banner erst nach Anbindung des BossMirror (Karte der
   m11-render3d-boss-sim-bind-Lane). Empfohlene Einstiegs-Signatur:
   `hudViewModelWithBoss(w, h, { ...state, ...bossMirrorFields })`.
3. Countdown-Wert: Demo nutzt 300-s-Zyklus; echter Wert kommt aus der Sim (BossSpawn-Intervall
   5 min = 300 s, Dom).
4. Optik-Nachtrag (optional, art-director R2 4,3/5): „KAEL" 1 px in der Platte zentrieren;
   Font-Kerning „KA|EL" prüfen.
