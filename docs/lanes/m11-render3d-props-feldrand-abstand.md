# Lane m11-render3d-props-feldrand-abstand — Feldrand-Marge 1,5 m für GLB-Extras (placeInstances)

**Datum:** 2026-11-30 · **Owner:** coder · **Karten:** #24708 (K1), #24709 (K2), #24710 (K3), #24711 (K4)
**Auftrag:** GLB-Extra-Props (PROP_GLB_EXTRAS) klemmen nicht mehr in/über die Barrier-Wände am
Feldrand. Geplanter Fix: `placeInstances` (src/render3d/propsGltf.ts) verwirft Positionen mit
`x/z < 1.5` bzw. `> FIELD_M − 1.5`. Vorher-Beleg (Bedarfsmeldung kulisse-fix-sued):
`~/games/.evidence/m11-render3d-kulisse-fix-sued/nachher3-kante-ost.png`.

## K1 — Vorher-Messung (#24708, Commit 05ec6e41)

Deterministische Probe über die REALE `placeInstances` (dazu exportiert, reine Sichtbarmachung —
kein Verhalten geändert). Spieler-Raster an allen 4 Feldkanten (2000+ Positionen, Extras-Ringe
rMax bis 40 m reichen von dort ins Randband). **Ergebnis (`~/games/.evidence/m11-render3d-props-feldrand-abstand/vorher.json`):**

- **19 505 Randband-Verstöße / 49 920 Instanzen** über alle 6 Extras-Typen
  (moor-baum-totholz 7474, moor-laternenpfahl 4313, geroell-steine 2990, geroell-platte 2152,
  ruinen-torbogen 1381, ruinen-obelisk 1195).
- **Repro Ost-Kante exakt reproduziert:** toter Baum bei **x = 128.425, z = 9.954**
  (Spieler 114/25, seed 901) — genau die gemeldete Kante x≈127.5–128, z 8–10.

## K2 — Fix (#24709, Commit b8ff5ba1)

`placeInstances` verwirft Positionen im 1,5-m-Randband **vor** dem `walkableAt`-Check
(neue Konstante `PROP_FELDRAND_MARGE_M = 1.5`, exportiert; `FIELD_M` aus der bestehenden
worldfield-Konstante — nichts hardcodet). Deterministisch über guard/seed, gleicher
Verwurf-Mechanismus wie `walkableAt`. Kein Verhalten außerhalb des Randbands geändert
(`npx tsc --noEmit` rc=0).

## K3 — Tests (#24710, Commit eef8ec89)

`tests/render3d-props-feldrand.test.ts` (5 Tests, alle grün):
1. Marge greift für **alle** PROP_GLB_EXTRAS-Typen über Kanten-Spieler-Raster → 0 Verstöße,
2. Repro Ost-Kante (Spieler 114/25): kein Baum mehr bei x > FIELD_M − 1,5,
3. alle Instanzen innerhalb [0, FIELD_M],
4. Seed-Determinismus (identische Listen),
5. Erhalt: Feldinneres erreicht weiterhin die Soll-Anzahl je Typ.

Erhalt-Pflicht grün: `render3d-propsgltf-instancing`, `render3d-pilz-emissive`,
`render3d-props-bind`, `render3d-ruinen-bind` — **39/39 Tests in 5 Dateien**.

## K4 — Abnahme (#24711) — teilweise, ehrlicher Befund zur G5-ost-Sicht

Probe nach dem Fix (Mock-Dev-Page `?res=host&mock=1&probe=1`, Renderer
`Mesa Intel(R) Graphics (RPL-S)` — gültig, kein SwiftShader;
`~/games/.evidence/m11-render3d-props-feldrand-abstand/nachher-probe.json`):

- **Extras/`placeInstances`: 0 Instanzen im Randband** (alle gedumpten
  moor-baum-totholz-/moor-laternenpfahl-Instanzen im Feld, Konsens mit K3).
- Kontaktbogen: `shots/abnahme/m11-props-feldrand-nachher-kante-ost.png`
  (gleiche Pose wie Vorher-Beleg, 125.5/8, game-Kamera) + `…-overview.png`;
  Vergleichsbild: `~/games/.evidence/m11-render3d-props-feldrand-abstand/kontaktbogen-vorher-nachher-kante-ost.png`.

### Befund: der sichtbare Wand-Clipper an der Ost-Kante ist NICHT ein Extras-Prop

Im Nachher-Shot ist das dunkle Objekt an der Ost-Wand **weiterhin sichtbar**. Instanz-Dump
belegt: es ist die **Worldgen-`ruinen-kapellenwand` bei (x = 128.61, z = 9.03)** — platziert
über `placeProps` (src/worldgen/props.ts, RUINS_SET), **nicht** über `placeInstances`. Sie
ragt über die Wandflucht (x > 128) hinaus und sitzt genau auf dem G5-Messpunkt
(wallTop 127.9/2.2/9). G5-ost (Kulisse-Probe, unverändertes Skript):
**-0.05 nach meinem Fix vs. -0.05/-0.04 in den Kulisse-Basen nachher4/nachher8 — unverändert,
pass: false** (`propsfeldrand-nachher-probe.json`).

Konsequenz:
1. **Mein Scope (GLB-Extras/placeInstances) ist abgedeckt:** K1 beweist, dass Extras ohne
   Marge bei Spielernähe zur Kante in die Wand klemmen würden; K2/K3 verhindern das
   deterministisch für alle 6 Typen. Der Mock-Page-Shot kann den Unterschied nicht zeigen,
   weil dort die Extras einmalig um den Boot-Anker (~Feldmitte) platziert werden und die
   Kante nie erreichen — der Randband-Schutz greift für den Real-Fall (Spieler startet nahe
   der Kante, `main.ts:624` platziert um `sim.playerX/Z`).
2. **Der gemeldete G5-ost-Blocker ist ein Worldgen-Befund:** die Weltgen-Lane
   (m11-worldgen-props-barrier-abstand) hatte per grep geschlossen, hohe ruin_*-Typen
   erreichen die Randzone nicht — empirisch falsch für die Kapellenwand
   (128.61/9.03, Gedumpt aus `__lf3dProps.status.instances`). Fix-Hebel wäre ein
   Placement-Ausschluss auch für `placeProps`/RUINS_SET in **src/worldgen/props.ts
   (fremde Datei, Disponent-Anfrage gestellt)**. Bedarf in
   `/home/ai/games/.dispatch/requests.md` eingetragen + Team-Kanal an argus.
3. Karte #24711: Kontaktbogen + Probe nachher existieren und sind sauber für den
   Extras-Scope; „G5-ost frei" ist im Claim **nicht erreichbar** (Blocker liegt in
   src/worldgen/props.ts) → Karte **blocked** mit diesem Grund statt Schein-Abnahme.

## Resultate

| Karte | Status | Beleg |
|---|---|---|
| #24708 K1 Vorher-Messung | review | vorher.json (19505 Verstöße, Repro 128.425/9.954), Commit 05ec6e41 |
| #24709 K2 Feldrand-Marge | review | propsGltf.ts `PROP_FELDRAND_MARGE_M`, tsc rc=0, Commit b8ff5ba1 |
| #24710 K3 Tests | review | 5 neue Tests + 4 Erhalt-Dateien 39/39 grün, Commit eef8ec89 |
| #24711 K4 Abnahme | blocked | Kontaktbogen + Probe nachher OK (Extras: 0 Verstöße); G5-ost-Blocker = Worldgen-Kapellenwand (fremde Datei, requests.md + Team-Kanal) |

## Offene Punkte

1. **Worldgen-Randband:** `ruinen-kapellenwand` (und potenziell weitere RUINS_SET-Stücke)
   erreichen/überschreiten die Wandflucht — Bedarf für einen placeProps-Ausschluss in
   src/worldgen/props.ts gemeldet (requests.md, Zeile `[m11-render3d-props-feldrand-abstand]`).
2. Mock-Dev-Page: 7 GLB-Rezepte laden als 404→index.html (moor-leuchtpilz,
   moor-mooskiesel, ruinen-bogen-gestuerzt, ruinen-brunnen, ruinen-obelisk, geroell-steine,
   geroell-platte) — vermutlich Asset-Pfad der Dev-Page, nicht von dieser Lane verändert;
   nur beobachtet (failedLoads in nachher-probe.json).
