# Lane m11-render3d-elite-rim-3d — Chaos-Rim-Light für Elites im HD-2D-Proto (A10-Restpunkt)

Worktree `/home/ai/games/lf-lanes/m11-render3d-elite-rim-3d`, Branch `m11-render3d-elite-rim-3d`.
Ziel: Elite-Gegner im 3D-Proto tragen eine dezente Rim-/Glow-Markierung (Amber), damit sie
bei Minuten-25-Dichte im Chaos als gefährlich erkennbar bleiben (art-director-Restpunkt
aus Abnahme A10; 2D-Pfad war m10-elite-rim, gemergt).

Bereich (Disponent): `src/render3d/eliteRim.ts`, `scripts/m11-render3d-eliterim-probe.mjs`,
`tests/render3d-elite-rim.test.ts`, diese Doku, `shots/m11-render3d-elite-rim-*`, `.lane-done`.

## Karten

| Karte | Inhalt | Commit |
|---|---|---|
| #17503 K1 Befund | Elite-Erkennung Sim/SimView + 2D-Muster | (dieser Commit) |
| #17504 K2 eliteRim.ts | Rim-/Glow-Markierung je Elite-Instanz | |
| #17505 K5 Test + Probe | Elite-Erkennung, Farbton/TTL, Chaos-Dichte | |
| #17506 K3 Korridor | Minute-25-Dichte mit/ohne Markierung + art-director | |
| #17507 K4 Abschluss | Determinismus, keine Leichen, .lane-done | |

## #17503 K1 Befund: Wo erkennt die Sim/SimView Elites?

**Flag-Pfad (SoA, verbindlich):**

- `ENEMY_FLAGS.elite = 1 << 2` — src/sim/state.ts:26; gesetzt in `EnemySoA.refreshFrom`
  aus `e.elite` (src/sim/state.ts:141: `if (e.elite) f |= ENEMY_FLAGS.elite;`).
- Die Nur-les-Sicht `EnemyCoreArrays` (src/sim/view.ts:65-78, typstark als `Pick<EnemySoA,…>`
  gebunden) trägt `flags` — der Renderer liest Elites ausschließlich über
  `flags[i] & ENEMY_FLAGS.alive` UND `flags[i] & ENEMY_FLAGS.elite` (gleiche Slot-Semantik
  wie der SPAWN/DEATH-Detektor in src/render3d/simEventsBridge.ts:134-141).
- Ereignis-Pfad (Parallel-Wahrheit): SPAWN-Event trägt `aux = 1` bei Elite
  (src/sim/events.ts:168-169 `pushSpawn(..., elite)`; Brücke schreibt aux aus demselben
  Flag, simEventsBridge.ts:138-139). Die EliteRim-Ebene liest bewusst die SoA-Flags statt
  des Ereignisrings: der Ring wird von der FxLayer drainiert (Drain-Vertrag leert den Ring,
  ein zweiter Consumer am selben Ring wäre eine Rennbedingung).

**2D-Muster (m10-elite-rim, gemergt — docs/lanes/m10-elite-rim.md):**

- Elite-Akzentfarbe = `C.amber` (PAL 20, `0xffb84d`, src/palette.ts:34/70) als
  **Vollumrandung** aller Randpixel der Ruhepose (`eliteRimGrid()`, ein Extra-Frame je Typ,
  `<id>_rim`) — richtungs- und frameunabhängig, keine neuen Farben, binäres Alpha.
- Elites zusätzlich 1,25× groß + Aura; Baseline-Chaos (Minute-25-artig): 347 Gegner,
  20 Elites; Amber-Rim-Anteil der Nicht-Elite-Sprites vorher 29/30 Typen 0 %.

**Elite-Mengen (Sim-Datenquelle):** Elite-Minuten 4/10/16/22/28 (isEliteMinute, src/data/waves.ts
elitePack-Flag), Paketgröße `elitePackCount(minute) = min(5, 2 + floor(minute/8))`
(src/sim/systems-waves.ts:129) → bis Minute 25 kumuliert 2+3+4+4 = **13 Elite-Markierungen**
(Pakete Minute 4/10/16/22).

### Lücke im 3D-Proto (Bedarfsmeldung, kein Claim-Zugriff)

`SimBindSource.spawnAt()` setzt `elite: false` HART (src/render3d/simSource.ts:335) — die
Bind-Quelle spawnt Elite-Pakete zwar am Minutenrand (simSource.ts:246-248), markiert sie
aber NICHT in `BindEnemy.elite`/SoA-Flags. Folge: im 3D-Proto (`?sim=bind`) sind heute
**0 Elites erkennbar**, egal was die Render-Ebene tut. simSource.ts ist fremder Claim
(UNBERÜHRT laut Abnahme) → Bedarfsmeldung in `/home/ai/games/.dispatch/requests.md`:
die `wave.elitePack`-Spawns in simSource.ts müssen `elite: true` setzen (Semantik wie
Run-Adapter/2D-Pfad). Bis dahin arbeitet die Probe mit einem dokumentierten SYNTHETISCHEN
Szenario (Minute-25-Dichte, s. K3), das exakt die SoA-Flag-Semantik des Produktionspfads
trifft; der Bind-Quellen-Beleg (0 Elites) wird im Probe-JSON mitgeführt.

## #17504 K2 — eliteRim.ts (API-Entwurf vor Umsetzung)

- `src/render3d/eliteRim.ts` (NEU): `EliteRimLayer(scene, core: EnemyCoreArrays, options?)`.
- Kamera-zugewandter Additive-Glow je lebender Elite (Amber PAL 20), hinter dem Billboard
  (renderOrder zwischen Schatten (1) und Billboards (2)); das Gegner-Sprite überdeckt die
  Glow-Mitte → sichtbar bleibt der Rand = Rim-Look, Silhouette bleibt lesbar.
- Farbton/TTL-Vertrag: `ELITE_RIM_COLOR = 0xffb84d` (PAL 20, identisch zum 2D-Pfad),
  Fade-In 0.12 s, Fade-Out-TTL 0.30 s nach Elite-Tod (keine Leichen-Instanzen).
- Konsumiert bestehende APIs: `EnemyCoreArrays` (sim/view), `pxToM` (sim/units),
  `heightNearest` (worldfield), THREE-Instancing-Muster wie fx.ts. KEINE Edits an
  billboards.ts/sprites.ts/fx.ts/main.ts/simSource.ts.

(Stand je Karte fortgeführt.)
