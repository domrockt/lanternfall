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

## #17504 K2 — eliteRim.ts (umgesetzt)

- `src/render3d/eliteRim.ts` (NEU): `EliteRimLayer(scene, core: EnemyCoreArrays, options?)`.
- Kamera-zugewandter Additive-Glow je lebender Elite (Amber PAL 20), RING-förmiger
  Falloff, gerendert in der OPAKEN Liste mit renderOrder 1.5 — VOR den
  alpha-getesteten Billboards (renderOrder 2, Tiefe schreibend), die die
  Glow-Mitte überdecken → sichtbar bleibt der Rand um die Silhouette (echter
  Rim-Look). Fade-In 0.12 s / Fade-Out-TTL 0.30 s, keine Leichen-Instanzen.
- Konsumiert bestehende APIs: `EnemyCoreArrays` (sim/view), `pxToM`/`mToPx`
  (sim/units), `heightNearest` (worldfield), Instancing-/Shader-Muster wie fx.ts.
  KEINE Edits an billboards.ts/sprites.ts/fx.ts/main.ts/simSource.ts.
- **Render-Pass-Lektion (Probe-Lauf 1/2):** transparente Liste zeichnet das Rim
  ÜBER das opake Sprite → Überstrahlung der Mitte (Elite-Zentrum-Luma 3→236).
  Fix: `transparent:false` (opaque Liste) + Ring-Falloff — danach Luma 5,0.

## #17505 K5 — Test + Probe (umgesetzt)

- `tests/render3d-elite-rim.test.ts`: **11/11 grün** — Farbton-Vertrag
  (ELITE_RIM_COLOR = PAL 20 = 0xffb84d), Elite-Erkennung (alive UND elite),
  TTL-Vertrag (keine Leichen, Re-Spawn im Fade-Fenster), Chaos-Dichte-Fall
  (347/20), Determinismus (bitgleiche fade-/Positions-Arrays), 0-Alloc
  (Struktur-Guard + Heap).
- `scripts/m11-render3d-eliterim-probe.mjs`: eigener Probe-Entry (vite build,
  da billboards.ts `?raw`-Rezepte nutzt), rendert die ECHTE Sim-Kette
  (SimBindSource seed 90210) bis Minute 25 = 90 000 Ticks (1024 Gegner, Pool-
  Deckel; Bind-Quelle hat keinen Kampf → Bestand = Kapazität) und misst
  mit/ohne Markierung im selben Bild. Tore VOR der Messung fixiert im JSON
  (`gatesFixed`), Skript-Exit-Code = PASS/FAIL.

## #17506 K3 — Lesbarkeits-Korridor (gemessen, PASS)

Szenario: Minute-25-Dichte (1024 Gegner), **13 synthetische Elites** im
mittleren Ring (Distanz-Ränge 30–42 — A10 betrifft das Chaos, nicht das
lantern-erhellte Spieler-Zentrum; die Bind-Quelle markiert selbst nicht,
s. K1-Lücke). Vorher-Baseline = dasselbe Bild mit Rim aus.

| Tor (fixiert vor Messung) | Wert | Grenze | PASS |
|---|---|---|---|
| Near-White-Anteil (r,g,b ≥ 240) mit Rim | 0 % | ≤ 4,16 % | ✅ |
| Clip-Delta (r,g,b ≥ 252) ggü. Vorher | 0,000000 | ≤ 0,01 | ✅ |
| Elite-Zentrum-Luminanz (5×5-Mittel) mit Rim | 5,0 (Vorher 3,3) | ≤ 245 | ✅ |
| Draw-Call-Delta | +1 (EIN Instanz-Mesh) | ≤ 1 | ✅ |
| rim-JS / Frame-JS | 0 ms / 0,2 ms | ≤ 0,5 / ≤ 5 ms | ✅ |
| WebGL-Renderer | Mesa Intel RPL-S (kein SwiftShader) | — | ✅ |

Probe-JSON: `~/games/.evidence/m11-render3d-elite-rim-3d/eliterim-probe.json`;
Shots: `~/games/.evidence/m11-render3d-elite-rim-3d/elite-rim-{before,with}.png`,
Abnahme-Kopien in `shots/abnahme/m11-render3d-elite-rim-{before-m25,with-m25,crop-4x}.png`.

**Silhouetten-Verdeckung:** Elite-Zentrum bleibt dunkel (5,0 vs. 3,3 ohne Rim) —
das Sprite überdeckt die Glow-Mitte, das Rim liegt nur um die Silhouette. Rims
WERDEN von näheren Sprites verdeckt (tiefe-korrekt, opaque Liste) — im Crop teils
verdeckt, im Volldbild klar erkennbar.

**art-director-Sichtnotiz (3 Runden, Subagent):**

| Runde | Urteil | Kernbefund | Umsetzung |
|---|---|---|---|
| R1 | FAIL 2/5 | weiche Glow-Wolken statt Band; Amber kollidiert mit gelben Augen; inkonsistente Intensität | → Silhouetten-Anbindung, Orange PAL 19, Deckel + Puls |
| R2 | FAIL 2/5 | dunkles Braun (fehlendes 1/2.2-Encoding im Probe + sRGB-Farbe); Alpha-Test frisst sub-pixel Kontur; Crop trifft keine Elite | → LINEAR-Farbe + Post-Pipeline im Probe, Alpha-Min 0.15, Gain 1.15, Crop-Paar + Helfer |
| R3 | FAIL 3/5 | Feature sichtbar (588 vs. 62 orange px, Chromatik klar von Augen getrennt, 5-8 Elites freisichtig), ABER: Band fragmentiert (nachstehende Nachbar-Billboards übermalen — Rim schrieb keine Tiefe), Crop-Beleg nichtig (96-px-Crop deckte nur ~0,5 m), ~5-7 der 13 verdeckt | → depthWrite:true (R3-Diagnose), Crop 280 px an projizierter Position; **3-FAIL-Regel erreicht — Stopp** |

**Offene Punkte (für Folgelane/Dom-Entscheidung, dokumentiert statt 4. Handversuch):**

1. Band-Closeness: in der Minuten-25-Dichte (1024 Gegner, dichtes Zentrum) wird das Band
   physikalisch korrekt von Vordergrund-Sprites verdeckt; ein durchgehend geschlossener Saum
   ist dort nur an freistehenden Elites erreichbar. Alternativen: (a) Screen-Space-Outline
   (art-director R3 Alternative 3, 2D-Muster m10-elite-rim erlaubt das explizit),
   (b) Elite-Zeichnung mit Verdeckungs-Ausnahme, (c) Akzeptanz „freisichtige Elites markiert".
2. Verdeckungs-Realität ehrlich: 13 markiert, **6/13 freisichtig** (Sweep-Metrik
   `visibleElites`, ≥ 25 orange px im Elite-Fenster; Helfer-Overlay `elite-rim-helper.png`
   dokumentiert die Fundstellen).
3. simSource-Markierung (K1-Lücke) — Bedarfsmeldung läuft; ohne sie meldet die Bind-Quelle
   0 Elites.

**Parameter-Sweep statt Hand-Tuning (Supervisor-Vorgabe, hartes Limit 20):**

Die Rim-Parameter sind Uniforms (`EliteRimLayer.params`: gain/intensity/alphaMin/pulseMin,
kein Shader-Recompile); der Probe wählt aus 12 Varianten (intensity 0.62/0.8/1.0 ×
gain 1.15/1.3 × alphaMin 0.15/0.35) automatisch den besten Kandidaten gegen die
Vorher-Baseline (Tore: nearWhite ≤ 4,16 %, clipDelta ≤ 1 %, Elite-Zentrum-Luma ≤ 245;
Rang: visibleElites, dann orangePx). Ergebnis (`eliterim-probe.json` → `sweep`/`sweepBest`):

- **Best: intensity 1.0, gain 1.3, alphaMin 0.35, pulseMin 0.85** → 1289 orange px,
  **6/13 freisichtige Elites**, nearWhite 0, clipDelta 0, Luma 17,3.
- Schlechtester Kandidat (alter Stand 0.62/1.15/0.15): 796 px, 4/13.
- Alle 12 Varianten im Korridor (Near-White 0 %, Clip-Delta 0) — die Sichtbarkeit war das
  Kriterium, nicht der Korridor.

**Korridor final PASS** (mit Sweep-Best gemessen): Near-White 0 %, Clip-Delta 0,
Elite-Zentrum-Luma 17,3 ggü. 3,3 Vorher, +1 Draw-Call, 0,7 ms rim-JS, Mesa RPL-S.

**art-director-Stand:** R1 2/5, R2 2/5, R3 3/5 (Ziel ≥ 4 nicht erreicht) — nach R3 wurden
dessen Diagnosen (Alpha-Min, LINEAR+Post, depthWrite, Crop-Beleg) umgesetzt und die
Parameter per Sweep gewählt; eine 4. Runde läuft nach der 3-FAIL-Regel nicht. Der Restpunkt
„geschlossenes Band bei verdeckten Elites" ist oben als Entscheidung dokumentiert.

## #17507 K4 — Determinismus + keine Leichen (Belege)

- **Bitgleiche Markierung bei fixem Seed** (Test „zwei Layer mit identischem
  Szenario liefern byte-gleiche fade- und Positions-Arrays"): SoA-Fake seed
  90210, 240 feste dt-Schritte à 1/60, deterministische Elite-Bewegung, ein
  Todesereignis bei Schritt 120 — zwei Läufe liefern BYTE-GLEICHE `fade`- und
  Instanz-Positions-Arrays. Der Layer hat keinen RNG und keine Wanduhr; alle
  Zustände kommen aus der festen dt-Folge und der SoA-Sicht.
- **Keine Leichen-Instanzen** (Tests TTL-Vertrag): nach Elite-Tod läuft das
  Fade-Out über `ELITE_RIM_TTL_S` = 0,30 s, danach ist der Slot `SLOT_FREE`
  und `metrics.instances` sinkt entsprechend (10→8→0 im Chaos-Fall geprüft);
  Re-Spawn im TTL-Fenster startet frischen Fade-In, keine Doppel-Instanz.
- Probe-Beleg (K3-Lauf): `rimMetrics { active: 13, fading: 0, instances: 13 }`
  bei 13 markierten Elites — exakt so viele Instanzen wie Markierungen,
  `eliteMarked: 13` in `sim`.

## Abnahme-Checkliste

- [x] Test grün: Elite-Erkennung + Markierung deterministisch (11/11), Chaos-Dichte-Fall im Korridor.
- [x] Probe-Screenshots Minute-25-Dichte mit/ohne Markierung in `shots/abnahme/m11-render3d-elite-rim-*`.
- [x] art-director-Sichtnotiz in dieser Doku.
- [x] billboards.ts, sprites.ts, hud.ts, bosses.ts, simSource.ts, main.ts, props.ts, fx.ts UNBERÜHRT
      (`git diff --name-only` gegen Lane-Basis enthält nur eliteRim.ts, tests/, scripts/, docs/, shots/abnahme/, board).
- [x] Kein sleep-Warten; Mess-Sperre (flock) nicht nötig (keine FPS-Messung — feste Substeps).
- [x] `.lane-done` am Ende.
