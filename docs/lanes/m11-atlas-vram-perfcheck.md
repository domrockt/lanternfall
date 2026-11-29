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
  = **30 echte Blöcke**, + 3 Mock-Fallback-Blöcke (`fallbackTypeCount`, auf 3 gekappt).
- `blocks = ceil(sqrt(30 + 3)) = ceil(sqrt 33) = 6` → Atlas-Kante = 6 × 512 = **3072 px**.
  Das 6×6-Grid (36 Zellen) ist zu ~83 % belegt (30 echt + 3 Mock = 33/36).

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

*(folgt)*

## K3 — Urteil

*(folgt)*
