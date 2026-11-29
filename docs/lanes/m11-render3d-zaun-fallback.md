# Lane m11-render3d-zaun-fallback

Bedarfsmeldung (~/games/.dispatch/requests.md, 2026-11-29T07:1xZ, Nebensatz aus
m11-render3d-propsgltf-ruinen): der Zaun-Fallback (`src/render3d/props.ts`,
`fallbackPropFor` → `ruin_fence`) ist unlesbar — dunkle Schrägbalken.
Ziel: Silhouette auf einen Blick als Zaun lesbar (Stäbe + Querlatte), Farbton in
der Ruinen-/Moor-Palette mit Lesbarkeits-Kontrast zum Untergrund, tris ≤ 1500.
Nur der Fallback-Zweig wird angefasst; gebundene GLB-Requisiten und PropField
bleiben unberührt (propsGltf.ts läuft im Merge — bewusst nicht im Claim).

## K1 — Vorher-Beleg

Probe: `scripts/m11-zaun-fallback-probe.mjs --label before` (closeup-Cam, dist 7.5,
dem Anchor nächste `ruin_fence`-Instanz, deterministische Worldgen-Platzierung
Seed 1234). Belege: `~/games/.evidence/m11-render3d-zaun-fallback/zaun-before-nah.png`
+ `zaun-before.json` (renderer: Mesa Intel iGPU, pass: true, 63 Zaun-Instanzen,
Fallback-Farbe 0x7A331A = PAL[16] emberBrown).

Befund (Vorher-Shot, 3x nearest vergrößert angesehen):

1. **Geometrie liest sich als „Torrahmen“, nicht als Zaun:** nur 2 Pfosten
   (±0.45 m) mit EINER Latte auf 0,8 m Höhe (Pfostenhöhe 1,0 m). Zwei dünne
   Pfosten + eine oben sitzende Latte = Torbogen/Gestell-Silhouette.
2. **Farbe zu dunkel/rost-matschig:** PAL[16] emberBrown (0x7A331A) verschmilzt
   mit dem dunklen Moor-Untergrund; bei Instanz-Rotation (rotJitter 30°) und
   Distanz bleibt nur ein dunkler rötlicher Balken — genau der gemeldete
   „dunkle Schrägbalken“.
3. **Proportion:** Latte sitzt fast auf Pfostenhöhe; ein Zaun hat Latte(n) in
   der Mitte und sichtbare Pfostenköpfe darüber.

Fix-Richtung (K2): 3 Pfosten (±0.85, 0 — wie Worldgen-Rezept 1,8 m Breite) +
2 Querlatten (untere/mittlere Höhe), Pfostenköpfe sichtbar; Farbe ein hellerer
Rust-Ton aus der Palette (Kontrast zum grünen Moor) — Worldgen-Rezept heißt
„Verrosteter Zaun“ (forgeDraft: Latten emberBrown, Pfähle emberDark, schief).

## K2 — Fix im Fallback-Zweig

`src/render3d/props.ts`, nur `fence()` + Farbe des `ruin_fence`-Eintrags:

- **Geometrie:** 3 Pfosten (CylinderGeometry 5 Segmente, x = −0.85/0/+0.85 m —
  Breite wie Worldgen-Rezept 1,8 m), Außenpfosten leicht schief (±0.05 rad,
  Rezept „schief“) + 2 Querlatten (Box 1.8×0.06×0.05 m) auf 0,48/0,82 m;
  Pfostenköpfe ragen über die obere Latte → Zaun-Silhouette statt Torrahmen.
- **Farbe:** PAL[17] emberOrange (0xA84A21) statt PAL[16] emberBrown — hellerer
  Rust-Ton, bleibt beim Rezept-Thema „Verrosteter Zaun“, Lesbarkeits-Kontrast
  zum grünen Moor-Untergrund (K1-Befund 2).
- **Budget:** 84 Tris je Objekt (3×20 Zylinder + 2×12 Box) ≤ 1500. ✓
- Gebundene GLB-Requisiten, `propsGltf.ts` und `PropField` unberührt.
- After-Probe (`--label after`, pass: true, iGPU-Renderer): Fallback-Farbe
  0xA84A21, Nah-Shot zeigt 3 Pfosten + 2 Querlatten klar lesbar.
  `~/games/.evidence/m11-render3d-zaun-fallback/zaun-after-nah.png`.
- Abnahme-Beleg: `shots/abnahme/m11-zaun-fallback-after-960x540.png`.
- Szene-Kosten: 195 823 → 197 839 Tris im closeup-Frame (Feld mit 63 Zaun-
  Instanzen, +84 je sichtbarer Instanz — im GLB-Fallback-Budget).

## K3 — Guard-Test

`tests/render3d-zaun-fallback.test.ts` (5 Tests, grün; `render3d-props-bind`
8/8 ohne Regression):

1. `ruin_fence` löst weiter auf `{ kind: "fallback" }` auf, kein GLB-Binding
   (Einbindung unverändert).
2. Farbe = PAL[17], Höhe = 1.0 (heightM des Worldgen-Rezepts).
3. Silhouette: Breite 1,9 m (1.8 + Pfostenradius), maxY > 0,9 (Pfosten über
   oberer Latte).
4. Dreiecks-Budget: exakt 84 ≤ 1500 Tris.
5. Palette-Compliance: Farbe ∈ PAL (32er-Palette).

Commits: K1 8e25603a, K2 8bbda10d, K3 bce8528c.

## K4 — Nachher-Shot + Sichturteil

art-director-Abnahme (Subagent, 2026-11-29, Belege 4x nearest vergrößert +
960x540-Wide): **PASS, Note 4/5.**

- VORHER: 2 dunkle fast schwarzrote Pfosten + EINE Latte oben → Torrahmen-/Balken-Lesart,
  geringer Kontrast zum Moorgrün (Bedarfsmeldung bestätigt).
- NACHHER: 3 Pfosten (außen leicht schräg) + 2 Querlatten (0,48/0,82 m), Fugen
  korrekt, satter Rostton mit klarer Zweiton-Schattierung — Silhouette sofort als
  Zaunsegment erkennbar, im 960x540-Wide-Shot eindeutig lesbar. Leichtes Kanten-
  Treppen an den Latten aus der 3D-Rasterung: akzeptabel, keine Mixel.
- Abnahme-Belege: `shots/abnahme/m11-zaun-fallback-after-960x540.png` (git),
  `~/games/.evidence/m11-render3d-zaun-fallback/zaun-{before,after}-nah.png`
  (+ `zaun-{before,after}.json` mit Renderer-String Mesa Intel iGPU, pass: true).

AD-Hinweis für eine spätere 5/5 (nicht Teil dieser S-Lane): dunklere Rost-
Schattierungsstufe auf der Latten-Schattenseite, Kantenstufen an den Latten-
oberkanten 1 px beruhigen.

## Abnahme-Checkliste

| Kriterium | Beleg | Status |
|---|---|---|
| Zaun im Nah-Shot als Zaun erkennbar (art-director >= 4/5) | zaun-before/after-nah.png, Note 4/5 PASS | ✓ |
| Fallback-Pfad unverändert (Key/Einbindung) | Guard-Test 1 (`resolvePropBinding` → fallback), props-bind 8/8 | ✓ |
| Tests grün | 13/13 (zaun-fallback 5 + props-bind 8), `npm run build` grün | ✓ |
| Keine Palette-Verletzung | Farbe PAL[17] ∈ PAL (Guard-Test 5) | ✓ |
| Keine Tris-Verletzung | 84 ≤ 1500 je Objekt (Guard-Test 4) | ✓ |

Lane abgeschlossen (K1 8e25603a, K2 8bbda10d, K3 bce8528c, K4 s. u.).
