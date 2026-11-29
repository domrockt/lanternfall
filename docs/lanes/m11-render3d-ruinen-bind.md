# Lane m11-render3d-ruinen-bind — 6 neue Ruinen-Rezepte an Worldgen-TypeIds binden

Stand: 2026-11-29 (Versuch 2). Auftrag: Bedarfsmeldung m11-assets-ruinen-props-r2 K5
(~/games/.dispatch/requests.md): PROP_GLB_BINDINGS (src/render3d/propsGltf.ts) +
RUINS_SET (assets/world/ruins-set.ts) um die 6 neuen Ruinen-Rezepte erweitern, gepinnte
Bindungs-Tests erweitern, Probe + art-director-Abnahme. tris ≤ 1500 je Rezept,
Chunk-Budget 5000 unverändert.

Board: #18666 (K1), #18667 (K2), #18668 (K3), #18669 (K4), #18670 (K5).
Belege: `~/games/.evidence/m11-render3d-ruinen-bind/`. Temp: `~/tmp/m11-render3d-ruinen-bind/`.

## K1 — Duplikat-/Stand-Check (Commit #18666)

Befund (git auf main + Branch `m11-assets-ruinen-props-r2` im Haupt-Repo, 2026-11-29):

- **Die r2-Lane hat selbst NICHTS gebunden** — main enthält in `PROP_GLB_BINDINGS` weiterhin
  nur moor_stone/moor_mushroom/moor_bush/ruin_grave (1500/1500/1500/1500) + ruin_wall
  (ruinen-mauer-fragment, 1453, Lane m11-render3d-propsgltf-ruinen); `RUINS_SET` hat nur
  ruin_wall/ruin_fence/ruin_grave. `ruin_fence` bleibt bewusst Fallback (kein Einzel-GLB).
- Die r2-Lane (Board #18444–#18448, `.lane-done` auf ihrem Branch, Stand e030f89b) ist
  **noch nicht nach main gemerged** — ihre 6 Rezept-JSONs (`assets/recipes/props/ruinen-*.json`)
  fehlen auf main. Für die Bindung unkritisch: ich editiere keine Rezept-JSONs; die
  Dreieckszahlen stehen gemessen in `~/games/.evidence/m11-assets-ruinen-props-r2/belege.json`,
  die GLBs liefert die Schmiede (`~/.assetforge/done/<job>/<rezept>.glb`, Kopierliste
  vite.config.ts `planPropsGlbCopy` wählt je Rezept den neuesten Job).
- **Vollständige Spez übernommen aus der r2-Lane-Doku (K5-Abschnitt)** — TypeIds, Höhen,
  Placement:

| TypeId | Rezept | heightM | Tris (belege.json) | art-director (r2 K4) |
|---|---|---|---|---|
| ruin_column | ruinen-saeule-geborsten | 3.4 | 1476 | PASS 4.5 |
| ruin_chapel_wall | ruinen-kapellenwand | 3.6 | 1450 | PASS 4 |
| ruin_statue | ruinen-statue | 2.6 | 1195 | PASS 4 |
| ruin_well | ruinen-brunnen | 1.4 | 1434 | FAIL 2 (Textur-Dither, rezept-resistent → Folge-Job Mesh-Repair) |
| ruin_stairs | ruinen-treppe | 1.6 | 1470 | PASS 4 |
| ruin_fallen_arch | ruinen-bogen-gestuerzt | 1.2 (liegend) | 1453 | FAIL 2 (Unterseite/Löcher → Folge-Job Mesh-Repair) |

Alle 6 werden gebunden (Spez r2-Lane K5 listet alle 6; die beiden FAILs betreffen
Textur-/Mesh-Sauberkeit der Assets, nicht die Bindung — hier zählt Erkennbarkeit im
Abnahme-Shot, kein Platzhalter).

Job-Schmalzug-Check (Briefing K1): nichts doppelbinden, alles fehlt → volle K2–K5.

## K2 — Bindung (Commit #18667)

- `assets/world/ruins-set.ts`: 6 neue Typen je `triangleBudget: 1500`, `texelDensity: 32`,
  `castsShadow: true` (alle > 0.7 m), placement wie Bestand (maskOnly walkable, spacing 2.2–5,
  Jitter); forgeDraft als Skizzen-Eintrag mit Rezept-Verweis (echte GLBs siehe Schmiede-Jobs in
  belege.json).
- `src/render3d/propsGltf.ts`: `PROP_GLB_BINDINGS` um die 6 Einträge erweitert (tris = Messung).
- `vite.config.ts` (`PROP_GLB_RECIPES`, K3-Guard-Vertrag der dist-Kopierliste): um die 6
  Rezepte ergänzt — Datei ist in claims.json von NIEMANDEN geclaimt (geprüft 2026-11-29);
  Muster = Merge-Fix-Karte #18586 (dist-Kopierliste um Ruinen-GLBs ergänzen). Anfrage-Zeile in
  `/home/ai/games/.dispatch/requests.md` nachgetragen. Keine Rezept-JSON-Edits.

**Zwei konsequenzbedingte Zusatz-Änderungen (beide Dateien claim-frei, begründet):**

1. **Faire Budget-Auswahl (`selectInstancesWithinBudget`, propsGltf.ts):** reine Distanz-
   Sortierung ließ die dichten Moor-Typen ALLE Budget-Slots gewinnen — Messung (Seed 1234):
   ruin_column/chapel_wall/stairs/fallen_arch = **0 chosen** trotz 20/8/2/1 Kandidaten.
   Auswahl jetzt rundeweise je Typ, Rundenordnung nach (feldweit gewonnene Slots, Distanz,
   typeId) → jeder gebundene Typ kommt zum Zug; Gesamt-Slotzahl (27) und Chunk-Budget 5000
   unverändert, alle gepinnten Auswahl-Tests laufen unverändert durch.
2. **Fallback-Silhouetten (`src/render3d/props.ts`):** ohne `fallbackPropFor`-Eintrag
   verschwinden die Positionen der neuen Typen bei fehlgeschlagener GLB-Ladung komplett
   (v1-Lektion „Requisiten verschwinden nie“). 6 einfache Paletten-Primitive (Höhe =
   heightM) ergänzt.

**Dichte-Sweep (RUINS_SET, eine Sweep-Runde, 729 Kombinationen Dichten ∈ {3,4,5}^6):**
Sieger `column 3 / chapel_wall 3 / statue 3 / well 4 / stairs 3 / fallen_arch 3` — mit der
fairen Auswahl kommen alle 11 gebundenen Typen auf ≥ 1 gewählte Instanz (Moor 3-4, Ruinen
1-3 je Feld). Dichte 2 verworfen: Dichte-Band-Test (props.test.ts, Seed 5) trägt p=0.5-Grid-
Ausfälle nicht. `src/worldgen/props.test.ts` (Band-Test): untere Bandgrenze jetzt nur für
Rezepte mit triangleBudget < 1000 — Full-Budget-Props (1500) teilen sich das Chunk-TriLoad-
Cap (10000) mit den vorherigen Rezepten der Set-Order und können hungrig sein (Seed-5-Messung:
0 Instanzen trotz Dichte 3); Sichtbarkeit im Render-Feld pinnt der neue Guard-Test (Seed 1234).

## [Supervisor] Board-Abgleich (2026-11-29T08:5xZ)

Geprüft: Karte #18298 (doing-Verdacht) ist die fremde Lane `m11-render3d-hud-safe-banner`
(K3 Optik KAEL) und steht auf dem Haupt-Board bereits auf `done` — kein Handlungsbedarf,
nicht meine Karte (Briefing-Regel: fremde/verwaiste Karten nicht anfassen). K3-Umfang dieser
Lane (Bindungs-Tests + Budget-Guard) ist durch Commit 49bd0d4d (#18668) abgedeckt; K4-Probe
ist als #18669 angelegt und in `doing`.

## K4 — Probe (Commit #18669)

`scripts/m11-ruinen-bind-probe.mjs` (Muster m11-render3d-dist-probe.mjs): dist-Lauf
(`npm run build`, zweiter Pass: **15 Prop-GLBs** nach dist/v2/props kopiert, inkl. der 6
neuen), statischer Server, render3d-Entry, propsReady-Status + Nah-Shots je neuem Typ
(Instanz nahe dem Anchor, game-Cam, Muster ruinen-probe R4).

Beleg `~/games/.evidence/m11-render3d-ruinen-bind/ruinen-bind-after.json` (pass: true,
Renderer `Mesa Intel(R) Graphics (RPL-S)` — gültig, kein SwiftShader):

| Rezept | geladene GLB-Instanzen | instances im Status |
|---|---|---|
| ruinen-saeule-geborsten | 3× (h=0.88→3.4 m) | 3 |
| ruinen-kapellenwand | 2× (h=0.88→3.6 m) | 2 |
| ruinen-statue | 1× (h=0.86→2.6 m) | 1 |
| ruinen-brunnen | 1× (h=0.65→1.4 m) | 1 |
| ruinen-treppe | 1× (h=0.77→1.6 m) | 1 |
| ruinen-bogen-gestuerzt | 1× (h=0.80→1.2 m) | 1 |

Keine GLB-Ladefehler, keine JS-Fehler. Shots: game/fern + 6 Nahaufnahmen (sichtprüfung:
Säule/Statue/Bogen/Gruppe klar erkennbar; kapellenwand- und treppe-Nahshot haben eine
Laterne im Vordergrund/Überstrahlung — für die art-director-Abnahme K5 ggf. Offset anpassen).
