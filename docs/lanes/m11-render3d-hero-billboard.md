# Lane m11-render3d-hero-billboard — Held als 8-Richtungs-Billboard an der echten Sim

Stand: 2026-11-29. Worktree `/home/ai/games/lf-lanes/m11-render3d-hero-billboard` (Branch
`m11-render3d-hero-billboard`). Ziel: der HD-2D-Proto zeigt den SPIELER (Kael/Mira) als
Billboard aus den gemergten Helden-Rezepten (m11-kael-figures / mira-r3), tick-genau an
`SimBindSource` gebunden. Karten: #17723 (K1) – #17727 (K5).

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
