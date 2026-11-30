# Lane m11-render3d-sight-lookat-naechste

Fremd-Befund der Lane m11-render3d-wisp-drift-clamp (K4): `resolveSightLookAtFromStatus`
(src/render3d/main.ts) löst die ERSTE Instanz je Rezept (samples/instances[0]); die
details-Layer-Ruinen-Anker (`wispRuinAnchors`) liegen 2,67–3,99 m davon entfernt —
alle look-at-geframten AD-Belege framten das falsche Exemplar.

Karten: #25336 K1 Vorher-Beleg · #25337 K2 Fix · #25338 K3 Tests · #25339 K4 Abnahme.

## K1 — Vorher-Beleg (#25336)

Probe: `scripts/m11-sight-lookat-naechste-probe.mjs --label vorher --expect ferne`
(tsx, Echte Funktionen: placeProps/ruinLandmarks/bindingOffsetPosition + Status-Replik
der propsGltf-build-Felder). JSON: `~/games/.evidence/m11-render3d-sight-lookat-naechste/vorher.json`.

| Anker | Rezept | Instanzen im Rezept | Look-at-Distanz (Ist, erste Instanz) |
|---|---|---|---|
| ruin_well | ruinen-brunnen | 1 | 3,99 m |
| ruin_statue | ruinen-statue | 1 | 2,67 m |
| ruin_fallen_arch | ruinen-bogen-gestuerzt | 1 | 3,00 m |
| ruin_stairs | ruinen-treppe | 1 | 2,70 m |

**Zusatz-Befund (wichtig für die Fix-Wahl):** je Landmark-Rezept existiert GENAU 1
Instanz (Präsenz-Garantie der Landmark-Typen, die Distanz entsteht durch den
`bindingOffsetPosition`-Jitter des Renderpfads). Die Briefing-Option „Instanz nächst
zur Spieler-Pose“ ist für die 4 Landmark-Typen damit ein **No-op** (gemessen:
nearest = first, Tabelle oben) — der wirksame Hebel ist die **Anker-Übergabe
`?sightAnchor=<typeId>`**. Beides ist umgesetzt (K2).

## K2 — Fix (#25337)

- `resolveSightLookAtFromStatus(name, status, pose?)`: MIT Pose wird die Instanz
  nächst zur Pose gewählt (deterministisch: Gleichstand → frühere Listenreihenfolge);
  OHNE Pose unverändert die erste Instanz (Erhalt-Pin der sight-lookat-Hook-Lane,
  tests/render3d-sight-lookat.test.ts bleibt grün).
- Neu: `sightAnchorIdFromParam` + `resolveSightAnchorFromAnchors` — Option
  `?sightAnchor=<typeId>` (URL) und Probe-API `sight.setAnchor(id)` setzen das
  Look-at-Ziel direkt auf den wispRuinAnchors-Anker (Zielhöhe = Rezept-Höhe aus
  `props.status.loaded`). `wispRuinAnchors` wird nur LESEND importiert — keine Edits
  an details.ts/propsGltf.ts/worldfield.ts (fremd). Priorität: `?sightAnchor` vor
  `?sightLookAt`. Kein Spielverhalten außer Framing (nur closeup-Sight-Kamera,
  Default-Pfad ohne Parameter bitgleich).

## K3 — Tests (#25338)

`tests/render3d-sight-lookat-naechste.test.ts`: Nearest-Wahl (mehrere Instanzen,
nächste gewinnt), Determinismus bei Gleichstand, Pins: ohne Pose erste Instanz
(bitgleich), `?sightAnchor`-Auflösung je Landmark-TypeId, Anker unbekannt → null.

## K4 — Abnahme (#25339)

Nah-Shots der 4 Anker über `?sightAnchor=<typeId>` (closeup + hideHero, Boot-Pfad),
Gate: **Distanz Anker → Framing-Ziel < 0,5 m je Anker** — gemessen in `sight.lookAt()`:

| Anker | Framing-Ziel | Distanz zum Anker | PASS |
|---|---|---|---|
| ruin_well | anchor:ruin_well (28.805, 47.535), h=1,4 m | 0,000 m | ✓ |
| ruin_statue | anchor:ruin_statue (71.966, 31.131), h=2,6 m | 0,000 m | ✓ |
| ruin_fallen_arch | anchor:ruin_fallen_arch (101.011, 48.834), h=1,2 m | 0,000 m | ✓ |
| ruin_stairs | anchor:ruin_stairs (102.134, 51.992), h=1,6 m | 0,000 m | ✓ |

JSON: `~/games/.evidence/m11-render3d-sight-lookat-naechste/nachher.json` (pass=true,
0 JS-Fehler); Shots: `shots/abnahme/m11-sight-lookat-naechste-<typeId>.png` (4×, 1280×720,
2× nearest gesichtet): je Shot steht das gebundene Wisp-Paar mittig am Anker —
das bisher verfehlte Framing-Ziel.

Probe-Hinweis (Diagnose): die Anker-Auflösung hängt an `props.ready` — die Probe wartet
jetzt explizit auf `__lf3d.propsReady`, bevor sie `sight.lookAt()` liest (sonst Race:
bootLookAt null, obwohl die Auflösung kurz darauf greift).

## Offene Punkte / Hinweise

- Der 2,7–4,0 m Versatz zwischen Render-Prop (`bindingOffsetPosition`-Jitter) und
  wispRuinAnchors-Anker (rohe placeProps-Position) ist KEIN Bestandteil dieser Lane
  (Renderpfad propsGltf.ts / Wisp-Gebindung details.ts sind fremd) — hier frammt
  die Kamera jetzt den WAHREN Wisp-Anker; das Ruinen-GLB liegt je nach Typ bis zu ~4 m
  außerhalb des Closeup-Halbbilds (~1,66 m bei dist 7,5/fov 25). Falls AD „Ruine +
  Wisp im selben Nahband-Frame“ braucht, ist der Jitter der Hebel (Folgebedarf, s.
  requests.md-Hinweis der placeProps-Marge-Lane zum gleichen Effekt am Feldrand).
