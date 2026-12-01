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
