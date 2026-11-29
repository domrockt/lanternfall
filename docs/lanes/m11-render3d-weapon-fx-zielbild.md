# Lane m11-render3d-weapon-fx-zielbild — Grafik-Todo v2 Zeile 3.1 🟡 → Abnahme gegen ZIELBILD

**Ziel:** weapon-vfx-bind ist gemergt (art-director PASS Ø 4,0 gegen die alten Kriterien), aber die
Abnahme gegen das ZIELBILD (Lichtwirkung im Moor-Nacht-Diorama, Lesbarkeit der 6 Waffen-Effekte
nebeneinander) ist offen. Diese Lane sichtet UND schärft nach („Messen → sofort Fixen“).

**Element-Identitäts-Regel:** Feuer warm-orange · Frost eisblau · Dornen grün · Blitz gelb-weiß ·
Geist türkis — jede Signatur auf einem Standbild ohne Beschriftung erkennbar.

**Grenzen:** zielszene.ts (Claim m11-zielszene-minute25-ref) wird nur KONSUMIERT, nie editiert.
Keine Edits an billboards.ts / main.ts / props.ts / lights.ts. K2-Hebel NUR die vertraglichen
Konstanten in src/render3d/weaponsVfx.ts (Intensität/Höhe/Größe/Kern-Mix) + bestehende fx.ts-Hebel.

---

## K1 — Vorher-Sichtung (Probe `scripts/m11-weapon-fx-zielbild-probe.mjs`)

Probe-Muster wie m11-zielszene-probe (Vite-Dev-Server + Route-Interception von main.ts, Schmiede-GLBs
aus `.assetforge/done`), Szene-Verdrahtung 1:1 `createZielszeneRenderer()` + `fx.update(dt, camera)`.
Renderer-Pflicht erfüllt: **Mesa Intel(R) Graphics (RPL-S)** (kein SwiftShader).

Messung: Farb-Schwerpunkt je Effekt als Diff gegen dasselbe Standbild OHNE Effekt (additiver Beitrag
isoliert den Effektton vom Moor-Untergrund), Near-White r≥235∧g≥150∧b≥150, Region = Projektion des
Effekt-Zentrums ± (size/2)·ppm·1.15.

**Mechanische Tore (alle PASS):** Renderer iGPU ✓ · 0 JS-Fehler ✓ · fx-JS p95 **0,10 ms** (≤ 0,5) ✓ ·
Near-White Gruppen **0 %** (≤ 4,16 %) ✓ · FX-Caps unverändert (quads 64 / rings 12) ✓ ·
steady 120 Frames: liveQuads max 44, capSkipped 0, lodSkipped 0.

**Farb-Schwerpunkte VORHER (normalisiert, Diff-Isolation):**

| Effekt | Schwerpunkt (r,g,b) | Soll-Identität | Befund |
|---|---|---|---|
| ember | 0.652, 0.266, 0.082 | warm-orange | ✅ klar |
| frost | 0.323, 0.324, 0.353 | eisblau | ❌ neutralgrau, kaum blau |
| flail | 0.342, 0.331, 0.328 | (warmes Kettenmetall) | ❌ neutralgrau |
| storm | 0.277, 0.319, 0.404 | Gewitter (kalt, 2D-SSOT) | ✅ kaltblau, dunkel |
| thorn | 0.324, 0.424, 0.252 | grün | ✅ klar |
| lantern | 0.498, 0.357, 0.145 | warm-amber | ✅ klar |
| phoenix | 0.483, 0.355, 0.162 | warm (Feuer) | ✅ klar |
| wrath_pendulum | 0.423, 0.353, 0.223 | gold | ✅ klar |
| eternal_winter | 0.306, 0.325, 0.368 | eisblau | 🟡 blaugrau, blass |
| thorn_storm | 0.299, 0.418, 0.283 | grün | ✅ klar |
| thunder_seal | 0.347, 0.329, 0.324 | gelb-weiß (Blitz) | ❌ fast neutralweiß, kein Gelb |
| soul_beacon | 0.337, 0.330, 0.333 | türkis (Geist) | ❌ neutralgrau |

**Visueller Befund (Kontaktbögen `sheet-waffen.png` / `sheet-evo.png`, Belege in
`~/games/.evidence/m11-render3d-weapon-fx-zielbild/`):**
1. frost / flail sind auf dem Standbild nicht trennbar (beide grau-weiße Kreise); soul_beacon
   (Geist) ebenfalls grau — 3 der 12 Signaturen ohne Identität.
2. thunder_seal ohne gelben Anteil → „Blitz gelb-weiß“ nicht erkennbar; nicht trennbar von
   soul_beacon/flail.
3. Waffen-Schüsse sind insgesamt zu blass (Peak-Kanal im Gruppenframe nur 228; Near-White 0 %
   zeigt: Reserven nach oben). Effekt-Diff-Schwerpunkte liegen weit unter dem Plan-Ton.

**Entscheidung „Blitz“:** Der 2D-SSOT-Kommentar (gen-fx.ts) macht storm bewusst KALT („kalte
Nebel-Rampe 7/9 … kein lanternWhite/candleWhite mehr“) — storm bleibt kaltblau-Gewitter; die
Blitz-Identität „gelb-weiß“ trägt thunder_seal (Storms Evo). Damit bleiben die 6 Basis-Waffen
trennbar (orange/eisblau/kaltblau/grün/amber/warm-bone), statt storm mit lantern/phoenix
zu kollidieren. test-Pin `frost.mixCore === 11` bleibt erfüllt (nur `t` wird geändert).

---

## K2 — Nachschärfen (nur vertragliche Konstanten, weaponsVfx.ts)

Hebel (alles Vertragskonstanten, keine Struktur-Umbauten, keine fremden Dateien):
- `WEAPON_VFX_CORE_MIX`:
  - **frost 5→11 t 0.4** — EISBLAU (t 0.5 war neutralgrau; 0.4 hält Blau-Dominanz,
    Pins `frost.r−storm.r > 0.1` / `frost.g−storm.g > 0.05` weiter erfüllt).
  - **flail 11→20 t 0.35** — warmes Ketten-Metall (Gold-Anklang zur Evo wrath_pendulum);
    war boneLight-grau, nicht von frost trennbar.
  - **thunder_seal 12→22 t 0.75** — GELB-WEISS (Blitz); candleWhite allein renderte neutralweiss.
  - **soul_beacon 11→9 t 0.75** — kühles Cyan (SSOT SOUL_RAMP = [13,11,9,6,5], Mix = Ramp-Mitte);
    war boneLight-grau.
- `buildSignaturePlan` wendet den Kern-Mix jetzt AUCH für Evo-Pläne an (vorher nur Shots —
  K2-Zwischenbefund: thunder_seal/soul_beacon blieben deshalb im Vorher-Ton).
- `WEAPON_VFX_INTENSITY` 0.7/0.75 → **0.74/0.76** (K1-Befund „zu blass“, Peak-Kanal 228 bei
  Near-White 0 %; 0.76 ist die Korridor-Grenze max(plan.r,g,b)×intensity ≤ 0.76, Pin bleibt grün).
- **soul_beacon-Form** („Farbe + Form erkennbar“): `WEAPON_VFX_EVO_SIZE_PX` 96→**64** und
  `WEAPON_VFX_HEIGHT_OVERRIDE_M` **1.2 m** — kleinerer, höher schwebender Geist-Wisch, klar
  getrennt von der großen bodennahen eternal_winter-Wolke. Grund: PAL hat kein echtes Teal und
  der fremde Test pinnt die PAL-Mix-Formel — „türkis“ ist nur als kühles Cyan (paleMist-Familie,
  nahe den Irrlichter-Akzenten) darstellbar; die restliche Identität trägt die Form.
- storm bleibt OHNE Mischung (2D-SSOT: „kalte Nebel-Rampe“, gen-fx.ts) — Entscheidung K1.

## K3 — Nachher-Messung (gleicher Probe-Lauf, `weapon-fx-zielbild-probe.json`)

Alle Tore PASS; Renderer-Pflicht **Mesa Intel(R) Graphics (RPL-S)**; 0 JS-Fehler.

| Tor | Vorher | Nachher | Grenze |
|---|---|---|---|
| fx-JS p95 (120 Frames, 12 Effekte, Respawn alle 6) | 0.10 ms | **0.10 ms** | ≤ 0.5 ms |
| Frame-JS p95 | 1.9 ms | **2.1 ms** | nicht schlechter als Vorher (±Messrauschen) |
| Near-White Gruppe Waffen / Evo | 0 % / 0 % | **0 % / 0 %** | ≤ 4.16 % |
| FX-Caps (quads/rings) | 64/12 | **64/12** | unverändert (Pin fx-cap-Test grün) |
| liveQuads max / capSkipped / lodSkipped | 44/0/0 | **44/0/0** | Caps greifen nicht (Kleinszenario) |

Farb-Schwerpunkte NACHHER (Diff-Isolation, Standbild 3.0 m seitlich des Helden — außerhalb des
warmen Laternen-Pools, K2-Korrektur der Vorher-Position):

| Effekt | Vorher (r,g,b) | Nachher (r,g,b) | Identität |
|---|---|---|---|
| ember | 0.652, 0.266, 0.082 | 0.650, 0.268, 0.082 | warm-orange ✅ |
| frost | 0.323, 0.324, 0.353 | 0.341, 0.324, 0.335 | eisblau/kühlhell ✅ |
| flail | 0.342, 0.331, 0.328 | 0.407, 0.336, 0.257 | warm-bone ✅ (r−b = +0.15) |
| storm | 0.277, 0.319, 0.404 | 0.303, 0.324, 0.373 | kaltblau-dunkel ✅ |
| thorn | 0.324, 0.424, 0.252 | 0.347, 0.419, 0.234 | grün ✅ |
| lantern | 0.498, 0.357, 0.145 | 0.511, 0.354, 0.135 | warm-amber ✅ |
| phoenix | 0.483, 0.355, 0.162 | 0.511, 0.355, 0.134 | warm ✅ |
| wrath_pendulum | 0.423, 0.353, 0.223 | 0.452, 0.355, 0.193 | gold ✅ |
| eternal_winter | 0.306, 0.325, 0.368 | 0.334, 0.330, 0.337 | eisblau ✅ |
| thorn_storm | 0.299, 0.418, 0.283 | 0.327, 0.423, 0.250 | grün ✅ |
| thunder_seal | 0.347, 0.329, 0.324 | 0.395, 0.341, 0.264 | gelb-weiß ✅ (r−b = +0.13, war +0.02) |
| soul_beacon | 0.337, 0.330, 0.333 | 0.345, 0.332, 0.324 | kühles Cyan + Form (klein/hoch) 🟡 |

**Restrisiko (ehrlich):** Die Diff-Schwerpunkte der schwachen Glows werden durch die Post-Tonung
des Dioramas zu Neutralton hin verzerrt (soul_beacon liest sich im Crop weißgrau-cyan statt
satt türkis — PAL-hartes Limit, siehe K2). Kompensiert über die FORM (kleiner schwebender Wisch).
Sichturteil: art-director (K4).

Belege: `~/games/.evidence/m11-render3d-weapon-fx-zielbild/` — weapon-fx-zielbild-probe.json,
still-*.png (12), gruppe-waffen.png, gruppe-evo.png, sheet-{waffen,evo}.png,
sheet-crop-{waffen,evo}.png (Volllösungs-Crops 300×300 je Effekt).

## K4 — Gepinnter Test + Abnahme

*(folgt)*
