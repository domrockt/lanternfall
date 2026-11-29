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
