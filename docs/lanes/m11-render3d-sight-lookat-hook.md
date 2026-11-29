# Lane m11-render3d-sight-lookat-hook

Bedarf: requests.md [m11-props-ruinen-gltf-404] — Nahband-Belegshots der
Sight-Kamera sollen das ZIEL-Prop gezielt framed zeigen (art-director-Stichprobe
FAIL 3/5 zur Zielgenauigkeit). Lösung: Look-at-Hook an der Sight-Kamera
(`?sightLookAt=<rezept>` / Probe-API `sight.setLookAt(name)`), NUR Render-/Probe-Hook,
KEIN Spielverhalten (Sim-Pfad + Spielkamera unberührt, Default-Pfad ohne Parameter bitgleich).

Karten: #21725 K1 Vorher-Beleg · #21726 K2 Hook · #21727 K3 Nachher-Beleg · #21728 K4 Test/Doku.

## K1 — Vorher-Beleg (#21725)

- Probe: `scripts/m11-sight-lookat-probe.mjs --tag vorher` (OHNE flock — nur
  Screenshots/Geometrie, keine FPS). 5 Ziel-Props = die ersten 5 GLB-Rezepte aus
  `props.status.samples`: moor-mooskissen, moor-leuchtpilz, moor-mooskiesel,
  ruinen-kapellenwand, ruinen-saeule-geborsten. Nahband-Pose je Shot 1,0 m südlich
  des Props (Muster props-farben-Probe), Kamera `closeup`.
- Messung (Geometrie, Kamera-Mathematik aus main.ts repliziert: Texel-Snapping,
  dist 7.5 / tilt 36° / fov 25 / lift 0.8 = CAM_SETUP.closeup, Bodenhöhe via fieldProbe):
  Prop-Zentrum in NDC, heightFrac (projizierte Höhe/Bildhöhe), imKader, offscreen.
- **Framing-Kriterium (VOR der Nachher-Messung fixiert):** framed = Zentrum im
  mittleren Kader-Band (|ndcX| ≤ 0.5 UND |ndcY| ≤ 0.75). „Am Bildrand“ ist nicht geframt.
- **Ergebnis Vorher: 3/5 geframt** (imKader 5/5 — aber kapellenwand ndcY 0.967 /
  saeule 0.892 klatschen am oberen Bildrand, heightFrac 1.06/0.99 = größer als das
  Kader). Deckungsgleich mit dem art-director-Befund FAIL 3/5.

| Prop | framed | ndcX | ndcY | heightFrac |
|---|---|---|---|---|
| moor-mooskissen | ✓ | 0.0001 | 0.176 | 0.27 |
| moor-leuchtpilz | ✓ | -0.0004 | -0.014 | 0.08 |
| moor-mooskiesel | ✓ | 0.0000 | 0.123 | 0.22 |
| ruinen-kapellenwand | ✗ (Rand) | 0.0001 | 0.967 | 1.06 |
| ruinen-saeule-geborsten | ✗ (Rand) | -0.0008 | 0.892 | 0.99 |

- Belege: `~/games/.evidence/m11-render3d-sight-lookat-hook/sight-lookat-vorher.json`
  + 5 Shot-PNGs im selben Verzeichnis. Renderer: Mesa Intel(R) Graphics (RPL-S)
  (kein SwiftShader), 0 JS-Fehler, propsStatus failed: [].

## Quergedatensparnis / fremde Dateien (Begründung)

- `src/render3d/lights.ts`: NICHT von mir inhaltlich geändert — der Worktree-Snapshot
  hatte die WISP-K2-Blöcke verloren (Merge-Befund #21748, Referenzen ohne
  Konstanten/Rig-Felder/GLSL-Wrap, `npm run build` rc=1). Ich habe lights.ts exakt
  aus dem main-Fix-Commit 89d6db39 übernommen (`git checkout 89d6db39 -- src/render3d/lights.ts`,
  kein eigener Code). Damit ist die Datei in meinem Branch identisch zu main — merge-trivial.

## Mess-Skript-Iterationen

2 Edits am Probe-Skript (K1): (1) kamera.spec() liefert fest die game-Kamera-Werte →
CAM_SETUP.closeup als Konstante; Tippfehler `imKader`/`inFrame`. (2) Framing-Kriterium
`framed` ergänzt (VOR der Nachher-Messung fixiert, oben dokumentiert). Eingefroren.

## Offene Punkte

- K2 Hook, K3 Nachher (Ziel 5/5 framed, heightFrac prop-abhängig — „>= ~25 % oder
  konsistent mit den anderen Nahband-Shots“), K4 Test-Pins + Bitgleichheits-Pin.
