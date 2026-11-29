# Lane m11-worldgen-schilf-farbe (M11)

**Auftrag:** Gras-/Schilf-Büschel von hellgrün auf oliv/braun (Moor-Palette) — belegter
Befund Grafik-Todo 1.3 („Büschel da, Farbe zu hellgrün", Stand 13:40Z, Owner env-artist).
Prozedurale Seite: `assets/world/detail-set.ts` (DETAIL_REED + Streuung).
Karten: #21311–#21314. Owner: env-artist. Datum: 2026-11-29.

## K1 — Vorher-Messung (#21311, Commit c914dd36)

Probe: `scripts/m11-schilf-farbe-probe.mjs` (deterministisch, kein Browser/flock — lädt den
prozeduralen Detail-Atlas via vite ssrLoadModule). Belege:
`~/games/.evidence/m11-worldgen-schilf-farbe/schilf-farbe-before.json` + `-kontakt.png`.

| Sprite | Pixel | Mittel HSV | hellgrün-Anteil* | oliv/braun-Anteil* |
|---|---|---|---|---|
| Büschel (0) | 87 | hue 90.9° / sat 0.49 / **val 0.49** | **55.2 %** | 12.6 % |
| Schilf (3) | 84 | hue 119.4° / sat 0.46 / val 0.27 | 0 % | 0 % |

*Definition VOR der Messung festgelegt: hellgrün = hue ∈ [80°,160°), sat ≥ 0.25, val ≥ 0.50;
oliv/braun = hue ∈ [15°,120°], val ≤ 0.45, sat ≥ 0.15.

**Befund — Farbquelle ist NICHT das geschmiedete Rezept:** `assets/recipes/props/moor-schilf.json`
existiert (Beschreibung „bright saturated yellow-green" — verdächtig), ist aber **nicht gebacken
und nicht platziert** (kein `moor-schilf.glb` in `public/v2/props/`, keine Referenz in `src/render3d`).
Die sichtbare hellgrüne Farbe kommt aus dem **prozeduralen Atlas**:
`src/worldgen/preview/textures.ts`, `paintTuft` **Z. 251** (Halmfarbe = Mischung
`PAL[31]` marshLight 0x6f9b58 / `PAL[30]` marsh / `PAL[29]` mossDark / `PAL[16]` emberBrown —
der ~25 %-Anteil marshLight treibt val auf 0.49) und `paintReed` **Z. 299** (`PAL[29]`).
Diese Datei ist **nicht Teil meines Claims** (Disponent-Globs) und nicht claim-frei gemeldet →
nicht angefasst. Bedarf als eine Zeile in `~/games/.dispatch/requests.md` eingetragen und im
Team-Kanal (env-artist → claude, 45b745) angefragt.

## K2 — Farb-Rampe oliv/braun (#21312, Commit 02f601c0)

`assets/world/detail-set.ts` (eigene Datei):

- `SCHILF_RAMP` — oliv/braun aus der Moor-Palette: marsh 0x3d5a38 (0.38), mossDark 0x22382a
  (0.22), emberBrown 0x7a331a (0.22), mossNight 0x16261e (0.18).
- `schilfTintFor(recipeId, x, y, seed)` — reine Funktion, gewichteter Hash-Pick **je Instanz**
  (kleine Variation, kein Layer-Tint); trifft NUR `detail_tuft`/`detail_reed`
  (`SCHILF_TINT_RECIPES`), alles andere → 0.
- `schilfRampMeanRgb()` → **[61, 65, 42]** ≈ hue 68° / val 0.25 (Oliv) — Pin für Test/Probe.

## K3 — Probe + Test (#21313, Commit f0977729)

- Probe `--tint` (CPU-Simulation des geplanten Verbraucher-Umbaus, 6-px-Instanz-Raster):
  hellgrün-Anteil Büschel **55.2 % → 0 %**, Mittelton val 0.288 im Band, Gates PASS.
  Beleg: `schilf-farbe-after-tint.json` + `-kontakt.png` (auch als
  `shots/abnahme/m11-schilf-farbe-kontakt-rampe-sim.png`).
- `tests/worldgen-schilf-farbe.test.ts` — 8 Tests grün: Band-Pin (Mittelton RGB(61,65,42)
  im oliv/braun-Band, nicht hellgrün), 32er-Paletten-Regel, nur tuft/reed getönt,
  Determinismus, Streuung ≈ Gewichte (±0.12) und deterministisch je Seed.
- `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npm test` 381/381 Dateien grün.

## K4 — Abnahme-Shots + Doku (#21314)

- Probe `--shots`: echte Szene (WorldField + DetailLayer + LightsRig, Kamera-Mathe 1:1 aus
  main.ts), Boden-Referenz-Frame (CAM_SETUP.ground, main.ts Z. 158) + Nah. Renderer-Beleg:
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein SwiftShader.
  0 JS-Fehler. Zähler: tuft 1950, reed 109 (plus pebble/leaf/clod/mushlight/bone/glow/wisp).
- Belege in git: `shots/abnahme/m11-schilf-farbe-ist-uebersicht.png`,
  `m11-schilf-farbe-ist-nah.png`, `m11-schilf-farbe-kontakt-vorher.png`,
  `m11-schilf-farbe-kontakt-rampe-sim.png`.
- art-director-Abnahme (2026-11-29, Session ses_dd819d95):
  - **(a) Rampen-Entwurf: PASS, Note 4** — Sim-Büschel liest „dunkel-olive Halme mit
    ember-braunem Kern", Sim-Schilf „getrocknete Halme mit braunen Knoten" — klar Moor,
    kein Frühlingsgrün. Pixel-Sampling bestätigt exakt die vier gepinnten Rampentöne.
    Nicht-blockierende Hinweise: im 32×32-Sprite kaum marsh/mossDark-Differenzierung
    ablesbar (Sim-Artefakt des 6-px-Blocks: Blockvertellung ≠ Instanzverteilung);
    marsh hat leichten Gelbstich (r 61 > b 56) — in Nahaufnahme beobachten.
  - **(b) Ist-Befund: bestätigt, Note 2 gegen die Boden-Latte** — Büschel-Pixel (93,101,59)
    gelbgrün-hell + (43,91,30) Frischgrün, kein einziger Rampenton im Ist sichtbar;
    Priorität berechtigt, „Fix billig" (Verbraucher auf gepinnte Rampe umstellen).
    Rampe aus (a) ist die richtige und ausreichende Lösung.
  - **Abnahme-Kriterium Note ≥ 4 gegen die Boden-Latte: auf Rampen-/Instanz-Ebene
    erfüllt (Note 4).** End-Abnahme im Bild nach dem Verbraucher-Umbau (offen, s. unten).

## Abnahme-Kriterium: Büschel-Mittelton im oliv/braun-Band

**Auf Rampe/Instanz-Ebene erfüllt und gepinnt** (Test + Probe-Gates: hellgrün 0 %,
Mittelton im Band). **Auf Bildebene NOCH offen:** der Atlas-Maler (`paintTuft`/`paintReed`,
`src/worldgen/preview/textures.ts` Z. 251/299) ist fremd — die Ist-Shots zeigen weiterhin
hellgrüne Büschel. Der Umbau ist eine 1:1-Verdrahtung der hier gepinnten Rampe
(`schilfTintFor` je Instanz bzw. Rampen-Varianten als Atlas-Sprites) und braucht:
Datei-Freigabe für `src/worldgen/preview/textures.ts` (Anfrage gestellt) ODER eine
Folge-Karte beim Owner. Erst danach ist das Kriterium „Büschel-Mittelton im Bild im
oliv/braun-Band" + art-director-Note ≥ 4 gegen die Boden-Latte erfüllbar.

## Offene Punkte

1. **Verbraucher-Umbau** `src/worldgen/preview/textures.ts` (paintTuft Z. 251, paintReed
   Z. 299 auf `schilfTintFor`/`SCHILF_RAMP` umstellen, 4 Büschel-Varianten als Atlas-Sprites
   oder Instanz-Tint im Shader) — Datei fremd, Anfrage 2026-11-29 (requests.md + Team-Kanal).
2. Rezept `moor-schilf` (falls künftig gebacken/platziert): Beschreibung verlangt
   „bright saturated yellow-green" — widerspricht der Moor-Palette; beim Backen/Import
   prüfen, dass die Rampe hier nicht konterkarriert wird (fremder Claim, nur Hinweis).
3. art-director-Note gegen die Boden-Latte: Rampen-Sim **Note 4 (PASS)**, Ist **Note 2
   (Mangel bestätigt)** — End-Note im Bild erst nach dem Verbraucher-Umbau (Punkt 1),
   dann Re-Abnahme mit demselben Pixel-Sampling (Ziel: kein Büschel-Pixel mehr über
   (90,100,60)-Helligkeit mit Gelbstich).
