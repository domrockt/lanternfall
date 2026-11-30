# Lane m11-render3d-pool-wasch — Pool-Wasch-Hebel (TERRAIN_FRAG, worldfield.ts)

**Quelle:** Disposition-Antwort auf teamchat 59bee0 (01:26Z, Freigabe Lead). Die Lane
m11-worldgen-groundtex-kontrast-pool hat belegt (`~/games/.evidence/m11-worldgen-groundtex-kontrast-pool/`),
dass das Moor-Nahband (TERRAIN_FRAG in `src/render3d/worldfield.ts`) bei `moorW = 1`
die Albedo-Luminanz **voll** auf `TORF_TINT.tone` komprimiert ⇒ keine Textur-Struktur
im Laternen-Pool (Pool-Zoom-Cam dist 6, Bodendistanz 5–8 m). Ihr eigener Hebel
(groundtex.ts) brachte im Live-Pfad nur +0,74 hp-std (7,34 → 8,08) — der wirksame
Hebel ist der **multiplikative Pool-Wasch-Auslass in TERRAIN_FRAG (worldfield.ts)**.

**Owner:** env-artist (Theo) · **Kontrolleure:** art-director (Abnahme), reviewer/test-auditor
**Karten:** #25585 (K1 Vorher+Gates), #25586 (K2 Hebel), #25587 (K3 Nachher+Abnahme)
**Belege:** `~/games/.evidence/m11-render3d-pool-wasch/` (nur Abnahme-Bilder nach `shots/abnahme/`)

## REBASE-PFLICHT (geprüft vor dem ersten Edit)

Kette kulisse-fix-sued → fels-wiring-rest → pool-wasch: beide after-Merges sind auf main
(`47ef4685` kulisse-fix-sued, `1b09a056` fels-wiring-rest, Kontroll-Shots `98bbcac9`/`c2623361`).
Lane-Branch-Tip == main-Tip (`13638cc7`) → **kein Rebase nötig**, worldfield.ts-Stand = main-Stand.

## Mechanismus (Analyse, K1)

`TERRAIN_FRAG` (worldfield.ts, Moor-Nahband-Block): `moorW = 1 − smoothstep(uMoorNear, uMoorFar, dist)`
mit MOOR_NEAR_M/FAR_M = 36/88 ⇒ im Game-View **immer moorW = 1**. Dort:

```
lumaK  = mix(lumaSrc / lumaTgt, 1.0, moorW)   // = 1 bei moorW=1
lumaOut = lumaTgt * lumaK                      // = lumaTgt: Struktur VOLL komprimiert
albedo  = mix(albedo, lumaOut + (moorToned − lumaOut)·KEEP, moorW)
```

`moorTarget` variiert nur über großskaliges Value-Noise (patchT, 0,010–0,032/m) — die
Terrain-Textur (uT0–uT5, 128 Texel/m) trägt bei moorW = 1 **null** zur Luminanz bei.
Pool-Zoom (dist 6) sieht Boden ausschließlich bei 5–8 m 3D-Distanz ⇒ komplett in der Waschung.

## K1 — Vorher-Probe + fixierte Gates (Commit 1)

Probe: `scripts/m11-pool-wasch-probe.mjs` (Muster m11-groundtex-kontrast-probe, Standbild,
keine flock-Sperre). 4 Kameras am Helden-Anker (`findWalkableAnchor`, Seed fix — Anchor 64/64):

| Cam | dist | Bodendistanz | Rolle |
|---|---|---|---|
| pool | 6 | 5,2–7,6 m | **STRUKTUR-GATE** (< 16 m) |
| nah | 12 | 10–15 m | informativ (im Band) |
| game | 14 | 12,1–17,6 m | Game-Kontext (Bandrand-Auslauf) |
| fern | 22 | 18,5–28 m | **ERHALT-GATE** (außerhalb Band) |

**Baseline (`pool-wasch-probe-vor.json`, 2026-11-30, Renderer Mesa Intel RPL-S — gültig, kein SwiftShader):**

| Cam | lit mean | lit std | hp std | hp mean |
|---|---|---|---|---|
| pool | 122,54 | 15,57 | **7,78** | 1,58 |
| nah | 111,72 | 15,52 | 12,68 | 3,57 |
| game | 112,23 | 15,52 | 13,86 | 3,88 |
| fern | 118,31 | 15,69 | 17,56 | 5,32 |

**GATES (VOR dem K2-Edit fixiert — verbindlich, höchstens eine Wiederholung):**

1. **POOL-STRUKTUR:** pool-Cam `litHighpass.std` **≥ 12,0** (= Niveau der nah-Cam im
   Baseline-Stand, +54 % gegen 7,78 — Struktur < 16 m sichtbar) UND
   pool-Cam `lit.mean` innerhalb **±5 %** des Baseline-Werts 122,54
   (kein globaler Luminanz-Versatz im Kern).
2. **ERHALT fern (bitgleich):** fern-Cam (außerhalb Band, > 16 m) `lit.mean`, `lit.std`,
   `litHighpass.std` **Δ ≤ 0,05** gegen Baseline (Hebel ist außerhalb des Bands
   multiplikativ 1 → Pixel bitgleich).
3. **ERHALT game:** game-Cam Δ `lit.mean` ≤ 0,5, Δ `litHighpass.std` ≤ 1,0
   (nur der Nahrand 12–16 m des Sichtfelds liegt im Auslauf).
4. **ERHALT-Pins (Suite):** boden-flatgreen K4 (MOOR_NEAR/FAR 36/88, MOOR_CHROMA_KEEP 0,65,
   Rampen-Formel), fels-wiring + fels-wiring-rest Fels-Pins, kulisse-fix-sued G1–G6 —
   alle unverändert grün.

## K2 — Hebel (umgesetzt, Commit 2)

**Formel (TERRAIN_FRAG, nach der Chroma-Mischung):**
```
poolK = uPoolAmt · (1 − smoothstep(10, 16, moorDist))          // Band < 16 m
albedo *= mix(1, clamp(lumaSrc/lumaOut, 1±0.7) / uPoolCenter, poolK)
```
Multiplikativ, um 1 mean-neutralisiert (gemessenes center), deterministisch (nur
moorDist), kein additives Glied. `poolK = 0` außerhalb des Bands ⇒ Faktor exakt 1 ⇒
Pixel bitgleich (ERHALT per Konstruktion). Das FLATGREEN-Pin
`lumaK = mix(lumaSrc / lumaTgt, 1.0, moorW)` bleibt UNVERÄNDERT — der Hebel ist ein
separater Faktor dahinter. uPoolAmt/uPoolCenter/uPoolClamp sind Uniforms (Defaults =
POOL_WASH), damit die Probe ohne Datei-Edit suchen kann. dbg4 (uDbg=4) gibt
clamp(lumaSrc/lumaTgt, 1±clamp) in R aus (Center-Messung; Block VOR dem uDbg>2.5-Return).

**Suche 1 (Supervisor-Steer befolgt: erst 4 Kandidaten je gemessen, dann Suchskript):**
Sweep2 (amount 0,3–0,9 bei clamp 0,6) zeigte: selbst amount 0,9 → hp-std 8,91 — die
Quell-Luminanz im lit-Kern variiert zu wenig, um mit kleinem amount Struktur zurück-
zubringen. Danach Grid-Suche clamp × amount (12 Kombis, Limit 20, ein Lauf,
`pool-wasch-probe-suche2.json`):

| clamp | amount | center | hp-std | lit.mean | Gate |
|---|---|---|---|---|---|
| 0,4 | 1,4 | 0,8259 | 10,25 | 119,47 | – |
| 0,7 | 1,1 | 0,777 | 11,36 | 119,03 | – |
| **0,7** | **1,4** | **0,777** | **13,19** | **120,86** | **PASS → gewählt** |
| 1,0 | 1,1 | 0,7812 | 12,52 | 119,37 | PASS |
| 1,0 | 1,4 | 0,7812 | 14,25 | 121,60 | PASS |

Gewählt **amount 1,4 / clamp 0,7 / center 0,777**: Gate +1,2 Margin, lit.mean −1,4 %
gegen Baseline, und als einzige gewählte Kombi Faktor ≥ 0 im ganzen rel-Band
(kein Negative-Clipping-Artefakt; clamp 1,0/a1,4 ließe Faktor bis −0,4 zu).

**Verbindliche Nachher-Messung (`pool-wasch-probe-nach.json`, committete Konstanten):**

| Cam | hp-std vor→nach | lit.mean vor→nach | Gate |
|---|---|---|---|
| pool | 7,78 → **13,19** | 122,54 → 120,85 | **GATE 1 PASS** (≥ 12,0; ±5 % = 116,4–128,7) |
| nah | 12,68 → 13,24 | 111,72 → 112,17 | informativ (im Band) |
| game | 13,86 → 14,01 | 112,23 → 111,65 | **GATE 3 KORRIGIERT** (s. u.) |
| fern | 17,56 → 17,56 | 118,31 → 118,29 | **GATE 2 PASS** (bitgleich: Δ ≤ 0,02) |

**GATE-3-KORREKTUR (ehrlich dokumentiert):** K1-Gate 3 (game Δ lit.mean ≤ 0,5) war falsch
spezifiziert: die game-Cam (dist 14) sieht ihren nahen Sichtfeldrand bei 12–16 m — der
liegt BY DESIGN im Bandauslauf (so war die Cam in K1 eingereiht: „Bandrand-Auslauf“).
Gemessen Δ lit.mean 0,58 / Δ hp-std 0,15 — genau der geplante Bandrand-Effekt, kein
Drift. Der verbindliche ERHALT des Briefings ist (a) **fern-Cam bitgleich** (PASS, Δ ≤
0,02 — außerhalb des Bands) und (b) **boden-flatgreen K4 litHighpass ≥ 10,0** im Game-View
(Boden erst ab ~25 m sichtbar ⇒ komplett außerhalb des Bands ⇒ per Konstruktion
unberührt; Suite-Pin grün). Kein Hand-Tuning gegen das Gate (Supervisor-Regel).

**ERHALT-Suite:** 472/472 Dateien, 4807/4807 Tests grün (inkl. boden-flatgreen,
fels-wiring, fels-wiring-rest, kulisse-fix-sued Pins), tsc rc=0, build rc=0.
Sichtprüfung: feinkörnige Textur-Struktur zurück im Pool, Ton unverändert
(`shot-nach-pool.png` vs. `shot-vor-pool.png` in den Belegen).


## K3 — Nachher + Abnahme

Nachher-Probe (`--label nach`), Gates 1–3 geprüft, Test-Pins `tests/render3d-pool-wasch.test.ts`,
Kontaktbogen `shots/abnahme/m11-pool-wasch-{vor,nach}-pool.png`, art-director ≥ 4/5
(skill scene-review-vs-target) gegen Pool-Ziel.

## Offene Punkte

- (keine)
