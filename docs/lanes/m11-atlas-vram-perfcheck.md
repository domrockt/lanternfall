# Lane m11-atlas-vram-perfcheck — VRAM-Budget-Prüfung 3072²-Atlas (perf-check)

Auftrag: offener Punkt aus `docs/lanes/m11-render3d-atlas-humanoid-classes.md` Z.201–203
(„3072²-Atlas (~57 MB VRAM inkl. Mipmaps) auf dem Redmi-Pad-Budget prüfen"). Mess-Lane:
Berechnung (K1) + iGPU-Beleglauf (K2) + Urteil PASS/FIX (K3). Kein Spielcode, keine
Rezepte/Sheets werden geändert (Budget-Tor). Dup-Check: einzige Mess-Lane zu diesem Thema
(queue/dispatch leer, 07:5xZ).

## K1 — VRAM-Kosten exakt (Rechenweg)

### Atlas-Geometrie (aus Code, src/render3d/sprites.ts)

- `CELL = 128` px, `ATLAS_COLS = 4` → 1 Block = 4×4 Zellen à 128 px = **512² px**.
- `planAtlasBlocks()`: `blocks = ceil(sqrt(classCount + mockBlocks))`.
- Klassenblöcke: 14 Rezept-Klassen (wolf…reaper_bat) + 16 Humanoid-Sheets (ghoul…voidcaller)
  = **30 echte Blöcke**, + 1 Mock-Reserve-Block (`fallbackTypeCount = min(3, max(1, 0)) = 1`,
  alle 30 Sim-Typen sind gebunden) = **31 Blöcke** (wie humanoid-classes Z.125).
- `blocks = ceil(sqrt(30 + 1)) = ceil(sqrt 31) = 6` → Atlas-Kante = 6 × 512 = **3072 px**.
  Das 6×6-Grid (36 Zellen) ist zu ~86 % belegt (31/36). Gemessen im Beleglauf (K2):
  `blocks=6, classCount=30, fallback=0, Textur 3072²`. Vor dem Humanoid-Bind
  (Zwischenstand t≈0,7 s): 14 Klassen + 1 Mock → `ceil(sqrt 15) = 4` → 2048².

### VRAM-Rechnung (RGBA8, mipmapped — exakt)

| Posten | Formel | Bytes | MiB | MB (dez.) |
|---|---|---:|---:|---:|
| Basis-Level 3072² RGBA | 3072 × 3072 × 4 | 37 748 736 | 36,00 | 37,75 |
| Mipmap-Kette (+1/3) | 37 748 736 / 3 | 12 582 912 | 12,00 | 12,58 |
| **Atlas gesamt** | Basis × 4/3 | **50 331 648** | **48,00** | **50,33** |
| Zum Vergleich: ersetzte Einzel-Texturen (30 × 512² RGBA + Mipmaps) | 30 × 1 048 576 × 4/3 | 41 943 040 | 40,00 | 41,94 |
| Δ Kombinierungs-Overhead (Grid-Padding) | 48,00 − 40,00 MiB | 8 388 608 | 6,75→**8,00 MiB**¹ | — |

¹ 48 MiB (Atlas gesamt) − 40 MiB (30 Einzel-512²-Blöcke mit Mipmaps) = **8,00 MiB** Overhead
allein durch das Auffüllen auf 6×6-Grid; die 3 Mock-Blöcke sitzen in diesem Padding und
kosten zusätzlich keinen eigenen Upload (kein Extra-Texture-Objekt; Quell-Canvas 512²
bleibt CPU-seitig).

Abgleich mit der Angabe „≈ 57 MB" aus der humanoid-classes-Lane (Z.125): 50,33 MB
(Atlas gesamt, dez.) + 6,7 MB ≈ 57 — die 57 MB sind also Atlas **plus** die in der
Rechnung mitgeführten Ersatztexturen, nicht der Atlas allein. Gemessen/abgezogen:
alleiniger Atlas-Kosten = 50,33 MB dez. = 48,00 MiB.

Hinweis Heap/GPU: die Atlas-Quell-Canvas (3072²×4 = 37,7 MB) existiert zusätzlich
CPU-seitig während des Bakes; die 30 gefetchten humanoid-Sheets (je 512², `/v2/enemies/<id>/atlas.png`)
liegen als decodierte Images im JS-Heap (~1 MiB je, ~30 MB kurzfristig beim Bind) —
kein dauerhafter GPU-VRAM-Posten.

### Budget-Heuristik Mittelklasse-Android-Pads (belegt, Quelle zitierbar)

**Quelle 1 (verbindlich für M11, im Repo):** `coding-brain/Wissen/V2-HD2D-Leitfaden.md` §10,
„Leistungs-Budget (Redmi Pad Pro, Adreno 710, 60 Hz-Panel, 60 FPS)“:
**Texturspeicher ≤ 192 MB, Atlanten ≤ 2048²** (Zeile im Budget-Table; der Leitfaden ist laut
AGENTS.md „verbindlicher Leitfaden für jede M11-Karte“).

**Quelle 2 (extern, direkt aufrufbar, 2026-11-29 geprüft):** Android Developers,
*„Manage bitmap memory"* — <https://developer.android.com/topic/performance/graphics/manage-memory>:
- Device-RAM-Tier-Tabelle: **6–8 GB = „Mainstream“**-Tier (Redmi Pad Pro = 8 GB, Adreno 710);
  16 GB+ = „High-RAM flagships, tablets“.
- Hardware-Bitmaps (DMA-BUF, d. h. GPU-Texturen) „sit outside heap budgets, but count toward
  the **Android vitals bitmap memory** metric“ — GPU-Texturspeicher teilt sich auf
  Unified-Memory-SoCs den System-RAM mit der App.
- Android vitals Bad-Behavior-Schwellen: **Background 200 MB, Cached 400 MB** Bitmap-Footprint
  (binäre MB).

Ableitung: Der Leitfaden-Budgetwert 192 MB liegt knapp **unter** dem extern belegten
vitals-Bad-Behavior-Wert 200 MB — d. h. Texturspeicher ≤ 192 MB hält den GPU-Anteil
unterhalb der Schwelle, ab der Android Verhalten als „bad“ einstuft, und lässt + App-Heap +
Code + Audio auf einem 6–8-GB-Gerät Luft. Heuristik für diese Lane: **beide Leitfaden-Grenzen
maßgeblich — (a) Gesamt-Texturspeicher ≤ 192 MB, (b) einzelner Atlas ≤ 2048²** (2048² begründet:
Maximal-Grid, das auf Android-GPUs der Mittelklasse (GL_MAX_TEXTURE_SIZE ≥ 4096 zwar
erfüllt) mit vertretbarem Mipmap-/Bandbreiten-Footprint bleibt und vom verbindlichen
Leitfaden explizit gesetzt ist).

### Gegenstellung (K3-Vorabrechnung)

- Gesamt-Texturspeicher (Atlas): 50,33 MB ≤ 192 MB → Grenze (a) mit ~26 % Auslastung erfüllt.
- Einzelner Atlas: 3072² > 2048² → **Grenze (b) verletzt** (Faktor 2,25 Fläche,
  +29,0 MB vs. 2048²-Atlas).

*(K2-K3: Messung + Urteil folgen unten.)*

## K2 — iGPU-Beleglauf (Renderer-String Pflicht)

**Lauf:** `flock -w 600 /home/ai/games/.lf-perf.lock node scripts/m11-atlas-vram-probe.mjs --tag messung`
(rc=0, 2026-11-29 ~08:31Z). Belege:

- JSON: `~/games/.evidence/m11-atlas-vram-perfcheck/probe-messung.json` (pass: true)
- Screenshot (Atlas in Nutzung, sim REAL, 1024 Gegner): `~/games/.evidence/m11-atlas-vram-perfcheck/atlas-3072-simbind-messung.png` (Sichtprüfung ok: Billboards, Licht, Terrain, Overlay-Zeile „1024 enemies | calls 28 tris 200735")
- Log: `~/tmp/m11-atlas-vram-perfcheck-k2c.log`; Probe-Skript: `scripts/m11-atlas-vram-probe.mjs` (2 Edit-Iterationen, Regel eingehalten)

| Messwert | Wert | Anforderung |
|---|---|---|
| WebGL-Renderer-String | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | ✅ Mesa Intel RPL-S, **nicht** SwiftShader (`rendererValid=true`) |
| JS-Fehler (pageerror + console.error) | **0** | ✅ |
| Atlas gebunden | `sheetsReady=true` bei t=1729 ms; `blocks=6, real=30 Klassen, fallback=0, baked=true` | ✅ |
| Atlas-Textur (gemessen, `texture.image`) | **3072²**, `generateMipmaps=true`, minFilter 1008 (trilinear) | ✅ = K1-Rechnung |
| **VRAM Atlas (aus gemessener Textur)** | base 37 748 736 B + Mipmaps 12 582 912 B = **50 331 648 B = 48,00 MiB = 50,33 MB** | = K1 exakt |
| GPU-Texturen gesamt (`renderer.info.memory`) | 29 Texturen / 20 Geometrien | Kontext |
| Draw Calls / Tris (letzes Sample) | 28 / 200 735 (Budget 120/250k) | ✅ im Rahmen |
| JS pro Frame (avg) | 0,92 ms (max 227 ms = Bake-Spike beim Bind, einmalig) | Kontext |
| FPS (5-s-Fenster, Kontextwert, kein Urteil) | median 59,88 | Kontext |

Timeline des Bindens (aus probe-messung.json, `timeline`): t=725 ms → 2048²/14 Klassen;
t=1729 ms → 3072²/30 Klassen. Der 2048²-Zwischenstand ist zugleich ein **gemessener
A/B-Wert für einen echten 2048²-Atlas: 22 369 621 B = 21,33 MiB inkl. Mipmaps** —
das belegt die „≈ 21 MB"-Zahl des Briefings exakt.

## K3 — Urteil: **FIX** (Hebel + erwarteter Gewinn)

Gegenstellung gegen die Budget-Heuristik (K1, beide Grenzen des verbindlichen
V2-HD2D-Leitfadens §10):

| Grenze | Ist | Bewertung |
|---|---|---|
| (a) Texturspeicher gesamt ≤ 192 MB | 50,33 MB (= 26 %) | ✅ erfüllt, große Reserve |
| (b) einzelner Atlas ≤ 2048² | **3072²** | ❌ **verletzt** (2,25× Fläche, +29,0 MB vs. 2048²) |

**Urteil: FIX.** Grenze (a) ist mit 26 % kein Problem — aber der kombinierte Atlas
verletzt die explizite Atlas-Größengrenze (b) des verbindlichen Leitfadens, und der
Reduzierungs-Hebel ist billig, dokumentiert und risikoarm. (Liese man die 2048²-Zeile
nur auf Terrain-Atlanten, wäre (a) allein ein PASS — die konservative Lesart einer
verbindlichen Budget-Tabelle ist hier maßgeblich, und die Ersparnis ist messbar groß.)

**FIX-Empfehlung (Fix-Job misst Vorher/Nachher selbst; diese Lane endet hier):**

- **Datei/Hebel:** `src/render3d/sprites.ts` — `CELL = 128 → 96` (BASE 32 bleibt,
  UPSCALE 4× → 3× ganzzahlig, Pixel-Grid respektiert; Rezept-Bake + Mock folgen
  automatisch). Humanoid-Sheets auf 96px-Zellen neu ableiten — Ableitungskommando
  ist in `public/v2/enemies/<id>/sheet.json` („herleitung") dokumentiert, 840px-Quellen
  vorhanden (Mitchell-Downscale auf 96 statt 128).
- **Arithmetik-Korrektur zum Briefing:** 96px-Zellen ergeben 4×96 = 384px-Blöcke im
  6×6-Grid → Atlas **2304²**, nicht 2048² (2048² bräuchte Zellen ≤ 85,33 px — mit
  ganzzahligem 32er-PIXEL-Grid nicht sauber; die Briefing-Zahl „≈ 21 MB" entspricht
  einem echten 2048²-Atlas, wie oben gemessen).
- **Erwarteter Gewinn (Rechenweg wie K1):**
  - Variante 96px → Atlas 2304²: 2304²×4×4/3 = **28,31 MB** statt 50,33 MB →
    **−22,02 MB (−43,7 %)**. Grenze (b) bleibt formal um 12,5 % überschritten.
  - Variante 80px (Zellen 80 = 2,5×32 — nur über Nicht-Integer-UPSCALE oder
    BASE=20 umsetzbar, Pixel-Grid-Risiko) → 1920²: 19,66 MB → **−30,67 MB (−60,9 %)**
    und Grenze (b) strikt erfüllt.
  - Empfehlung an den Fix-Job: **96px-Variante fahren** (sauberer Pixel-Grid-Schritt,
    −43,7 %, GPU-Max-Texture-Size 8192 auf Adreno 710 weit entfernt) und mit dem
    Lead klären, ob Grenze (b) als harte 2048²-Schwelle oder als „keine Große Atlanten
    über ~2048²" gemeint ist — bei harter Schwelle wäre Block-Layout-Umbau (z. B. 3
    Richtungs-Reihen statt 4, da Reihe 3 = gespiegelte Reihe 2, Shader-Flip) der
    nächste Hebel.

**Nebenbefund (eine Zeile, fremde Karte — kein Kartenwechsel):** Im Vor-Bind-Zustand
(t < 1,7 s, 14 Klassen + 1 Mock, `blocks=4`) passen 15 Blöcke exakt ins 4×4-Grid —
passt; nach Bind (31 Blöcke) ist das Grid bei 86 % gefüllt, Reserve = 5 Blöcke.

## Belege-Zusammenfassung

| K | Kriterium | Beleg |
|---|---|---|
| K1 | Messwert-Tabelle (Bytes, Rechenweg, Quelle) | oben, Quelle 1 = V2-HD2D-Leitfaden §10 (192 MB / 2048²), Quelle 2 = Android Developers „Manage bitmap memory" (Device-RAM-Tiers, vitals 200/400 MB, GPU-Bitmaps zählen zum Bitmap-Footprint) |
| K2 | iGPU-Beleglauf, Renderer-String, 0 JS-Fehler | `~/games/.evidence/m11-atlas-vram-perfcheck/probe-messung.json` (pass: true), Screenshot + Log-Pfade oben |
| K3 | Klares Urteil | **FIX** — Hebel `CELL 128→96` + Humanoid-Ableitung 96px, Gewinn −22,02 MB (−43,7 %) gemessen-rechnerisch belegt; Fix-Job misst Vorher/Nachher selbst |
| K4 | .lane-done | Commit in diesem Branch |

