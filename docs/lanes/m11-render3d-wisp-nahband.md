# Lane m11-render3d-wisp-nahband (Versuch 2)

Ziel: Nah-Lesung des WISP klären und fixen — Quelle sind die offenen Punkte der
Lanes `m11-render3d-wisp-ruinen-anker` (Klärung WISP-Farbe/Halo in Nahaufnahme,
Verdacht Fehl-Attribution des Laternen-Glows) und `m11-render3d-wisp-form-details`
(Dither-Ring blendt größenabhängig ein/aus; bodennahe Halos schweben frei).

Karten: #24149 K1 Nahband-Beleg + Ursachen-Trennung · #24150 K2 Farb-/Halo-Fix ·
#24151 K3 Bodenbindung + Unit-Pins · #24152 K4 AD-Abnahme.

ABGRENZUNG (hart): `src/render3d/lights.ts` und `post.ts` DRAUSSEN.

## K1 — Nahband-Beleg + Ursachen-Trennung (#24149)

Probe `scripts/m11-wisp-nahband-probe.mjs` (Seed fix über Welt-Hashes, frozen;
Mock-Entry für die Nahband-A/B, sim=bind für die Referenz-Frames; KEINE FPS-
Messung → ohne flock). Belege: `~/games/.evidence/m11-render3d-wisp-nahband/`
(`wisp-nahband-before3.json`, game/ground/overview + blick-mit/ohne (+2×-Zoom)
+ Ruinen-Closeups).

Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)**,
0 JS-Fehler. Referenz-Frames (sim=bind): türkis ground **4,18 %** (Band 3–12 ✓),
overview 8,94 %, near-white worst 2,28 % (< 4 ✓).

### Befund 1 — Fehl-Attribution bestätigt, WISP-Shader unschuldig

Statisch: `WISP_VERT`/`WISP_FRAG` deklarieren weder `vWorld` noch `uLantern` —
`applyLanternReaction` (materials.ts: Grenz-Regex `LF_VWORLD_DECL_RE` + `uLantern`-
Test) kann das WISP-Material **nicht patchen**. Warme Nah-Beimischung kann nur
aus dem additiven Lantern-Glow-Sprite (lights.ts, `LANTERN_RADIUS` 12) bzw. dem
warm beleuchteten Terrain im selben Screen-Space stammen.

Gemessen (A/B an der welt-festen ground-Kamera, Blick-Cluster im Bildzentrum,
Laterne 3 m vs. ≥ 14 m entfernt, gepinnte teal-Definition Hue 165–200°):

| Band | OHNE Laterne (Hue/Chroma/warm) | MIT Laterne | Δ (mit−ohne) |
|---|---|---|---|
| Kern (V ≥ 200) | 171° / 121 / 0 % (`#5ed6c5`) | 155° / 121 / 11,3 % | **−16,6°, +11,3 pp warm** |
| Mitte (120–200) | 159° / 93 / 1,4 % | 129° / 84 / 1,9 % | −29,8° |
| Halo (50–120) | 135° / 36 / 21,5 % | 122° / 33 / 25,2 % | −12,4°, +3,7 pp |

→ Die WISP-Lesung OHNE Laterne ist sauber türkis (Kern mitten in der gepinnten
Familie); die warme/cremeweiße Nah-Lesung kommt vom Laternen-Glow-Umfeld.
**Meldung (Abgrenzung):** der screen-space Lantern-Glow (lights.ts-Domäne)
übermalt den Nahband-Halo — ein lights.ts-seitiger Hebel (Glow-Sprite-Dämpfung
nahe hellen Additiva) ist NICHT Teil dieser Lane. details.ts-seitiger
Gegenhebel (K2): Halo-Chroma/Sättigung erhöhen, damit der additive Warm-Wash
den Halo nicht entfärbt.

### Befund 2 — kernlose Blasen quantifiziert (Mip-Profil, statisch)

Spiegel der `buildAtlasMipChain`-Kette (Alpha-Max nur Level 1–2, darunter
Mittelung), zentrale 2×2-Texel je Level gegen Kern-Schwelle 0.75·255 = 191:

| Level | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Zentral-Alpha | 255 | 255 | 255 | 255 | 255 | **162** | **75** | 75 |

→ Ab Level 5 (Sprite ≲ 4 Bildpx) fällt der Kern unter die Step-Schwelle:
kernlose Blase. Der Dither-Ring (Band a=165) stirbt durch Averaging schon
ab Level 3 — „Dither-Ring blendt größenabhängig ein/aus" (AD, wisp-form-details
offener Punkt 2) ist damit mechanisch erklärt. K2-Hebel: wisp-eigene Mip-Kette
mit tieferem Alpha-Max (Atlas-Kette unangetastet, Bitgleichheit dort gepinnt).

### Befund 3 — Bodenbindung Vorher: 150/150 Halos frei schwebend

`wispHover` 0,40–1,09 m über Grund vs. sichtbarer Halo-Radius 0,4375·scale
= 0,24–0,37 m → **100 %** der bodennahen Halos schweben frei (Tor nach K3:
≤ 10 %). AD offener Punkt 3 bestätigt.

## K2 — Farb-/Halo-Fix (#24150) — offen
## K3 — Bodenbindung + Unit-Pins (#24151) — offen
## K4 — AD-Abnahme (#24152) — offen
