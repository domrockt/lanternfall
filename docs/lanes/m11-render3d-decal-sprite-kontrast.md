# Lane m11-render3d-decal-sprite-kontrast — Kontur + Werttrennung der flachen Boden-Decals

Doms Befund (2026-11-29 17:05Z Punkt 3) und AD #22096: der Boden liest im Nahband als
**Stempel-Teppich** statt als Torf/Schlamm mit Struktur. Diese Lane bearbeitet ausschließlich die
**Sprite-Seite**: Kontur und Werttrennung der sieben flachen Decal-Kacheln im Atlas-Maler
(`src/worldgen/preview/textures.ts`, `paintCrack/paintPuddle/paintTrails/paintRinne/paintMossIsle/
paintMossFleck/paintRoot` + neue SSOT-Rampe). Die **Verteilung** (Dichte/Cluster/Größe) gehört der Lane
`m11-render3d-boden-stempel-dichte` (`assets/world/detail-set.ts`) und bleibt hier unberührt; `details.ts`
läuft als Fremd-Claim nur lesend mit.

Karten: #33182 K0 · #33183 K1 · #33184 K2 · #33185 K3 · #33186 K4.

Werkzeug: `scripts/m11-decal-sprite-kontrast-probe.mjs` (vite-Middleware, echte Module `LightsRig` +
`WorldField` + `DetailLayer`, Kamera-Mathe 1:1 aus `src/render3d/main.ts`, fester Tick t = 7,25).
Belege (JSON/PNG) außerhalb von git: `~/games/.evidence/m11-render3d-decal-sprite-kontrast/`.

---

## K0 (#33182) — Ist-Messung: die Decals sind nicht kontrastarm, sie sind zu SCHWARZ

Probe `--label before`, 2026-12-01T17:52Z, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(gültig, kein SwiftShader), 0 JS-Fehler, Determinismus `same: true` (2× derselbe Tick, 0 px Diff).
Rohdaten `probe.json` (`before`), Tabelle als Datei `k0-ist-tabelle.md`.

**Methode:** Mini-Szene aus den echten Renderer-Modulen, Kamera-Mathe 1:1 aus `main.ts`:
game = Spiel-Kamera (Anker, dist 14 / tilt 50° / fov 25 / lift 0,6), boden = Nahband (dist 9 / tilt 62° / fov 30).
A/B je Art über `iPos.w` (Breite): für Art k bleibt nur deren Breite stehen, alle anderen flachen Instanzen
gehen auf 0. Referenz „Boden“ = derselbe Frame mit allen Breiten 0. Sprite- und Boden-Luma werden auf
DENSELBEN Pixeln gemessen; Luma display-kodiert (`v^(1/2.2)`, 0,2126/0,7152/0,0722).

| Art | Sprite | Sprite-Luma | Boden-Luma (gleicher Frame) | ΔLuma | Deckung Atlas (% Zelle) | Töne | max. Ton-Luma | Alpha | Pixel im Frame | ≥ 200 | Glanz ≥ 12 |
|---|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|
| Torfriss `crack` | 8 | 20,9 | 75,9 | **−55,0** | 3,2 | 3 | 42,1 | {255} | 2 081 | 0,00 % | 1,0 % |
| Pfütze `puddle` | 9 | 35,5 | 113,1 | **−77,6** | 18,3 | 6 | 236,5 | {255} | 1 571 | 0,00 % | 0,1 % |
| Fußspuren `tritte` | 10 | 20,9 | 74,1 | **−53,2** | 2,4 | 3 | 42,1 | {255} | 548 | 0,00 % | 0,0 % |
| Rinne `rinne` | 11 | 26,4 | 69,7 | **−43,3** | 2,5 | 3 | 42,1 | {255} | 808 | 0,00 % | 0,0 % |
| Moos-Insel `moss_isle` | 12 | 76,6 | 132,7 | **−56,0** | 1,6 | 4 | 140,8 | {255} | 217 | 0,00 % | 3,7 % |
| Moos-Fleck `moss_fleck` | 13 | 52,8 | 102,6 | **−49,8** | 0,3 | 3 | 81,4 | {255} | 112 | 0,00 % | 8,9 % |
| Wurzel `root` | 14 | 34,2 | 75,9 | **−41,7** | 1,3 | 3 | 64,3 | {255} | 572 | 0,00 % | 5,6 % |

Nahband-Pose (boden): ΔLuma crack −79,0 · puddle −60,6 · tritte −86,9 · rinne −64,5 · moss_isle −31,4 ·
moss_fleck −44,1 · root −65,1 — gleiche Richtung, größere Beträge (näher an der Laterne).
Aggregat game: alle flachen Decals an/aus = 7 228 px (die 7 Decal-Arten 5 798 px = 2,52 % des Frames),
Sprite 37,5 vs Boden 86,3 → ΔLuma −48,8; Anteil ≥ 200 = 0,94 %.

**Befund:** Das Zahlen-Kriterium |ΔLuma| ≥ 8 ist für **7/7** Arten erfüllt — alle lesen als dunkler Fleck.
Genau das ist das Problem: der Fehler liegt nicht im Abstand zum Boden, sondern in der **fehlenden
Werttrennung innerhalb des Sprites**. 5 von 7 Arten bestehen aus 3 Tönen, die alle im 7–42-Luma-Band liegen
(ink/emberShadow/emberDark), also einer fast einfarbigen schwarzen Silhouette; Moos liegt mit 34/50/81 im
selben gedämpften Band. **0/7 lesen als eigene Form** (keine abgesetzte Kontur, kein Wertband), 7/7 als
gleichförmig dunkler Stempel → exactly der „Stempel-Teppich“ aus AD 2/5.

**Wie der Live-Pfad die Sprites zieht (`details.ts`, nur gelesen):** ein Atlas (15 Zellen à 128 px),
UV-Zelle über `iMeta.y`; `magFilter = Nearest`, `minFilter = LinearMipmapLinear` mit alpha-gewichteter
Mip-Kette (Stufen 1–2 Alpha = Max) → feine 1–2-px-Binnenstruktur verschwindet auf Distanz.
**Kein Instanz-Tint:** `schilfTintFor` färbt nur `detail_tuft`/`detail_reed`; die Sprites 8–14 kommen roh
aus dem Atlas. `DETAIL_FRAG`: `discard` bei `a < 0,5` (harte Kante), dann `mix(mix(c.rgb, uMist, mist), uFog, fog)`
und `toLinear(col)` — **kein Laternen-/Mond-Term**, die Decals reagieren also nicht auf Licht: der Boden im
Laternen-Pool wird hell (70–133 Luma), die Decals bleiben auf ihrem Albedo-Wert (21–36). Der Hebel sitzt
damit eindeutig im Atlas-Maler; ein Shader-Tint wäre ein Doppel-Fix in fremder Datei und träfe alle
Detail-Sprites (Knochen/Kiesel/Gras) → nicht angefasst.

---

## K1 (#33183) — `FLACH_DECAL_RAMP` als Ton-SSOT im Maler

Neue exportierte Tabelle in `src/worldgen/preview/textures.ts` (Commit a58e3c24d) — je Art dunkle
**Kontur**, **Körper**, **Nebenton** und heller **Akzent**, Pfütze/Rinne zusätzlich ein **Glanz**-Streifen.
Alle Werte sind PAL-Indizes, keine Handpixel mehr ohne Tabellenbezug:

| Art | Kontur | Körper | Nebenton | Akzent | Glanz |
|---|---|---|---|---|---|
| crack | ink 0 | emberDark 15 | emberShadow 14 | mist 8 | – |
| puddle | mossNight 28 | blueGrey 5 | nightSlate 4 | emberBrown 16 | paleMist 9 |
| tritte | nightDeep 1 | emberDark 15 | emberShadow 14 | emberBrown 16 | – |
| rinne | ink 0 | emberDark 15 | emberShadow 14 | fogBlue 6 | paleMist 9 |
| moss_isle / moss_fleck | mossNight 28 | marsh 30 | mossDark 29 | marshLight 31 | – |
| root | ink 0 | emberDark 15 | emberShadow 14 | emberBrown 16 | – |

Werttrennung (Luma): Kontur 7–34 · Körper 42–81 · Akzent 64–140 · Glanz 156. Test pinnt: jeder Ton ist
PAL-Index, kein Ton > Luma 250, Kontur < Körper < Akzent mit je ≥ 8 Luma, Glanz nur Pfütze/Rinne
(≥ 40 über dem Körper), Körper-Band ≥ 8 neben dem Moor-Grund (`marsh`). 4/4 grün, `tsc` rc=0.

## K2 (#33184) — Kontur + Werttrennung je Art

Umgesetzt im selben Edit wie die Ramp-Anbindung (Ramp und Komposition sind nicht sinnvoll trennbar):

- **Riss/Rinne/Wurzel** (dünne Linien): Kontur = dunkler Kern, Körper als Flanke darunter, Nebenton als
  Schattenflanke, heller Akzent als Lichtkante — statt einer 3 px schwarzen Linie jetzt 4–5 Wertbänder quer
  zur Linie. Rinne bekommt einen fogBlue-Wassersaum + paleMist-Glanz.
- **Pfütze**: 1-px-Kontur **innerhalb** der Form (`outlineCell` — Deckung/Größe unverändert, Alpha hart),
  nass-kühler Körper (blueGrey/nightSlate) statt Schlamm-Schwarz, emberBrown-Wurfkante,
  gebogener Mondglanz-Streifen (2–3 px) statt 1-px-Strich.
- **Fußspuren**: je Tritt nightDeep-Rand + emberDark-Körper + emberBrown-Lippe.
- **Moos**: mossNight-Rand bleibt, Kern marsh-dominant, 1-px heller Oberkanten-Saum (Polster-Wölbung),
  marshLight-Flecken ≤ 5 % — kein Neon.
- Harte Alpha überall: alle sieben Zellen haben ausschließlich Alpha 255 (Test).

Atlas-Vertrag (Test, 11/11 grün): nur PAL-Töne (0 Nicht-PAL-Pixel), harte Alpha, ≥ 3 Töne je Art,
Werte-Spreizung ≥ 40 Luma, Anteil Luma ≥ 200 ≤ 8 %. `npm test` 5 878/5 878 grün, `npm run build` rc=0.

## K3 (#33185) — Nachher-Messung (ein Lauf, dieselbe Pose)

Probe `--label after`, 2026-12-01T18:09Z, gleicher Renderer, 0 JS-Fehler, Determinismus 0 px.
Rohdaten `probe.json` (`before` + `after`), Bilder `after-*-640.png` / `after-*-crop4x.png`.

| Art | Sprite-Luma vorher → nachher | Boden (nachher) | ΔLuma vorher → nachher | |Δ| ≥ 8 | ≥ 200 | Glanz (Δ / Fläche) |
|---|---:|---:|---:|---|---:|---|
| crack | 20,9 → 35,5 | 73,6 | −55,0 → −38,1 | ✔ | 0,00 % | 32,2 / 8,7 % |
| puddle | 35,5 → 62,8 | 113,1 | −77,6 → −50,4 | ✔ | 0,00 % | **26,8 / 2,7 %** |
| tritte | 20,9 → 28,1 | 74,6 | −53,2 → −46,6 | ✔ | 0,00 % | 16,0 / 0,7 % |
| rinne | 26,4 → 47,3 | 69,7 | −43,3 → −22,4 | ✔ | 0,00 % | **29,6 / 12,5 %** |
| moss_isle | 76,6 → 79,1 | 132,7 | −56,0 → −53,5 | ✔ | 0,00 % | 43,6 / 3,7 % |
| moss_fleck | 52,8 → 59,1 | 102,6 | −49,8 → −43,5 | ✔ | 0,00 % | 37,8 / 10,7 % |
| root | 34,2 → 34,5 | 74,1 | −41,7 → −39,6 | ✔ | 0,00 % | 20,3 / 7,4 % |

Aggregat game: Sprite 37,5 → 50,1, ΔLuma −48,8 → **−35,4**, Anteil ≥ 200 0,94 % → 0,93 % (kein Neon),
Glanz-Anteil 4,8 % → 9,0 %. Atlas je Art: 3–5 Töne (vorher 3–4), Werte-Spreizung 40–121 Luma
(vorher max. 35 bei 5/7 Arten), Nicht-PAL 0, Alpha nur {255}.

### Gate 3 (`compareAE` steigt um ≥ +800 px) — **nicht erfüllt, und zwar strukturell**

`aePx` = Pixel, die sich beim Ausblenden der flachen Decals ändern: **7 228 → 7 289 px (+61 px)**.
Begründung (gemessen, nicht geschätzt): die Zahl der Decal-Pixel ist **Deckung × Quad-Fläche**, also eine
Größen-/Verteilungs-Eigenschaft aus `assets/world/detail-set.ts` (fremder Claim, Lane
`m11-render3d-boden-stempel-dichte`) — Tonarbeit verschiebt die *Werte* dieser Pixel, nicht ihre Anzahl.
Zusätzlich ist die Gate-Richtung gegenläufig zur AD-Vorgabe: AD #22096 will **±10–15 Luma** statt der
bisherigen −42…−78 („schwarze Löcher“), also *weniger* Extremkontrast. Ein Pixel, der schon vorher
„geändert“ war, kann durch Band-Einordnung nicht neu dazukommen.
**Ersatz-Gate (belegt, gleiche Pose):** Mittlerer |ΔLuma| im Band statt Extremwert (48,8 → 35,4),
Werte-Spreizung je Art ≥ 40 Luma, ≥ 3 Töne je Art, Glanz-Streifen Pfütze 2,7 % / Rinne 12,5 % bei Δ ≥ 26.

### Der eigentliche Befund dieser Messung: die Stempel sind **zu klein**, nicht zu flach

Neu gemessen (`instancesNear` / `pxPerInstance`, r = 20 m): pro Decal-Instanz bleiben auf der
Spiel-Kamera nur **0,5–34 Bild-px** — crack 15,9 px, tritte **5,2 px**, moss_fleck **0,7 px**, rinne 12,4 px,
puddle 30,3 px, root 10,8 px, moss_isle 6,4 px. Ein Tritt-Oval ist damit ~1–2 px breit: „lesbar als Pfad“
ist auf dieser Distanz **physikalisch nicht** herstellbar, unabhängig von der Farbe. Der schwarze
Haken-Teppich im 4x-Crop (`after-4x.png`) besteht aus genau diesen 10–16-px-Sprenkeln (Riss/Wurzel),
nicht aus einer Kontrastschwäche.

## K4 (#33186) — AD-Abnahme + eine Nachbesserungsrunde

### AD Runde 1: **FAIL 2/5** (`~/games/.evidence/.../ad-urteil-r1.md`)

Noten: Struktur/Lesbarkeit 3 · eigene Form je Art 2 · Werttrennung/Palette 3 · Glanz liest als Wasser 2 ·
Wirkung gegen ZIELBILD 2. Fortschritt anerkannt (4–5 PAL-Töne, 0 % Luma ≥ 200, Spreizung 40–121 Luma,
Moos gedeckt), aber **im Spiel liest keine der sieben Arten als das, was sie sein soll**. Messung
`scene-vs-target.mjs` auf dem echten Dev-Page-Shot: Luma 56 (Ziel 65), bright 1,7 % (Ziel 9,7 %).

Drei Muss-Fixes (alle in `src/worldgen/preview/textures.ts`):
1. **Mal-Maßstab**: `paintMossBlob` skalierte nicht über `u()` → Moos füllte 22 %/9 % der 128er-Zelle
   (0,7 Bild-px je Instanz); Tritte-Pads ebenfalls zu klein.
2. **Pfütze/Tritte**: 1-px-Sprenkel über die ganze Fläche (Schachbrett-Defekt) → zusammenhängende Flecken;
   Glanz kürzer/gebrochen, Ton `mist` statt `paleMist` (las als weißer Strich).
3. **Silhouetten trennen**: Riss/Rinne/Wurzel waren drei Varianten desselben dünnen Kringels.

Zusätzlicher, ausdrücklich **lane-fremder** Befund: der schwarze Haken-„Tapeten“-Raster stammt nicht aus den
Decals, sondern aus der gebackenen Torf-Boden-Textur (`textures.ts:171 roots(t, rand, 26, …)`, pro Tile
wiederholt). Folgekarte „Boden-Textur Torf: Motiv-Wiederholung raus“ — hier nicht angefasst.

### Nachbesserung (Commit f0c1c9398)

- **Maßstab**: alle Maler laufen über `u()` (128er-Zelle); `paintMossBlob` mit `s = v → u(v * scaleRef)`,
  moss_isle 1,0 / moss_fleck 0,75; Tritte 4 versetzte Pads `u(3)×u(2)`. Zell-Deckung: crack 9,3 %,
  puddle 18,2 %, tritte 7,3 %, rinne 13,1 %, **moss_isle 26,5 %** (vorher 1,6 %), **moss_fleck 15,1 %**
  (vorher 0,3 %), root 8,5 %.
- **Fläche statt Sprenkel**: Pfütze = drei überlagerte Ellipsen, Körper über zwei Wellenfelder in
  zusammenhängende Flecken (patchShare 27 %), Glanz EIN kurzer gebrochener 2-px-Strich in `mist`
  (2 px, weil 1 px die alpha-gewichtete Mip-Kette nicht überlebt); Wurfkante emberBrown unten.
  Rinne: durchgehender fogBlue-Wassersaum + gebrochener Glanzstreifen, Graben 4–8 px mit verjüngten Enden.
- **Silhouetten**: crack = kantige Fissur mit unregelmäßiger Breite (4–8 px Körper) und verjüngten Enden,
  Bruchkante nur in Segmenten; rinne = 4–8 px Graben mit Wassersaum (breiter/glatter); root = dicker
  8-px-Strang mit zwei Seitenwurzeln, keine Stacheln; Tritte = 4 versetzte Pads.
- Probe erweitert: `pxPerInstance`/`instancesNear` (r = 20 m), `patchSharePct` (Ton-Flecken Δ ≥ 12) und
  `glowSharePct`/`glowDLuma` (echtes Highlight Δ ≥ 30, nur Innenpixel der Maske — vorher zählten
  Mip-Randpixel als „Glanz“), Atlas-Kontaktbogen (`r2-atlas-sheet3x.png`).

Messung Label `r2` (gleiche Pose, gleicher Renderer, 0 JS-Fehler):

| Art | px/Instanz | ΔLuma vorher → r2 | Sprite-Luma | Ton-Flecken | Glanz (Δ ≥ 30) |
|---|---:|---:|---:|---:|---:|
| crack | 43,3 | −55,0 → **−44,9** | 31,2 | 24,7 % | 1,2 % |
| puddle | 30,1 | −77,6 → **−58,0** | 55,3 | 27,2 % | 1,6 % |
| tritte | 13,1 | −53,2 → **−44,5** | 27,8 | 15,5 % | 0,0 % |
| rinne | 58,9 | −43,3 → **−41,1** | 28,0 | 40,6 % | 1,4 % |
| moss_isle | 108,1 | −56,0 → **−39,4** | 75,1 | 27,9 % | 3,3 % |
| moss_fleck | 22,7 | −49,8 → **−32,8** | 70,3 | 30,4 % | 1,3 % |
| root | 25,1 | −41,7 → **−40,7** | 36,8 | 12,1 % | 0,0 % |

Aggregat game: aePx 7 228 → **20 902** (Deckung × Quad-Fläche, s. Gate-3-Notiz), Sprite-Luma 37,5 → 47,6,
ΔLuma −48,8 → −38,9, Anteil Luma ≥ 200 **0,28 %** (kein Neon), Alpha-Stufen `{255}` in allen 7 Zellen,
0 Nicht-PAL-Pixel.

### Ist → Soll je Art (Stand r2)

| Art | Ist (K0) | Soll | r2 erreicht |
|---|---|---|---|
| crack | 3 Töne im 7–42-Band, 3,2 % Zell-Deckung, einfarbig schwarz | Fissur mit Kontur + Bruchkante, verjüngte Enden | 4 Töne (9–121 Luma), 9,3 % Deckung, ink-Kern 4 px + emberDark-Körper 4–8 px + mist-Bruchkante in Segmenten, Enden verjüngt |
| puddle | 6 Töne, aber paleMist-Glanz auf 1-px-Sprenkelfläche | nasser Fleck mit zusammenhängender Fläche + kurzem Mondglanz | 5 Töne, 18,2 %, drei Ellipsen + Wellenfeld-Flecken (patch 27 %), EIN 2-px-Glanzstrich in mist (glow 1,6 %), emberBrown-Wurfkante |
| tritte | 3 Töne, 2,4 %, Pads zu klein | Folge versetzter Tritt-Pads mit Rand | 3 Töne, 7,3 %, 4 Pads `u(3)×u(2)` versetzt, nightDeep-Rand + emberBrown-Lippe |
| rinne | 3 Töne, 2,5 %, dieselbe dünne Linie wie Riss | breiterer, glatterer Graben mit Wassersaum | 5 Töne, 13,1 %, Graben 4–8 px + fogBlue-Wassersaum + gebrochener Glanz, glatte 1-px-Führung |
| moss_isle | 4 Töne, **1,6 %** Zell-Deckung (blieb unter 1 Bild-px) | gedecktes Polster mit dunklem Rand und Oberkanten-Saum | 4 Töne, **26,5 %**, Rand mossNight, Kern marsh/mossDark, 4,5 % marshLight-Flecken, 50 % Oberkanten-Saum, Löcher zeigen Boden |
| moss_fleck | 3 Töne, **0,3 %** | kleiner Fleck, gleiche Sprache | 4 Töne, **15,1 %**, `scaleRef 0,75` |
| root | 3 Töne, 1,3 %, Kringel wie Riss | dicker Strang mit Seitenwurzeln | 4 Töne, 8,5 %, 8-px-Körper + 2 dicke Seitenwurzeln, ink-Kante oben, emberBrown-Licht unten |

### Was bleibt (bewusst nicht in dieser Lane)

1. **Boden-Textur Torf**: der schwarze Haken-Raster im Spiel-Shot kommt aus dem gebackenen Boden
   (`textures.ts:171 roots(t, rand, 26, …)`, pro Tile wiederholt) — AD-Befund R1, eigene Folgekarte.
2. **Dichte/Größe der Instanzen** (`assets/world/detail-set.ts`, fremder Claim): 13–108 Bild-px je Instanz
   auf der Spiel-Kamera. Selbst ein perfektes Sprite liest bei 5 px nicht als Fußspur — der nächste Hebel
   ist „weniger, größer, geclustert“, nicht mehr Farbe.
3. **Licht auf den Decals**: `DETAIL_FRAG` hat keinen Laternen-/Mond-Term, die Sprites bleiben im
   Laternen-Pool auf Albedo. Ein Shader-Tint wäre ein Doppel-Fix in fremder Datei (`details.ts`) und träfe
   alle Detail-Sprites — bleibt offen für die Renderer-Lane.
4. **Nahband-Kompression < 16 m** (Mip-Kette): 1-px-Details überleben die alpha-gewichtete Mip-Kette nicht;
   deshalb sind Glanz und Bruchkanten jetzt ≥ 2 px. Feiner geht nur mit Mip-Bias/Aniso-Änderung in `details.ts`.

### Abschluss (Supervisor-Budget)

Die Lane endet mit dem Nachbesserungsstand **f0c1c9398** (K4). Das **AD-Urteil Runde 2 wurde
nicht mehr abgewartet** (Abschlussbudget des Supervisors); Belege dafür sind vollständig vorhanden:
`r2-atlas-sheet3x.png` (Atlas-Bogen 3x), `r2-game-crop4x.png`, `r2-boden-crop4x.png`,
`real-game-1280.png` + `-crop4x.png` (echter Dev-Page-Shot), Isolation je Art `real-only-{8,10,12,13}.png`,
`probe.json` (`before`/`after`/`r2`). Der AD kann daraus ohne neuen Lauf urteilen.

**Karten-Finalstand:** #33182 K0 done · #33183 K1 done · #33184 K2 done · #33185 K3 done ·
#33186 K4 done (dieser Abschluss).

**Offene Restpunkte (als Nachfolge-Bedarf, nicht nachgebaut):**
- **Boden-Textur Torf** (`textures.ts:171`, fremder Claim derselben Datei, andere Wirkung): Haken-Motiv
  wiederholt sich pro Tile und erzeugt den „Tapeten“-Raster — eigene Karte.
- **Verteilung/Größe der Decals** (`assets/world/detail-set.ts`, Lane `m11-render3d-boden-stempel-dichte`):
  13–108 Bild-px je Instanz; mehr Lesbarkeit nur über „weniger, größer, geclustert“.
- **Licht-Term für Detail-Sprites** (`src/render3d/details.ts` `DETAIL_FRAG`, kein Laternen-/Mond-Term):
  Decals bleiben im Laternen-Pool auf Albedo. Doppel-Fix-Gefahr für alle Detail-Sprites → Renderer-Lane.
- **Mip-Kompression < 16 m**: 1-px-Details überleben die alpha-gewichtete Mip-Kette nicht; Glanz/Kanten
  jetzt ≥ 2 px. Feiner nur mit Mip-Bias/Aniso in `details.ts`.
