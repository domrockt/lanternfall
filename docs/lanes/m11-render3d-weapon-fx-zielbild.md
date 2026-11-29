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

*(folgt)*

## K3 — Nachher-Messung

*(folgt)*

## K4 — Gepinnter Test + Abnahme

*(folgt)*
