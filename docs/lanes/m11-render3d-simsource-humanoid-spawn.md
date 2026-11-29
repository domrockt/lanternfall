# Lane m11-render3d-simsource-humanoid-spawn — K2-Fix simSource.ts (Humanoid-Spawn im Bind-Lauf)

**Auftrag:** Bedarfsmeldung aus `~/games/.dispatch/requests.md` (m11-sim-humanoid-spawn,
kein →Job-Marker, Dora 2026-11-29): K2-Fix der Karte #18547 in
`src/render3d/simSource.ts` — defIndex-Passthrough in `view.type` + Cap-Recycling
(`maxActiveEnemies`/`pickRecycleIndex`, minDistance 0) + Roam-Bot.

**Worktree:** `/home/ai/games/lf-lanes/m11-render3d-simsource-humanoid-spawn`
(Branch `m11-render3d-simsource-humanoid-spawn`).
**Karten:** #19609 (K1) – #19612 (K4), reservierter Block #19609-#19628.
**Eigene Dateien (Disponent):** `src/render3d/simSource.ts`,
`scripts/m11-simsource-humanoid-spawn-probe.mjs`,
`tests/render3d-simsource-humanoid-spawn.test.ts`, diese Doku, `.lane-done`.

---

## K1 — Prüfung „Fix schon in main?" (Karte #19609)

**Befund: NEIN — der Fix ist NICHT in main. Neubau in dieser Lane.**

Belege (Worktree, 2026-11-29 ~11:0xZ):
- `git merge-base --is-ancestor acdd5383 main` → rc=1 (KEIN Ancestor).
  `acdd5383` = „M6-m11-sim-humanoid-spawn: #18547 K2 – Fix in
  src/render3d/simSource.ts" — existiert nur auf dem (bereits abgeschlossenen,
  ungemergten) Branch `m11-sim-humanoid-spawn`.
- `git log main -- src/render3d/simSource.ts` → letzter main-Commit zu der Datei
  ist `cc114ee8` (simsource-levelup, ohne diesen Fix).
- `src/render3d/simSource.ts` @ HEAD (Blob `f096013f`): enthält KEINEN Fix —
  `atlasRowForDef` aktiv, kein `pickRecycleIndex`/`maxActiveEnemies`-Import,
  `BOT_TURN = 0.004`. Diff zum Referenz-Base (`bf43e1e1`) = 92 Zeilen
  (Level-up-Teil aus `cc114ee8`), deshalb kann der Fix nicht 1:1 übernommen
  werden, sondern wird semantisch in den aktuellen Stand eingebaut.

Die meldende Lane (`m11-sim-humanoid-spawn`, Docs:
`git show m11-sim-humanoid-spawn:docs/lanes/m11-sim-humanoid-spawn.md`) hat
K1-K4 abgeschlossen (`.lane-done` Commit `0e966deb`), der Merge steht aus; ihre
requests.md-Eintragung war ursprünglich nicht gelandet (Commit-Gate-Befund),
daher dieser Job. Ihr geprüfter Fix (`acdd5383`) dient als Referenz — meine
Implementierung ist semantisch identisch (gleiche Wurzeln, gleiche Hebel),
damit die späteren Merges konfliktarm bleiben.

### Baseline-Probe (Vorher, eigener Beleg — kein Abgreifen der Fremd-Messung)

Probe: `scripts/m11-simsource-humanoid-spawn-probe.mjs --phase a --minutes 30 --tag vorher`
(Phase A: Vite-Devserver, `createSimBindSource()`, Spawn-Monitor als
`spawnAt`-Wrapper — zählt nur **materialisierte** Spawns per Längen-Delta;
fast-forward über `stepTick`, deterministisch, Seed 90210).

Beleg: `~/games/.evidence/m11-render3d-simsource-humanoid-spawn/spawn-probe-vorher.json`
(pass=false — erwartungsgemäß, die Probe MUSS auf dem Vorher-Stand scheitern).

**Beide Wurzeln reproduziert (bitgleich zur Baseline der meldenden Lane):**

1. **Cap ohne Recycling:** `entities` wächst monoton (kein Kampf → keine Tode)
   bis `ENEMY_SOA_CAPACITY` 1024 (≈ Minute 17,5; alive-Kurve im JSON:
   Minute 15 → 832, Minute 20 → 1024, danach Sättigung). Tier-4-Humanoide
   **materialisieren nie**: defIndex 24-29 (horror, centipede, gargoyle,
   reaper_bat, abom, voidcaller) = **0 materialisierte Spawns** (firstTick -1).
2. **`view.type`-Mapping:** `mirrorRenderView` schreibt `atlasRowForDef`
   (0/1/2 nach Radius) statt defIndex → `typeHist` der lebenden Slots =
   `{0:637, 1:302, 2:85}`; **965 Passthrough-Verstöße** (`view.type[i] !=
   entities[i].defIndex` am lebenden Slot). Der Atlas-Lookup
   (`blockForType(type)`, Kontrakt Index = defIndex = ENEMY_LIST-Order,
   TYPE_CLASS_IDS-SSOT) sah nie Typen ≥ 3 — Humanoid-Blöcke 14-29 wurden im
   Bind-Lauf nie angewählt.

`capLed=false` (entities 1024 > cap 200 + Marge) ab Minute 18 belegt zusätzlich
das fehlende Cap-Recycling gegen `maxActiveEnemies()`.

---

## K2 — Fix (Karte #19610)

`src/render3d/simSource.ts` (eigene Datei, Claim), semantisch wie Referenz
`acdd5383`:

1. **defIndex-Passthrough:** `v.type[i] = defIndex` (statt `atlasRowForDef`;
   Funktion entfernt, `EnemyDef`-Typimport aufgeräumt). Vertrag:
   `BillboardLayer.blockForType` → `TYPE_CLASS_IDS[type]`; Atlas-Blöcke 14-29
   (Humanoid-Sheets) werden im Bind-Lauf regulär angewählt. Mock-Fallback nur
   für ungebundene Typen (blockForType-Vertrag, kein Crash).
2. **Cap-Recycling wie der Spawner:** `maxActiveEnemies(elapsed, GAME_WIDTH,
   GAME_HEIGHT)` + `pickRecycleIndex(..., 0)` (minDistance 0) + room/toSpawn-
   Limitierung (kein pickEnemy-Abgriff ohne Raum — der RNG-Strom folgt der
   Materialisierung). Das Recycle übernimmt die Umschlag-Rolle der Tode (die
   Bind-Quelle führt keinen Kampf): Real-Score (age + d/40), Grace 45 s,
   Elite/Boss geschont. **minDistance 0 statt recycleDistance ≈ 408 px** —
   belegte Bind-Abweichung: der Roam-Bot lässt den Schwarm konvergieren
   (DIAG Minute 22 bei der Referenz-Lane: 341/358 Slots ≤ 200 px vom Bot), der
   Distanzfilter hätte das Cap unwirksam gemacht. `BindEnemy.age` je Tick.
3. **Roam-Bot:** `BOT_TURN` 0.004 → 0.0008 (Kreis-Radius 267 → 1333 px um das
   Weltmittel) — ohne Raumüberstrich findet `shouldRecycle` (Grace 45 s) nie
   ferne Kandidaten und das Cap stünde still.

Keine Edits außerhalb der area: `billboards.ts`, `sprites.ts`, `main.ts`,
`src/sim/**` nur gelesen.

## K3 — Gepinnter Test (Karte #19611)

`tests/render3d-simsource-humanoid-spawn.test.ts`:
(a) view.type == defIndex für Tier-4-Humanoide (nicht atlasRowForDef 0/1/2),
(b) Recycling bei maxActiveEnemies (Spawns laufen weiter, entities ≤ cap + Marge),
(c) bestehende Sim-Zahlen bitgleich (Determinismus-Pins: Spawn-Sequenz über
RNG-Strom + render3d-sim-bind-Suite unverändert grün).

**Rot auf Vorher-Stand:** belegt (Ausgabe in
`~/games/.evidence/m11-render3d-simsource-humanoid-spawn/test-vorher-red.txt`),
dann Fix → grün.

## K4 — Probe + Belege (Karte #19612)

- `scripts/m11-simsource-humanoid-spawn-probe.mjs --tag after` (Phase A+B):
  Phase A wie oben (NACHHER-Erwartung: alle Humanoid-defIndex 4-29
  materialisiert, Passthrough 0 Verstöße, capLed), Phase B: echter main.ts-
  Renderpfad (dist, `?sim=bind`, Echtzeit Minute 7): aData-Block-Histogramm
  lebender Instanzen, Frustum-Sichtprüfung, Overlay-Zahl, Renderer-String.
- JSON + Screenshots: `~/games/.evidence/m11-render3d-simsource-humanoid-spawn/`;
  Abnahme-Shot: `shots/abnahme/`.

---

## Ergebnisse (nachgehende Einträge je Karte)

<!-- K2/K3/K4 tragen hier Zahlen + Belegpfade nach. -->

## Offene Punkte / Bekannte Kreuz-Lane-Effekte

- `tests/render3d-simsource-elite.test.ts` (fremde Datei): der K2-Fix ändert
  Kurve/Positionen LEGITIM — der Drift-Pin dort wird durch den Merge der
  Referenz-Lane (`bd76d1db`, Re-Baseline) oder äquivalent hier nachgezogen;
  Befund steht in K3.
- Referenz-Lane `m11-sim-humanoid-spawn` ist abgeschlossen (`0e966deb`) und
  ungemergt; nach beiden Merges ist der Fix in main und die Doppel-Lane
  Historie (diese Lane belegt den Fix unabhängig im eigenen Worktree).
