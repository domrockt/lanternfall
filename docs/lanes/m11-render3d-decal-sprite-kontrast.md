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
