# Lane m11-render3d-hero-billboard — Held als 8-Richtungs-Billboard an der echten Sim

Stand: 2026-11-29. Worktree `/home/ai/games/lf-lanes/m11-render3d-hero-billboard` (Branch
`m11-render3d-hero-billboard`). Ziel: der HD-2D-Proto zeigt den SPIELER (Kael/Mira) als
Billboard aus den gemergten Helden-Rezepten (m11-kael-figures / mira-r3), tick-genau an
`SimBindSource` gebunden. Karten: #17723 (K1) – #17727 (K5).

## Ergebnis (Kurz)

- `src/render3d/hero.ts` (NEU, isoliert wie bosses.ts): Hero-Billboard aus den
  Schmiede-Sheets (8 Richtungen × 8 Walk-Frames), rein logischer Kern (Octant,
  Row-Mapping, Frame-Auswahl, Bindung, Feet-Pad) three-frei und getestet.
- Bindung über NUR die bestehenden Exporte von `SimBindSource.view` — keine Edits
  an simSource.ts/src/sim/**/billboards.ts/sprites.ts/main.ts/props.ts/hud.ts/
  bosses.ts, Rezepte nur konsumiert (mira.json fremder Claim: nur gelesen).
- Test `tests/render3d-hero-bind.test.ts` 16/16 grün; Probe
  `scripts/m11-render3d-hero-probe.mjs` PASS=true auf RPL-S iGPU, 0 JS-Fehler;
  Belege `~/games/.evidence/m11-render3d-hero-billboard/`, Abnahme-Shots in
  `shots/abnahme/m11-render3d-hero-{kael,mira}.png`.

## K1 — Befund: Spieler-Exponierung SimBindSource / SimView (#17723)

Geprüft: `src/render3d/simSource.ts` (komplett), `src/render3d/mockSim.ts` (SimSource-
Vertrag), `src/sim/view.ts` (RealSimView), `src/sim/state.ts` (PlayerSoA).

**Was `SimBindSource` für den Spieler exponiert (bestehende Exporte, keine Edits nötig):**

| Feld | Quelle | Einheit/semantik |
|---|---|---|
| `view.playerX` / `view.playerZ` | `syncPlayer()` je Tick, `pxToM(soa.px/py)` | Meter, Float64 — Position |
| `view.playerDirX` / `view.playerDirZ` | `syncPlayer(lookX, lookY, p.dx, p.dy)` | Bewegungs-Input des Bots (Betrag 0.6, Bot läuft permanent → „moving" immer wahr) |
| `view.time` | `animTime()` = `tick/HZ + alpha·tickStep` | Sekunden, tick-gebunden (Idle/Walk-Frame-Auswahl deterministisch daraus) |
| `tickNow()` / `enemyCount()` / `advance(dt)` / `stepTick(α?)` | SimSource-Vertrag | Tick-Zähler (Determinismus), Ein-Tick-Schritt für Tests/Probe |

- **Facing:** `RealSimView` (src/sim/view.ts) kennt nur die Gegner-SoA
  (`EnemyCoreArrays`), KEINE Spieler-Felder. Der Spieler-Facing-Octant wird in
  `SimBindSource` zwar intern an `PlayerSoA.set(...)` gespiegelt
  (`facingOctant(lookX, lookY)`), aber NICHT exportiert. Lösung ÜBER bestehende
  Exporte ohne Claim-Zugriff auf simSource.ts/src/sim/**: der Renderer leitet den
  Octant aus `view.playerDirX/playerDirZ` ab — Formel-Spiegel des Modul-privaten
  `facingOctant` (`((round(atan2(dx,dz)/(π/4)) % 8)+8)%8`, 0 = +z = zur Kamera,
  identisch zu `advanceMockSim`). `view.playerDirX/Z` ist der Bewegungs-Input und
  damit in der Bind-Welt gleichzeitig die Blickrichtung (Bot: look = move).
- **Alive:** Der Bind-Bot ist per Konstruktion immer lebend (`playerSoa.set` mit
  hp 100, kein Tod im Bot-Pfad) — kein alive-Flag nötig, dokumentiert.
- **Mirror-Muster:** `mirrorRenderView()` spiegelt SoA → Meter-Float32-View
  (BossMirror-Muster aus m11-bosses-v2-integrate); für den Spieler ist der Spiegel
  (`syncPlayer`) bereits vollständig — KEINE Erweiterung von simSource.ts nötig,
  keine Bedarfsmeldung in requests.md.
- **Frame/facing-Interim** (Gegner): renderer-seitig aus Tick/Bewegungsrichtung
  abgeleitet (Lücken 6/7 im simSource-Header) — dieselbe Strategie übernimmt die
  Hero-Bindung für den Spieler.

**Fazit K1: positiv.** Alle benötigten Spieler-Felder sind über `SimBindSource.view`
(existierender Export) verfügbar; hero.ts konsumiert nur `view.*` + `tickNow()`.

Sheets (Quelle, außerhalb des Repos — Belege, keine Deliverables):
- Kael (retouchiert, K4-Stand der Lane m11-kael-figures):
  `~/games/.evidence/m11-kael-figures/m11-kael-figures-retouch-albedo.png`, 2240×2240,
  8 Richtungen (Reihen, ab Blick zur Kamera in 45°-Schritten) × 8 Walk-Frames (Spalten),
  Zelle 280². Rezept: `assets/recipes/kael.json` (px 512 angefragt — bekannter
  Schmiede-px-Drift auf 280, sheet-intern konsistent).
- Mira (r3-Render, Job 20261129-050212-mira-cd18, done):
  `~/games/.assetforge/done/20261129-050212-mira-cd18/mira_albedo.png`, 2224×2224,
  8×8, Zelle 278². Rezept: `assets/recipes/mira.json`.

## K2 — Hero-Billboard-Infrastruktur (#17724, Commit 9275912b)

`src/render3d/hero.ts` (NEU): 
- Rezept-Konsum über Vite `?raw` (Muster billboards.ts): `HERO_RECIPES` für beide
  Helden; `heroSheetFromRecipe` validiert Rezept (move=walk, 8×8) gegen die
  tatsächlichen Sheet-Maße (bekannter Schmiede-px-Drift 280/278 statt 512) und
  wirft bei Abweichung — kein stiller Fallback.
- Eigenes ShaderMaterial (Muster bosses.ts/billboards.ts): Toon 3 Stufen +
  Laterne-Distanz, Alpha-Test (a<0.5 discard), Textur-Vertrag wie billboards
  (Nearest mag, LinearMipmapLinear min, flipY=false, NoColorSpace + EINE
  pow(2.2)-Stufe — kein SRGBColorSpace, sonst doppelte Konversion → Schwarz,
  Beleg art-director-FAIL in sprites.ts-Kommentar).
- Kontakt-Ellipse (makeShadowTexture aus sprites.ts — Konsum, keine Edits),
  `renderOrder` 3 vor Gegnern (2).

## K3 — Bindung an den Spieler-Zustand (#17725, Commit 73627be5)

- `bindHeroFromView(view, out?)`: Position 1:1-Weitergabe aus
  `view.playerX/playerZ` (Meter, bitgleich — keine Arithmetik), Facing-Octant
  aus `view.playerDirX/Z` (op-für-op-Spiegel des Modul-privaten `facingOctant`
  in simSource.ts, Quell-Guard im Test), Idle friert Frame 0, Walk = 8er-Zyklus
  nach tick-gebundener `view.time` (animTime). Allokationsfrei (in-place `out`).
- `heroFacingRow` = `(octant + 4) % 8`: die Spiel-Kamera schaut von -z (main.ts
  "game"), Octant 0 (+z) = vom Betrachter weg → Rücken = Sheet-Reihe 4.
  Verifiziert per Probe-Sicht.
- Boden-Verankerung: Füße des Kontakt-Frames auf `heightNearest` — siehe K5
  (quantitatives Kriterium).
- `bootHeroProbe` (Probe-Entry, kein main.ts-Edit, Muster bootBossesProbe):
  Welt + LightsRig + PostPipeline + ECHTE Sim (SimBindSource) + Gegner-Horde
  (BillboardLayer) + Hero, Kamera wie main.ts "game" (dist 14, tilt 50°).

## K4 — Determinismus + Charakter-Wahl (#17726, Commit d25660d0)

- Gleicher Seed + identische dt-Scheiben ⇒ bitgleiche Hero-Bindung über ~750
  Ticks (advance vs advance). advance-vs-stepTick: Position/Facing bitgleich,
  Frame um ≤1 — dokumentierter Pfad-Artefakt: `simSource.animTime()` liest
  `this.clock.alpha` (Carry des advance-Batches), nicht den alphaOverride des
  Einzelticks; kein Seed-Effekt, betrifft nur die Frame-Phase.
- Charakter-Wechsel heldenunabhängig: `bindHeroFromView` kennt keinen Helden;
  Wechsel = anderes Sheet + heightM-Parameter an `HeroBillboard`.

## K5 — Probe, quantitatives Kriterium, Abnahme (#17727)

**Probe** `scripts/m11-render3d-hero-probe.mjs` (vite dev + PROBE_HTML-Route,
Muster m11-bosses-integrate-probe.mjs; KEIN flock — keine FPS-Messung):
- serviert die Sheet-Belege per Route (liegen außerhalb des Repos),
- prüft im Browser je Held (kael, mira): heroReady ohne failed, Position des
  Bind-Zustands BITGLEICH zu `simPlayer()` (Start UND Ende), Octant/Frame
  gegen die Sim-Referenz, Tick läuft, Spieler bewegt sich, 0 JS-Fehler,
- Renderer-Pflicht: entmaskierter String (`WEBGL_debug_renderer_info`),
  SwiftShader/llvmpipe = FAIL.
- Ergebnis: **PASS=true** — `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
  OpenGL ES 3.2)`, 0 Fehler, beide Helden ok (Beleg
  `~/games/.evidence/m11-render3d-hero-billboard/probe.json`).

**Quantitatives Kriterium Boden-Verankerung** (Supervisor-Steer 29.11.):
max. Kontakt-Frame-Polster (leere Pixel unter dem tiefsten Fuß, min über die
8 Frames je Richtung) ≤ 2 px — IST vor Fix: Kael [6,0,9,1,3,3,6,0] px, Mira
[4,0,11,2,3,2,8,0] px → FAIL. Fix als reine Funktion aus dem Sheet selbst
(`heroFeetPadPx`, kein Hand-Tuning): `setPose` senkt den Plane-Unterrand je
Richtung um `feetPadPx[row]/cellPx · heightM`; Walk-Luft-Frames bleiben
dynamisch darüber. Effektives Kontakt-Offset nach Korrektur: 0 px (± Grid-
Rundung von heightNearest) → Kriterium erfüllt. Messprotokoll:
`~/games/.evidence/m11-render3d-hero-billboard/feet-pad-criterion.txt`.

**Probe-Fixes während der Abnahme (in diesem Commit):** PostPipeline im Probe-
Entry nachgerüstet (ohne die 1/2.2-Gammastufe bleibt die Szene dunkel — Shader
arbeiten linear), Plane um π gedreht + u-Spiegelung im Shader (Back-Face-Culling:
Spiel-Kamera von -z; Muster billboards.ts-yRot), Row-Mapping +4.

**Belege:** Abnahme-Shots `shots/abnahme/m11-render3d-hero-{kael,mira}.png`
(git-getrackt), 4x-Fuß-Crops + probe.json + Messprotokoll unter
`~/games/.evidence/m11-render3d-hero-billboard/`.

**art-director-Urteil (29.11., schriftlich): PASS — Kael 4,0/5, Mira 4,5/5**
(Ziel ≥4 erreicht). Positiv: Silhouetten-Lesbarkeit vor der Horde, Rezept-
Treue Mira komplett, Pixel-Integrität (Nearest, klare Treppen), Walk-Pose
plausibel, Depth-Sorting. Nachbesserungen (Einzel-Asset-Fixes, kein Rework):
① Kael: Kettenhemd-Rezeptpunkt im Sprite nicht ablesbar (glatte Robe statt
Ketten-Textur) → Asset-Bedarf aus der Schmiede-Lane (Sheet stammt unverändert
aus m11-kael-figures; hier nur dokumentiert, NICHT in dieser Lane gefixt).
② Kontakt-Schatten-Blob ~1 Stufe heller → UMGESETZT in dieser Lane
(HeroBillboard-Schatten-Material-Tint 0x9aa0a8; makeShadowTexture selbst ist
fremder Claim und blieb unberührt).

## Grenzen / offene Punkte

- `view.playerDirX/Z` ist der Bewegungs-Input des Bots (Betrag 0.6) — echtes
  Idle gibt es in der Bind-Welt nicht (Bot läuft permanent); Idle-Pfad ist
  getestet (Frame 0 friert), aber nicht am echten Bot sichtbar.
- Facing-Quelle ist renderer-seitig abgeleitet (view.playerDirX/Z), weil
  SimBindSource den PlayerSoA-Octant nicht exponiert — K1-Befund. Exportiert
  eine spätere Lane den Octant, kann `heroFacingRow(heroFacingOctantOf(...))`
  1:1 darauf umgestellt werden.
- Frames sind reine Walk-Zyklus-Frames (kein separates Idle-Sheet) — Idle
  nutzt Frame 0 des Walk-Sheets.
- Der Hero-Layer ist NICHT in main.ts verdrahtet (Claim) — Verkabelung folgt
  nach den render3d-Bind-Lanes (Muster: bosses.ts, gleicher Weg).
- sim-parity-guard flackte einmal im vollen Suite-Parallellauf (geteiltes
  ~/tmp-Dump-Dir paralleler Lanes), isoliert grün — kein Lane-Befund.
- render3d-fx-layer Heap-Test (4-MB-Schwelle auf process.heapUsed) ist
  lastabhängig flaky: im vollen Suite-Parallellauf FAIL (5,7 MB Delta),isoliert
  2/3 Läufe grün — Grenzwert unter Maschinenlast der parallelen Lanes, nicht
  durch Lane-Änderungen verursacht (fx-layer/Pool-Code unberührt). Eigentümer:
  fx-layer-Lane; hier nur dokumentiert.
