# Lane m11-render3d-main-chest-reward-target

**Ziel:** Evolution-Annahme im Live-Pfad an die Build-SSOT binden — `main.ts` registriert
beim Quellenbau `bindSource.chestRewardTarget = { getBuild: () => powerupsLayer.build,
setBuild: (b) => { powerupsLayer.build = b; } }` (Muster ChestRewardTarget-Kommentar in
`simSource.ts`). Danach läuft die Truhen-Kette (Öffnung + `SIM_EVENT.CHEST` +
`consumeChestEvent`) live an `powerupsLayer.build`, ohne Probe-Glue über
`__lf3dPowerups`/`__lf3dSimBind`. Folgebedarf aus Lane m11-sim-evo-chest-bind
(requests.md 14:40Z, deren K4 Commit a802022e/0e014fdc; Beleg docs/lanes/
m11-sim-evo-chest-bind.md K4).

**Area (Disponent):** src/render3d/main.ts, tests/render3d-main-chest-reward.test.ts,
diese Doku, shots/abnahme/m11-chest-reward-target-*.png.

**Karten:** #26498 K1 Vorher · #26499 K2 Fix · #26500 K3 Abnahme · #26501 K4 Tests/Abschluss.

## K1 — Vorher (#26498)

**Commit <K1>.** Vorher-Belege:

- `grep -n chestRewardTarget src/render3d/main.ts` → **0 Treffer** (rc=1) — die
  Registrierung fehlt im Live-Pfad, die Annahme ist ohne Probe-Glue ein No-op.
- Probe (`~/tmp/m11-render3d-main-chest-reward-target/probe.mjs vorher`, Werkzeug-Skript,
  Muster aus m11-sim-evo-chest-bind K4; dist-Build, `?sim=bind`, iGPU):
  `~/games/.evidence/m11-render3d-main-chest-reward-target/m11-chest-reward-target-vorher.json`
  — **PASS**: Renderer-String `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültig, kein SwiftShader), 0 JS-Fehler. Ablauf: ember L8 + tome L1 über die echte
  Progressions-API → `ready = ["Phönixschwarm"]` (t0) → `debugOpenChest() = true`
  (Öffnung im Live-Pfad belegt, `chestOpenEvents` gefüllt) → über 8 s: Build UNVERÄNDERT
  (ember L8 bleibt, kein Phönixschwarm), `evolutionsAccepted = []`, evo-ready bleibt
  gefüllt — dokumentierter No-op ohne Registrierung, wie im ChestRewardTarget-Vertrag.
- Screenshot `shots/abnahme/m11-chest-reward-target-vorher-1280x720.png`
  („EVOLUTION BEREIT" sichtbar, Build unverändert).

## K2 — Fix (#26499)

siehe unten (in Arbeit).

## K3 — Abnahme (#26500)

**Commit <K3>.** Nachher-Probe (`~/tmp/m11-render3d-main-chest-reward-target/probe.mjs
nachher`, 2 Edit-Iterationen gesamt: zweite prüft den HUD-Text im späten Moment —
im Ereignis-Frame ist „EVOLUTION BEREIT" noch der zuletzt gerenderte Frame, nach
1,5 s geleert): `~/games/.evidence/m11-render3d-main-chest-reward-target/
m11-chest-reward-target-nachher.json` — **PASS**:

- Live-Pfad OHNE Probe-Glue: die Probe setzt `chestRewardTarget` NICHT — die
  Annahme kommt ausschließlich aus der main.ts-Registrierung (K2).
- `debugOpenChest() = true` → **Annahme bei Tick 55**
  (`evolutionsAccepted = [{id: "phoenix", tick: 55}]`).
- Build (Build-SSOT `powerupsLayer.build`): `[{id: "phoenix", level: 8}]` —
  Glutfunke ersetzt (applyEvolution, maxLevel), Tome bleibt.
- HUD-Evo-Hint leert sich beim Öffnen: `ready = []`, 1,5 s nach der Annahme
  auch keine „EVOLUTION"-Texte mehr in `hud.ops()` (abgeleiteter Reset, kein Ghost).
- Renderer-String `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültig, kein SwiftShader), 0 JS-Fehler.
- Screenshot `shots/abnahme/m11-chest-reward-target-nachher-1280x720.png`
  (Sichtprüfung: Evo-Hint-Zone leer, HUD normal).
- Re-Run `npx vitest run tests/render3d-sim-bind.test.ts` → 17/17 grün (K2-Commit).

## K4 — Tests/Abschluss (#26501)

offen.

## Offene Punkte

- (keine)
