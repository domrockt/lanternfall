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
