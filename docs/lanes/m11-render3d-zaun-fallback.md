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

(folgt)

## K3 — Guard-Test

(folgt)

## K4 — Nachher-Shot + Sichturteil

(folgt)
