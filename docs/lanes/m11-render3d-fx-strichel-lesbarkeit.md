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

