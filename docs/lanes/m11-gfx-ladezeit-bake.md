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

`createFxTextures` rechnete alle FX-Frames prozedural bei jedem Kaltstart
(1929 ms Median auf dem Redmi Pad, K1): Frame-Strings (2,14 Mio Zellen) plus
1x1-`fillRect` je Tint-Pixel.

### Änderung (Commit 1a124001)

- **`fxFrameSpecs(shotSignatures)`** (gen-fx.ts): reine SSOT aller FX-Keys
  (73 Sets / 264 Frames / 2,14 Mio Zellen) — der bisherige createFxTextures-
  Rumpf 1:1 als Spec; createFxTextures registriert aus Spec bzw. Bake-Daten.
- **Build-Time-Bake:** `scripts/m11-gfx-ladezeit-bake-bake.mjs` rechnet die
  Spec einmal und schreibt `public/gen/fx-bake.json` (2,16 MB,
  version a001c6f42866aa58). Bewusst **JSON-Asset statt JS-Modul**: ein
  2,5-MB-JS-Chunk verletzte den Bundle-Guard E-3 (< 500 kB,
  tests/bundle-chunks.test.ts); als Asset landet es nicht im JS-Chunk-Budget
  (sprites-Chunk wieder 424 kB).
- **Laufzeit:** gen-fx.ts startet den Fetch beim Modul-Start (Boot-Chunk);
  der fx-Warmup-Task läuft frühestens ~50 Frames später (53 Tasks à 1 Frame),
  lokal ist das Asset dann geladen. `createFxTextures` registriert die
  gebackenen Zeilen per **putImageData** (ein Aufruf je Frame) statt
  ~2,1 Mio fillRects. Fehlt das Asset (oder Node-Tests): synchroner
  prozeduraler Fallback — pixelidentisch, gleiche Spec.
- **putImageData-Fast-Pfad** in `addFrame`: Deckfarben alpha 255 wie
  `fillRect("#rrggbb")`, "." bleibt 0,0,0,0 — der Fake-Canvas des
  Palette-Guards (tests/palette-compliance.test.ts) hat kein putImageData und
  nimmt automatisch den alten fillRect-Pfad (Guard bleibt wirksam).
- Registry-Abhängigkeit gewahrt: `fx_bolt` Legacy-Rampe als sigFalse-Diff im
  Bake; die 4 Shot-Override-Keys nur bei aktiven Signaturen.

### Frame-Diff = 0 — Beleg

Probe `scripts/m11-gfx-ladezeit-bake-probe.mjs` vor/nach K3 (K2-Stand
2e1ee934 vs. K3-Stand 1a124001, Desktop-Chrome, je 494 hot keys):
**pxHash-Diffs 0/494, Größen-Diffs 0, Atlas-Layout-Diffs 0** (1024x2894
unverändert). Belege: `~/games/.evidence/m11-gfx-ladezeit-bake/k3-vorher-atlas.json`
und `k3-nachher-atlas.json`. Guard-Tests pinnen zusätzlich Bake == Spec +
Versions-Hash (Neubake-Pflicht bei jeder FX-Änderung).

### Effekt (Gerät, K4-Nachher-Messung)

fx-Task: **1929 → 336 ms Median** (−1593 ms; Rest = JSON-Parse + Textur-
Registrierung).

## K4 — Nachher-Messung + Abnahme (Karte #22136)

Lane-APK installiert (`POST /install?lane=m11-gfx-ladezeit-bake`, rc=200
„Success", gebaut aus 1a124001), frozen Probe 3 Läufe. Beleg:
`~/games/.evidence/m11-gfx-ladezeit-bake/nachher-gfx-bake.json`
(renderer=Adreno (TM) 710, Thermal Status 0, 0 JS-Fehler in allen Läufen).

| Stufe | Vorher (K1-Median) | Nachher (Median) | Delta |
|---|---|---|---|
| 2 vortext_wav | 523,0 ms | 495,7 ms | −5 % |
| 3 ladescreen | 5157,6 ms | **3010,6 ms** | **−42 %** |
| 2+3 kumulativ | 5680,6 ms | **3506,3 ms** | **−38 %** |
| TOTAL (titel interaktiv) | 7909 ms | **5576 ms** | **−30 %** |

Task-Nachher (Median): runtime-atlas **1604 ms**, fx **336 ms**, enemies 160 ms,
bosses 63 ms, static-atlas 61 ms.

### Abnahme-Bewertung (Kriterien vor der Messung fixiert, K1)

- ✅ **Gesamt-Kaltstart <= 6,5 s:** 5576 ms (Ziel ~5,5 s fast erreicht).
- ✅ 0 JS-Fehler, tsc rc=0, build rc=0, Full-Suite 395 Files / 4161 Tests grün.
- ❌ **Stufe 2+3 < 50 % des Vorherwerts:** 61,7 % (3506 vs. 5681 ms) —
  verfehlt um ~700 ms. Die Messung ist verbindlich (3 Läufe, Streuung
  ±35 ms, keine Wiederholung).

### Ursache + offener Punkt (Folge-Karte #22137, backlog)

fx ist gefixt (336 ms). **runtime-atlas bleibt der Dominator mit ~1,6 s** —
K2 (Inventar-Hash statt getImageData) brachte dort nur −410 ms statt der
erhofften ~2 s. Der Pixel-Hash war also NICHT der Hauptkostentreiber des
Tasks; der Rest (~1,6 s) steckt im Packen/Zeichnen/Registrieren selbst
(494 drawImage + addCanvas + GPU-Upload 1024x2894 ≈ 11,5 MB + Atlas-Frame-
Registration + Late-Append). Das ist eine eigene Untersuchung (Instruments:
Task-Zerlegung buildRuntimeAtlas intern), nicht Teil dieser Lane.

### Lane-Ergebnis in einem Satz

Kaltstart (Redmi Pad, Median) 7909 → **5576 ms (−30 %)**; Ladescreen-Stufe
5158 → **3011 ms (−42 %)**; FX-Optik bitidentisch belegt (Frame-Diff 0/494);
Tests/TSC/Build grün; Rest-Potential ~1,6 s runtime-atlas als #22137.
