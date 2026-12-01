# Lane m11-render3d-fx-strichel-lesbarkeit

**Auftrag (Briefing, gem-glint-Folgebedarf P6):** Die in der AD-Bilanz von
m11-render3d-wisp-glimmer-dither aufgefallenen „weißen/amber Strichel" im
Spielgeschehen stammen NICHT aus pickups.ts (Beleg: Lane m11-render3d-gem-glint-optik,
`__lf3dPickups === undefined` im Spiel-Entry, Gem-Glints rezept-konform 1 Texel /
Duty 0.30 / Dichte 0.001 %). Zugeschriebene Quellen im Spiel-Frame: Waffen-/Treffer-VFX,
Held-Flammen-Pixel, Gegner-Auge-Glints, helle Prop-Facetten.
**Aufgabe:** Lesbarkeit der VFX-Strichel im Chaos (Minute-25-Dichte) an
`fx.ts`/`weaponsVfx.ts` messen und NUR bei belegter Abweichung fixen.

**Nicht-Ziele:** Farb-SSOT (`WEAPON_VFX_CORE_TINT`/`CORE_MIX`/`KUEHL_CHROMA`,
Rezept-Farben in `gen-fx.ts`), Grade-/Glow-Gates der post-Lanes, EW-Scherben-Tint.

## K1 — Grenzen VOR der Messung (fixiert 30.11., vor dem ersten Probe-Lauf)

Entscheidungsregel: **Fix-Pflicht nur wenn V1–V4 FAIL sind UND V5 die
Strichel-Quellen als FX/weaponsVfx bestätigt.** Sind V1–V4 PASS und V5 zeigt die
FX in einer anderen Größenklasse, ist K2 ein *dokumentiertes Ok* (kein src-Edit).

| Gate | Kriterium | Begründung |
|---|---|---|
| V1 Strichel-Länge | ≥ 90 % der hellen dünnen Tracks im Chaos-Frame ≤ 12 px (1x, 1280×720) | 1–12 px = kurzer Blitz/Glint; längere Bänder müssen als Form (Beam/Wisp/Splitter) einem Effekt zuordenbar sein |
| V2 Strichel-Dicke | Median-Dicke (minDim) der dünnen Tracks ≤ 2 px | 1-px-Strich + AA; ≥ 3 px liest als Fläche/Blob |
| V3 Duty | Median-Duty der Blink-Tracks ≤ 0.35; kein dünner Track mit Duty ≥ 0.9 (statische Facetten separat gezählt) | Dauerhelle = „weiße Linie im Bild", nicht Effekt-Blitz |
| V4 Dichte | helle dünne Pixel ≤ 0.5 % der Frame-Fläche | verhindert Textur-/Rauschteppich im Chaos |
| V5 Quellen-Trennung | per Effekt gemessene FX-Ausdehnung (Treffer/Tod/Shot/Signatur) ≥ 24 px bei 14–25 m Game-Kamera ⇒ FX gehört NICHT in die ≤ 12-px-Strichel-Klasse | trennt „Strichel" (1–12 px) von FX-Glows (≥ 24 px) belegbar |
| V6 FX-Dauer | kein FX-Effekt > 1.5 s sichtbar, Treffer ≤ 0.2 s | Blitz/Nachglühen, kein Standbild |
| V7 Erhalt | kühle Kern-Chroma ≥ 0.05 je Signatur; EW-Scherben-Tint und Rezept-Farben unverändert (kein src-Edit an der Farb-SSOT) | Erhalt-Pflicht des Briefings |
| V8 Beleg | iGPU-Renderer-String (kein SwiftShader), 0 JS-Fehler, Probe-Lauf deterministisch wiederholbar (`--tag vorher/nachher`) | Belegregeln |

Probe: `scripts/m11-fx-strichel-probe.mjs` (Teil A: per-Effekt-Geometrie in der
Zielszene/Minute-25-Layout mit FxLayer; Teil B: echter Chaos-Spiel-Frame
`?res=host&sim=bind`, 1024 Gegner, 16 × 90 ms Track-Messung + 4x-Zoom-Crops).
Belege: `~/games/.evidence/m11-render3d-fx-strichel-lesbarkeit/`.

## K1 — Ergebnis der Messung (30.11., Lauf `--tag vorher`, rc=0)

Beleg: `~/games/.evidence/m11-render3d-fx-strichel-lesbarkeit/m11-fx-strichel-vorher.json`
(+ `chaos-vorher-full.png`, `strichel-vorher-zoom-{a..d}.png`, `effect-vorher-*.png`).
Renderer A/B: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU, kein
SwiftShader. JS-Fehler 0. **Alle 8 Gates PASS.**

| Gate | Messwert | Urteil |
|---|---|---|
| V1 Länge | 97.6 % der Blink-Strichel ≤ 12 px (Med 2, p90 7, n=1083) | PASS (≥ 90 %) |
| V2 Dicke | minDim Median 1 px, Max 3 px | PASS (≤ 2) |
| V3 Duty | Median 0.063, Max 0.688 (118 statische Tracks separat) | PASS (≤ 0.35 / < 0.9) |
| V4 Dichte | 0.088 % der Frame-Fläche (218.4 Strichel/Frame, max 244) | PASS (≤ 0.5 %) |
| V5 FX-Trennung | FX-Peak-Ausdehnung 107–379 px (kleinster: ember 107 px) | PASS (≥ 24 px) |
| V6 FX-Dauer | Signaturen ≤ 0.75 s, Treffer-TTL 0.12 s | PASS (≤ 1.5 s / ≤ 0.2 s) |
| V7 Erhalt | Kühl-Chroma frost 0.28 / eternal_winter 0.54; Farb-SSOT unberührt | PASS (≥ 0.05) |
| V8 Beleg | iGPU-String A+B, 0 JS-Fehler, Wiederholungslauf | PASS |

Wiederholbarkeit (Lauf 1 23:19Z vs. Lauf 2 nach Probe-Fix): V1 97.9 → 97.6 %,
V4 0.085 → 0.088 %, V3 Max 0.813 → 0.688 — gleiche Größenklasse, Gates weit
innerhalb der Grenzen (die Chaos-Szene animiert, ist also nicht bitgleich).

### Strichel-Quellen je Effekt (Teil A, Zielszene-Kamera 14 m / 116 px/m)

| Effekt | TTL s | maxDim px | minDim px | bright px | dünn px (Anteil) |
|---|---|---|---|---|---|
| ember | 0.14 | 107 | 103 | 200 | 0 (0 %) |
| frost | 0.14 | 149 | 131 | 4726 | 21 (0.44 %) |
| flail | 0.14 | 192 | 185 | 5964 | 0 |
| storm | 0.14 | 195 | 149 | 6168 | 0 |
| thorn | 0.14 | 121 | 107 | 1632 | 0 |
| lantern | 0.14 | 125 | 54 | 2772 | 0 |
| phoenix | 0.62 | 323 | 301 | 31353 | 17 (0.05 %) |
| wrath_pendulum | 0.30 | 250 | 223 | 22970 | 2 (0.01 %) |
| eternal_winter | 0.75 | 325 | 321 | 45776 | 2 (0.00 %) |
| thorn_storm | 0.42 | 379 | 319 | 32708 | 28 (0.09 %) |
| thunder_seal | 0.24 | 251 | 228 | 39203 | 0 |
| soul_beacon | 0.55 | 272 | 184 | 19338 | 3 (0.02 %) |
| fx-hit | 0.12 | unter Diff-Schwelle (peak < 10/255) | – | – | – |
| fx-death | 0.45 | 124 | 117 | 86 (Kern) + 4 (dünn) | 4 |
| fx-chest | 1.40 | 164 | 158 | 4232 | 0 |

**Klassifikation:** Keine Waffen-/Evo-Signatur liegt in der Strichel-Klasse
(1–12 px). Die kleinsten FX messen 107 px Ausdehnung, der dünne Anteil je Effekt
ist ≤ 0.44 % der hellen Pixel (frost: 21 px von 4726 — AA-Kanten am Kern, keine
Strich-Geometrie). `fx-hit` bleibt mit Peak-Diff < 10/255 unter der
Strichel-Schwelle (Luma ≥ 150) und kann keine hellen Strichel erzeugen.

**Teil B (Chaos-Frame) Zuordnung der 1083 hellen dünnen Tracks:**
Gegner-Billboards **925** (85 %), Boden/Props **158** (15 %), Held **0**.
`fxState.liveQuads = 22, quadKinds = [101]` — im eingefrorenen Chaos-Frame sind
nur Waffen-Signatur-Quads live, keine HIT-Ringe (Kinds 2 fehlen). Sichtprüfung
der 4x-Crops (a: Pilz-Kappen-Rims + Skelett-Rippen, b: Pilz-Rim/Nebel,
c: große Evo-Glow-Fläche mit Sprite-Struktur, d: Pilz-Rim + Skelett-Knochen):
die hellen Strichel sitzen auf **Prop-Facetten und Gegner-Silhouetten**.

**Zusatzbefund (wichtig für die Zuschreibung):** `FxLayer.spawnWeaponFx` wird
ausschließlich in `src/render3d/zielszene.ts:650` aufgerufen, **nicht** in
`main.ts`. Der echte Spiel-Entry (`?sim=bind`) spawnt überhaupt keine
Waffen-VFX-Quads; die im Spielgeschehen sichtbaren Strichel können damit
kausal NICHT aus `fx.ts`/`weaponsVfx.ts` stammen.

**K1-Urteil:** V1–V4 PASS **und** V5 trennt die FX belegbar in eine andere
Größenklasse (≥ 107 px vs. ≤ 12 px) ⇒ nach der vorab fixierten Regel ist K2 ein
**dokumentiertes Ok ohne src-Edit** (kein `fx.ts`/`weaponsVfx.ts`-Eingriff).

## K2 — Entscheidung: dokumentiertes Ok, KEIN src-Edit

Die K1-Regel greift: V1–V4 PASS **und** V5 trennt FX (107–379 px) von der
Strichel-Klasse (≤ 12 px, 97.6 % der Tracks). Damit ist der Bedarf „VFX-Strichel
im Chaos dämpfen" **nicht belegt** — es gibt keine VFX-Strichel in der
1–12-px-Klasse, die aus `fx.ts`/`weaponsVfx.ts` stammt.

Zweite, unabhängige Quelle (Code-Vertrag, ohne Browser):

| Quelle | Aussage |
|---|---|
| `WEAPON_VFX_SHOT_BASE_PX = 24` (weaponsVfx.ts:81) + `Math.max(sig.w, sig.h)` (Zeile 809) | kleinste Quad-Kante ist per Konstruktion ≥ 24 Referenz-px = 0.75 m ⇒ bei 116 px/m ≥ 87 px projiziert; kann nie ≤ 12 px sein |
| `WEAPON_VFX_TTL_SHOT = 0.14` (Zeile 51), `FX_TTL.hit = 0.12` (fx.ts:91) | Blitz-Dauern, kein Standbild (V6) |
| `git diff main -- src/render3d/fx.ts src/render3d/weaponsVfx.ts` | **leer** — diese Lane hat die Dateien nicht angefasst (Erhalt-Pflicht eingehalten) |
| Chaos-Frame `fxState.quadKinds = [101]` | im Messframe nur Waffen-Signatur-Quads, keine HIT-Ringe live |

**Konsequenz für den ursprünglichen Befund:** Die weißen/amber Strichel im
*Spielgeschehen* stammen aus Prop-Facetten (Pilz-Kappen-Rims) und
Gegner-Silhouetten (Knochen/Rim) — 925 + 158 von 1083 Tracks, Held 0. Dazu
kommt der Zusatzbefund aus K1: der echte Spiel-Entry spawnt gar keine
Waffen-VFX (`spawnWeaponFx` nur in `zielszene.ts`). Ein VFX-Strichel-Fix wäre
hier ein Fix am falschen Ort — der richtige Hebel, falls die Prop-/Gegner-Rims
stören, ist `env-artist`/`pixel-artist` (Props) bzw. `eliteRim`/Sprite-Rim,
nicht die FX-Farb-SSOT.

**Offener Folgebedarf (nicht diese Lane):** sobald Waffen-VFX im echten
Game-Entry verdrahtet werden (`main.ts`, vgl. Backlog-Karte zur
main.ts-Verkabelung), ist die Messung mit `--tag nachher2` zu wiederholen —
dann sind HIT-Quads live und die Attribution ändert sich. Bis dahin bleibt
`fx.ts`/`weaponsVfx.ts` unverändert (kein Risiko für die post-Lane-Gates).

