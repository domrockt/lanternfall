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

## K2 — Hebel (geplant)

Multiplikativer, bandbegrenzter Struktur-Auslass im Moor-Nahband-Block von TERRAIN_FRAG:
`poolK = POOL_WASH.amount · (1 − smoothstep(POOL_WASH.nearM, POOL_WASH.farM, moorDist))`
geht als Reduktion des Kompressionsgewichts in `lumaK` ein (`moorW → moorW·(1−poolK)`).
Bei `poolK = 0` exakt der alte Pfad (bitgleich, ERHALT per Konstruktion). Deterministisch
(nur moorDist), kein additives Glied, kein globaler Versatz. Amount wird EINMAL per
Sweep (Probe `--sweep`, festes Limit, Ergebnis committet) gewählt — kein Hand-Loop.

## K3 — Nachher + Abnahme

Nachher-Probe (`--label nach`), Gates 1–3 geprüft, Test-Pins `tests/render3d-pool-wasch.test.ts`,
Kontaktbogen `shots/abnahme/m11-pool-wasch-{vor,nach}-pool.png`, art-director ≥ 4/5
(skill scene-review-vs-target) gegen Pool-Ziel.

## Offene Punkte

- (keine)
