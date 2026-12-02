# m11-render3d-hitstop-lokal — lokaler Hitstop (Sim-Freeze) im 3D-Entry

Resthebel aus `docs/lanes/m11-render3d-vfx-bind-frost-flegel.md` Z. 130–134:
„Lokaler Hitstop 50 ms: nicht gebaut — er braucht einen Eingriff in die Sim-Zeit
(`simSource`/Run-Takt).“ Diese Lane baut **nur** den Zeit-Anteil (Freeze), keine
zweite Blitz-Lane (Hit-Flash läuft parallel in `m11-render3d-vfx-trefferblitz-rest`).

Vorbild ist die v1-Semantik (`src/logic/feedback.ts`, `mergeHitStop`,
`MAX_HITSTOP_SECONDS = 0.12`, Budget-Doku `docs/lanes/m10-feedback-budget.md`
Z. 20–29): kurzer, gekappter, sich nicht aufsummierender Stop — hier rein auf
der Darstellungs-/Takt-Seite (Sim-Schritte werden übersprungen, nicht skaliert).

## K0 — Baseline (vor dem Fix)

Werkzeug: `scripts/m11-hitstop-probe.mjs` (Modi `baseline`, `freeze`, `parity`).
Lauf: `flock /home/ai/games/.lf-perf.lock node scripts/m11-hitstop-probe.mjs
--mode baseline --tag before --seconds 180`
(Entry `dist/render3d/index.html?sim=bind&combat=player&hitstop=0`, 640×360,
Auto-Pick 0 gegen Panel-Pausen).
Beleg: `~/games/.evidence/m11-render3d-hitstop-lokal/before.json` (nicht in git).

| Größe | Ist (180 s, `?hitstop=0`) |
|---|---|
| Renderer | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) |
| Frames | 10 684 |
| Sim-Ticks | 10 724 (59,57/s, 1,004 Ticks/Frame) |
| Waffentreffer (Hit-Sink) | 15 |
| Frames pro Treffer | 712,27 (kein Freeze: Tick-Histogramm 10 598×1 Tick) |
| Ticks pro Treffer | 714,93 |
| Frames mit 0 Ticks | 28 von 10 684 (Start/Level-Up-Picks; 0,26 %) |
| Draw-Calls avg / max | 37,77 / 46 |
| fpsMin steady (Buckets 3–179) | 51 |
| JS-Fehler | 0 |
| Freeze-Segmente | **0** (vor dem Fix erwartet) |

Die 15 Treffer in 3 Minuten sind Startwaffe (Kael/Flail L1) ohne Evolutionswaffe —
Kleintreffer triggern bewusst keinen Stop, deshalb ist die Baseline freeze-frei.

## K1 — Stop-Uhr + Trigger (`src/render3d/simSource.ts`)

- `HitStopClock` (Zeile ~292 ff.): eine Deadline + Cooldown-Zeitpunkt,
  `request(nowMs, ms)`, `activeMs(nowMs)`, `stats` (nur Probe/Test).
  - Kappung `HITSTOP_MAX_MS = 120` (v1 `MAX_HITSTOP_SECONDS`), Request 60 ms.
  - Laufender Stop wird **nicht** verlängert/aufaddiert (`rejectedRunning`).
  - Cooldown `HITSTOP_COOLDOWN_MS = 3500` ms ab Stop-Ende. Begründung: 60–67 ms
    je ~3,56 s ⇒ Freeze-Anteil hart **< 2 %**; die Abnahmegrenze ist damit auch
    im Worst Case (Trefferserien mit 300+ Gegnern) eingehalten.
- EIN Trigger-Hook `requestImpactHitStop(isBoss, isElite, isEvolutionHit)`
  (Datei:Zeile ~1022): stoppt nur Wucht-Treffer. Aufrufer:
  - Projektil-Gegnertreffer (`simSource.ts` ~1810): Elite oder Evo-Projektil.
  - Projektil-Bosstreffer (~1856): immer, zusätzlich Evo-Flag.
  - `hitEnemyDirect` (~2173): Elite oder Evo-Direktwaffe.
  - `hitBossDirect` (~2225): immer.
  - `fireDirectWeapon`-Bosszweig (~2043): **Nachtrag K4** — dieser Zweig trifft
    Bosse direkt und umging `hitBossDirect` (erste Freeze-Messung: 0 Requests
    trotz Boss-Treffern). Hook ergänzt; danach 12 Requests / 4 granted.
  - Kleintreffer (normale Gegner, Basiswaffen) triggern nicht.
- `kills`-Telemetrie (Endzustand K4) und `evo`-Flag am Projektil (Herkunft aus
  einer Evolutionswaffe, ohne die Projektil-`weaponId` zu verändern).
- **Kein dt-Skalieren, kein Substep-Bündeln** — der Stop verhindert Schritte.

## K2 — Takt-Anbindung (`src/render3d/main.ts` + `SimBindSource.advance`)

- `SimBindSource.advance` (~1180): solange die Stop-Uhr läuft, spielt die Quelle
  **keine Ticks** und sammelt auch kein `dt` an (Sim-Zeit versetzt, Tickfolge
  identisch). Der rAF-Loop ruft `source.advance(dt)` unverändert weiter auf
  (`main.ts:1770`) — kein `sleep`, kein Blockieren, kein dt-Skalieren.
  Render, Kamera, HUD, Decal-/Partikel-Alterung laufen mit `dt` weiter.
- `?hitstop=0` (Default AN) setzt `setHitStopDefault(false)` **vor** dem
  Quellen-Bau (`main.ts:2498`); der Hook ist dann restlos aus (keine Requests,
  Uhr geleert). Die bestehenden Entry-Text-Pins (`createSimBindSource()`,
  `if (!levelupPaused) source.advance(dt);`) bleiben unverändert.
- Beleg-Hook `__lf3d.hitStop` (`enabled()`, `activeMs(now)`, `stats()`,
  `main.ts:2091`), nur Mess-Hook, kein Frame-Allokat.

## K3 — Vertragstest (`tests/m11-render3d-hitstop.test.ts`, 6/6 grün)

- (a) Kappung 120 ms + Nicht-Verlängerung; (b) Cooldown 3500 ms (≥ 250 ms),
  `rejectedCooldown`; (c) `activeMs/consumeHitStop` = 0 nach Ablauf;
  (d) Determinismus: zwei `SimBindSource` (Seed 90210, Bot, 1800 Ticks) mit und
  ohne Stop → identische Tickzahl und Endzustand (Kills/Level/XP/Bosse/
  Gegnersummen); der Stop wurde real gespielt (`granted > 0`).
  Hinweis: die Bind-Sim führt keine Spieler-HP (Gegner teilen dort keinen
  Schaden aus) — Endzustand umfasst alle tatsächlich vorhandenen Zustände.
- (e) `hitStop:false` bzw. `?hitstop=0`: 0 Requests, auch nach 600 Kampf-Ticks.

## K4 — Abnahme

### Freeze-Messung (Boss-Treffer, Flail L8, Boss + normale Gegner)

`flock /home/ai/games/.lf-perf.lock node scripts/m11-hitstop-probe.mjs
--mode freeze --tag nachher --seconds 20 --shots 1`
Beleg: `~/games/.evidence/m11-render3d-hitstop-lokal/nachher.json`

| Größe | Messung | Gate |
|---|---|---|
| Freeze-Segmente | 5 (davon 4 vollständig) | – |
| Dauer je vollständigem Segment | **66,7 / 66,7 / 66,7 / 66,7 ms** | 50–70 ms ✅ |
| Renderframes je Segment | **4 / 4 / 4 / 4** | 3–5 ✅ |
| Cooldown | 14 Requests, 5 granted, **9× `rejectedCooldown`** | ≥ 250 ms ✅ |
| Freeze-Anteil der Laufzeit | **1,44 %** (287,4 ms / 20,0 s) | ≤ 2 % ✅ |
| JS-Fehler | 0 | ✅ |

Ehrlich: Das **erste** Segment des Fensters ist mit 20,6 ms / 3 Frames
abgeschnitten — der Stop lief bereits, als der Sampler startete (Setup-Treffer
im rAF-Fenster vor der ersten Probezeile). Die vier vollständigen Segmente
liegen im Korridor; die Segmentdauer wird über die aktiven Renderframes
gemessen und rundet 60 ms auf die nächste Framegrenze (66,7 ms).

### FPS / Draw-Calls (180 s, Default AN vs. Baseline)

`--mode baseline --tag after2 --seconds 180 --hitstop 1`.
Belege: `before.json`, `after2.json`.

| Größe | before (`?hitstop=0`) | after2 (Default AN) | Delta / Gate |
|---|---:|---:|---|
| fpsMin steady (Buckets 3–179) | 51 | **58** | **+7** (Gate ≥ −1) ✅ |
| fpsAvg steady | 59,83 | 59,99 | +0,16 ✅ |
| Draw-Calls avg / max | 37,77 / 46 | 37,77 / 46 | **±0 / ±0** ✅ |
| Sim-Ticks | 10 724 | 10 737 | 100,1 % (Freeze-frei: 0 Requests*) |
| JS-Fehler | 0 | 0 | ✅ |

\*Der 180-s-Default-Lauf mit Startwaffe L1 hat keine Elite-/Boss-/Evo-Treffer →
0 Requests; das ist der Beleg, dass Kleintreffer den Hook nicht auslösen.
Der frühere `after`-Lauf (gleiche Binärform, vor dem K2-Refactor) hatte einen
isolierten 28-fps-Bucket bei Sekunde 88 (0 Requests im ganzen Lauf, also nicht
durch den Stop verursacht); `after2` auf dem finalen Build ist sauber.
fpsMin „roh“ über alle Buckets ist in beiden Läufen der Start-/End-Stall
(2 bzw. 1) und daher kein Gate.

### Determinismus-Parität (10 Sim-Minuten / 36 000 Ticks)

- Wanduhr-Probe (`--mode parity`, Beleg `parity.json`): beide Seiten laufen
  realtime; die Default-Seite ist nach 10 min Wanduhr **207 Ticks im Rückstand**
  (Freeze verschiebt die Sim-Zeit absichtlich) — deshalb ist ein Wanduhr-Snapshot
  kein gültiger Zustandsvergleich.
- Gleicher-Tick-Harness (einmalig, `~/games/.evidence/.../parity-equal.mjs`,
  Beleg `parity-equal-tick.json`): beide Seiten auf **exakt 36 000 Ticks**
  gefahren (Default in 6 Chunks, zwischen den Chunks 3,6 s Wanduhr für den
  Cooldown), Auto-Pick 0. Ergebnis: **diff = []**, tick 36 000 = 36 000,
  Level/XP/Kills/Bosse/Truhen/alive/Gegnersummen identisch; Default spielte
  dabei **2 Stops** (33 Requests, 31× Cooldown-Ablehnung), 0 JS-Fehler.

### Beleg-Shot

`shots/abnahme/m11-hitstop-freeze-vergleich.png`: links Freeze-Frame
(Tick 1341, Stop aktiv, Flail-Einschlag am Boss), rechts Folge-Frame
(Tick 1395, +54 Ticks) — 2×-Nearest-Crop. Zwei Screenshots **innerhalb** der
60 ms sind mit Playwright nicht möglich (Screenshot-Latenz ~100 ms), deshalb
Freeze-Frame vs. Folge-Frame desselben Bosskampfs statt identischer Tick.

## Hebel (Datei:Zeile)

- `src/render3d/simSource.ts`: `HITSTOP_MS`/`HITSTOP_MAX_MS`/`HITSTOP_COOLDOWN_MS`
  (ab ~294), `setHitStopDefault` (290), `HitStopClock` (319),
  `requestImpactHitStop` (1167), Skip in `advance` (1180), Aufrufer an
  Projektil-/Direkt-/Boss-Treffern (Gegner ~1810, Boss ~1856, Direkt-Boss
  ~2043, `hitEnemyDirect` ~2173, `hitBossDirect` ~2225).
- `src/render3d/main.ts`: `setHitStopDefault` vor dem Bau (~2498),
  `__lf3d.hitStop` Beleg-Hook (~2091); `advance`-Zeile unverändert (1770).
- `tests/m11-render3d-hitstop.test.ts`, `scripts/m11-hitstop-probe.mjs`.

## AD-Abnahme (Wucht)

`art-director` auf `shots/abnahme/m11-hitstop-freeze-vergleich.png`:
**PASS, 3,6/5** (Schwelle ≥ 3,5). Belege im Urteil: Einschlag-Masse am Boss
gegenüber dem Folge-Frame messbar verschoben/vergrößert (4/5), Unterschied
eindeutig (4,5/5), HD-2D-Stil 3/5 (flächige Sichel ohne Taper, Kontakt-Cue
fehlt). Konkrete Folgehebel: 1-px-Kontur zwischen Flegelkopf und Ziel,
3–5-px-Funkenkranz nur an der Berührfläche, Sichel verjüngen, Freeze-Frame mit
lesbarer Schädelkontur wählen.

## Offene Punkte

- Screenshot-Latenz > Freeze-Dauer: ein echtes „gleicher Tick“-Bildpaar wäre
  nur per Video-Screencast möglich (nicht Teil dieser Lane).
- Der Stop friert auch `source.animTime()` (Gegner-Animation) für 60 ms ein —
  gewollt für den Freeze-Look; Kamera/HUD/Partikel laufen weiter.
- Boss-HP im Freeze-Setup künstlich hoch (1e9) und Position gesetzt — reine
  Mess-Inszenierung, kein Spielverhalten.
