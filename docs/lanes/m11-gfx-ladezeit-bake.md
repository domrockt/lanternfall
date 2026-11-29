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

`buildRuntimeAtlas` (src/gfx/atlas.ts) hashjte bei jedem Kaltstart jede heiße
Frame-Region per `getImageData` (Pixel-Hash, Duplikat-Erkennung) — gemessen
**2014 ms Median** auf dem Redmi Pad (größter Einzel-Task, K1).

### Änderung (Commit K2)

- `sourceHash` rechnet jetzt einen **Inventar-Hash**: `(Quell-Identität, cutX,
  cutY, w, h)` statt Pixel-Durchlauf. Quell-Identität: Canvas-Instanz (WeakMap,
  stabile Nummer je Canvas) bzw. Bild-URL. Kein `getImageData` mehr im
  Pack-Pfad.
- Duplikat-Auswahl als reine Funktion `dedupeBySourceHash` extrahiert
  (unit-getestet), Pack-/Alias-Semantik unverändert.

### Entscheidung: Pixel-Duplikat-Erkennung bewusst eingeschränkt

Gemessen im laufenden Spiel (Probe `scripts/m11-gfx-ladezeit-bake-probe.mjs`,
ein Lauf, beide Schemata auf demselben Inventar, Belege
`~/games/.evidence/m11-gfx-ladezeit-bake/k2-vorher-atlas.json` / `k2-nachher-atlas.json`):

| | vorher (Pixel-Hash) | nachher (Inventar-Hash) |
|---|---|---|
| Atlas | 1024x2799, 494 Frames | 1024x2894, 494 Frames |
| Alias-Gruppen (geteilte Zellen) | **9** | **0** |
| JS-Fehler | 0 | 0 |

Die 9 Pixel-Duplikat-Paare sind ausschließlich FX-Folgeframes mit identischem
Inhalt auf VERSCHIEDENEN Canvases (`fx_ash_2`, `fx_orb_2/4`, `fx_smear_2`,
4x `fx_evo_death_thunder_seal@N_4`, `fx_evo_death_thunder_seal_4`) — der
Inventar-Hash erkennt sie nicht mehr. **Begründung:** Kosten der Pixel-Erkennung
= ~2 s pro Kaltstart; Nutzen = 9 Zellen (< 1 % Atlas-Höhe, +95 px). Bilder mit
gleicher URL + gleicher Region werden weiterhin erkannt (strenger als vorher).

### Kein sichtbares Verhalten ändern — Belege

- **Frame-Layout-Diff** (vorher/nachher, Probe): gleiche 494 Keys, 0 added/0
  removed; 9 Ex-Aliase haben jetzt eigene Zellen, 474 Rects durch Repacken
  verschoben, Höhe +95 px — dokumentierte, begründete Differenz (jeder Key
  rendert weiter seine eigenen Quell-Pixel, nur die Position in der
  Atlas-Seite ändert sich).
- **Hartes Gutter-Audit** `scripts/m11-atlas-gutter-audit.mjs`
  (`~/games/.evidence/m11-gfx-ladezeit-bake/k2-gutter-audit.json`): Coverage
  494/494 (100 %), Bleed 0 Pixel, Inhalts-Differenzen 0, Gutter-Verstöße 0,
  min 4 px. Einziger Befund: „identische Frames 9" — genau die dokumentierte
  Entscheidung (vorher durch Zell-Teilung verborgen).
- Tests: `tests/gfx-ladezeit-bake.test.ts` (6 Pins zu `dedupeBySourceHash`),
  24 Tests in atlas-Dateien grün, tsc rc=0, `npm run build` rc=0, Full-Test-Suite
  rc=0 (395 Files).

## K3 — gen-fx.ts: FX-Frames nur einmal rechnen (Karte #22135)

(tbd)

## K4 — Nachher-Messung + Abnahme (Karte #22136)

(tbd)
