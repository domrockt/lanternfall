# Lane m11-render3d-gem-sog — Gem-Sog/Magnet im 3D-Proto (pickups.ts)

Basis: Worktree `/home/ai/games/lf-lanes/m11-render3d-gem-sog`, Branch
`m11-render3d-gem-sog`. Ziel: Aufnahme-Gefühl — Pickups werden im Radius zum
Held gezogen (wie im 2D-Spiel gemergt: `m10-gem-magnet`), statt statisch zu
liegen. Bereich (Disponent): `src/render3d/pickups.ts`,
`scripts/m11-render3d-gemsog-probe.mjs`, `tests/render3d-gem-sog.test.ts`,
diese Doku, `shots/m11-render3d-gem-sog-*`.

## K1 — Ist-Analyse (#18212)

Untersucht: `src/render3d/pickups.ts` (465 Z.), Sim-Kern
`src/sim/systems-chest.ts` (`GemDirectorSoA`), Tests
`tests/render3d-pickups-bind.test.ts`, Probe
`scripts/m11-render3d-pickups-probe.mjs`, `src/config.ts`, `src/sim/units.ts`.

### Befund 1: Gem-Sog ist VORHANDEN — er kommt aus dem echten Sim-Kern

`pickups.ts` besitzt eine eigene `GemDirectorSoA`-Instanz (Bindung aus der
gemergten Lane `m11-render3d-pickups-gems-bind`) und ruft je Tick:

```
director.step(dt, px, py, PLAYER_BASE_PICKUP_RADIUS /* 22 */, collects)
```

`GemDirectorSoA.step` (src/sim/systems-chest.ts, Z. 386–455) implementiert den
v1-Magnet op-für-op zum `PickupSystem` (Lane m10-gem-magnet, Karte #3):

| Hebel | Wert |
|---|---|
| Magnetradius | `magnetRadiusFor(pickupRadius, gems.length)` = 2,2 × 22 px = **48,4 px ≈ 1,51 m**, bei vollem Feld (≥ 120 Gems) bis +50 % → 72,6 px ≈ 2,27 m |
| Anziehung | exakt ab Radius (`dist <= magnetRadius + 1e-6`), darunter nur Dämpfung 0,96^(dt·60) |
| Ziehgeschwindigkeit | konstant `radius / GEM_MAGNET_DURATION_S (0,4 s)`, Schritt auf `dist` geklemmt (kein Überschießen) |
| Sammlung | `dist < GEM_COLLECT_DIST_PX (10 px)` — Distanz VOR Bewegung, wie v1 |
| Spielerposition | Meter → `mToPx` (32 px/m) je Tick in `stepSim` |

→ Gems fliegen bei Annäherung bereits richtung Held (bitgleich zur
2D-Referenz, Tor 1 des Bind-Tests). „Statisch liegen lassen“ trifft für Gems
nicht zu — was fehlt, ist der Beleg als **Positions-Serie** im 3D-Proto (K4)
und die Gleichbehandlung der Herzen.

### Befund 2: Herzen haben KEINEN Sog (K3-Lücke)

`HeartSim` (pickups.ts Z. 98–102, 396–410) wird nur gealtert und bei
`dist < 10 px` eingesammelt — v1-Verhalten („kein Magnet, Aufsammeln auf
Distanz“). Der Sog der K2/K3-Karte zieht Herzen über dieselbe Logik
(`magnetRadiusFor`, 0,4-s-Zielzeit) in `stepSim` — rein in pickups.ts, der
Sim-Kern (`src/sim/**`) bleibt unangetastet (fremder Claim).

### Befund 3: PARK_M-Parking (muss intakt bleiben)

- Ungenutzte Instanz-Slots stehen auf `PARK_M = -1000` (Meter, alle Achsen),
  Scale 0,001 — Konstruktor UND `render()` parken Slots ≥ total neu (auch nach
  Schrumpfen, Review-Sollte 2 der Bind-Lane). `mesh.count` = aktive Pickups
  (Gems zuerst geparkt-Logik: Herzen vor Gems im Mirror, Gems werden bei vollem
  Feld geclippt).
- Die Sog-Änderungen fassen NUR `stepSim` (Positionen im Sim-Kern) an — der
  Mirror/Parking-Pfad in `render()` bleibt byte-gleich.
- **billboards.ts wird NICHT angefasst** (fremder Claim
  m11-render3d-scene-abnahme). Atlas-Rückbau-Bedarf dort (512er-Atlas-Follow-ups
  #15986/#15987, Board) bleibt dort dokumentiert; pickups.ts nutzt bewusst
  einen eigenen kleinen 4-Zellen-Atlas (128×32), ist vom billboard-Atlas
  unabhängig und von einem Rückbau dort nicht betroffen.

### Befund 4: Verkabelung im visuellen Proto (offener Punkt, nicht deins)

`PickupsLayer` ist in `src/render3d/main.ts` (fremder Claim) noch NICHT
gebaut/gerendert — die Ebene lebt bisher in Tests + eigener Probe-Entry.
Verkabelung in main.ts = Bedarf an die scene-abnahme-Lane (wird unten in
„Offene Punkte“ gemeldet). Diese Lane belegt den Sog über den eigenen
Probe-Entry (Muster m11-render3d-pickups-probe.mjs).

## K2 — Sog-Logik Gems: verifizieren, deterministisch, seed-stabil (#18213)

Der Sog selbst liegt im Sim-Kern und bleibt dort (kein Duplizieren). Diese
Lane liefert:

- `tests/render3d-gem-sog.test.ts`: Positions-Serie eines Gems bei Annäherung
  (Distanz zum Held fällt monoton, Schrittweite = radius/0,4 s · dt, keine
  Überschießen), Grenze exakt am Radius, Seed-Stabilität (2 Läufe gleicher
  Seed → bitgleiche Serie), PARK_M/Mirror unverändert.
- Telemetrie am Layer für Probe (Sichtbar-Machen des Sogs ohne Verhaltens-
  änderung): `lastMagnetRadiusPx` (nach stepSim) — reine Lesegröße.

## K3 — Herzen über dieselbe Logik (#18214)

`stepSim` zieht Herz-Pickups mit derselben Kinematik wie Gems:
`magnetRadiusFor(PLAYER_BASE_PICKUP_RADIUS, gems.length)`, Zielzeit 0,4 s,
Sammlung bei `< 10 px`. Deterministisch (kein RNG), allokationsfrei,
Reihenfolge Herzen-vor-Gems bleibt.

## K4 — Probe + Tests + Shot-Reihe + Abschluss (#18215)

- `scripts/m11-render3d-gemsog-probe.mjs` (eigener Probe-Entry, Muster
  pickups-probe): Spieler-Bot läuft aufs Gem-Feld zu; je Tick werden Distanzen
  von 6 markierten Gems + 2 Herzen zum Held aufgezeichnet →
  `series.json` in `~/games/.evidence/m11-render3d-gem-sog/`; Shot-Reihe
  (Anflug, Sog mitten im Feld, Collect-Puls).
- Pickup-Pfad-Kosten: ms/Tick von `stepSim`+`render` bei vollem Feld
  (120 Gems), fest 60-Hz-Substeps, lastunabhängig → kein flock (keine
  FPS-/Echtzeit-Messung). Baseline (vor Herz-Sog) vs. nachher.
- Tore: 0 JS-Fehler, gültiger WebGL-Renderer (kein SwiftShader), Serie zeigt
  Sog (Distanz fällt, solange im Radius), Herzen werden gezogen + gesammelt,
  `mesh.count` = aktive Pickups (PARK intakt), ms/Tick nachher ≤ Baseline +10 %.

## Messwerte

Belege: `~/games/.evidence/m11-render3d-gem-sog/` (baseline.json, probe.json,
series.json, Shots). Abnahme-Shots auch in `shots/abnahme/`.

| Tor | Baseline (df0b8033, vor Herz-Sog) | Nachher (K3-Stand) |
|---|---|---|
| WebGL-Renderer | Mesa Intel RPL-S (gültig, kein SwiftShader) | dito |
| JS-Fehler | 0 | 0 |
| Gem-Sog (Tracks, Held still, Distanz streng fallend) | 8/21 — **Sog im Sim-Kern auch vor dieser Lane aktiv** | 8/21 |
| Collects in Phase B (Held still) | 14 | 14 |
| Herz-Sog | entfällt (Herz statisch, v1-Verhalten) | **pulled=1, collected=2** |
| PARK intakt (mesh.count = aktiv, ≤ 120) | PASS | PASS |
| Pickup-Pfad Vollfeld (120 Gems), p95 ms/Tick | 0,100 | 0,100 (Korridor +10 %: PASS, unverändert) |

Messmethode: feste 60-Hz-Substeps im Probe-Entry, ms/Tick von `stepSim`+
`render` — lastunabhängig, keine FPS-/Echtzeit-Messung → ohne flock
(Mess-Sperre nur für FPS). Phase C misst bei 120 Gems (Cap) fern abseits.

Shot-Reihe: `m11-render3d-gem-sog-1-anflug.png` (Cluster liegt, Held im
Anflug), `…-2-sog-im-feld.png` (Held still IM Cluster, Collect-Puls-Ring,
Herz + Gems im Anflug). Shot 3 (Collect-Puls am Ende) entfällt ehrlich: nach
Phase B bleiben Gems außerhalb des Magnetradius liegen (harte Grenze
`dist <= radius`, wie im 2D-Referenzverhalten m10-gem-magnet) — Endstand als
Negativ-Kontrolle im probe.json (21 Tracks, davon 8 gezogen).

Probe-Skript-Notiz (Tempo-Regel): das Skript wurde über die geplante
Edit-Iteration hinaus angepasst (Index-Tracking über SoA-splice war unsound →
echte Objekt-Tracks per Nächster-Nachbar-Matching; Szenario Phase A endet vor
dem Cluster). FINALE Version, keine weitere Iteration.

## Offene Punkte (Bedarf, nicht blockierend)

- **Merge-Notiz (Reviewer-Nit 3, alte Commits d6b7bfe3/99bccce0, nicht diese
  Lane):** `scripts/tmp-perf-split.mjs` und `scripts/tmp_inspect.py` sind in
  main getrackt, aber Temp-Dateien aus m8-display — beim Merge nach main
  entfernen (Merge-Regel „Temp-Dateien sind keine Deliverables“).
- **main.ts-Verkabelung** (fremder Claim m11-render3d-scene-abnahme):
  `PickupsLayer` in der Proto-Szene bauen + `stepSim` mit `source.view`
  Spielerposition je Tick aufrufen — erst dann ist der Sog im echten
  3D-Proto sichtbar (diese Lane belegt ihn über den eigenen Probe-Entry).
- Elite-Bonus am DEATH-Event (`aux`-Bit) — siehe Bind-Lane-Doku.
- Atlas-Rückbau-Bedarf billboards.ts: siehe K1-Befund 3 (dort dokumentiert,
  hier nicht angefasst).
