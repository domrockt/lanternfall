# Lane m11-pickups-recipes — Pickup-Rezepte (gem-xp, chest, lantern-heart) als v2-Billboard-Parts

Owner: coder; Kontrolleur: art-director. Board: #16086 K1 gem-xp · #16087 K2 chest · #16088 K3 lantern-heart · #16089 K4 Render+Abnahme.
Zeitraum: 2026-11-29.

## Ziel

Plan v2 A2/A3-Restposten: die drei Pickups (XP-Gem, Truhe, Herz) als v2-Rezept-/Billboard-Bestandteile, Silhouette auf einen Blick lesbar, hell und klar (Art-Bibel). Rezept-Schema nach dem Parts-/Billboard-Muster `assets/recipes/enemies/*-prop.json` (wolf-prop-Pilot) — NICHT Asset-Schmiede (`kind: "prop"`), weil Pickups als Billboards im Sim laufen (32 Texel/m, Toon 3 Stufen, Palettenrollen aus `src/palette.ts`).

## Rezepte (K1–K3)

| Rezept | Inhalt | Schema-Punkte | Tri (Schätzung ≤ Budget) | Commit |
|---|---|---|---|---|
| `assets/recipes/pickups/gem-xp.json` | XP-Kristall, **3 Stufen** (small/medium/large) mit v1-Farben: klein = bone/boneLight + candleWhite-Glanz + lanternWhite-Sparkle (XP 2), mittel = amber + lanternWhite (XP 6), gross = crimson + hotRed-Kante + candleWhite-Sparkle (XP 18); Quelle `src/gfx/textures.ts#gem_small/medium/large` | parts, stages[], animation `procFloatSpin` (8 Frames = 8 Richtungen à 45°, Bob), shapeExtension `octahedron` | 32 ≤ 64 je Stufe | e23afa87 |
| `assets/recipes/pickups/chest.json` | Truhe, **States closed/open**: Holz emberBrown/emberOrange, Gold-Besatz flameBright (m10-chest-reveal-Farbwelt), Metallbänder blueGrey, Schloss amber + glow, open = Deckel −70° um hinteren Pivot (`rotDeg`/`pivotM`) + glow-Inneres + lanternWhite-Strahl (kompakt 18×34 cm) | states{closed,open}, part-Rotation | closed 144, open 120 ≤ 224 | 977d4b83 |
| `assets/recipes/pickups/lantern-heart.json` | Herz-Laternen-Pickup: 2 Kugel-Lappen + coneDown-Spitze (crimson), glow-Kern (emissive), flameBright-Deckel/Boden-Ring (fest, keine hängenden Teile), Glint-Streifen hotRed | parts, animation `procFloatSpin` wie gem | 216 ≤ 224 | a222e02f |

Schema-Check (Python, je Karte): JSON valide, Tri-Schätzung ≤ Budget, alle Farbrollen in `src/palette.ts` (32 Farben), Frames/FPS in der Spec.

## K4 — Render-Belege

Probe (Werkzeug, in `~/tmp/m11-pickups-recipes/m11-pickups-probe.mjs`, Muster `scripts/m11-proc-anim-blob-probe.mjs`, rohes WebGL2 headless): gem-xp 3 Stufen × 8 Richtungen, chest closed/open × 4 Ansichten (yaw 0/45/90/135), lantern-heart 8 Richtungen; Palette-Snap (32 Farben, `convert +dither -remap`), Sheets 3× nearest.

- Renderer-Beleg: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader (gültig).
- Evidence: `~/games/.evidence/m11-pickups-recipes/` (Tiles, Sheets, Spin-GIFs, `m11-pickups-recipes-probe-evidence.json`).
- Abnahme-Shots (git): `shots/abnahme/m11-pickups-recipes-gem-xp-sheet-8dirs.png`, `...-gem-xp-contact-3stufen.png`, `...-chest-contact-4views.png`, `...-lantern-heart-sheet-8dirs.png` (+ 2 Spin-GIFs).

### Korrekturrunden (belegt, nicht Werte-Loop)

1. **Runde 1 (Probe + Rezepte):** Facetten-/Glanz-Boxen ragten als „Stäbe" aus Kristall/Herz; Schatten = schwarze Quads (Sockel-Look); Gold (`lantern`) kippte unter Toon-Stufen + Palette-Snap ins Grünstiche. Fixes: Schatten → Ellipsen-Fächer (Probe-Iteration 1/2), Gem-Facetten → schmale emissive Glint-Streifen + Sparkle auf der Vorderfläche, Herz-Kantenlicht bündig, Gold-Besatz `lantern`/`amber` → `flameBright` (bleibt warm), chest-Strahl kompakter, open-heightM 0.85 → 0.62.
2. Ergebnis-Sichtprüfung (Lead): Gem-Silhouette klar (Kristall + 2 Glints), Truhe lesbar in allen 4 Ansichten inkl. open, Herz-Silhouette (2 Lappen + Spitze + Laternen-Fassung) klar.

## art-director-Abnahme

(siehe unten — wird nach Eingang des Urteils ergänzt)

## Offene Punkte

- Shape-Erweiterungen `octahedron`/`coneDown`/`sphere` sind im Rezept dokumentiert (`partsShapeExtensions`) und im Probe implementiert; die Port-Karte (m11-port-handbook) muss die drei Primitiven im v2-Renderer ergänzen.
- `hoverBaseM` 0.18 m ist Render-Konvention des Probes; der Port kann die Hover-Höhe gameplay-seitig anders wählen.
