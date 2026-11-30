# Lane m11-render3d-wisp-form-details (Versuch 2)

Ziel: WISP-/Irrlicht-Formqualität in `src/render3d/details.ts` (WISP-Pfad) auf die verschärfte
art-director-Latte heben (offizieller offener Punkt Nr. 4 der Lane
`m11-render3d-tuerkis-korridor`, Note 3 für den eingefrorenen Stand). Die tuerkis-dichte-Lane
hat davon nichts erledigt (nur Dichte/Gate).

Karten: #23349 K1 Vorher-Messung · #23350 K2 runde Kern-Sprites · #23351 K3 Ditherband 1–2 px ·
#23352 K4 Cluster 2–4 · #23353 K5 AD-Abnahme.

## K1 — Vorher-Messung (#23349)

Probe `scripts/m11-wisp-form-probe.mjs` (Muster tuerkis-dichte-Probe, neu: WISP-Nahband-Shot =
Center-Crop der ground-Sicht, 4× nearest im Browser-Canvas vergrößert). Kein flock (keine
FPS-/Zeit-Messung). Belege: `~/games/.evidence/m11-render3d-wisp-form-details/`
(`wisp-form-before.json`, Shots game/ground/overview/nahband).

Ist (1280×720 nativ, Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)**,
0 JS-Fehler, Gate PASS):

| Frame | türkis-Anteil | Near-White |
|---|---|---|
| game | 0,03 % | 2,28 % |
| **ground (Gate-Frame)** | **10,09 %** (Korridor 3–12 % ✓) | 2,22 % |
| overview | 12,42 % | 2,29 % |

**Hinweis Abweichung zur Doku:** tuerkis-dichte dokumentierte ground 3,71 % — der heutige Ist
liegt bei 10,09 %. Andere gemergte Lanes (groundtex, water-mondpfad u. a.) haben die Szene
verändert; der Mess-Aufbau (Skript, gepinnte Definitionen) ist unverändert. Gate bleibt PASS,
Korridor-Headroom nach unten ist damit groß (10,09 % → Ziel ≥ 3 %).

Sichtbefund Vorher (nahband, 4×): Kerne lesen sich als flache polygonale Kleckse (nearest-
Miniatur des 3-Stufen-Glow-Sprites), das Dither-Rausch-Band (a ∈ [0.5; 0.75) = ganze a=140-
Stufe des GLOW-Sprites) ist ein breiter statischer Ring, Halos enden am Quad-Rand (Alpha am
Sprite-Rand 60/255 ≠ 0 → Quad-Anmutung). Verteilung: uniforme Streuung, keine Cluster.

## K2 — Runde Kern-Sprites (#23350, Commit f86a79c0)

Dediziertes WISP-Sprite `makeWispSprite()` (128×128, nur Alpha belegt) statt des geteilten
GLOW-Sprites, **nur im WISP-Pfad** (`buildGlowMesh(buildWispData(wisps), wispTex, …)` mit
eigener DataTexture, gleiche alpha-gewichtete Mip-Kette wie der Atlas). `WISP_VERT` mappt die
Ein-Sprite-Textur direkt (`vUv = vec2(position.x + 0.5, 1.0 − uv.y)`), kein Atlas-Index mehr.
Kern r ≤ 18 Texel flächig (a 255), Band a 165, Halo a 110/40, **Alpha 0 ab r 56 von 64** —
der Quad-Rand ist immer sauber (GLOW-Sprite endete mit a=60 AM Rand → Quad-Rim). GLOW-/DETAIL-
Shader und geteilter Atlas unangetastet.

Probe after-k2: ground **10,14 %** (PASS), NW worst 2,29 %, RPL-S, 0 JS-Fehler. Sichtbefund:
saubere runde Kerne, kein Rim. Tests: `tests/render3d-wisp-form.test.ts` (Kernform, radiales
Profil, rim-clean, UV-Mapping, Nur-WISP-Pfad) grün; tuerkis-dichte-Pins unverändert grün.

## K3 — Ditherband 1–2 px (#23351, Commit 26a87b22)

`WISP_BAND_R` 34 → **21 Texel** (≈ 1–2 Bildpixel an Mess-Distanz): das breite Rausch-Annulus
(des GLOW-3-Stufen-Profils) ist weg, der Dither bleibt als schmaler gestufter Übergangsring am
Kernrand. Stufen-Dither-Semantik der tuerkis-dichte-Lane **erhalten**: Shader-Zeilen und
Konstanten (0.75/0.50) unverändert, Dither NUR im Band, Halo additiv weich.

Probe after-k3: ground **10,38 %** (PASS), NW worst 2,29 %. Sichtbefund: kein Rausch-Teppich
mehr, gepunkteter 1–2-px-Ring, weiche Halos.

## K4 — Cluster 2–4 (#23352, Commit 3e753ffa)

`makeWisps()` verteilt jetzt auf **4 welt-feste Cluster**:
1. **Blick-Wasser-Cluster**: 52 blick-nächste Wasserzellen (near-anchor-Mechanismus UND
   gepinnt — Gate-Frame-Stabilität; das ground-Frame-Bild ändert sich dadurch bewusst kaum).
2.–4. **Pilz-Cluster** an `detail_mushlight`-Props (`wispMushAnchors`: nur Pilze MIT Wasser-
   umfeld ≤ 8 m, hash-sortiert, Mindest-Abstand 10 m; je 2 Irrlichter direkt am Prop ≤ 0.4 m
   + Wasser-Pool um den Anker mit Verbreiterung 8→16→24 m statt globalem Teppich-Fill;
   Rest-Senken ebenfalls anker-nah, letzte Reserve hash-sortiert).

**Ruinen ausdrücklich NICHT** als Anker: Ruinen-Positionen liegen in `props.ts`/propsgltf-
Platzierung — außerhalb des Lane-Bereichs (Disponent). Bedarf: eigene Karte, die Ruinen-Anker
in props.ts setzt und die WISP-Cluster daran koppelt.

Pins unverändert grün: WISP_COUNT 150 exakt, ≥ 65 % Wasserzellen, Pilz-Nähe < 1 m,
Determinismus bitgleich, `1.0 * d.scale`. Cluster-Nachweis:
`shots/abnahme/m11-wisp-form-cluster-map.png` (Top-Down-Scatter der Ist-Positionen, 4 Cluster
an Teich-Ufern/Props, JSON-Rohdaten `~/games/.evidence/.../wisp-cluster-map.json`).

Probe after-k4: ground **10,04 %** (PASS), overview 12,43 %, NW worst 2,29 %, RPL-S, 0 JS-Fehler.

## K5 — AD-Abnahme (#23353)

Art-Director (Subagent, Maßstab kommerziell, Kontaktbogen
`shots/abnahme/m11-wisp-form-kontaktbogen.png` + ground-Paar): **PASS, Note 4/5** — Kernform
runder flächiger Lichtkern ✓, schmales gestuftes Band ohne großflächiges Rauschen ✓, Halo
weich „leuchtend“ ✓, türkis Familienfarbe intakt ✓, Quad-Rim eliminiert ✓, Lesbarkeit auf
dunklem Moor ✓. K4-Auflage (Verteilungsbeleg) über Cluster-Map + overview-Paar nachgereicht.

**Abschließendes AD-Urteil nach Nachweis: PASS 5/5** („Karte ist abnahmebereit“) — muss neu:
—, nachbessern: — (offener Punkt Dither-Ring-Konsistenz bleibt unten notiert), ok:
`m11-wisp-form-cluster-map.png`, overview-Paar, Ground-Frame-Argumentation.

## Offene Punkte (Follow-up-Bedarf)
1. **Ruinen-Anker** (s. K4): WISP-Cluster an Ruinen-Props koppeln — braucht props.ts-Zugriff.
2. **Dither-Ring-Konsistenz** (AD, optional): der gepunktete Ring blendet größenabhängig ein/aus
   (Miniaturisierung via Mip-Kette); bei mittlerer Distanz prüfen, dass Halos nicht als
   „kernlose Blasen“ wirken. Beobachtung, kein Blocker.
3. **Halo-Größe bodennaher Wisps** (AD, optional): einzelne Halo-Kreise schweben frei über dem
   Boden — Bindung ans Terrain prüfen, wenn die Irrlichter-Punktlichter (lights.ts-Folge-Karte)
   kommen.
4. ground-Ist 10 % ist oberes Korridor-Drittel; falls eine spätere Lane den Türkis-Anteil
   senken will: Sprite-Kern/Halo-Größen (WISP_CORE_R/HALO_R, Kante 1.0·scale) sind die Hebel.

