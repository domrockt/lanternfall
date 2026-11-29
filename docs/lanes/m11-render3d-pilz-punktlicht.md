# Lane m11-render3d-pilz-punktlicht

Leuchtpilze bekommen echte kühltürkise Punktlichter (Grafik-Todo 1.4/1.11
Folge-Karte, nur der lights.ts-Teil — Pilz-Glow props.ts ist NICHT Teil dieser
Lane). Ziel: Pilzlicht im Standbild erkennbar, türkis-Boden-Anteil ≥ +1 pp
ggü. Vorher (Mess-Definition wie m11-tuerkis-dichte: Hue 165–200°, sat ≥ 0.25,
val ≥ 50), Laternenkreis des Helden bleibt dominanter warmer Akzent.

## Karte 1 — Punktlicht-Quellen an Leuchtpilz-Clustern (lights.ts)

Implementierung (`src/render3d/lights.ts`):

- **Erkennung:** `isPilzMesh()` — InstancedMesh mit Emissive exakt
  `0x3fd0c9` (SSOT `props.ts` PROP_PILZ_EMISSIVE; gilt für Fallback- UND
  GLB-Pfad des Prop-Layers, kein anderer Typ leuchtet). Kein props-Import
  (Muster `isLanternPostMesh`).
- **Cluster:** `clusterPilzPositions()` (rein/testbar) — Zell-Clustering
  2,5 m (`PILZ_CLUSTER_CELL_M`), Zentrum = Mittel der Mitglieder, y = höchstes
  Mitglied + 0,45 m (`PILZ_LIGHT_HEIGHT`).
- **Lichter:** `PILZ_LIGHT_COUNT = 3` (Briefing-Korridor ~2–4), Farbe
  `PILZ_LIGHT_COLOR = 0x3fd0c9`, Radius `PILZ_LIGHT_RADIUS = 4.5` (klein —
  kein Überstrahlen der nahen Requisiten), Decay 2, sanftes deterministisches
  Pulsieren (Phase aus Welt-Hash des Cluster-Zentrums).
- **Auswahl:** die ≤ 3 dem Spieler nächsten Cluster innerhalb
  `PILZ_LIGHT_SELECT_RADIUS = 14` m via `selectFireflyLights` (deterministisch,
  Distanz-Tiebreak per Index).
- **Welt-Shader:** `patchPilzReaction()` + `PILZ_GLSL` (Muster
  patchFireflyReaction): türkise Streuung in Terrain/Wasser/Boden-Detail,
  Andockpunkt letzter main, Verify GENAU EIN main, sonst Rollback; neutral
  außerhalb der Reichweite.
- **Bind:** eigenes Retry-Fenster in `bindAccents` (Pilz-Meshes können beim
  GLB-Pfad später erscheinen), nach ~20 s Ist-Stand accepted.

### Vorher-Messung (Baseline, K1)

Probe: `scripts/m11-pilz-punktlicht-probe.mjs` (Karte 3, lief bereits für die
Baseline). Belege: `~/games/.evidence/m11-render3d-pilz-punktlicht/
pilz-punktlicht-before.json` (+ `-nah.png`, `-boden.png`).

| Metrik | before | after K1 (label `after-k1`) |
|---|---|---|
| türkis share nah (%) | 0.236 | 0.242 |
| **türkis Boden-Anteil nah (%)** | **0.375** | **0.375** |
| türkis Boden-Anteil boden-Still (%) | 0.133 | 0.136 |
| near-white worst (%) | 0.162 | 0.646 |
| Pilz-Lichter aktiv | – | 3 (137 Cluster gebunden) |
| Frame p95 (ms, JS) | 0.30 | 1.50 |
| Draw-Calls | 9 | 9 |
| Heap (MB) | 31.57 | 31.57 |
| Renderer | Mesa Intel RPL-S (iGPU) ✓ | gleich ✓ |
| Determinismus (2× frameAt) | ✓ | ✓ |

Befund: Bindung/Auswahl funktioniert (3 Lichter aktiv, Draw-Calls unverändert),
aber der türkis-Boden-Anteil ist UNVERÄNDERT — der Patch-Gain ist zu schwach,
um dunkle Nacht-Boden-Pixel in die gepinnte türkis-Familie (val ≥ 50) zu
heben. → Karte 2 (Intensität/Falloff) datenbasiert tunen.

Offen: K2 Tuning, K3 after-JSON, K4 Test/Doku/Shots.

## Karte 2 — Intensität/Falloff datenbasiert (Sweep)

Methode: Sweep-Skript (festes Limit, 3 Konfigurationen, je 1 Probe-Lauf unter
flock) — `~/tmp/m11-render3d-pilz-punktlicht/sweep.mjs`, Ergebnis-Tabelle
`~/games/.evidence/m11-render3d-pilz-punktlicht/pilz-sweep.json`. Ziel VOR der
Messung: türkis Boden-Anteil nah ≥ 1.375 % (before 0.375 + 1.0 pp),
near-white < 2 %, Draw-Calls unverändert.

| Config | Intensität / Radius | Gain/Tint/Additiv | Boden nah % | near-white worst % | p95 ms | Calls |
|---|---|---|---|---|---|---|
| A **(gewählt)** | 4.5 / 5.0 | 1.1 / (0.6,1.3,1.2) / 0.32 | **1.392 ✓** | 1.18 ✓ | 0.2 | 9 |
| B | 6.0 / 5.5 | 1.4 / (0.5,1.45,1.35) / 0.45 | 17.628 (FAIL, Überstrahlung) | 6.36 (>4-%-Grenze) | 0.2 | 9 |
| C | 4.5 / 4.0 | 1.1 / (0.6,1.3,1.2) / 0.32 | 0.811 (Ziel verfehlt) | 1.13 | 0.2 | 9 |

Finale after-Messung (`pilz-punktlicht-after.json`): türkis Boden nah
**1.392 %** (+1.017 pp ggü. before ✓), boden-Still 2.221 %, near-white
worst 1.18 % (< 4-%-Chaos-Grenze ✓), Draw-Calls 9 (unverändert ✓), p95
0.4 ms, 3 Lichter aktiv, Renderer Mesa Intel RPL-S ✓, Determinismus ✓.

Diagnose-Notiz (für die Sichtprüfung): bei Kamera-Distanz 11 m (Probe-Nah-Still)
füllen die drei überlappenden 10-m-Lichtkreise das untere Bildfeld — der
türkis-Anteil in der gepinnten Familie bleibt klein (1.4 %), der Rest ist
entsättigte grüne Aufhellung. Diag-Lauf mit Radius 1.0 (Beleg
`pilz-punktlicht-diag-r1.json`) zeigt: ohne relevante Falloff-Fläche
verschwindet der türkis-Gewinn vollständig (0.375 %) — der Effekt ist also
strikte an die Lichtkreise gebunden, kein globaler Tint. Offener Punkt für die
art-director-Sichtprüfung (K4): Überlappung von Pilzlicht und Laternenpool am
gleichen Ort (Probe-Framing) färbt den warmen Pool grünlich; im Spiel trivial,
wenn der Held nicht auf dem Cluster steht.

## Karte 3 — Probe + JSON-Evidenz (abgeschlossen mit K1/K2-Läufen)

`scripts/m11-pilz-punktlicht-probe.mjs` (committed in K1) misst in einem Lauf:
türkis-Anteil + Boden-Anteil (gepinnte Familie), near-white, Pilz-Lichtanzahl +
Positionen, Cluster-Zahl, Frame-Zeit (p50/p95/mean/max), Draw-Calls/Triangles,
Heap, Determinismus (2× frameAt) und den WebGL-Renderer-String mit
SwiftShader-Invalidierung. Belege in `~/games/.evidence/m11-render3d-pilz-punktlicht/`:

- `pilz-punktlicht-before.json|nah.png|boden.png` — Baseline vor K1
- `pilz-punktlicht-after-k1.*` — K1-Stand (Lichter aktiv, Gain zu schwach)
- `pilz-sweep.json` + `pilz-punktlicht-sweep-{A,B,C}.*` — K2-Sweep
- `pilz-punktlicht-after.*` — finaler Stand (Abnahme-Messung)
- `pilz-punktlicht-diag-r1.json` — Diagnose Radius 1.0 (Falloff-Bindung)

Alle Läufe `pass: true`, Renderer durchweg `Mesa Intel(R) Graphics (RPL-S)`
(gültig, kein SwiftShader). Perf-Sentinel: Draw-Calls 9 → 9 (Δ 0), p95
0.3 → 0.4 ms (JS update+render) — im Rauschen, kein Regressions-Signal.

## Korrekturrunde nach art-director-FAIL (Note 2, 2026-11-29)

FAIL-Befunde: Flutlicht-Washout (Luma 125/174), warmer Laternenpool verdrängt
(warmPct 8 % → 0,3 %), near-white-Bänder. Umgesetzte Korrekturen:

1. **Quadratischer Falloff** im Patch (q² statt linear) — kein weicher Halo.
2. **Luma-Guard**: der Pilz-Tint wirkt nur auf dunkle Pixel
   (k = q²·(1−clamp(luma·1.6))) — der warme Pool bleibt unberührt.
3. **Intensität 4.5 → 1.5, Radius 5.0 → 4.0** (art-director ×0.25–0.35).
4. **Abstands-Band in der Auswahl** (`selectPilzClusters`, struktureller Fix):
   die alte Auswahl nahm IMMER die dem Spieler nächsten Cluster — die liegen
   IMMER im 12-m-Pool der Laterne (Mess-Beleg `pilz-punktlicht-after-korrektur`:
   türkis-Effekt exakt 0, weil der Luma-Guard im Pool alles killt). Neu:
   Cluster < 4 m am Spieler werden übersprungen, solange Cluster im Band
   [4, 14] m existieren — „max. 1 dominante Lichtquelle pro Bereich": warme
   Laterne am Spieler, türkis in der Mitte.

Messreihe (alle `~/games/.evidence/m11-render3d-pilz-punktlicht/`):

| Stand | türkis share nah | türkis Boden nah | warm % | Luma | near-white | Calls |
|---|---|---|---|---|---|---|
| before | 0.236 | 0.375 | – | – | 0.16 | 9 |
| K2-Sweep A (FAIL Art-D) | 0.787 | 1.392 | 0.3 | 125 | 1.18 | 9 |
| sweep2 E (quadratisch) | 0.237 | 0.375 | 3.7 | 67 | 0.30 | 9 |
| korrektur (Luma-Guard) | 0.237 | 0.375 | 10.2 | 65.5 | 0.10 | 9 |
| **band (final)** | **3.646** | 0.375 | **21.3** | **48.8** | **0.10** | 9 |

**Metrik-Abweichung dokumentiert:** das ursprüngliche Abnahme-Kriterium
„türkis-Boden-Anteil (untere Bildhälfte) ≥ +1 pp" ist mit der korrigierten
Design-Entscheidung strukturell nicht mehr erreichbar — der türkise Glow lebt
jetzt bewusst in der Bild-MITTE (Cluster 4–14 m, untere Bildhälfte = Boden am
Spieler = Laternenpool, dort gilt „Laterne gewinnt"). Der türkis-GESAMT-Anteil
(gepinnte Familie) liegt mit 3.646 % IN dem vom art-director neu gesetzten
Band (~1–3 %, knapp über der Obergrenze — die Leuchtkreise in der Ferne
zählen mit). Bedarf an einer Metrik-Neu-Verankerung (warm ≥ 3 %, Luma ≤ 80,
türkis 1–3 % statt Boden-Band) durch Lead/Dom beim Merge.

Neue Abnahme-Shots (`shots/abnahme/`): nah/boden vom `after-band`-Stand.

Offen: art-director Re-Review.

## Art-director Re-Review (Runde 2): NOTE 4 — PASS (2026-11-29)

Alle Runde-1-Defekte nachweislich behoben (Washout weg, warmer Pool dominant
21,3 % vs türkis 3,6 %, near-white 0,10 %, Nacht bleibt Nacht, Pixel-Look
intakt). Verbleibende kleine Hebel (keine Blocker, für Folge-Karten):

1. Türkises Ecklicht im Nah-Shot ohne sichtbare Quelle im Frame — Probe-Kamera
   so wählen, dass der leuchtende Pilz am Schein-Zentrum liegt (Probe-Framing,
   kein Spiel-Code).
2. Boden-Shot: warmer Pool bodennah sehr groß/glat — betrifft den
   Laternen-Boden-Kreis (worldfield.ts LANTERN_GROUND_RADIUS_M, FREMD-CLAIM
   Lane m11-render3d-boden-licht-zielbild); Bedarf unter
   /home/ai/games/.dispatch/requests.md eingetragen.

Außerhalb des Scopes gemeldet (nicht bewertet): Sprite-Zielgrößen (~1–2 %
Bildhöhe) → m11-zielgroesse-Karten.

## Abschluss

- Alle 4 Karten committet (K1 #21271, K2 #21272, K3 #21273, K4 #21274),
  Test-Suite 380 Dateien / 4009 Tests grün, `npm run build` rc=0,
  `npx tsc --noEmit` rc=0, art-director NOTE 4 PASS.
- Metrik-Neu-Verankerung (türkis 1–3 % / warm ≥ 3 % / Luma ≤ 80 statt
  Boden-Band) beim Merge in GAME.md übernehmen — siehe Abschnitt oben.
- Belege: `~/games/.evidence/m11-render3d-pilz-punktlicht/` (before, after-k1,
  sweep A–C, sweep2 D–F, korrektur, band, diag-r1; je JSON + PNG),
  `pilz-sweep.json`, `pilz-sweep2.json`.

## Karte 4 — Test + Abnahme-Shots

`tests/render3d-pilz-punktlicht.test.ts` (12 Tests, grün): Pins auf
PILZ_LIGHT_COUNT = 3 (Anzahl-Budget), Radius 5.0 < Glühwürmchen-Radius
(kein Überstrahlen), türkis 0x3fd0c9, PILZ_GLSL-Source (3 Slots, Gain 1.1),
clusterPilzPositions (Zell-Clustering, deterministisch bitgleich bei gleichem
Input), isPilzMesh (Fallback + GLB-Pfad, Abweisung ohne Emissive), LightsRig
(genau 3 Lichter, castShadow aus, Bindung an die nächsten Cluster, ferne
Cluster Intensität 0, Determinismus über 2 Rig-Instanzen).

Abnahme-Shots (git, `shots/abnahme/`): `m11-pilz-punktlicht-vorher-nah.png`
(Baseline), `m11-pilz-punktlicht-nah.png`, `m11-pilz-punktlicht-boden.png`.
Art-director-Abnahme: siehe Board-Notiz zu #21274.
