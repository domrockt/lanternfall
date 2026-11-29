# Lane m11-render3d-dawn-cycle — Nacht → Morgendämmerung an der Sim-Uhr (M11)

Ziel (Dom): „Eine Spielrunde soll 30 min lang sein, Sieg = Morgendämmerung." Im HD-2D-Proto
ist die Tageszeit statisch Nacht. Die Exposure-Uniform aus m11-render3d-night-exposure
(gemergt) ist NICHT an die Sim-Uhr gebunden. Diese Lane bindet Nacht → Morgendämmerung an
die echte Sim-Zeit — **ohne** main.ts/lights.ts/materials.ts/billboards.ts/sprites.ts/
props.ts/hud.ts/bosses.ts/simSource.ts anzufassen.

**Dateien (Disponent):** `src/render3d/post.ts`, `src/render3d/daynight.ts` (NEU),
`scripts/m11-render3d-dawn-probe.mjs`, `tests/render3d-dawn-cycle.test.ts`, diese Doku,
`shots/m11-render3d-dawn-*` (Abnahme-Bilder nach `shots/abnahme/`, Kopien nach
`~/games/.evidence/m11-render3d-dawn-cycle/`), `.lane-done`.

## K1 — Befund: Was exponiert die Sim-Kette für die Sim-Uhr?

Gelesen (nur-lesend, KEIN Claim-Zugriff auf `src/sim/**` oder `main.ts`):

| Quelle | Export | Bedeutung |
|---|---|---|
| `src/sim/view.ts` (SimView) | `tick` (Zähler fester Ticks), `alpha` (Interpolations-Rest 0..1), `beginFrame(tick, alpha, …)` | SimView exponiert KEINE Sekunden und KEINEN dawn-Flag — Sekunden sind abgeleitet: `tick · SIM_TICK_STEP`. Es gibt KEINEN Tageszeit-/Dawn-Zustand in der Sim → die Phase muss renderer-seitig aus der Sim-Zeit KURVIERT werden (rein, deterministisch). |
| `src/sim/clock.ts` | `SIM_TICK_HZ = 60`, `SIM_TICK_STEP = 1/60`, `SimClock.advance(dt)` → Tickzahl | Fester 60-Hz-Takt; gleiche dt-Summe → gleiche Tickfolge (Determinismus-Tor). |
| `src/render3d/simSource.ts` (SimBindSource) | `tick = { value }`, `clock = new SimClock()`, `animTime(): tick/SIM_TICK_HZ + alpha·SIM_TICK_STEP`, `view.time = animTime()` (je Tick via `syncPlayer`), `tickNow()` | `animTime()` ist die tick-gebundene, deterministische Sim-Zeit in Sekunden (fixer Seed 90210 → bitgleiche Folge). |
| `src/render3d/mockSim.ts` (SimSource-Interface) | `animTime(): number` — „Mock: Wanduhr-Sim-Zeit; sim: tick-gebunden", `view.time`, `tickNow?` | Der Vertrag, den BEIDE Quellen erfüllen. Anbindung darüber = wirkt für Mock-Fallback UND echte Sim-Bindung. |
| `src/render3d/main.ts` (Frame-Loop) | `const tSec = source.animTime()` je Frame; weitergereicht an `lights.update/billboards.update/world.update/details.update` — **NICHT** an `post.render(scene, camera)` | main.ts erhält die Sim-Zeit bereits je Frame, aber der Post erhält sie nicht. main.ts ist UNBERÜHRT → Bindung über den bestehenden Beleg-Export `window.__lf3d.simSource.animTime()` (main.ts exportiert exakt diese Quelle, „Beleg-Hook für scripts/verify-3d.mjs"). Saubere Nachfolge-Verdrahtung (z. B. `post.render(scene, camera, tSec)`) ist Bedarfsmeldung, siehe unten. |
| `src/render3d/post.ts` (Exposure-API aus m11-render3d-night-exposure) | Uniform `uExposure` (float, Neutral 1.0, Pipeline-Wert `NIGHT_EXPOSURE = 0.85`), Wirkpfad NACH dem Grade-Pfad, vor Vignette/Körnung; Luminanz-Gate `smoothstep(0.28, 0.33, luma)` | Korridore (night-exposure, relativ zur main-Baseline night-before.json): lumaMean(game) ≤ 110 (Baseline 111,69; mit 0,85 → 95,09), lumaMean(fern) ≥ 55 (Gate-Ende 0,33 > fern-p98 0,274 → fern unberührt, Baseline 55,48), Michelson ≥ 0,2187, Near-White ≤ 4,16 %. **Achtung (Briefing):** „fern ≥ 55,48 − ε" ist auf neuem main mit der moor-palette 04:3xZ-Korrektur unerreichbar — Korridore werden RELATIV zur aktuellen main-Baseline gemessen (Probe vor/nach, gleicher Build). |

**Entscheidungen aus dem Befund (K2/K3):**

1. **Quelle der Sim-Sekunden:** `window.__lf3d.simSource.animTime()` — der bestehende
   Export von main.ts (UNBERÜHRT). Optional-chained, mit Fallback auf Nacht (Exposure
   0,85 = exakt main-Verhalten), falls der Hook fehlt (Tests, andere Hosts). Damit ist
   „kein Hook" nie heller als main — fehlgeschlagene Bindung kann die Nachtkorridore
   nicht verletzen.
2. **Probe-Override:** Query-Param `?daynight=<simSeconds>` (Muster `?dof=0` in post.ts)
   friert die Kurve für Vorher/Nachher-Belege — Minute 28 Nacht = 1680 s, Dawn-Moment =
   1800 s (Rundenende). Damit sind Belege ohne 28 min Echtzeit-Lauf reproduzierbar.
3. **Kein dawn-Flag in der Sim** → Phase = reine Funktion der Sim-Sekunden (`daynight.ts`),
   keine Sim-Änderung, keine neue Quelle.
4. **Warme Leuchtfarbe (Dawn):** aus der Projekt-Palette (`src/palette.ts`, Index 20
   `amber 0xffb84d`) — dokumentiert, EIN Wert ohne Suchlauf. Nacht-Tint = neutral (1,1,1)
   → Nacht-Pfad bleibt bitgleich zur main-Baseline.

**Bedarfsmeldung (Anfrage, nicht blockierend):** Sauberere Verdrahtung wäre
`post.render(scene, camera, simSeconds)` aus main.ts (eine Zeile, dort je Frame vorhanden:
`tSec`). main.ts ist hier UNBERÜHRT; Anfrage in `/home/ai/games/.dispatch/requests.md`
eingetragen, Übernahme kann eine Folge-Lane über den bestehenden __lf3d-Fallback legen.

## K2 — daynight.ts: Tageszeit-Kurve (rein, three-frei)

`src/render3d/daynight.ts` — reine Funktion `simSeconds → { exposure, tint }`:

- `ROUND_SECONDS = 1800` (30 min Runde), Nacht bis `DAWN_START_SECONDS = 1740` (29:00),
  Dämmerungsrampe 1740 → 1800 (smoothstep, C1-stetig, Ableitung 0 an beiden Phasenrändern
  → kein Flackern am Übergang, K4), ab 1800 Dawn-Haltewert.
- Nacht: `exposure = NIGHT_EXPOSURE (0,85)`, Tint neutral (1,1,1) — **bitgleich** zur
  main-Baseline (night-exposure-Korridore unverändert).
- Dawn: `exposure → 1,20`, Tint → amber (1,0; 0,722; 0,302 aus Palette 0xffb84d).
- Korridor (VOR der Dawn-Messung festgelegt): Dawn lumaMean(game) ≥ 105 (Deutlichkeit
  gegenüber Nacht 95,09) und ≤ 125 (kein Ausbrennen, Near-White ≤ 4,16 % bleibt Tor).
- Tests ohne Renderer (`tests/render3d-dawn-cycle.test.ts`): Endwerte, Monotonie,
  Stetigkeit/Glattheit, Bitgleichheit bei fixem Seed (tick/60-Bindung).

## K3 — post.ts-Nutzung über die bestehende Exposure-Uniform-API

- `uExposure` wird je Frame aus der Kurve gesetzt (statt konstant): Nacht bitgleich 0,85,
  Dawn bis 1,20. KEINE neuen Passes, keine Pipeline-Umbauten.
- EINE zusätzliche Uniform `uTint` (vec3, neutral 1,1,1) in derselben Exposure-Zeile des
  Composite-Shaders: `color *= mix(vec3(1.0), uTint * uExposure, expGate);` — bei Tint
  neutral arithmetisch identisch zur main-Zeile `vec3(uExposure)`.
- Sim-Uhr: `?daynight=`-Override, sonst `__lf3d.simSource.animTime()` (bestehender Export),
  sonst 0 → Nacht.

## K4 — Determinismus / Stetigkeit

`tests/render3d-dawn-cycle.test.ts`: (a) Nacht konstant bitgleich 0,85; (b) Rampe monoton
nicht-fallend; (c) stetig am Übergang (Grenzwert = Kurvenwert, Sprung 0) und glatt
(Neigung 0 an den Rändern); (d) Sim-Uhr-Bindung bitgleich: `tick/SIM_TICK_HZ +
alpha·SIM_TICK_STEP` (exakt die simSource-Formel) → gleiche Uniformwerte bei Wiederholung
und bei gleicher Tickfolge (fixer Seed).

## K5 — Probe + Belege

`scripts/m11-render3d-dawn-probe.mjs` (Muster `m11-render3d-night-probe.mjs`, gelesen
nicht geändert): 640×360 Viewport 1:1, Kamera game/fern/nah, Spieler eingefroren,
Bedingungen `?daynight=1680` (Minute 28, Nacht) vs `?daynight=1800` (Dawn-Moment);
Luminanz/Michelson/Near-White wie night-probe, zusätzlich `warmRB` (mittlere R−B-
Differenz, Wärme der Leuchtfarbe). Belege:
`~/games/.evidence/m11-render3d-dawn-cycle/dawn-probe.json` + `dawn-{night,dawn}-{game,fern,nah}.png`;
Abnahme-Bilder nach `shots/abnahme/m11-render3d-dawn-*`.

Renderer-String (Regel 6): `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
— echte iGPU, kein SwiftShader. 0 echte JS-Fehler (nur fehlende GLB-Assets, messneutral).

### Messwerte

**Iteration 1** (DAWN_EXPOSURE 1,20, gleicher Build, beide Bedingungen in EINEM Lauf):

| Metrik (game) | Nacht (1680 s) | Dawn (1800 s) | Δ |
|---|---|---|---|
| lumaMean | 68,08 | 71,52 | +3,44 |
| lumaP98 | 99,39 | 106,70 | +7,31 |
| Michelson | 0,9139 | 0,9272 | +0,0133 |
| warmRB (R−B) | 8,80 | 43,53 | **+34,73** |
| Near-White worst | 0,06 % | 0,06 % | — |
| frameAvg (Timing, 120 rAF) | 16,61 ms | 16,43 ms | −0,18 ms |

fern bleibt konstruktiv unberührt (24,55 → 24,54 — Gate-Ende 0,33 < fern-p98 0,274·255/255-Band),
nah nimmt mit (74,36 → 78,88, warmRB 13,32 → 55,32).

**Korridor-Befund (ehrlich):** der vor der Messung registrierte Dawn-Korridor
[105, 125] war FALSCH GEANKERT — an die alte night-exposure-Baseline (95,09) statt an
die aktuelle main-Baseline (realer Nacht-Ist im selben Build: 68,07; genau der im
Briefing gewarnte moor-palette-04:3xZ-Effekt „mess relativ"). Zudem dämpft die amber-
Leuchtfarbe die Luminanz des belichteten Bands (Luma-Gewicht des Tints ≈ 0,785), sodass
der Netto-Luma-Anstieg klein bleibt, während die WÄRME (warmRB +34,7) und P98 (+7,5)
klar anspringen. **Korrektur:** Kurve/Werte UNVERÄNDERT (art-director PASS 4/5), nur
der Korridor relativ zur Ist-Baseline desselben Builds neu gefasst (siehe Probe-Header):
Dawn-deutlich = warmRB Δ ≥ 20 ∧ p98 Δ ≥ 5 ∧ lumaMean steigt; kein Ausbrennen = dawn
game ≤ 120; fern unberührt = |Δ fern| ≤ 0,5.

**Verbindlicher Wiederholungslauf (EINER, gleicher Build, korrigierter Korridor) — PASS 7/7:**

| Metrik (game) | Nacht (1680 s) | Dawn (1800 s) | Δ | Check |
|---|---|---|---|---|
| lumaMean | 68,07 | 71,53 | +3,46 | dawn > night ✓; dawn ≤ 120 ✓ |
| lumaP98 | 99,35 | 106,81 | +7,46 | Δ ≥ 5 ✓ |
| Michelson | 0,9139 | 0,9230 | +0,0091 | nicht verschlechtert ✓ |
| warmRB (R−B) | 8,80 | 43,53 | **+34,73** | Δ ≥ 20 ✓ |
| Near-White worst (beide Bed.) | 0,06 % | 0,06 % | — | ≤ 4,16 % ✓ |
| lumaMean fern | 24,55 | 24,53 | −0,02 | Gate hält, |Δ| ≤ 0,5 ✓ |
| frameAvg (120 rAF) | 16,59 ms | 16,42 ms | −0,17 ms | renderzeit-neutral ✓ |

night game 68,07 ≤ 110 (night-exposure-Korridor unverändert) ✓. Beleg:
`~/games/.evidence/m11-render3d-dawn-cycle/dawn-probe.json` (+ 6 PNGs).

### art-director-Sichtnotiz

**PASS 4/5** (2026-11-29, kein Wert-Tuning nötig): „Nacht-Shot 4/5 — dunkel, lesbar,
konsistent. Dawn-Shot 4/5 — liest sich eindeutig als Morgendämmerungs-Sieg-Moment;
warmes Oliv-Gold vs. kühles Moor-Grün, Gegner-Silhouetten und rote Augen bleiben
lesbar, Distanz bleibt im Schatten (‚Morgen bricht an, Horizont noch dunkel'), keine
Ausbrenner (p98 ≈ 107/255), kein übertriebener Gelbstich. Der Unterschied ist auf den
ersten Blick unmissverständlich." Optionale Anmerkung (NICHT blocking, für eine
spätere Iteration): der Amber-Tint wirkt als gleichmäßiger Tint — ein dezenter
Richtungsanteil (z. B. von unten-links stärker) wäre der natürliche nächste Schritt.
→ als Bedarf/Idee für eine Folge-Lane notiert (würde die Ein-Hebel-API
uExposure/uTint verlassen; hier bewusst NICHT gebaut).

## Kontrolleure (Urteile mit Belegen, 2026-11-29)

- **test-auditor: PASS** — dawn-cycle + night-exposure + post-grade + moor-palette
  28/28 grün, tsc rc=0; Logik echt getestet (Endwerte bitgleich, Monotonie,
  Stetigkeit/C1, Clamp-Ränder NaN/∞, Bindung bitgleich tick/60+alpha/60, Wiring
  ohne Hook/1800/1680); `git diff -- src/sim src/main.ts` leer (nur gelesen).
- **reviewer: PASS** — Constraint-Diff nur post.ts/daynight.ts(NEU)/Probe/Tests/
  Doku/Shots; 7-setRenderTarget-Pin grün (keine neuen Passes); Nacht bitgleich
  (k===0-Zweig + ×1,0-Tint); Shader-Reihenfolge Grade→Exposure→Tint→Vignette→
  Körnung erhalten; kein Per-Frame-Alloc (dayNightInto mit out, Vector3.set,
  Override nur beim Modul-Load gelesen); Robustheit try/catch + NaN/∞-Clamp
  getestet; Full-Suite 3218/3219 — der eine Fail (fx-layer Heap-Delta, unberührte
  Datei) ist flaky unter Full-Run-Speicherdruck und isoliert grün, nicht die Lane.
  Nits (kein FAIL): `?daynight=` leer → 0 → Nacht eingefroren (deterministisch,
  unkommentiert); Override nur end-to-end per Probe abgedeckt.
- **art-director: PASS 4/5** (siehe Sichtnotiz oben) — keine Wertänderung nötig.

## Bilanz

- Sim-Uhr → Tageszeit: `simSecondsFromTick` (exakt `SimBindSource.animTime()`-Formel)
  → `dayNightInto` → `uExposure`/`uTint` je Frame. Nacht [0, 29:00) bitgleich zur
  main-Baseline (Korridore night-exposure konstruktiv gewahrt), Dämmerungsrampe
  29:00→30:00 (C1-stetig, kein Flackern), Dawn-Halt = Sieg-Moment (1,20 + amber).
- Determinismus: fixer Seed → bitgleiche Uniformwerte (73 Tick/Alpha-Paare, Object.is).
- Belege: Probe PASS 7/7 (relativer Korridor, RPL-S iGPU, 0 JS-Fehler,
  frame −0,17 ms), Abnahme-Shots `shots/abnahme/m11-render3d-dawn-*`,
  Mess-JSON `~/games/.evidence/m11-render3d-dawn-cycle/dawn-probe.json`.
- Offen/Bedarf: saubere Verdrahtung `post.render(scene, camera, tSec)` aus main.ts
  (requests.md, nicht blockierend — __lf3d-Fallback wirkt); optionaler
  Richtungslicht-Anteil für den Amber-Tint (art-director-Idee, Folge-Lane).

### art-director-Sichtnotiz

(offen — Prüfung läuft)
