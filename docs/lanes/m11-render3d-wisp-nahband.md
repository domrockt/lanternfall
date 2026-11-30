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

## K2 — Farb-/Halo-Fix (#24150, Commit f0ddff63)

Hebel in `src/render3d/details.ts` (WISP-Pfad, Atlas unangetastet):
1. **Mip-Kette mit tiefem Alpha-Max**: `buildAtlasMipChain(base, accentLevels = 2)`
   parametrisiert; die WISP-Textur nutzt `WISP_MIP_ACCENT_LEVELS = 6` — die
   zentrale Kern-Alpha bleibt ≥ 191 (0.75·255) bis Level 7 (Vorher: 162 @ L5 →
   kernlose Blasen < ~4 Bildpx). Die Band-Region bleibt bis L5 als eigene Stufe
   (165) oder geht in den Kern auf (Kachel ⊃ Kern) — der Dither-Ring fällt nie
   auf Halo-Niveau zurück. Geteilter Atlas: Default 2 unverändert (Bitgleichheit
   dort gepinnt).
2. **Halo-Tint entkoppelt**: `WISP_TINT_OFF` Chroma 0.43 → 0.52
   ([0.08, 0.60, 0.54], Hue unverändert ~173° in der gepinnten Familie) —
   der additive Warm-Wash des Laternen-Glows entfärbt den Halo nicht mehr zur
   Cremeweiß. Kern (TINT_ON) unangetastet.

Nachher-Gates (Probe `--label after --gate`, iGPU RPL-S, 0 JS-Fehler): ground
**6,46 %** (Band 3–12 ✓, Vorher 4,18 % — Halos am Boden liefern mehr lesbare
Türkis-Fläche), near-white worst 2,30 % (< 4 ✓), Mip-Kern bis L7 stabil ✓.
Unit-Pins: `tests/render3d-wisp-nahband.test.ts` K2-Teil (Kern ≥ 191 bis L6,
Band-Region ≥ 165 bis L5, Atlas-Default-Regression-Pin, TINT-Familie + Chroma).

## K3 — Bodenbindung (#24151, Commit a107e363)

`wispHover` skalen-relativ: `scale·(0.05 + 0.25·hashR(x|0, y|0, 636))` —
Konstruktions-Grenze Hover ≤ 0.30·Kante < sichtbarer Halo-Radius 0.4375·Kante
für JEDER Skala. Drift-Amplitude ±0.15 → **±0.10 m** (WISP_VERT + JS-Spiegel
`wispDrift` konsistent gepinnt; Rest-Drift-Hochpunkt kleinster Skalen
≈ 0.024 m — subpixel an Nah-Distanz). Vorher 150/150 Halos frei → nachher
**0/150** (Gate ≤ 10 % PASS).

## K4 — AD-Abnahme (#24152)

Kontrolleure: **reviewer PASS** (Mirror-Konsistenz WISP_VERT ↔ wispDrift bitgleich,
accentLevels nur WISP-Pfad — genau 2 Aufrufer, Atlas-Default konstruktiv bitgleich;
Testqualität ok, Suite 4574/4574 und tsc rc=0 selbst nachgeprüft; 4 Nits, alle
behoben: Probe-Kommentar/Konsistenz, doppelte Assertion, `Math.floor` → `|0`).

**art-director (Subagent, Maßstab kommerziell, scene-review-vs-target — erst
beschreiben, dann benoten): PASS, Note 4/5.**
- (1) Nahaufnahme Farbe/Halo türkis lesbar: **4,5** — Hue 171,8° gepinnt, jeder
  Orb im NACH-Bild eindeutig türkis mit getrennt lesbarem Kern+Halo.
- (2) Keine kernlosen Blasen: **4,5** — VOR mehrere flache Teal-Scheiben ohne
  Kern, NACH 0 kernlose Orbs in allen 4 Nahband-Shots.
- (3) Bodenbindung: **4** — Halos liegen flach am Terrain (150/150 frei → 0/150).
- (4) Gesamteindruck: **4** — „Wisp-Band ist kommerziell lieferbar".
- muss neu: — · nachbessern (außerhalb dieser Karte): lights.ts-Lantern-Glow
  (Hue-Verschub −26° nahe Laterne + sattgrüner Bodenpool, flatGreen 22 % im
  Zoom) — bereits gemeldet; Gegner-Billboard-Platzhalter-Anmutung (2 dunkle
  Quader mit Augen im Nah-Shot) — Gegner-Darstellung, nicht Wisp-Band.

Belege: `shots/abnahme/m11-wisp-nahband-{before3,after}-blick-{ohne,mit}(-zoom).png`,
Kontaktbögen `~/games/.evidence/m11-render3d-wisp-nahband/nahband-pair{,-ground}.png`,
Mess-Side-by-Sides `*_vs_target.png` im selben Ordner, Probe-JSONs
`wisp-nahband-{before3,after}.json`.

## Bilanz

| Messgröße | Vorher | Nachher | Tor |
|---|---|---|---|
| ground-Türkis (Korridor-Pin) | 4,18 % | **6,46 %** | 3–12 % ✓ |
| Near-White worst | 2,28 % | 2,30 % | < 4 % ✓ |
| Kern-Alpha @ Mip-L5 | 162 (< 191) | **255** | ≥ 191 ✓ |
| freischwebende Halos | 150/150 (100 %) | **0/150** | ≤ 10 % ✓ |
| Kern-Hue OHNE Laterne | 171° | 171,8° | 165–200° ✓ |
| JS-Fehler | 0 | 0 | 0 ✓ |

ERHALT-Pflicht erfüllt: Korridor-Pins türkis 3–12 %, Near-White < 4 %, alle Pins
an details.ts aus Vorgänger-Lanes unverletzt (wisp-form, tuerkis-dichte/-akzente/
-korridor, wisp-ruinen-anker laufen in der 4574er-Suite grün; Atlas-Pfad
strukturell bitgleich).

## Offene Punkte (Folge-Bedarf, nicht blockierend)

1. **lights.ts (gemeldet, tech-lead):** additiver Lantern-Glow-Sprite verschiebt
   die Nahband-Lesung heller Additiva um bis zu −26° Hue und färbt den
   Bodenpool satt grün (AD: flatGreen 22 % im Zoom vs. Ziel 2,7 %). Hebel wäre
   eine Glow-Dämpfung nahe hellen Additiva — Datei ist außerhalb dieser Lane
   (Abgrenzung Briefing).
2. Gegner-Billboard-Platzhalter-Anmutung im Nahband (AD-Kann-Beobachtung) —
   gehört zur Gegner-Darstellung.


