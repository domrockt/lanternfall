# Lane m11-gfx-ladezeit-bake — Kaltstart: Runtime-Atlas + FX backen

Ziel: Die dominante Ladescreen-Stufe (runtime-atlas ~1,8 s + fx ~1,75 s = 77 % des
Ladescreens, Redmi Pad Median 8,4 s) messen UND beheben. Erwarteter Gewinn ~3 s.
Fix-Dateien: `src/gfx/atlas.ts` (Pixel-Hash → Inventar-Hash), `src/gfx/gen-fx.ts`
(FX-Frames nur einmal rechnen).

Vorher-Baseline der Lane m11-ladezeit-geraet: `~/games/.evidence/m11-ladezeit-geraet/baseline.json`
(Build 44020b0d, 2026-11-29, Redmi Pad Pro, Adreno 710, dpr 2).

## K1 — Vorher-Beleg (Karte #22133)

Probe `scripts/m11-ladezeit-probe.mjs` (frozen, unverändert), 3 Läufe, Kaltstart
App-Icon → Titel interaktiv. Vorher-JSON: `~/games/.evidence/m11-gfx-ladezeit-bake/vorher-gfx-bake.json`
(Build auf dem Gerät bei Messung: 44020b0d = identisch zur Baseline-APK, Telemetrie
10.10.50.185:5180/latest; renderer=Adreno (TM) 710, Thermal Status 0, 0 JS-Fehler).

| Stufe | Median ms (K1, 29.11.) | Median ms (Baseline m11-ladezeit-geraet) |
|---|---|---|
| 1 app_overhead (extern, WebView-Start) | 7035,7 | 7560,1 |
| js_bis_vortext | 780,7 | 717,9 |
| **2 vortext_wav (Boot-Vor-Phase)** | **523,0** | **477,3** |
| **3 ladescreen (Warmup-Tasks)** | **5157,6** | **4697,0** |
| 4 titel_start | 70,9 | 53,3 |
| intern_bis_titel | 6534,6 | 5935,2 |
| TOTAL (titel interaktiv) | **7909** | **8415** |

Stufe 2+3 kumulativ: **5619 ms** (K1) bzw. **5174 ms** (Baseline-Median) — die
reproduzierten Werte liegen ~9 % über der Baseline (Gerätezustand/Cache), die
Struktur ist identisch.

### Warmup-Task-Zerlegung (tasksTop je Lauf, K1)

| Task | Lauf 1 | Lauf 2 | Lauf 3 | Median |
|---|---|---|---|---|
| runtime-atlas (`buildRuntimeAtlas`, src/gfx/atlas.ts) | 1986 | 2050 | 2006 | **2014 ms** |
| fx (`createFxTextures`, src/gfx/gen-fx.ts) | 1924 | 1919 | 1944 | **1929 ms** |
| enemies | 196 | 192 | 186 | 192 ms |
| bosses | 74 | 74 | 73 | 74 ms |

runtime-atlas + fx = **3943 ms = 76 % des Ladescreens (Median)** — bestätigt die
Lane-Hypothese (77 %). Beide Hebel werden in K2/K3 gefixt.

Abnahme-Grenzen (vor der Nachher-Messung festgelegt):
- Stufe 2+3 kumulativ (Median) < 50 % des K1-Vorherwerts 5619 ms → **<= 2810 ms**
  (Ziel laut Briefing ~2,4 s bezogen auf die Baseline 5174 ms).
- Gesamt-Kaltstart (Median) <= 6,5 s.
- 0 JS-Fehler, Frame-Layout-Verhalten unverändert (K2) bzw. FX-Frame-Diff = 0 (K3).

## K2 — atlas.ts: Inventar-Hash statt Pixel-Hash (Karte #22134)

(tbd)

## K3 — gen-fx.ts: FX-Frames nur einmal rechnen (Karte #22135)

(tbd)

## K4 — Nachher-Messung + Abnahme (Karte #22136)

(tbd)
