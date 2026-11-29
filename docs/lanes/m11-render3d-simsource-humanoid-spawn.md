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

### K3 (Karte #19611, Commit s. git log)

- **Gepinnter Test `tests/render3d-simsource-humanoid-spawn.test.ts` 3/3:**
  - (a) view.type == defIndex an ALLEN lebenden Slots; Werte > 2 vorhanden;
    Tier-4-Typen (24-29) materialisiert UND am Laufende lebend; gebundene
    Klassen (`TYPE_CLASS_IDS[t] == ENEMY_LIST[t].id`, kein Mock-Fallback).
  - (b) `enemyCount() ≤ maxActiveEnemies(22 min, 640×360) + 24` (Late-Deckel
    geführt) und materialisierte Spawns gesamt > Cap (Recycling-Umschlag);
    ALLE Humanoid-defIndex 4-29 mit ≥ 1 materialisiertem Spawn.
  - (c) Bitgleichheit: Spawn-Sequenz der ersten 48 Materialisierungen gepinnt
    (defs `[0,0,0,3,3,0,1,5,0,4,4,…]`, uids 1-48) — Golden aus dem VORHER-Stand
    (Baseline-Probe, Seed 90210); der Fix verbraucht kein RNG.
- **Rot auf Vorher-Stand (belegt):** 3/3 FAIL vor dem Fix —
  `expected +0 to be 3` (type-Passthrough), `expected 1024 to be less than or
  equal to 224` (Cap-Stillstand), Sequenz-Diff (Golden war noch nicht
  eingesetzt). Log: `~/games/.evidence/m11-render3d-simsource-humanoid-spawn/test-vorher-red.txt`.
  Nach dem Fix: 3/3 grün (8,9 s — schneller, weil entities am Cap bleiben
  statt bei 1024 zu saturieren).
- **Fremd-Datei, minimal + begründet (Anfrage in `~/games/.dispatch/requests.md`
  11:3xZ):** `tests/render3d-simsource-elite.test.ts` — Drift-Pin Re-Baseline,
  inhaltlich EXAKT die bereits reviewte Fassung der Referenz-Lane
  (`bd76d1db`): perMinuteAlive folgt maxActiveEnemies (316 @ Minute 17 →
  Late-Deckel 200), Endpositionen Roam-Kreis, erste 8 Slots recycelte
  Nachrücker (uids 128,129,456,…). Elite-Semantik-Tests unverändert grün.
  Datei war unclaimt (11:3xZ geprüft).
- **Nachbar-Suiten halten (Determinismus-Pins):** `render3d-sim-bind` +
  `render3d-atlas-humanoid` 26/26 grün; mit Elite-Rebaseline 6/6.
- `npx tsc --noEmit` rc=0.

<!-- K4 trägt hier Zahlen + Belegpfade nach. -->

### K4 (Karte #19612, Commit s. git log)

**Probe `scripts/m11-simsource-humanoid-spawn-probe.mjs --phase both --minutes 30
--wait-minutes 7 --tag after` → rc=0.** Belege:
`~/games/.evidence/m11-render3d-simsource-humanoid-spawn/spawn-probe-after.json`
(+ `spawn-probe-vorher.json`, `test-vorher-red.txt`, Screenshots
`simsource-humanoid-mid-after.png`, `simsource-humanoid-contact-after-1280x720.png`).

- **Phase A (deterministisch, 30 Sim-Minuten, Seed 90210):** alive-Kurve folgt
  `maxActiveEnemies` (158 @ Min 5 → 228 @ 10 → 290 @ 15 → Late-Deckel 200 ab
  Min 20; `capLed=true`), **alle Humanoid-defIndex 4-29 materialisiert**
  (`humanoidAll=true`), **Passthrough 0 Verstöße** (`view.type == defIndex` am
  lebenden Slot). `typeHist` am Laufende enthält Humanoid-Blocks inkl. Tier-4:
  `{18:21, 19:3, 20:24, 24:31, 25:16, 26:41, 27:57, 28:1, …}` — Vorher:
  `{0:637, 1:302, 2:85}` und Tier-4 = 0 Spawns. Kurve/Verteilung bitgleich zur
  After-Tabelle der Referenz-Lane (m11-sim-humanoid-spawn K1).
- **Phase B (echter main.ts-Renderpfad, dist, `?sim=bind`, Echtzeit Minute 7):**
  - WebGL-Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES
    3.2)` — rendererValid=true, **kein SwiftShader** (Renderer-Pflicht).
  - Atlas: Status `blocks=6` (Blöcke je Kante, Grid 6×6), sheetsReady=true;
    aData-Block-Histogramm der LEBENDEN Instanzen: **Blocks 14, 18, 19, 20, 21**
    (Humanoid-Sheet-Blocks aus 14-29, identisch zum Kontakt-Beleg der
    Referenz-Lane).
  - **Sichtbar im Frustum: 103 Instanzen**, Sheet-Blocks 14/18/19/20 darunter
    (`visibleInstances > 0`, humanoid sichtbar).
  - Overlay lf3d-status: `„sim REAL (bound, seed=90210) | 1024 enemies | calls
    36 tris 200053“` — die 1024 ist der Kapazitäts-Vertrag (alle Slots
    gezeichnet, geparkte geclippt; `billboardInstanceCount`): Overlay-Zahl ≥
    sichtbare Instanzen, plausibel; das Bild zeigt den lebenden Schwarm.
  - 0 JS-Fehler (abzüglich bekannter 404-Asset-Fetches).
- **Abnahme-Sichtprüfung:** `shots/abnahme/m11-simsource-humanoid-spawn-1280x720.png`
  (in git) — Feld voller lebender Humanoider aus den gebundenen Sheets
  (Skeleton/Bogzombie/Ghul/Wolf/Golem/Imp), kein leeres Bild trotz Overlay-Zahl
  (das war der gemeldete Bug).
- `npm run build` rc=0 (Artefakt für Phase B); `npm test`-Ausschnitt je Karte
  siehe K2/K3; Full-Suite im Abschlusslauf.

### Abschluss

- Alle 4 Karten (#19609-#19612) erfüllt und committet (eine Karte = ein Commit).
- Kontrolleure: reviewer-Befund siehe unten. Kein Edit außerhalb der area
  außer der begründeten Fremd-Datei `tests/render3d-simsource-elite.test.ts`
  (Anfrage-Regel, `~/games/.dispatch/requests.md` 11:3xZ, exakte Referenz-Übernahme).
- **Review-Befund (reviewer, 2026-11-29):** PASS — kein FAIL; Belege in der
  Karten-Notiz (#19612).

## Offene Punkte / Bekannte Kreuz-Lane-Effekte

- `tests/render3d-simsource-elite.test.ts` (fremde Datei): der K2-Fix ändert
  Kurve/Positionen LEGITIM — der Drift-Pin dort wird durch den Merge der
  Referenz-Lane (`bd76d1db`, Re-Baseline) oder äquivalent hier nachgezogen;
  Befund steht in K3.
- Referenz-Lane `m11-sim-humanoid-spawn` ist abgeschlossen (`0e966deb`) und
  ungemergt; nach beiden Merges ist der Fix in main und die Doppel-Lane
  Historie (diese Lane belegt den Fix unabhängig im eigenen Worktree).

## Merge-Nachlauf: Fix-Karte (Dora, 2026-11-29, billboard-scale-Fix-Beleg)

Bedarf `m11-render3d-billboard-scale-fix` K2 (#20083): „alle Gegner rendern
bog_rat/wisp-Zelle, Block-Histogramm {"3": 1024}". Der Einzeiler-Fix
(`mirrorRenderView`: `v.type[i] = defIndex`, ENEMY_TYPE_NONE → 0) und die
Umstellung des Test-Pins (`tests/render3d-billboard-scale.test.ts`) auf
positive Assertions sind mit dem Merge der Referenz-Lane `m11-sim-humanoid-spawn`
in main gelandet (main Z.689 = exakt der geforderte Ausdruck; Test-Pin-Commit
`4b70e097`). Diese Karte belegt den NACHHER-Stand auf gemergtem main:

- **Probe** `scripts/m11-simsource-humanoid-spawn-probe.mjs` **rc=0**
  (`spawn-probe-after.json`, tag `after`, 2026-11-29T14:12Z): pass=true,
  renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (rendererValid=true, kein SwiftShader), Phase A `passthroughOk=true`
  (0 Mismatches), `capLed=true`, typeHist mit Tier-4 `{24:31, 25:16, 26:41,
  27:57, 28:1}` statt Vorher `{0:637, 1:302, 2:85}`.
- **Block-Histogramm-Kontrolle (Phase B, echter Renderpfad):** NICHT mehr
  `{"3": 1024}` — `renderProof.blockHist` = `{1:16, 2:10, 3:21, 4:7, 7:4,
  8:20, 12:32, 14:19, 18:15, 19:17, 20:11, 21:14}`; **Skeleton-Block 18
  instanziiert (15×, 11 sichtbar)**, Humanoid-Blocks 14/19/20/21 lebend und
  sichtbar (`sheetBlocksVisible = [14, 18, 19, 20, 21]`), 115 Instanzen im
  Frustum, Overlay 1024 = Kapazitätsvertrag.
- Tests: `tests/render3d-billboard-scale.test.ts` + `tests/render3d-simsource-humanoid-spawn.test.ts`
  6/6 grün auf main nach Merge; Elite-Test `tests/render3d-simsource-elite.test.ts`
  3/3 grün (Re-Baseline hält).

Damit ist der Fix-Owner-Bedarf von `m11-render3d-billboard-scale-fix` K2
erfüllt; deren K4 (Vorher/Nachher-Bildpaar) bleibt bei der billboard-scale-Lane.
