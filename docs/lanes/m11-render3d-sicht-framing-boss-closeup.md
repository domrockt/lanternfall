# Lane m11-render3d-sicht-framing-boss-closeup — Boss-Spawn + Closeup-Framing

**Ziel (Briefing):** Zwei belegte offene Framing-Punkte in `src/render3d/main.ts` /
`src/render3d/hud.ts` messen und den Hebel fixen — NICHT über größere
Kamera-Distanz (`CAM_SETUP` dist/tilt/fov/lift und Sight-LookAt-Pins bleiben
unverändert), sondern über Blickziel/Anker/Spawn-Offset und die HUD-Leiste.

1. ACCEPTANCE.md „Offene Punkte / Restmängel": Boss-Inszenierung — Knochenfürst
   spawnt am oberen Rand hinter der HP-Leiste (art-director-Restpunkt).
2. Offener Punkt 3 der Lane `m11-render3d-chest-kern-geometrie`: Closeup-Framing
   (Subjekt dominiert die Bildmitte, Hintergrund-/Nebel-Anteil im zentralen ROI).

**Board-Karten:** #30441 (K1 Ist-Messung) · #30442 (K2 Boss-Framing) ·
#30443 (K3 Closeup-Framing) · #30444 (K4 Tests) · #30445 (K5 Nachher + Doku).
Eine Karte = ein Commit (Präfix `M6-m11-render3d-sicht-framing-boss-closeup:`).

**Messaufbau:** `scripts/m11-sicht-framing-boss-probe.mjs` (dist-Build,
`?r=three&sim=bind`, echte iGPU-Kette, viewport 640×360 und 1280×720):
- (a) Boss-Spawn `bone_lord` (game-Kamera, `bosses.spawn(0)`, Momente t05/t60):
  Silhouetten-BBox aus `kamera.figures()` (Füße/Kopf-NDC + heightFrac, Quadrat =
  obere Schranke der Silhouette), Überlappung mit `hud.banner().bar.box` (Phase
  active, 640er-HUD auf Screenshot-px skaliert) in px², Abstand Oberkante zum
  Bildrand in px.
- (b) Closeup Truhe: `debugOpenChest()` (echter Event), `sight.setCamera("closeup")`
  + `setPose(chest)`, Held versteckt, Aufnahme bei tOpen + 0,400 s; Subjekt =
  Truhen-Billboard-Quad (Instanz-Matrix), projiziert mit der closeup-Kamera;
  Hintergrund-Anteil = 1 − (Subjekt-BBox ∩ zentraler 40 %-ROI)/ROI.
  (Ein Pixel-Differenz-Verfahren A/B/C wurde verworfen: das Post-Highlight der
  Öffnungs-Sequenz ändert die Belichtung des GANZEN Frames zwischen zwei
  Aufnahmen → Schein-Subjekt über die halbe Bildfläche. Geometrische BBox ist
  deterministisch und driftfrei.)

## Akzeptanzgrenzen (VOR der Messung festgeschrieben, K1) — EINGEFROREN

| Kennzahl | Grenze |
|---|---|
| Boss-BBox × HUD-Boss-Leiste (640 + 1280) | **0 px²** |
| Abstand Boss-Oberkante zum oberen Rand | **≥ 6 px** (640-Referenz, bei 1280 ≥ 12 px) |
| Hintergrund-Anteil zentraler 40 %-ROI (Closeup) | **≤ 55 %** und sinkt gegen Vorher |
| Renderer | echte iGPU (kein SwiftShader/llvmpipe) |
| JS-Fehler | 0 |

Metrik-Definitionen (verbindlich, nach diesem Punkt nicht mehr geändert):
- **Boss-BBox** = geometrische Projektion des GERENDERTEN Billboard-Quadrats
  (Instanz-Matrix aus `bosses.layer().entries`; Position = Füße, Skalierung =
  Weltbreite/-höhe) mit der game-Kamera-Formel aus `main.ts` (Texel-Snap).
  Quad = obere Schranke der Silhouette (konservativ).
- **HUD-Boss-Leiste** = `hud.banner().bar.box` (echtes ViewModel, Phase active).
- **Zentraler 40 %-ROI** = mittiges Rechteck 40 % Breite × 40 % Höhe.
- **Hintergrund-Anteil** = 1 − (Subjekt-BBox ∩ ROI)/(ROI). Subjekt im Closeup =
  Truhen-Billboard-Quad aus der Instanz-Matrix, projiziert mit der
  closeup-Kamera (CAM_SETUP.closeup dist 7,5/tilt 36/fov 25, Fokus = lift 0,8
  bzw. gesetzter Fokus).

## K1 (#30441) — Ist-Messung (VOR dem Fix, Stand main nach chest-kern-Merge)

Lauf: `node scripts/m11-sicht-framing-boss-probe.mjs --tag=vorher` (echte iGPU
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler,
Roh-JSON `~/games/.evidence/m11-render3d-sicht-framing-boss-closeup/m11-sicht-framing-boss-vorher.json`).

| Kennzahl | 640×360 | 1280×720 | Grenze | Urteil |
|---|---|---|---|---|
| Boss-BBox × HUD-Boss-Leiste (bone_lord, t05/t60) | **0 px²** | **0 px²** | 0 px² | **PASS** |
| Abstand Boss-Oberkante → Bildrand (worst) | **214,8 px** | **214,9 px** | ≥ 6 px | **PASS** |
| Closeup: Hintergrund-Anteil zentraler 40 %-ROI | **82,91 %** | **82,97 %** | ≤ 55 % | **FAIL** |
| Closeup: Subjekt-BBox im ROI | 17,09 % | 17,03 % | — | — |
| Closeup: Subjekt-Mitte gegen Bildmitte (y) | **+38,4 px** (zu tief) | **+76,7 px** | — | — |
| JS-Fehler / Renderer | 0 / iGPU | 0 / iGPU | 0 / iGPU | **PASS** |

**Befund:**
- **(1) Boss-Spawn ist auf main bereits behoben** (Lane
  `m11-render3d-boss-spawn-komposition`, Anker front 0,5/side 2,6): der
  Knochenfürst steht bei 640 **214 px unter** der HP-Leiste (0 px² Überlappung),
  vollständig im Bild — die ACCEPTANCE-Zeile „Knochenfürst spawnt am oberen Rand
  hinter der HP-Leiste" ist **veraltet** (der alte Stand maß noch 24 px
  Clearance; auch der war nie Überlappung). Kein Code-Hebel nötig; K2 pinnt die
  Verkabelung.
- **(2) Closeup-Framing ist der echte offene Punkt:** 83 % des zentralen
  40 %-ROIs sind Hintergrund, das Subjekt sitzt 38 px (640) unter der Bildmitte
  (Fokus = Spieler-Lift 0,8 m statt Truhen-Mitte ≈ 0,4 m) und nimmt nur 17 %
  des ROIs ein.

Vorher-Bilder (git): `shots/abnahme/m11-sicht-framing-boss-vorher-boss-{640x360,1280x720}.png`,
`shots/abnahme/m11-sicht-framing-boss-vorher-closeup-{640x360,1280x720}.png`.

## K2 (#30442) — Boss-Spawn-Framing: kein Defekt mehr, Verkabelung gepinnt

Die K1-Messung belegt: der Knochenfürst steht bei 640×360 **214,8 px** und bei
1280×720 **214,9 px** unter dem oberen Bildrand, Überlappung mit der HP-Leiste
**0 px²**. Ursache des alten ACCEPTANCE-Restpunkts war der dist-25-Kamerawechsel
(`m11-render3d-kamera-zielbild`) — behoben in
`m11-render3d-boss-spawn-komposition` (Anker front 0,5 / side 2,6, Clearance
24 → 47 px, dort mit AD 4/5 abgenommen). Auf diesem Stand ist die
ACCEPTANCE-Zeile **veraltet**, kein neuer Zahlen-Hebel nötig (und
`CAM_SETUP` bleibt per Briefing unangetastet).

Fix dieser Karte = **Verkabelung explizit** (statt Layer-Default):
`main.ts` setzt nach dem Laden `bossLayer.spawnAnchorFrontM/SideM` aus den
exportierten, gepinnten Konstanten `BOSS_SPAWN_ANCHOR_FRONT_M/SIDE_M` — eine
stille Änderung des Layer-Defaults kann das Framing im Spiel-Entry damit nicht
mehr verschieben.


## K3 (#30443) — Closeup-Framing: Subjekt-Fokus + Dolly (Beleg-Shot)

Zwei reine Helfer in `main.ts` (nur der Sight-/Closeup-Pfad nutzt sie, Default
bitgleich):

| Hebel | Funktion | Wirkung |
|---|---|---|
| Fokus-Höhe | `sightCloseupFocusY(focusY, lift)` | zielt auf die Subjekt-Mitte statt auf den Spieler-Lift 0,8 m (Truhe zu tief) |
| Dolly | `sightCloseupDolly(dollyM, dist)` | schiebt das Auge auf der Blickachse zum Ziel (hier 3,2 m), geklemmt auf ≥ dist/3 |

Verdrahtung: `?sightFocusY=` / `?sightDolly=` (URL) und Probe-API
`sight.setFocusY/setDolly`; `CAM_SETUP` (dist/tilt/fov/lift), der Prop-LookAt-
Pfad (`sightLookAtY`/`sightCloseupAnchor`) und alle anderen Kameras bleiben
unverändert. Ohne Parameter: exakt der alte Ausdruck (Bitgleichheits-Pins in
`tests/render3d-sicht-framing-boss.test.ts`).

Nachher-Messung (gleiche Probe, `--focus=0.4 --dolly=3.2`):

| Kennzahl | Vorher | Nachher | Grenze |
|---|---|---|---|
| Hintergrund-Anteil zentraler 40 %-ROI (640×360) | 82,91 % | **41,35 %** | ≤ 55 % **PASS** |
| Hintergrund-Anteil zentraler 40 %-ROI (1280×720) | 82,97 % | **41,23 %** | ≤ 55 % **PASS** |
| Subjekt-Mitte gegen Bildmitte (y, 640) | +38,4 px | **−2,1 px** | nahe 0 |
| Subjekt-BBox im ROI (640) | 17,1 % | **58,7 %** | — |

## Offene Punkte / Bedarf

- (K5) Nachher-Beleg + art-director-Sichtprüfung.
