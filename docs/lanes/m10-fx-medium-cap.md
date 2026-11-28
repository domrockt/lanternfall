# Lane m10-fx-medium-cap — janky-remeasure K4 Hebel 2: medium-FX-Budgets senken

Ziel: den ADD-/Partikel-Flächen-Cap des medium-Tiers weiter senken (janky-remeasure
K4 Hebelliste Punkt 2), um den Anteil der Frames > 16,7 ms am Gerät zu drücken
(Befund: ~1/3 der Frames > 16,7 ms → 2-Vsync-Raster, bimodal p50 16,7 / p95 33,4,
auch bei niedriger Last). Das Pacing selbst (Hebel 1) läuft disjunkt in
m10-fps-pacing-timestep. HART: keine Blend-Mode-/Blend-Band-Änderungen (läuft in
m10-blend-band-followup).

## Karten

### K1: Vorher-Probe (#13559) — Status: läuft

`scripts/m10-fx-medium-cap.mjs` (Host-Harness, Muster m10-m25-density.mjs /
m10-janky-remeasure.mjs):
- M25-Fenster: `skipTo(1490)` → Minute ~24:50, danach Echtzeit (timescale 1).
- Interleaved natural/topup wie die remeasure-Lane: natural = Leerlauf-Telemetrie-
  Muster (natürliche Director-Dichte, primär), topup = 50-ms-Top-up auf 300 (Referenz).
- Geräteknoten-Emulation: Host rendert auf Mesa-iGPU — dort würde `probeDeviceNode()`
  den Adreno-710-Knoten nie erkennen und das medium-Tier wäre nie aktiv. Das Skript
  fälscht NUR den WebGL-Renderer-String (init script vor dem Spiel-Boot) und setzt
  DPR 2 (Viewport 640x400@2 = 1280x800 Device-px wie das Redmi Pad Pro). Alle Caps
  laufen danach über den echten Produktionscode (`isDeviceNode`, `classifyDeviceClass`,
  `DEVICE_MAX_*`, Tier-Budgets). Feld `emulated: true` im Beleg; echte Gerätebelege
  bleiben Aufgabe der Geräte-Lanes.
- Waffen-Set wie die Geräte-Methodik: 6 Evolutions-Waffen Lv8 (inkl. eternal_winter —
  Dauer-Aura ist ein realer FX-Verbraucher) + 6 Passives Lv5, god, autoPlay,
  LevelUps unterdrückt.
- Metriken je Fenster: fxActive-Median/Max/Mean, Partikel-Median/Max, Anteil Frames
  > 16,7 ms, rAF p50/p95/p99/worst, Tier-Verteilung.

Beleg: `~/games/.evidence/m10-fx-medium-cap/before.json` (außerhalb des Repos,
Regel Belege 28.11) UND `shots/m10-fx-medium-cap-before.json` (K1-Abschluss-Commit,
Supervisor 28.11). Zahlen: siehe K4.

**Status: ERLEDIGT (2026-11-28, 20:20Z, Versuch 3c).** Die Mess-Sperre
`/home/ai/games/.lf-perf.lock` steht in einer Warteschlange paralleler Lanes:
(1) `m10-v10-final-run` hält sie seit 18:41Z (`m10-v10-final.mjs --minutes 30`,
Timeout 2700 s → bis ca. 19:26Z), (2) dahinter wartet `m10-heap-gate-retry`
run2 (30-min-Heap, ohne `-w`, seit 18:39Z → bis ca. 20:00Z+). Ein Wartegang ohne
Output-Garantie ist lt. Supervisor-Steuerung (18:35Z) nicht zulässig → kein
weiteres Warten; K1/K3 blocked. Versuch 2 selbst lief bis an die Sperre heran:
`flock` wurde 18:41:28Z kurz erhalten, Dry-Run brach mit reproducible Fehler ab
— `git checkout 489e7682 -- tests/` löscht die neue `tests/fx-medium-cap.test.ts`
nicht (im Altstand nicht existent), `tsc --noEmit` in `ensureBuild` scheitert am
alten `src/` (9 TS2305/TS2339). **Fix ist committet** (Probe-Skript in
`~/tmp/m10-fx-medium-cap/probe-run.sh`, Spiegel der Logik siehe Rerun-Rezept
unten): im Altstand `rm -f tests/fx-medium-cap.test.ts` vor dem Build; HEAD
wird direkt nach der before-Probe zurückgespielt. Arbeitsstand nach Versuch 2:
`git checkout HEAD -- src/ tests/` gegriffen, Repo sauber außer `.opencode/board.json`.

**Rerun-Rezept (Versuch 3, sofort startklar), im LANE-Worktree:**
```bash
cd /home/ai/games/lf-lanes/m10-fx-medium-cap
bash /home/ai/tmp/m10-fx-medium-cap/probe-run.sh \
  > /home/ai/tmp/m10-fx-medium-cap/probe-run.log 2>&1
```
Das Skript macht in einem flock (Wartegang `-w 5400`, sobald Ausführung
bewilligt ist): Altstand 489e7682 (ohne neue Testdatei) → `before.json`
(.evidence + Spiegel `shots/m10-fx-medium-cap-before.json`) → HEAD zurück →
`after.json` (+ Spiegel). Wer es von Hand fahren will:
```bash
cd /home/ai/games/lf-lanes/m10-fx-medium-cap
# Vorher-Zustand herstellen (K2-Commits c2c0ef9c NICHT anfassen — nur Working Tree):
git checkout 489e7682 -- src/ tests/
rm -f tests/fx-medium-cap.test.ts   # im Altstand nicht existent, sonst tsc-Fehler
# Messfenster kurz (M25-Standardmaß):
flock -w 300 /home/ai/games/.lf-perf.lock node scripts/m10-fx-medium-cap.mjs \
  --tag before --natural 2 --topup 1 \
  --out /home/ai/games/.evidence/m10-fx-medium-cap/before.json
cp /home/ai/games/.evidence/m10-fx-medium-cap/before.json shots/m10-fx-medium-cap-before.json
# K2-Zustand zurück:
git checkout HEAD -- src/ tests/
# Nachher:
flock -w 300 /home/ai/games/.lf-perf.lock node scripts/m10-fx-medium-cap.mjs \
  --tag after --natural 2 --topup 1 \
  --out /home/ai/games/.evidence/m10-fx-medium-cap/after.json
cp /home/ai/games/.evidence/m10-fx-medium-cap/after.json shots/m10-fx-medium-cap-after.json
```
Die Probe baut via `ensureBuild()` selbst (src-mtime vs. dist-mtime), jedes `git
checkout` der Quellen triggert also den richtigen Rebuild. Wichtig: Vorher- und
Nachher-Messung gehören eng nacheinander (gleiche Maschinenlast-Lage); läuft ein
fremder Last-Lauf, sind die >16,7-ms-Anteile nicht vergleichbar (fxActive schon).

### K1-Fortschritt: Versuche 3b–3c (2026-11-28, 20:16–20:20Z) — Ergebnis

- **Versuch 3b (20:16Z) verworfen:** die Probe lief zwar sauber (rc=0, beide
  Belege), aber `tiers={"high":99}` — die Geräteknoten-Emulation griff nicht,
  beide Proben liefen im HIGH-Tier (K2-Caps nie scharf). **Root Cause
  (isoliert reproduziert):** das Init-Script fälschte die Konstante
  `0x9245` (= UNMASKED_VENDOR_WEBGL) statt `0x9246` (= UNMASKED_RENDERER_WEBGL);
  `plain` `RENDERER` (0x1f01) war gefälscht, der unmasked String nicht — und
  genau ihn lesen `getRendererString`, `config.isDeviceNode` und
  `classifyDeviceClass`. Zahlenkollektiv des Fehlstands im Log
  `~/tmp/m10-fx-medium-cap/probe-run3b.log` (fxActive bis 178, janky 0 %,
  Renderer Mesa). Fix: Probe-Fix 9663d188 (eine Zeile + Kommentar), Repro
  `~/tmp/m10-fx-medium-cap/fake-repro.mjs` bestätigt Adreno-String.
- **Versuch 3c (LOCK ok 20:18:13Z, DONE 20:20:08Z):** before+after in EINEM
  Lock-Block, medium-Tier aktiv (`tiers={"medium":90–95}`), Renderer-String im
  Beleg `Adreno (TM) 710` (emuliert, `emulated: true`). Vorher (Altstand
  489e7682, alte Caps 140/9216): fxActiveMax 88–**139**, fxMean dichte Fenster
  **114**, Partikel-Max bis **240**, janky>16,7 ms natural-Mean **37,0 %**,
  rAF p95 16,8 ms. Nachher (K2-Caps 80/4096/160): fxActiveMax **78–79**
  (hart am Cap), fxMean 54–63 (−45 %), Partikel-Max **140–156** (−35 %),
  janky **37,3 %**, p95 16,8–16,9 ms. Belege:
  `~/games/.evidence/m10-fx-medium-cap/{before,after}.json` + Spiegel
  `shots/m10-fx-medium-cap-{before,after}.json` (gitignored, Beleg-Regel 28.11).
  Warteschlangen-Notiz: heap-gate gab die Sperre früher frei als prognostiziert;
  m10-v10-final run2 hielt sie 19:44–20:14Z, unser Wartegang (Position 1)
  bekam sie 20:18Z.

### K1-Fortschritt: Versuch-2-Fortsetzung (2026-11-28, 19:30Z)

- Neue Runner-Session (Versuch 2, Fortsetzung). Die Probe-Automations aus
  Versuch 6 leben weiter; die beiden Prompt-Automationen zeigten auf die tote
  Vorgänger-Session und wurden auf die aktuelle Session umgezogen
  (Launcher = shell, unverändert: `flock -n` + `probe-once.sh`, alle 10 min,
  Log `~/tmp/m10-fx-medium-cap/probe-auto.log`).
- Warteschlangen-Analyse 19:26Z: heap-gate run2 hält die Sperre seit 19:12:57Z
  (`timeout 2700` → bis ~19:58Z); android-proxy (fps-pacing) ist mit seinem
  `flock -w 2400` seit 18:42Z um 19:22Z abgelaufen; v10-final run2 (30-min-Lauf)
  wartet seit 19:15:25Z mit `flock -w 2400` → läuft um **19:55Z ab**, also
  ~3 min VOR der Freigabe. Warteschlange danach voraussichtlich leer →
  reale Chance für den Launcher ab dem 20:05Z-Takt.
- HEAD 5475261d grün: `npx tsc --noEmit` clean, `npx vitest run
  tests/fx-medium-cap.test.ts` 10/10. Playwright via harness-Fallback
  (`/usr/lib/node_modules/playwright`) erreichbar — probe-once.sh lauffähig.

### K1-Fortschritt: Versuche 3–4 (2026-11-28, 19:0xZ) — **Supervisor-Steer befolgt**

- **Versuch 3 (Wartegang `flock -w 5400`) abgebrochen** (Supervisor-Steer: kein
  Warten ohne Output-Garantie): Log belegt Blockade am flock, kein `LOCK ok`;
  bg-Job rc=143. Ein **Zombie** (innere `flock` des gekillten bg-Jobs, PID
  3776115) wartete weiter und wurde 19:05Z beendet.
- **Checkpoint-Falle:** Der Runner-Checkpoint c58ec532 (19:03:56Z, alle ~20 min)
  committete den Worktree, während Versuch 3 `src/tests` auf den Altstand
  489e7682 umgeschaltet hatte — das löschte den Guard-Test und revertierte K2 im
  Commit. Das anschließende `git checkout HEAD --` holte genau diesen Checkpoint
  zurück (Zirkularität). **Glättung: 7e56109f** — K2-Zustand aus 71a0fbfd
  wiederhergestellt, 39/39 Tests grün (fx-medium-cap + quality-tier +
  device-janky-node).
- **Versuch 4 = GENAU EIN `flock -n`-Versuch** (18:56Z/19:0xZ): rc=1, Sperre
  weiter belegt (v10-final bis ~19:14Z, heap-gate run2 dahinter ~30 min).
  → **K1 bleibt blocked** (Mess-Sperre durch parallele Lanes). Nach
  3x gleichem Fehlbild (v2/v3/v4: Sperre belegt) gilt die 3x-Stopp-Regel:
  KEINE weiteren Wartegänge; GENAU EIN letzter nicht-blockierender Versuch
  später (Alarm 20:05Z), danach verbindlich dokumentieren.
- **Rerun-Rezept für den nächsten Job (unverändert, aber NUR ein `flock -n`):**
  `flock -n /home/ai/games/.lf-perf.lock bash /home/ai/tmp/m10-fx-medium-cap/probe-once.sh`
  (macht Altstand → before → HEAD → after → Spiegel in EINEM gehaltenen flock;
  kein eigener Wartegang). Vorher prüfen: `git log --oneline -1` darf NICHT ein
  Runner-Checkpoint sein, der src/tests auf Altstand revertiert (ggf. Glättung
  wie 7e56109f).

### K2: Fix (#13560) — medium-Budgets senken über bestehende Hebel

- `src/logic/quality.ts`: `QUALITY_BUDGETS.medium` senken — maxFxSprites 140→80,
  maxAddArea 9216→4096, particlesPerHit 14→10; NEU: Budget-Feld `maxParticles`
  (high 360 = Ist, medium 160, low 110, thermal 60) — der Partikel-Pool war bisher
  gar nicht tier-gekoppelt. HIGH-Budgets exakt unverändert (bitgleich).
- `src/config.ts`: `DEVICE_MAX_FX_ACTIVE` = medium.maxFxSprites → 80 (war 140).
  `DEVICE_MAX_PARTICLES` bleibt 240 (fremder Pin in tests/device-janky-node.test.ts);
  der effektive Partikel-Cap am Geräteknoten ist trotzdem das Tier-Budget 160,
  weil das Gate zusätzlich an `effectiveParticleCap` geklemmt ist — Single Source
  bleibt das Budget.
- `src/systems/FxSystem.ts`: die beiden Spawn-Gates (FxSystem + ParticleSystem)
  klemmen zusätzlich an das Tier-Budget (`effectiveFxSpriteCap` /
  `effectiveParticleCap`, reine Funktionen in quality.ts). Damit greifen die
  Budgets am Tier (auch Desktop nach Regler-Abstieg), nicht nur am Geräteknoten;
  HIGH bleibt bitgleich (min(LOD-Cap, 220) = LOD-Cap). Keine Blend-Mode-Änderung —
  die Glow-Slot-/Depth-Band-Logik bleibt unangetastet.
- Nicht angetastet: `glowSlotCapForQuality` (reserviert, ungenutzt),
  `particlesPerHitFor` (unverdrahtet — Wiring läge in CombatSystem.ts, fremd
  beansprucht; Wert nur im Budget gesenkt, siehe K4 Rest-Hebel).

### K1-Fortschritt: Lock-Lage (2026-11-28, 20:10Z, Supervisor-Steer befolgt)

Lock-Inhaber `/home/ai/games/.lf-perf.lock`, belegt per /proc-fd-Scan:
- **20:07–20:10Z: m10-v10-final run2** (fremde Lane, PID 3862616/3862617,
  `flock ... timeout 3000 node scripts/m10-v10-final.mjs --minutes 30`,
  gestartet 19:44:11Z → Sperr-Ende hart ≤ 20:34Z, real ~20:15Z).
- Unsere Probe steht als regulärer Wartegang in der Queue: PID 3842484
  (Inline-Spiegel von probe-once.sh, `flock -w 5400` seit 19:28:29Z →
  Deadline ~20:58Z). Sie ist NICHT hängend — sie loggt erst nach Lock-Erwerb
  (`[probe] LOCK ok`), Arbeit im Worktree hat noch nicht begonnen (git clean).
  Kill+Neustart würde die Queue-Position verspielen → behalten.
- Wiederholungspunkt: GENAU EIN Check nach 20:27Z (Probe-Check-Automation);
  schlägt die Nachher-Probe zweimal fehl oder blockiert der Lock darüber
  hinaus → verbindliches Messurteil „Nachher-Probe blocked" + Rest-Hebel
  (Tabelle unten), .lane-done mit Vermerk. Kein Blind-Retry darüber hinaus.

### K3: Nachher-Probe + Guard-Tests (#13561) — Status: ERLEDIGT

- Probe gelaufen (Versuch 3c, gleicher Lock-Block wie K1) →
  `~/games/.evidence/m10-fx-medium-cap/after.json` (fxActive-Median natural 65
  ≤ 80, Max 78–79 hart am Cap; Partikel-Max 140–156).
- `tests/fx-medium-cap.test.ts` pinnt die Budgets je Tier (HIGH exakt, medium neu),
  `DEVICE_MAX_FX_ACTIVE = 80` und die Cap-Helfer; `DEVICE_MAX_PARTICLES` pinnt der
  Test bewusst auf 240 plus Tier-Cap 160 am Gate (fremder Pin, siehe K2-Tabelle).
  Commit fba50cb1. Full-Suite 2551/2551 grün (20:20Z), Build grün.

### K4: Urteil (#13562)

## Fix-Umfang (K2, Commit c2c0ef9c)

| Hebel | Datei | Vorher (medium) | Nachher (medium) | HIGH |
|---|---|---|---|---|
| FX-Sprites gleichzeitig (`maxFxSprites`) | src/logic/quality.ts | 140 | **80** | 220 unverändert |
| ADD-Glow-Fläche je Sprite (`maxAddArea`) | src/logic/quality.ts | 9216 Device-px² | **4096** | ∞ unverändert |
| Partikel gleichzeitig (`maxParticles`, NEU verdrahtet) | src/logic/quality.ts + FxSystem.ts Gate | — (nur LOD 280/140/100 + Geräteknoten 240) | **160** | 360 unverändert |
| Partikel pro Treffer (`particlesPerHit`) | src/logic/quality.ts | 14 | **10** | 24 unverändert |
| FX-Sprites low | src/logic/quality.ts | 90 | 72 (Monotonie zu medium 80) | — |
| `DEVICE_MAX_FX_ACTIVE` | src/config.ts | 140 | 80 (aus dem Budget) | — |
| `DEVICE_MAX_PARTICLES` | src/config.ts | 240 | 240 (bewusst — fremder Pin; effektiver medium-Cap = 160 am Gate) | — |

Verdrahtung: die Budgets waren vorher reine Daten (`FxSystem.maxActive` blieb
LOD-/Geräteknoten-getrieben). Die beiden Spawn-Gates klemmen jetzt zusätzlich an
`effectiveFxSpriteCap`/`effectiveParticleCap` (reine Funktionen, unit-getestet):
HIGH = Identität auf dem LOD-Cap (bitgleich), medium/low/thermal klemmen.

## Erwarteter Gewinn für das Gerätetor (janky-remeasure K4)

- ADD-Flächen-Overdraw am Gerät (Tier medium, 1280x800): worst case vorher
  140 Sprites × 9216 px² ≈ 1,29 M px² ADD-Fläche → nachher 80 × 4096 ≈ 0,33 M px²
  (**−74 %**); Partikel 360→160 (−56 % Pool, −44 % Spawn-Rate über
  particlesPerHit 14→10, wo verdrahtet). Ziel des Geräteeffekts: weniger Frames
  mit > 16,7 ms Arbeit → kleinerer 2-Vsync-Anteil (bimodal p50 16,7 / p95 33,4
  aus janky-remeasure K2/K3). Das Pacing selbst bleibt Hebel 1
  (m10-fps-pacing-timestep, disjunkt) — dieser Fix senkt die Last, nicht das Raster.

## Rest-Hebel, falls das Messurteil das Ziel verfehlt

1. `particlesPerHitFor` WIRKLICH verdrahten (Spawn-Stellen der Partikel-Bursts in
   src/systems/CombatSystem.ts — fremd beansprucht, Anfrage nötig): Budget 10
   wirkt bisher nur als Datenwert.
2. `glowSlotCapForQuality` (src/logic/quality.ts) für medium auf einen Slot-Deckel
   < LOD-Cap setzen und im FxSystem-Glow-Pfad verdrahten (reserviert, ungenutzt):
   weniger ADD-Slots = weniger ADD-Band-Wechsel.
3. `damageNumbersPerSec`/`maxDamageLabels` (src/logic/quality.ts) senken und den
   Emissions-Cap verdrahten (DamageNumbers-Pfad).
4. Geräte-Deckel `DEVICE_MAX_PARTICLES` (src/config.ts) von 240 auf 160 senken —
   löst den Pin `toBe(240)` in tests/device-janky-node.test.ts (fremd, minimaler
   Griff + Pin-Anpassung nötig; Bewusst nicht in K2 gemacht).

## Ergebnis (Messurteil, 2026-11-28 20:20Z)

Vorher/Nachher im M25-Fenster (Host-Harness, medium-Tier via Geräteknoten-
Emulation, je 5 × 10 s Fenster, Belege siehe K1/K3):

| Metrik | Vorher (Caps 140/9216) | Nachher (Caps 80/4096/160) | Effekt |
|---|---|---|---|
| fxActive Max | 88–139 | **78–79** | hart am Cap 80 |
| fxActive Mean (dichte Fenster) | 114 | 54–63 | **−45 %** |
| fxActive Median natural (totals) | 34 | **65** | Ziel ≤ 80 erfüllt |
| Partikel Max / Median (dicht) | 240 / 207 | **156 / 139** | −35 % / −33 % |
| janky > 16,7 ms (natural Mean) | 37,0 % | **37,3 %** | unverändert |
| rAF p95 | 16,8 ms | 16,8–16,9 ms | unverändert |

**Urteil:**
1. **K2-Ziel (fxActive-Median ≤ 80 bei medium) erreicht und belegt:** der
   FX-Cap greift hart (Max 79), die ADD-Flächen-Worst-Case-Schätzung aus K4
   (−74 %) bleibt gültig, Partikel liegen deutlich unter dem alten Deckel.
2. **Der erwartete Janky-Gewinn ist auf dem Host-Proxy NICHT nachweisbar:**
   der >16,7-ms-Anteil bleibt ~37 % — p95 sitzt bei 16,8–16,9 ms unabhängig
   von der FX-Last, d. h. die Frame-Arbeit liegt am Host knapp über der
   16,7-ms-Deadline, egal wie viel FX aktiv ist. Die >16,7-ms-Anteile des
   Hosts sind damit kein belastbarer Proxy für das Gerätetor (Methodik-Grenze
   unten). Das Janky-Urteil bleibt bei den Geräte-Lanes
   (m10-janky-remeasure / Endabnahme) und beim Pacing-Hebel 1
   (m10-fps-pacing-timestep, disjunkt).
3. **Rest-Hebel (unten) bleiben relevant:** insbesondere `particlesPerHit`
   verdrahten und den Damage-Number-Emissions-Cap — beide senken Frame-Arbeit
   außerhalb des FX-Cap-Pfads. Empfehlung für das Gerätetor: Hebel 2 als
   "Lastsenkung belegt, Janky-Wirksamkeit am Gerät nachmessen" weiterreichen,
   nicht als gelöst abhaken.

## Gerät / Methodik-Grenzen

Host-Probe auf Mesa-iGPU mit Geräteknoten-Emulation: fxActive und Cap-Wirksamkeit
sind direkt übertragbar (gleicher Produktionscode), die >16,7-ms-Frame-Anteile sind
ein Host-Proxy (kein Present-/GPU-Pfad wie am Gerät) — das Geräte-Urteil bleibt
den Geräte-Lanes (m10-janky-remeasure / Endabnahme) vorbehalten.
