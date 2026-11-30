# Lane m11-sim-evo-chest-bind

**Auftrag:** Evolution-Annahme über die Truhen-Kette an die Bind-Quelle klemmen. Beleg:
docs/lanes/m11-render3d-evo-hint-wiring.md „Offene Punkte“ — im Bind-Pfad ist die Annahme
einer Evolution (applyEvolution) über die Truhen-Kette noch NICHT an die Sim gebunden
(SIM_EVENT.CHEST hat keinen Consumer in render3d). Der Reset-Pfad ist über die
Build-Ableitung vertraglich korrekt (dort nichts ändern); nur die Annahme-Seite fehlt.

Karten: #25935 (K1 Vorher) · #25936 (K2 Consumer) · #25937 (K3 Test-Pin) · #25938 (K4 Nachweis+Doku).
Bereich (Disponent): `src/render3d/simSource.ts`, `tests/render3d-sim-bind.test.ts`,
`docs/lanes/m11-sim-evo-chest-bind.md`, `shots/abnahme/m11-sim-evo-chest-bind-*.png`.
Erhalt-Pflicht: main.ts, fx.ts, weaponsVfx.ts, worldfield.ts, water.ts, pickups.ts UNANGETASTET.

## K1 — Vorher: Truhen-Öffnung ohne Evolution-Annahme (Belege)

### Vertragsanalyse (Ist-Stand vor K2)

**v1-Kette (Referenz, src/scenes/Run.ts):** Boss-Tod → Truhe gespawnt → Laufen in Reichweite
(`Run.update` Z. 851, `chests.near(px, py, 200)`) → `openChest` (Z. 1832):
`chestRewards(weapons, passives, elapsed, rng)` → Panel → Annahme → alle Rewards via
`applyChestRewardToBuild` angewendet (Z. 1874–1887) — `kind: "evolution"` fließt dort nach
`applyEvolution` (src/sim/systems-progression.ts Z. 477–494, „Evolution ersetzt die
Basiswaffe im Slot“, Stufe = maxLevel). Die Öffnung wird als Tick-stempeltes Sim-Ereignis
gemeldet: `this.simEvents.pushChest(this.simTick, target.x, target.y)` (Run.ts Z. 1846).

**Bind-Pfad (src/render3d/simSource.ts, Ist):** Boss-Tode spawnen Truhen über
`spawnBossChest` in den `ChestDirectorSoA` (Telemetrie `chestsDroppedCount`/
`chestSpawnEvents`) — aber: Es gibt **keinen Öffner** (kein Nähe-Check, kein `openChest`),
**kein `pushChest`** in den Quellen-Ring (`events`, `SimEventRing`) und **keinen Consumer**
für `SIM_EVENT.CHEST`. Die Annahme-Kette (chestRewards → applyChestRewardToBuild →
applyEvolution) wird im Bind-Pfad nie angestoßen.

**Grep-Beleg (Worktree 7bc83182 == main-Stand dieser Lane):**
`grep -n "pushChest|chestRewards|applyChestRewardToBuild|applyEvolution|debugOpenChest" src/render3d/simSource.ts`
→ 0 Treffer (identisch auf main ce08589f geprüft). `SIM_EVENT.CHEST` wird in simSource.ts
nirgends gelesen; der einzige Ring-Consumer (main.ts `levelupFanout` →
`PowerupsLayer.onSimEvent`) behandelt ausdrücklich NUR `SIM_EVENT.LEVEL_UP`
(src/render3d/powerups.ts, Kommentar „alle anderen Arten (SPAWN/DEATH/HIT/CHEST/BOSS)
werden ignoriert“).

**Reset-Pfad (berührt die Annahme nicht, unverändert korrekt):** `evolutionReadyList`
wird in main.ts (`liveEvoReadyItems`, hudSource) je Frame aus der Build-SSOT abgeleitet —
nach einer Annahme fällt der evolvierte Pfad aus `evolvableList` heraus (kein Ghost). Diese
Ableitung bleibt unangetastet; diese Lane liefert nur die fehlende **Annahme-Seite**.

### Probe-Beleg (Vorher-Screenshot ohne Evo-Annahme)

Probe: `~/tmp/m11-sim-evo-chest-bind/probe.mjs vorher` (Werkzeug-Skript, Muster
m11-evo-hint-probe: dist + iGPU + `__lf3d`-Hooks). Setup: `?sim=bind`, ember L8 + tome L1
über die echte Progressions-API (`__lf3d.levelup.applyOffer`) → `evolutionReadyList` =
[Phönixschwarm]. Dann 8 s laufen lassen (Tick 51 → 471):

- `EVOLUTION BEREIT / PHÖNIXSCHWARM` bleibt die ganzen 8 s stehen — **keine Annahme
  möglich** (kein Truhen-Öffner, kein Consumer, kein `__lf3dSimBind`-Hook:
  `hasSimBindHook: false`).
- Build bei t0 == Build bei t8s (ember L8/tome L1 unverändert, kein Evo-Slot).
- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültig, kein SwiftShader), 0 JS-Fehler.
- Belege: `~/games/.evidence/m11-sim-evo-chest-bind/m11-sim-evo-chest-bind-vorher.json`
  + Shot `shots/abnahme/m11-sim-evo-chest-bind-vorher-1280x720.png` (Sichtprüfung:
  Hint-Band klar lesbar, Zone zeigt Bereitschaft, keine Annahme).

## K2 — Consumer für SIM_EVENT.CHEST in der Bind-Quelle (Umsetzung)

*(folgt)*

## K3 — Bind-Pfad-Pin im sim-bind-Test

*(folgt)*

## K4 — Nachweis + Doku

*(folgt)*
