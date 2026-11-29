# Lane m11-render3d-atlas-cell96 — VRAM-FIX: Atlas-Zellen 128→96 (3072² → 2304²)

FIX des Atlas-VRAM-Befunds aus `docs/lanes/m11-atlas-vram-perfcheck.md` (K1–K3, Beleglauf
pass:true): kombinierter Atlas 3072² = 50,33 MB (Basis+Mipmaps). Grenze (a) Gesamt-
Texturspeicher ≤ 192 MB PASS (26 %), Grenze (b) einzelner Atlas ≤ 2048² (V2-HD2D-Leitfaden
§10) verletzt.

**Lead-Entscheidung (2026-11-29T08:47Z, beantwortet die offene Frage der Mess-Lane):**
Grenze (b) wird NICHT als harte 2048²-Schwelle gehandhabt. Gefahren wird die 96px-Variante
(Ergebnis 2304²): ganzzahliger Pixel-Grid-Schritt, −22,02 MB (−43,7 %) gegenüber Vorher;
die verbleibenden 12,5 % über 2048² sind dokumentierte Abweichung. Begründung: 80px bräuchte
Nicht-Integer-UPSCALE bzw. BASE=20 (Pixel-Grid-Artefakt-Risiko auf allen 30 Typen), ein
Shader-Flip-Layoutumbau (3 Richtungs-Reihen statt 4) greift alle 30 Blöcke an — beides
unverhältnismäßig bei 26 % Gesamtauslastung und GL_MAX_TEXTURE_SIZE 8192 auf Adreno 710.
Die Geräte-Gegenprobe (TCL TV, Android) kann diese Entscheidung später neu triggern.

## K0 — Baseline Vorher (Karte #18865)

`flock -w 600 /home/ai/games/.lf-perf.lock node scripts/m11-atlas-vram-probe.mjs --tag vorher
--out ~/games/.evidence/m11-atlas-cell96/probe-vorher.json` (rc=0, 2026-11-29 ~09:0xZ, NACH
dem Merge m11-atlas-rezeptbakes-reabnahme 8f72ae86, BEVOR sprites.ts geändert wurde):

| Messwert | Wert |
|---|---|
| WebGL-Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (rendererValid=true, kein SwiftShader) |
| Atlas-Textur (gemessen) | 3072², blocks=6, 30 Klassen real, fallback=0, baked=true, sheetsReady=true (t=1876 ms) |
| **VRAM Atlas (Basis+Mipmaps)** | **50 331 648 B = 48,00 MiB = 50,33 MB** (= Mess-Lane K2 exakt) |
| JS-Fehler | 0 |
| FPS (Kontextwert, 5 s) | median 59,88 |

Belege: `~/games/.evidence/m11-atlas-cell96/probe-vorher.json` (pass:true),
`~/games/.evidence/m11-atlas-cell96/atlas-3072-simbind-vorher.png` (Kopie des Probe-Screenshots).

## FIX — Umsetzung (Karte #18866)

1. **`src/render3d/sprites.ts`:** `CELL = 128 → 96` (BASE 32 bleibt, UPSCALE 4×→3×
   ganzzahlig — Pixel-Grid respektiert). Rezept-Bake (`bakeClassCanvas`, readPixels CELL²)
   und Mock-Atlas folgen automatisch (Mock-Atlas 384²).
   **Sheet-Block-Crop statt drawImage ohne Source-Rect:** `buildBillboardAtlas` zeichnet
   Sheets mit `drawImage(sheet, 0, 0, blockPx, blockPx, o.px, o.py, blockPx, blockPx)`.
   Grund: `loadSheetCanvas` (billboards.ts, FREMD-CLAIM m11-render3d-billboard-block0)
   legt den Sheet-Canvas oversized (512²) an und zeichnet das PNG natural-size oben links —
   ohne Crop würde ein 384²-Sheet in Nachbarblöcke übermalen. Damit bleibt billboards.ts
   unberührt (Claim respektiert); mit 512²-PNGs verhält sich der Crop identisch zum alten
   Full-Draw. Anfrage-Regel: billboards.ts wird NICHT gebraucht, keine requests.md-Zeile.
2. **Humanoid-Sheets auf 96px-Zellen neu abgeleitet** (16 × `public/v2/enemies/<id>/atlas.png`
   512² → 384²): Mitchell-Downscale (B=C=1/3, Support-Skalierung = Anti-Alias beim Downscale)
   aus der art-director-abgenommenen 512²-Ableitung. **Abweichung vom Briefing-Wortlaut
   („840px-Quellen“):** die 840px-Kontaktbögen in `~/games/.evidence/m11-enemies-humanoid-16*/`
   sind 3×-Upsamples der ~277px-Rohrenders (6648 px / 8 Zellen = 831 = 3 × 277, bestätigt durch
   `ghoul.json: px 277`) — sie enthalten KEINE Mehrinformation gegenüber dem validierten
   512²-Sheet; die Ableitung aus ihnen hätte die Grid-Geometrie je Klasse rekonstruiert
   (Zellgrößen variieren 6624–7104 px) ohne Qualitätsvorteil bei 96px-Ziel. Framing/Inset/
   Spiegelung/Frame-Wahl sind unverändert (einheitlicher 0,75×-Resample des freigegebenen
   Standes). Kommando in `sheet.json` („herleitung“) dokumentiert; Skript (Werkzeug):
   `~/tmp/m11-render3d-atlas-cell96/derive-cell96.py`. `sheet.json`: `cellPx 96`,
   `worldHeightM` UNVERÄNDERT (Weltgröße hängt an heightM, nicht an CELL).
3. **Test-Pins:** `tests/render3d-atlas-humanoid.test.ts` (cellPx 96, Kante 2304²,
   Zell-Ursprung ×96) — Layout-Kriterium folgt dem Code (CELL×blocks); zusätzlich die
   Konstanten-Pins in `tests/render3d-billboard-atlas.test.ts` (unclaimed, minimal:
   CELL 96 / Block 384 / Kantentitel) — sonst Suite-FAIL nach dem CELL-Wechsel.
4. **Probe-Skripte** (Werkzeuge, je 1 Edit-Iteration): `m11-atlas-vram-probe.mjs` —
   `--edge`-Parameter (Default 2304, Vorher-Lauf `--edge 3072`), Screenshot-/pass-Pins
   dynamisch; `m11-atlas-reabnahme-probe.mjs` — Zell-Truth-Crop nutzt `img.width / blocks`
   statt 512.

## K1 — Nachher-Messung (Karte #18867)

`flock -w 600 /home/ai/games/.lf-perf.lock node scripts/m11-atlas-vram-probe.mjs --tag
nachher --out ~/games/.evidence/m11-atlas-cell96/probe-nachher.json` (rc=0, 2026-11-29
~09:2xZ, EIN Beleglauf):

| Messwert | Vorher | Nachher | Anforderung (K1) |
|---|---|---|---|
| WebGL-Renderer | Mesa Intel RPL-S | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (rendererValid=true) | ✅ kein SwiftShader |
| Atlas-Textur (gemessen) | 3072² | **2304²** (blocks=6, 30 Klassen, fallback=0, baked=true, sheetsReady t=1620 ms) | ✅ 2304² |
| **VRAM Atlas (Basis+Mipmaps)** | 50 331 648 B = 50,33 MB | **28 311 552 B = 27,00 MiB = 28,31 MB** | ✅ ≤ 28,4 MB |
| **Δ gegen Vorher** | — | **−22 020 096 B = −22,02 MB (−43,7 %)** | ✅ ≥ −20 MB |
| JS-Fehler (pageerror + console.error) | 0 | **0** | ✅ |
| Draw Calls / Tris | 28 / 200 735 | 29 / 200 765 (Budget 120/250k) | ✅ im Rahmen |
| FPS (5-s-Fenster, Kontextwert) | median 59,88 | median 59,88 | Kontext, kein Urteil |

Rechenabgleich: 2304² × 4 B × 4/3 = 28 311 552 B — exakt die K1-Prognose der Mess-Lane
(28,31 MB). **K1 ERFÜLLT.** Belege: `~/games/.evidence/m11-atlas-cell96/probe-nachher.json`
(pass:true), `atlas-2304-simbind-nachher.png` (Sichtprüfung: sim REAL gebunden, 1024
Gegner, Billboards/Terrain/Laterne korrekt), `probe-vorher.json`, `atlas-3072-simbind-vorher.png`.

Grenze (b) nach dem Fix: 2304² = 1,125 × 2048² = **+12,5 % über der Leitfaden-Schwelle** —
dokumentierte Lead-Abweichung (siehe oben, Entscheidung 2026-11-29T08:47Z); Grenze (a)
weiterhin weit erfüllt (28,31 MB = 14,7 % von 192 MB).

## K3 — art-director-Sichtprüfung (Karte #18868)

Kontakt-Shots je Block (Probe `--force-block`, `node scripts/m11-atlas-reabnahme-probe.mjs
--blocks 0-29 --prefix shots/abnahme/m11-atlas-cell96 --out ~/games/.evidence/m11-atlas-cell96/`,
pass:true): 30 Shots `shots/abnahme/m11-atlas-cell96-block{N}-force-block{N}.png` (git,
Abnahme-Belege) + 30 Zell-Truth-PNGs `~/games/.evidence/m11-atlas-cell96/zelltruth-block{N}.png`
(2× nearest, Blockgröße aus der gemessenen Textur abgeleitet).

**art-director-Urteil: PASS** (Subagent, 2026-11-29; vollständiges Protokoll in dessen
Abschlussbericht, Zusammenfassung hier):
- 9 Kontaktschuße geprüft (0, 5, 10, 13 Rezept; 14, 18, 20, 22, 26, 29 Sheets), 3× nearest
  vergrößert, gegen die 128px-Reabnahme-Referenzen (`shots/abnahme/m11-atlas-reabnahme-*`).
- **Weltgröße = heightM, nicht CELL — belegt:** `billboards.ts` skaliert über `heightM`
  (`scale.set(h,h,h)`); on-screen-Größen in allen Vorher/Nachher-Paaren unverändert. Kein
  Skalenfaktor nötig (K3-Prüfkriterium erfüllt).
- Zell-Truth alle 30 Blöcke (programmatisch Alpha-Extents + 5 visuell): kein neues Clipping,
  keine Nachbarblutung; on-screen lesbar (Silhouetten, Augen, Besatz erhalten).
- Block 20 (Kapuze bündig an Zelloberkante) und Reihe-3-Befunde sind im abgenommenen
  128px-Stand identisch — keine 96px-Regression.

**Nebenbefund (fremde Lane, kein Kartenwechsel):** `public/v2/enemies/voidcaller/atlas.png`
Reihe 3 (gespiegeltes W) ist LEER (0 px alpha>32) — Erbfehler des voidcaller-r2-Assets aus
`m11-atlas-rezeptbakes-reabnahme` (auch im alten 512²-PNG und in deren abgenommener
Zelltruth block29 vorhanden, kein 96px-Defekt). Folge: Voidcaller bei facing 3/7 unsichtbar
(alpha<0.5 discard). Als Bedarf in `/home/ai/games/.dispatch/requests.md` gemeldet.

## K4 — Abweichungs-Notiz Grenze (b) + Abschluss (Karte #18869)

**Grenze (b) „einzelner Atlas ≤ 2048²“ (V2-HD2D-Leitfaden §10):** Nach dem Fix 2304² =
1,125 × 2048² = **+12,5 % über der Schwelle** — bewusste, dokumentierte Lead-Abweichung
(Entscheidung 2026-11-29T08:47Z, siehe oben). Grenze (a) Gesamt-Texturspeicher ≤ 192 MB:
28,31 MB = **14,7 % Auslastung** (Vorher 26 %). GL_MAX_TEXTURE_SIZE 8192 (Adreno 710) weit
entfernt. **Re-Trigger:** Die Geräte-Gegenprobe (TCL TV, Android) kann diese Entscheidung
neu triggern — dann wäre der nächste Hebel der Shader-Flip-Layoutumbau (3 Richtungs-Reihen
statt 4, Reihe 3 = gespiegelte Reihe 1) mit allen 30 Blöcken als Ziel.

| K | Kriterium | Beleg | Urteil |
|---|---|---|---|
| K1 | Vorher/Nachher mit Probe-Skript (RPL-S, kein SwiftShader): 2304², ≤ 28,4 MB, Δ ≥ −20 MB, 0 JS-Fehler | `probe-vorher.json` (50,33 MB), `probe-nachher.json` (28,31 MB, pass:true), Screenshots in `~/games/.evidence/m11-atlas-cell96/` | ✅ ERFÜLLT |
| K2 | tsc rc=0, build rc=0, Test render3d-atlas-humanoid grün, Gesamt-Suite grün in EINEM Lauf | tsc rc=0; build rc=0 (2×: Vorher-Baseline, nach Fix); Suite 3543/3544 in EINEM Lauf — einziger FAIL = toad-Dreiecksbudget, VORHER-FAIL der fremden Lane `m11-toad-triangle-budget` (Stash-Gegenprobe auf HEAD belegt, nicht weggerechnet: derselbe FAIL vor und nach der Änderung) | ✅ (Rest-FAIL nicht lane-verursacht) |
| K3 | art-director: lesbar in-Szene UND in Weltgröße unverändert; Kontakt-Shots je geändertem Typ | PASS (oben), 30 Shots `shots/abnahme/m11-atlas-cell96-*`, Weltgröße an heightM belegt | ✅ |
| K4 | Lane-Doku mit Vorher/Nachher + Abweichungs-Notiz; Abschluss mit .lane-done | diese Datei, Commit mit `.lane-done` | ✅ |

Belege-Zusammenfassung (außerhalb git, überlebt Worktree-Abbau): `~/games/.evidence/m11-atlas-cell96/`
— probe-vorher.json, probe-nachher.json, probe-blocks-0-29.json, atlas-3072-simbind-vorher.png,
atlas-2304-simbind-nachher.png, zelltruth-block0..29.png. Probe-Skripte (Werkzeuge, je 1
Edit-Iteration): `scripts/m11-atlas-vram-probe.mjs` (`--edge`), `scripts/m11-atlas-reabnahme-probe.mjs`
(Blockgröße aus Textur). Ableitung (Werkzeug): `~/tmp/m11-render3d-atlas-cell96/derive-cell96.py`.


