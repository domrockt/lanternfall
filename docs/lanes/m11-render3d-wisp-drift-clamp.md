# Lane m11-render3d-wisp-drift-clamp

Anlass: AD-Recheck-Abnahme m11-render3d-wisp-nah-ruinen-recheck (Urteil 4/5),
Nachbessern 1: ruin_fallen_arch — Wisp am Anker im Closeup nicht bildlesbar.
Dortige boundCount/centerDist-Messung lief auf BASIS-Positionen (ohne Drift);
gerendert driftet der Wisp bis ~0,7 m horizontal vom Anker weg.

Karten: #24748 K1 Vorher-Messung · #24749 K2 Fix · #24750 K3 Tests · #24751 K4 Abnahme.

## K1 — Vorher-Messung (#24748)

Probe (NEU, kein Konflikt mit dem m11-kulisse-*.mjs-Claim):
`npx tsx scripts/m11-wisp-drift-clamp-probe.mjs --label vorher --expect drift`

- Source of Truth: importiert die ECHTEN Funktionen aus src/render3d/details.ts
  (makeWisps, wispRuinAnchors, wispDrift) — vor dem K2-Fix Fallback
  (Basis unangepasst, k = 1) = exakt das Shader-Verhalten vor dem Fix.
- Rendernahe Messung: gerenderte Position = Basis + wispDrift(t)·k,
  t = 0…120 s in 0,5-s-Schritten (241 Samples, Drift-Perioden bis ~90 s).
- Messdefinitionen gepinnt: boundCount = Wisps ≤ 1,0 m (gerendert);
  centerDist = Anker → Cluster-Zentrum der gebundenen Wisps (gerendert).

Ergebnis (~/games/.evidence/m11-render3d-wisp-drift-clamp/vorher.json):

| Anker | boundCountMin/Max | centerDistMax | nearestDistMax |
|---|---|---|---|
| ruin_well | **0** / 2 | 0,994 m | 1,184 m |
| ruin_statue | **0** / 2 | 0,993 m | 1,399 m |
| ruin_fallen_arch | **0** / 2 | 0,998 m | 1,341 m |
| ruin_stairs | **0** / 2 | 0,994 m | 1,197 m |

Befund datenbelegt: in drifthohen Phasen ist der Wisp GERENDERT komplett
aus dem 1,0-m-Radius (boundCountMin = 0 an allen 4 Ankern) bzw. bis ~1,0 m
vom Anker-Clusterzentrum entfernt — Basis-Messwerte (0,34–0,48 m) allein
bescheinigen damit zu Unrecht Ankerbindung. Gate "drift-befund-dokumentiert" PASS.
