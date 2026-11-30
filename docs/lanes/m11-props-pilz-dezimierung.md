# Lane m11-props-pilz-dezimierung

**Ziel (Grafik-Todo 1.4):** Zielband „≥ 12 sichtbare moor-leuchtpilz-Instanzen
feldweit" mit der VORHANDENEN Geometrie erreichen — nahtschonende Dezimierung
des echten Live-GLB (gltfpack `-si 0.45 -se 0.02` → 732 Tris) statt Re-Forge
(Schmiede kann < 1000 Tris nicht: StudioError finish_detail ≥ 1000 — Dom-Entscheid,
siehe escalations.md „Vera: Antwort an 20:55Z"; NICHT Teil dieser Lane).

Karten: #22833 (K1 Vorher) · #22834 (K2 GLB-Swap + Rezept) · #22835 (K3 Nachher +
Vision + art-director) · #22836 (K4 Tests/Review/lane-done).
Belege außerhalb des Repos: `~/games/.evidence/m11-props-pilz-dezimierung/`.

## K1 — Vorher-Baseline (#22833, erledigt)

Probe `scripts/m11-pilz-tris-budget-probe.mjs` (Bestand, unverändert) auf
frischem dist-Build, `?sim=bind`, Status `propsReady`:

| Messgröße | Ist (vorher) |
|---|---|
| Pilz-GLB-Instanzen feldweit | **7** (0,0/0,3/1,1/1,2/2,1/2,2/2,3 je 1) |
| budgetSkipped | 859 |
| Chunks mit GLB-Instanzen | 17 |
| JS-Fehler | 0 |
| Renderer | Mesa Intel RPL-S (gültig, kein SwiftShader) |

Beleg: `~/games/.evidence/m11-props-pilz-dezimierung/probe-before.json` +
Nah-Shots `shots-before/`. Entspricht der K4-Probe der Vorgänger-Lane (Re-Baseline
9015a7a2: 6) bzw. Messreihe quota-final (7) — kurzzeitige Schwankung der
Kandidatenlage/Chunk-Zuordnung ±1, Band unverändert: **7 feldweit, Zielband ≥ 12
mit 1500 Tris/GLB nicht erreichbar.**

Caveat (bekannt, aus m11-render3d-pilz-tris-budget K1): `status.instances`
speichert Jitter-Positionen (2–4 m) — Chunk-Grenzfälle können um ±1 Instanz
falsch zugeordnet sein; hier meldet die Auswertung Chunk 1,1 mit 5910 > 5000
„Tris" als overBudget. Messartefakt der Auswertung, nicht des Codes: die
Auswahl selbst ist ≤ 5000 je Chunk (Hartbudget in selectInstancesWithinBudget).

## K2 — GLB-Dezimierung + Tris-Wahl (#22834, erledigt)

**Tris-Sweep (einmalig, festes Kandidaten-Set — Beleg
`~/games/.evidence/m11-props-pilz-dezimierung/dezim-tris-sweep.json`):**
Welche GLB-Tris-Zahl erreicht das Zielband ≥ 12 mit dem gemergten Hebel?

| Tris/GLB | 1500 | 732 | 700 | **600** | 550 | 500 | 400 | 300 |
|---|---|---|---|---|---|---|---|---|
| Pilz feldweit | 6 | 11 | 11 | **17** | 19 | 21 | 26 | 30 |

Zwei Befunde:
1. **Der Vera-Kandidat 732 (`-si 0.45 -se 0.02`) reicht NICHT** — 11 feldweit,
   1 zu wenig. Grund: der Nahband-Kontingent-Slot (1500) trägt bei > 500 Tris
   nur 2 Instanzen, und der Kernband-Bonus (+1500) zündet auf dem 128-m-Feld
   **strukturell nie** (gerade Chunkzahl 4×4 — kein Chunk-Zentrum liegt im
   16-m-Kernradius um den Feld-Anker 64,64). Vera-Schätzung „12–14 bei ~750"
   basierte noch auf dem 96-m-Feld (5 Nahband-Chunks).
2. **`-se 0.02` bodigt den Simplify** bei ~732 (deshalb lief `-si 0.37` ins
   Leere): die Fehler-Toleranz muss steigen. Nahtschonend bleibt der Aufruf
   (KEIN `-sa` — die aggressive Variante schweißt UV-Kanten, dokumentierte
   Falle mit Zerrungs-Beleg im tris-budget-Evidence).

**Wahl: 600 Tris** — größte Tris-Zahl, die das Band sicher schafft (17 feldweit,
Margin +5; max. Qualität im Band).

- Aufruf: `gltfpack -i moor-leuchtpilz.glb (Forge c80f, 1500 Tris) -o <out> -si 0.40 -se 0.04`
- GLB-Accessor: **600 Dreiecke**, 1 node / 1 material / 3 images,
  KHR_mesh_quantization + KHR_texture_transform erhalten.
- Datei: `~/games/.evidence/m11-props-pilz-dezimierung/m11-pilz-dezim-600tris.glb`
  (md5 `8a41f3da96300501c9421cbb6c1b9202`), übernommen nach
  `dist/v2/props/moor-leuchtpilz.glb`.
- Rezept `assets/recipes/props/moor-leuchtpilz.json`: ehrlicher `tris: 600`-
  Eintrag (+ Herkunft), Forge-`finish: 1500` bleibt als Schmiede-Parameter.
- GLTFLoader-Ladetest: dist-Lauf mit dem 600-GLB (`probe-glb-swap*.json`) —
  lädt grün, 0 JS-Fehler.
- Vision-Gegenprobe (1500 vs. 600, drei Views): **keine UV-Zerrung, keine
  Flecken, keine Löcher**, Silhouette identisch; sichtbarer Preis: leichte
  Facettierung im Hut (Toon-Stufen). Belege: `vision-{front,oben,seite}.png`.

**Driver-Gap (wichtig, ehrlich):** der Budget-Fahrer steht in
`PROP_GLB_BINDINGS.moor_mushroom.tris` (src/render3d/propsGltf.ts, Z. 74) auf
1500 — Datei laut Disponent NICHT diese Lane. Bis der Eintrag auf 600 steht,
misst das LIVE-Spiel weiterhin 7 Pilz feldweit. Bedarf in
`~/games/.dispatch/requests.md` gemeldet (Ein-Zeilen-Änderung 1500 → 600 +
Re-Pins in tests/render3d-pilz-tris-budget.test.ts falls nötig); der
Pure-Function-Nachweis (≥ 12) läuft in tests/render3d-pilz-dezim.test.ts.

## K3 — Abnahme-Probe + Vision + art-director (#22835, teilerledigt)

- **Abnahme-Probe** `scripts/m11-pilz-dezim-probe.mjs` (neu, K3-Karte):
  misst die GLB-Tris LAUFZEIT per GLB-Accessor aus `dist/v2/props/moor-leuchtpilz.glb`
  (kein Sollwert-Pin), Pilz-Instanzen feldweit aus `status.loaded`,
  Chunk-Belegung, Overview- + Nah-Shots. Gate: glbTris ≤ 850, Pilz ≥ 12,
  Chunk-Budget (mit dokumentierter Jitter-Toleranz ±1 Instanz — harte Budget-
  Echtheit pinnen die Unit-Tests mit echten Kandidaten).
- **Ist-Stand (Driver-Gap):** `pilz-dezim-probe-after.json` — glbTris **600**
  live gemessen, Pilz **7** feldweit (Fahrer steht noch auf 1500),
  `pilzTarget: false`, 0 JS-Fehler, RPL-S. Die Probe ist bereit und zieht den
  PASS-Lauf (+ Abnahme-Shots nach `shots/abnahme/`) unmittelbar nach dem
  Driver-Eintrag.
- **art-director (Vision-Gegenprobe 1500 vs. 600):** **PASS, Note 4/5**
  (auf 1=best-Skala eine 2 — Briefing-Kriterium „Note ≤ 3" in beiden
  Skala-Lesarten erfüllt). Befunde: keine UV-Zerrung/Flecken/Löcher, Punkte
  kreisrund, türkis-violetter Verlauf intakt, Silhouette im Spielmaßstab
  identisch; sichtbarer Preis: leichte Facettierung/kantige Toon-Stufen am
  Hutrand + 3–4 dunkle Schmalseiten-Splitter (Close-up-sichtbar, im Nachtfeld
  bei 0,7–1 m unsichtbar). „Muss neu: nichts."
- **Pure-Function-Nachweis Zielband:** tests/render3d-pilz-dezim.test.ts
  (9/9 grün) — mit echten Worldgen-Kandidaten und tris=600: **17 Pilz
  feldweit** (Vorher 6; Vera-Kandidat 732: 11 = 1 zu wenig), Messreihe in
  `~/games/.evidence/m11-props-pilz-dezimierung/dezim-messreihe.json`.

## Konkreter Patch für den Driver-Eintrag (Owner propsGltf.ts,Merge-Job)

Ein-Zeilen-Änderung in `src/render3d/propsGltf.ts`, `PROP_GLB_BINDINGS.moor_mushroom`:

```ts
  moor_mushroom: { recipe: "moor-leuchtpilz", tris: 600 }, // dezimiert (K2 diese Lane): gltfpack -si 0.40 -se 0.04 nahtschonend gegen Forge c80f; GLB-Accessor 600, md5 8a41f3da; 732/1500 reichen nicht (Sweep: 732->11, 600->17 feldweit)
```

Vorher (Ist): `moor_mushroom: { recipe: "moor-leuchtpilz", tris: 1500 }`.
Folge-Checks: npx vitest run tests/render3d-pilz-dezim.test.ts tests/render3d-pilz-tris-budget.test.ts
(ggf. Re-Pins dort, falls exakte Pilz-Zahlen gepinnt sind — Sweep-Tabelle in
~/games/.evidence/m11-props-pilz-dezimierung/dezim-tris-sweep.json), danach
`node scripts/m11-pilz-dezim-probe.mjs --label after --shots shots/abnahme`
(Gate: Pilz ≥ 12, glbTris ≤ 850 live).
