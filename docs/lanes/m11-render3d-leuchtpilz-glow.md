# Lane m11-render3d-leuchtpilz-glow

Grafik-Todo 1.4 (Leuchtpilze türkis, in Gruppen, mit Licht) — gepinnter Gate `corridor-3-12`
auf dem Briefing-Stand „türkis 0,71 %". **Zentrale Lane-Erkenntnis: die Briefing-Basis ist
überholt und der vermutete Hebel (props.ts Emissive) liegt an der falschen Stelle.** Diese
Lane ist eine Baseline-/Befund-Lane geworden: vollständige Ist-Messung + vier Root-Causes
mit Belegen, drei davon in fremden Claims (gemeldet, siehe „Fremd-Bedarfe").

## Karten

| Karte | Commit | Inhalt |
|---|---|---|
| K1 #21864 | `25df7efd` (+ Runner-Checkpoint `eb1ba4c3` mit Probe) | Probe `scripts/m11-leuchtpilz-glow-probe.mjs` (eingefroren) + Vorher-Baseline (ziel/game) + Cross-Check korridor-Probe + Befundlage |
| K2 #21865 | (Test-Commit) | Befund-Pins `tests/render3d-leuchtpilz-glow.test.ts` statt props.ts-Blind-Tuning: **teils unerreichbar** (Gruppierung/Cluster-Dichte existiert nicht in props.ts — Platzierung = worldgen + Budget in propsGltf.ts, beides fremd); Emissive-Änderung ohne sichtbaren Beleg verworfen (Werte-Regel: 4 GLB-Pilze feldweit, keines in Standard-Frames sichtbar) |
| K3 #21866 | (after-Lauf) | after-Messung bitgleich vor (2,08 % ziel / 0,01 % game — kein Produktions-Change, Determinismus bestätigt); ground-Frame (dokumentierter Mess-Frame der FAIL-Basis) steht mit 6,39 % **im Korridor** (gemergte tuerkis-korridor-Lane); AD-Stichprobe entfällt (kein sichtbarer Pilz-Cluster zum Beurteilen) |
| K4 #21867 | (finaler Commit) | Regression verankert (game: lumaMean 62,6 ≤ 110, warm 21,4 %, near-white 0,02 %, 0 JS-Fehler) + Full-Suite 391 Files/4119 Tests grün + build rc=0 + Doku + `.lane-done` |

## Messung (K1, Probe eingefroren nach 2 Edit-Iterationen)

`node scripts/m11-leuchtpilz-glow-probe.mjs --label before --mode ziel|game` (ohne flock).
Gepinnte Definitionen wie Vorgänger-Lanes (türkis HSV 165–200°/sat ≥ 0,25/val ≥ 50;
near-white minRGB ≥ 200; warm r > g ≥ b, r−b ≥ 40, r ≥ 60). Belege:
`~/games/.evidence/m11-render3d-leuchtpilz-glow/leuchtpilz-glow-before-{ziel,game}.{json,png}`.

| Frame | türkis-Anteil | lumaMean | warm | near-white | Gate |
|---|---|---|---|---|---|
| **ziel** (Zielszene Seed 90211, nativ 1280×720, deterministisch) | **2,08 %** | 57,8 | 14,0 % | 0 % | `corridor-3-12` **FAIL** (< 3 %) |
| **game** (bind-Sim, Sim-Kamera) | **0,01 %** | 62,6 | 21,4 % | 0,02 % | FAIL, Regression-Anker PASS |
| ground (Cross-Check, fremde korridor-Probe, Welt-Referenz-Kamera) | **6,39 %** | — | — | 2,35 % | **PASS** (Korridor 3–12 %) |

Renderer: Mesa Intel RPL-S (iGPU-Pflicht erfüllt). Cross-Check-Beleg:
`~/games/.evidence/m11-render3d-leuchtpilz-glow/tuerkis-korridor-leuchtpilz-baseline.json`
(Probe der tuerkis-korridor-Lane, unverändert ausgeführt, eigenes Label/eigenes Out-Dir).

**Einordnung der Briefing-Zahl 0,71 %:** diese stammt aus der tuerkis-irrlichter-Lane
(K4, Vor-gemerge). Die Folge-Lane m11-render3d-tuerkis-korridor ist inzwischen **gemergt**
(Pilz-Emissive 0x59ffe6/0,9 + 4 türkis Punktlichter) und hat den ground-Frame auf
8,23 % bzw. 6,43 % (Merge-Kontrolle) gebracht — der dokumentierte `corridor-3-12`-Gate
trägt auf ihrem Mess-Frame **PASS**. Grafik-Todo 1.4 ist auf diesem Stand nicht
aktualisiert worden.

## Root-Causes (warum „Pilze leuchten türkis in Gruppen" nicht sichtbar ist)

1. **Dreiecksbudget frisst die Pilz-Gruppen** (propsGltf.ts, fremd): Budget 5000 Tris/Chunk,
   `moor-leuchtpilz` mit real 1500 Tris/GLB (verifiziert am GLB-Accessor) → **nur 4
   GLB-Pilz-Instanzen feldweit** (`glbInstances 56, budgetSkipped 452`, Status
   `~/games/.evidence/m11-render3d-leuchtpilz-glow/diag-propsstatus.json`). Nah-Shots an
   allen 4 Instanz-Positionen: Pilz nicht sichtbar (Verdeckung/Entfernung) —
   `pilz-glb-glb-{1..4}-ist.png`.
2. **Pilz-Cluster außerhalb jedes Standard-Kamerabandes:** nächstes Worldgen-Cluster
   13,1–21 m vom Held (Zielszene-Kamera-Band ±5,5 m × ~10 m; dichtestes Cluster 20,7 m).
   Deterministisch belegt: `tests/render3d-leuchtpilz-glow.test.ts` (Pin).
3. **Die sichtbaren „Pilze" sind die falschen:** 102 `detail_mushlight`-Detail-Sprites —
   Legacy-**Giftpilz rot/weiß mit GELBEM Glow** (`paintMushlight`,
   src/worldgen/preview/textures.ts Z. 362, fremd) — gegenüber ZIELBILD (hell türkis
   selbstleuchtende Hüte, Gruppen am Teich/Ruine) der falsche Akzent. Zoom-Belege:
   `zoom-pilz-rechts.png`, `zoom-pilz-oben.png`. Die GLB-Albedo dagegen IST teal
   (`leuchtpilz-albedo-thumb.png`) — nur sichtbar sie ist sie praktisch nie (Punkt 1).
4. **props.ts hat keine Platzierungslogik:** Gruppierung/Cluster-Dichte ist in
   worldgen (`assets/world/moor-set.ts`, `propsGltf.ts`-Budget) verankert — der im
   Briefing vermutete props.ts-Hebel existiert dort nicht. Emissive 0x59ffe6/0,9 steht
   bereits (gemergte korridor-Lane); eine Anhebung ohne sichtbaren Beleg wäre
   Blind-Tuning (Analyse-Regel 3) und wurde verworfen.

## Fremd-Defekt gefunden (nicht behoben, fremde Claims)

**vWorldW-Präfix-Match bricht Elite-Mondrand-Shader:** `applyLanternReaction`
(materials.ts) und `patch{Firefly,Pilz,Wisp}Reaction` (lights.ts) prüfen
`src.includes("varying vec3 vWorld")` — das matcht auch das Präfix von
`varying vec3 vWorldW` (MOON_SIL_FRAG, eliteRim.ts Z. 1185). Folge: alle 4 Wraps landen
auf dem Elite-Mondrand-Material → Fragment kompiliert nicht
(`'vWorld' : undeclared identifier`, 2 Console-Errors je Boot), Elite-Rim-Darstellung
broken. Root-Cause-Diag: `~/games/.evidence/m11-render3d-leuchtpilz-glow/`
(diag-Skripte + Ausgaben). Probe filtert diesen bekannten Fehler dokumentiert heraus
(`knownDefectConsoleErrors`), damit das Lane-Gate nicht vergiftet wird. Fix-Stelle:
Deklarations-Check mit Grenze (z. B. `/\bvarying\s+vec3\s+vWorld\s*;/`) — materials.ts
+ 3× lights.ts, beide fremd → gemeldet (requests.md + Team-Kanal).

## Fremd-Bedarfe (Folge-Karten, hier bewusst NICHT umgesetzt)

1. **propsGltf.ts (Budget/Tris):** leuchtpilz sichtbar machen — entweder Re-Forge mit
   ≤ ~300 Tris (asset-smith) und ehrlicher Tris-Eintrag, oder explizites Pilz-Teilbudget.
   Ohne das bleibt „in Gruppen mit Licht" unerreichbar (Android-Budget-Rechnung im
   requests.md-Eintrag).
2. **src/worldgen/preview/textures.ts (paintMushlight):** Detail-Sprite auf türkis Glow
   umfärben (oder detail-set.ts-Rezept an ZIELBILD anpassen) — 102 Instanzen, größte
   sichtbare Pilz-Fläche im Spiel.
3. **materials.ts/lights.ts (vWorldW-Defekt):** s. oben.
4. **Probe-Muster (reviewer-„sollte"):** kopiert eine Folge-Lane dieses Probe-Skelett,
   den knownDefect-Console-Filter auf `/'vWorld'\s*:\s*undeclared identifier/`
   verschärfen — `/Shader Error/` allein würde jeden künftigen, unbekannten
   Shader-Defekt stillschweigend zählen (Probe hier eingefroren, 2-Iter-Regel).

## Regression (K4-Anker, Probe game-Mode, vor/nach identisch da keine Produktions-Änderung)

- lumaMean(game) **62,6 ≤ 110** PASS · warm **21,4 % ≥ 3 %** (Laternenkreis dominant) PASS
- near-white **0,02 % < 4,16 %** PASS · JS-Fehler **0** PASS · Renderer RPL-S PASS

## Kontrolleure

- **reviewer (K1+K2): PASS** — Lane-Grenzen (`git diff main...HEAD --name-only` = genau
  Probe/Test/Doku/Board), 3/3 Pins deterministisch (Seed 90211) und begründet,
  Probe-Definitionen konsistent, Doku-Zahlen gegen die Evidence-JSONs verifiziert
  (7/7 Match). „Sollte"-Anmerkung (kein Blocker, Probe bleibt eingefroren): der
  knownDefect-Filter `/vWorld.*undeclared|Shader Error/` ist breiter als der bekannte
  Defekt — ehrlicher wäre `/'vWorld'\s*:\s*undeclared identifier/`; **Folge-Lane soll
  das beim Kopieren des Probe-Musters verschärfen** (notiert in „Fremd-Bedarfe").
  Nits (Kommentar-Typo/Formulierung im Test) im Final-Commit behoben.
- art-director-Stichprobe **entfällt mit Begründung**: kein sichtbarer Pilz-Cluster im
  Frame (Root-Cause 1+2) — es gibt nichts Sichtbares zum Beurteilen; Nah-Shots der
  4 Budget-Instanzen zeigen keinen Pilz (`pilz-glb-glb-{1..4}-ist.png`).
- **after-Lauf (K3):** ziel 2,08 % / game 0,01 % — bitgleich zur Baseline
  (`leuchtpilz-glow-after-{ziel,game}.json`), Regression-Anker unverändert
  (lumaMean 62,62, warm 21,37 %, near-white 0,02 %, 0 JS-Fehler).
- Full-Suite: `npm run build` rc=0, `npm test` **391 Files / 4119 Tests grün**
  (`~/tmp/m11-leuchtpilz-glow-build.log`, `-tests.log`).

## Offen / ehrlich

- Der `corridor-3-12`-Gate auf dem Zielszene-Frame bleibt FAIL (2,08 %) — Erreichbarkeit
  hängt an Fremd-Bedarf 1+2; auf dem Frame der FAIL-Basis (ground) trägt er PASS.
- Der Briefing-Auftrag „Emissive-Intensität/Farbe anheben" wurde bewusst NICHT ausgeführt:
  ohne sichtbaren Pilz im Frame ist kein vor/nach-Beleg möglich (Werte-Regel, kein
  Hand-Loop). Empfehlung an die Folge-Lane: erst Budget/Sprites (Punkte 1–2), dann
  Emissive mit echtem Nah-Shot beurteilen.
