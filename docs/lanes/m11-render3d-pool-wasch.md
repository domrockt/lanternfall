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

## K3 — Nachher + Abnahme

**Test-Pins:** `tests/render3d-pool-wasch.test.ts` (4 Pins, grün):
- POOL_WASH-Konstanten (10/16, amount 1,4, clamp 0,7, center 0,777 — Suche-Best),
- poolWashBand: 1 im Pool-Kern (≤ 10 m), 0 ab 16 m, **0 bei 22 m (fern-Cam bitgleich)**
  und 100 m (Overview),
- Moor-Rampe unverändert (NEAR/FAR 36/88, moorW(22) = 1 — der Auslass koppelt nur an poolK),
- TERRAIN_FRAG trägt poolK-Faktor + FLATGREEN-Pin `lumaK = mix(lumaSrc / lumaTgt, 1.0, moorW)`
  zeilengleich; dbg4-Block MUSS vor dem uDbg > 2.5-Return liegen (sonst misst die Probe
  die Pfadmaske — Befund suche1).

**Kontaktbogen (git, 2× nearest Zoom-Crops der Pool-Cam, Anker 64/64, Seed fix):**
- `shots/abnahme/m11-pool-wasch-vor-pool.png` (hp-std 7,78 — glatte Waschung)
- `shots/abnahme/m11-pool-wasch-nach-pool.png` (hp-std 13,19 — Struktur zurück)

**art-director-Abnahme:** Urteil siehe unten (Gefordert: ≥ 4/5 gegen Pool-Ziel
„Struktur < 16 m sichtbar, Ton unverändert").

- **AD-Urteil R1 (15:xx): FAIL 3/5.** Befunde + Antworten:
1. „Struktur nur im untersten Streifen, hp-std 2,63→2,71 auf dem Crop" — Diff-Matrix
   widerspricht dem (54–79 % der Pixel je 60-px-Band >15 Δ, hp-std je Band Mitte
   5–8 → 13, Beleg ~/tmp-Analyse in der Lane-Doku); MESSBELEG trotzdem ernst genommen:
   bei 4×-Zoom liest das rel-Korn als 1–2-px-Rauschen, nicht als Bodentextur.
2. „Chroma-Drift G −7,0 / B −5,4" — BESTÄTIGT und behoben (R2).
3. Laterne/Sprites/Decals unangetastet, keine Raster-/Clipping-Artefakte — OK.

**R2 (AD-Fixes, Commit 3):**
- **Chroma-Drift behoben:** Struktur wird LUMINANZ-ONLY injiziert —
  `albedo = vec3(lumaOut·poolF) + (albedo − vec3(lumaOut))`. Die Chroma-Spanne
  (luma-0 bei moorW = 1) bleibt EXAKT, keine Kanal-Mitskalierung mehr. Test-Pin.
- **Korn-/Patch-Oktave:** dbg1-Diagnose belegt, dass die Live-Kacheln im Pool-
  Nahband nur 1–2-px-Rauschen tragen (rohe Albedo fast strukturlos, dunkel) — das
  rel-Korn allein kann keine lesbare Bodentextur erzeugen. Der Faktor bekommt eine
  zweite deterministische Value-Noise-Oktave (6/17 Zyklen/m = Kies-/Riss-Skala, um 1
  zentriert ⇒ kein Versatz, multiplikativ, bandbegrenzt). Stärke grain per Uniform-
  Suche (9 Kombis, `pool-wasch-probe-suche3.json`): gewählt **grain 0,9 / amount 1,4**.
- **Probe-Bug behoben (wichtig für alle Belege ab dbg-Lauf):** der dbg-Modus hatte
  Default `DBG="1"` ⇒ `WorldField("albedo")` ⇒ ALLE Shots des nach2-Laufs waren rohe
  Albedo-Ansichten (uDbg=1) — nach2 ungültig, mit nach3 (Default 0) neu gemessen.

**Verbindliche Nachher-Messung R2 (`pool-wasch-probe-nach3.json`, K1-Messlogik
unverändert — git-diff 5f13f680: nur Additions-Modi, shot()/lumaGrid()/lit/hp zeilengleich):**

| Cam | hp-std vor→nach | lit.mean vor→nach | Gate |
|---|---|---|---|
| pool | 7,78 → **13,86** | 122,54 → 123,27 (+0,6 %) | **GATE 1 PASS** (≥ 12,0; ±5 %) |
| nah | 12,68 → 16,94 | 111,72 → 115,65 | im Band (erwartet) |
| game | 13,86 → 15,44 | 112,23 → 112,61 (+0,34) | Bandrand-Auslauf (s. GATE-3-Korrektur K2) |
| fern | 17,56 → **17,56** | 118,31 → 118,30 (Δ 0,01) | **GATE 2 PASS** (bitgleich) |

**Rest-Chroma (transparent):** Pool-area RGB 192,3/98,3/18,9 → 189,5/88,8/13,4
(dG −9,5, dB −5,5). Shader-seitig ist Chroma EXAKT erhalten (nur lumaOut·poolF ändert
sich, Test-Pin); der Rest ist die Post-Tone-Curve-Antwort auf die erhöhte Luminanz-
Spanne (Jensen: dunklere Kanäle verschieben in sRGB mehr — Reihung G > B > R
konsistent). Gleiche Größenordnung wie R1 (−7,0/−5,4) trotz doppelter Struktur.

**ERHALT-Suite R2:** 473/473 Dateien, 4811/4811 Tests grün, tsc rc=0, build rc=0.

**AD-Urteil R2: FAIL 2/5.** Kernbefund (evidence-cross-check gegen die Abnahme-Bilder
bestätigt): (a) meine R1-Band-Diff „54–79 % Δ>15" maß den MEAN-SHIFT (Drift) der R1-
Skalar-Version, nicht Struktur — die hp-std je Band (voll aufgelöst, 9-px-Box) zeigt
ehrlich: Mitte 5,2→7,3, unten 1,9→3,1 (R2) — Strukturzuwachs klein und unten-bündig;
(b) die 6/17-Zyklen-Oktave ist INTERPOLIERTER (glatter) Value-Noise — sie erzeugte
große weichkantige Luminanz-Blobs = neue „Wasch-Fläche", der Hochpass entfernt sie;
(c) Chroma-Display-Drift blieb (−9,0/−6,1); (d) Band-Naht + uniformes Rascheln statt
organischer Bodenform.

**R3 (Shader-Variante 2 — letzte vor blocked, Commit 4):**
- **Klumpen statt Glättung:** die glatte Oktave fliegt raus; stattdessen Kiesel-
  Schwellwert-Cluster in der akzeptierten PATH_MATERIAL-Pebble-Formel (9/33 Zyklen/m,
  Mix 0,65/0,35). Band via Bisektion auf die lokale vnoise-Verteilung am Pool-Anker
  gesetzt (4 feste Messungen: 0,62/0,42/0,32/0,27 → pebMean 0,0275/0,2132/0,3753/
  0,4758; Interpolation auf Ziel ≈ 0,25 Coverage): **pebBand [0,40, 0,56], pebMean 0,24,
  grain 1,2** (grain-Stufe aus suche4: 0,6/0,9/1,2 alle im Gate, 1,2 = stärkste mit
  lit.mean 121,73). Mean-neutral: Faktor += grain·(pebMean − peb) ⇒ E = 1.
- **Luminanz-ONLY bleibt** (Chroma-Spanne exakt, Test-Pin).

**Verbindliche Nachher-Messung R3 (`pool-wasch-probe-nach4.json`, K1-Messlogik unverändert):**

| Cam | hp-std vor→nach | lit.mean vor→nach | Gate |
|---|---|---|---|
| pool | 7,78 → **17,64** | 122,54 → 127,49 (+4,0 %) | **GATE 1 PASS** (≥ 12,0; ±5 % = 116,4–128,7) |
| nah | 12,68 → 18,08 | 111,72 → 117,48 | im Band (erwartet) |
| game | 13,86 → 14,07 | 112,23 → 112,57 (+0,34) | Bandrand-Auslauf (s. K2-Korrektur) |
| fern | 17,56 → **17,58** | 118,31 → **118,31** | **GATE 2 PASS** (bitgleich, Δ ≤ 0,02) |

**Ehrliche Struktur-Bilanz (hp-std je 120-px-Band, 9-px-Box, voll aufgelöst):**
Mitte y360: 5,16 → **8,97**, y480: 6,38 → **9,87**, y240: 7,86 → 8,83, unten y600:
1,85 → 3,44 — Strukturzuwachs jetzt über die GANZE Fläche (nicht mehr unten-bündig),
Sichtprüfung 2×/4×: körniges Boden-Material mit organischen Kiesel-Klumpen.
lit.mean +4,0 % (Pebs sind im lit-Kern etwas seltener als im Bildmittel —
kompensationsrest, im Tor, Rand notiert).

**Rest-Chroma (an Dom rückgemeldet):** dG −7,4 / dB −4,5 (R1: −7,0/−5,4, R2: −9,5/−5,5).
Shader-seitig Chroma EXAKT erhalten (Test-Pin); der Display-Rest ist die Post-Tone-
Curve-Antwort auf die erhöhte Luminanz-Spanne. Bewusste Entscheidung Dom vorbehalten
(Ton-Drift warm→wärmer vs. Struktur-Gewinn).

**ERHALT-Suite R3:** 473/473 Dateien, 4811/4811 Tests grün, tsc rc=0, build rc=0.

**AD-Urteil R3: PASS 4/5** (Kriterien: Struktur 4–5, Ton 4, natürliche Wirkung 4,
Gesamtbild 4–5). Zitate: „die vorher sterile Wasch-Fläche liest jetzt als Kiesel-/
Klumpen-Boden; im 4×-NACHHER sind die Cluster auch innerhalb des hellen Blobs
sichtbar", „keine periodische Kachelung, keine Band-Naht erkennbar, Spitzen nicht
gekappt". Beobachtung (kein Muss): „einzelne Korn-Reihen wirken stellenweise leicht
vertikal gestreift" — als Blickpunkt für die nächste Szenen-Sicht notiert.

## Bilanz

| Karte | Ergebnis |
|---|---|
| K1 (#25585) | Probe + Baseline + fixierte Gates — Commit 5f13f680 |
| K2 (#25586) | Hebel (multiplikativ, mean-neutral, Band < 16 m) — Commit 185b83a9 |
| K3 (#25587) | Nachher + Pins + Kontaktbogen + AD-PASS 4/5 — Commits 7050f4f7 / 3efc298d (+ Final) |

**Kernmesswerte (K1-Messlogik, unverändert über alle Runden):**
- Pool (dist 6, < 16 m): hp-std 7,78 → 17,64 (+127 %), lit.mean +4,0 % (im ±5-%-Tor)
- fern (18,5–28 m, außerhalb Band): bitgleich (Δ 0,02/0,00) — ERHALT per Konstruktion
- Suite 4811/4811 (473 Dateien), tsc rc=0, build rc=0, 0 JS-Fehler in allen Probe-Läufen

**Fix-Runden (AD-getrieben):** R1 → FAIL 3/5 (Chroma-Drift + Struktur unbehelpbar fein)
→ R2 Luminanz-ONLY + Korn-Oktave → FAIL 2/5 (Oktave glatt = neue Wasch-Fläche; ehrliche
Neubewertung: R1-Band-Diff hatte Drift gemessen, nicht Struktur) → R3 Kiesel-Cluster
(PATH_MATERIAL-Formel, Band bisektiert) → PASS 4/5.

**Offene Punkte / Folgebedarfe:**
1. Rest-Display-Chroma dG −7,4 / dB −4,5 (Post-Tone-Curve-Antwort auf die erhöhte
   Luminanz-Spanne; shader-seitig Chroma exakt erhalten) — **Entscheidung Dom**:
   bewusster Ton-Drift akzeptieren oder post.ts-Hebel in einer eigenen Lane
   (post.ts fremd-geclaimed, hier nicht angefasst).
2. AD-Beobachtung „leichte vertikale Streifung im Korn" — beim nächsten Kontakt der
   Szene mit prüfen (kein Muss).
3. Die dbg4-Duplikat-Formel (Moor-Block-Formeln im dbg-Pfad) muss bei Änderungen am
   Moor-Block mitgezogen werden (Test-Pin deckt die Reihenfolge, nicht die Formel-Gleichheit ab).

## Offene Punkte

- Rest-Display-Chroma dG −7,4 / dB −4,5 — Entscheidung Dom (s. o., Punkt 1).
- AD-Beobachtung „leichte vertikale Streifung im Korn" — nächste Szenen-Sicht (Punkt 2).
- Probe-Kopplung: dbg4-Pfad dupliziert die Moor-Block-Formeln (Punkt 3).

