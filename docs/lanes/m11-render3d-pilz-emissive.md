# Lane m11-render3d-pilz-emissive

Grafik-Todo 1.4 (Leuchtpilze türkis, in Gruppen, mit Licht) — Emissive-Seite der
Pilz-Props, messbar gemacht durch die Lane m11-render3d-pilz-tris-budget
(Pilz-Kategorie-Kontingent im Dreiecksbudget, Merge e3298ee7 + Re-Baseline
9015a7a2 in main). Briefing „after: m11-render3d-pilz-tris-budget“ — echte
Code-Abhängigkeit: Sichtbarkeit entsteht im Kontingent; ohne sie wäre der
Emissive-Effekt im Frame nicht belegbar (Befund der Vorgänger-Lane
m11-render3d-leuchtpilz-glow: „Emissive-Anhebung ohne sichtbaren Pilz im Frame =
Blind-Tuning (verworfen)“).

## Karten

| Karte | Commit | Inhalt |
|---|---|---|
| K1 #22642 | `600a16b6` | Vorher-Probe: türkis-Anteil (eingefrorene Probe der gemergten tuerkis-korridor-Lane) + Emissive-Snapshot als JSON |
| K2 #22643 | (offen) | Emissive-Stand gegen gepinnte tuerkis-Familie prüfen; Anhebung NUR mit sichtbarem Pilz-Beleg |
| K3 #22644 | `fa27428d` | Unit-Test tests/render3d-pilz-emissive.test.ts (7 Pins), leuchtpilz-glow-Pins unangetastet |
| K4 #22645 | (offen) | Nachher-Probe + Nah-Shot + art-director-Stichprobe ≥ 4/5 + Doku + `.lane-done` |

## Merge-Vermerk (Abhängigkeit, begründet)

Beide Jobs wurden vom Scheduler 21:15Z parallel gestartet, der Merge-Job
merge-m11-render3d-pilz-tris-budget hat die Abhängigkeits-Lane aber erst 21:4xZ
nach main gebracht (e3298ee7, Re-Baseline 9015a7a2). Nach einer Anfrage im
Team-Kanal (Post 3ce4ea an dora, 21:35Z) und nach dem Muster der Lane
m11-render3d-main-overview-framing (Merge-Commits der AFTER-Abhängigkeiten im
eigenen Branch-Log, Post 4a03de) wurde **main in den Lane-Branch gemergt** —
nicht in main, kein fremder Branch ausgecheckt. `props.ts` ist exklusiv
Lane-Claim (Diff a313bc8a..main auf props.ts leer); die gemergten
tris-budget-Dateien (propsGltf.ts, Tests, Shots) sind unmodifizierte
main-Übernahmen und wurden erst committet, nachdem der Merge-Job seinen Claim
freigegeben hatte.

## K1 — Vorher-Baseline (#22642, Commit 600a16b6)

Probe: **eingefrorene Probe der gemergten Lane m11-render3d-tuerkis-korridor**
(`node scripts/m11-tuerkis-korridor-probe.mjs --label before --out
~/games/.evidence/m11-render3d-pilz-emissive`, 0 Edits) auf der Lane-Basis
a313bc8a — **ohne** tris-budget-Kontingent (Pilze unsichtbar, 4 GLB-Instanzen
feldweit, keines im Frame). Emissive-Snapshot:
`node scripts/m11-pilz-emissive-probe.mjs --label before`.

| Frame | türkis-Anteil (before) | Korridor 3–12 % |
|---|---|---|
| game (Sim-Kamera, Zusatz-Blick) | **0,03 %** | Zusatz-Blick |
| **ground (Gate-Frame)** | **10,11 %** | im Korridor (driftet zur korridor-Lane: dort final 8,23 % — Weltstand + Irrlichter-Puls) |
| overview | 31,54 % | Zusatz-Blick |

Renderer Mesa Intel RPL-S (gültig), 0 JS-Fehler. Belege:
`~/games/.evidence/m11-render3d-pilz-emissive/tuerkis-korridor-before.json`,
`pilz-emissive-before.json`, 3 Shots.

Emissive-Snapshot (allPass): `PROP_PILZ_EMISSIVE` **#59ffe6** (Hue 170,96° —
gepinnte Familie 165–200°), `PROP_PILZ_EMISSIVE_INTENSITY` **0,9**, 2
Call-Sites `emissive: zielEmissive(typ)` in propsGltf.ts. **Die Werte stehen
bereits exakt auf dem Pin-Stand der leuchtpilz-glow-Lane** (korridor K1 hatte
0x3fd0c9→0x59ffe6 und 0,5→0,9 angehoben, aber ohne sichtbaren Pilz im Frame
nie belegt). Eine weitere Anhebung wäre ohne sichtbaren Beleg Blind-Tuning.

## K3 — Test-Pins (#22644, Commit fa27428d)

`tests/render3d-pilz-emissive.test.ts` — 7 Pins gegen die leuchtpilz-glow-
Testziele: Familie (Hue 165–200° + sat ≥ 0,25), Intensität 0,9 (< verworfene
1,2), Hut-Multiplikator in der Familie, nur pilz leuchtet (stein/holz/null =
0, Intensität 1), Key-Mapping moor_mushroom/moor-leuchtpilz → pilz,
GLB-/Extras-Verdrahtung (2× `emissive: zielEmissive(typ)`), Fallback-Pilz
trägt `PROP_PILZ_EMISSIVE`. Die bestehenden Pins in
tests/render3d-leuchtpilz-glow.test.ts (Sichtband-Befund, Kamera-Konstanten,
Familie) wurden **nicht** angefasst und sind grün (10/10 beide Files).

## K2 — Emissive-Stand gegen Pin-Ziele (#22643)

**Ergebnis: keine Anhebung nötig — die Werte stehen bereits exakt auf dem
Pin-Stand; props.ts wurde nicht geändert.** Begründung an den Briefing-Zielen:

- `PROP_PILZ_EMISSIVE` = **#59ffe6** (Hue 170,96°, sat 1,0) — mitten in der
  gepinnten türkis-Familie Hue 165–200° (Pin-Ziel der leuchtpilz-glow-Lane,
  gesetzt von der gemergten korridor-Lane K1). Eine Verschiebung hätte drei
  fremde Pin-Dateien (leuchtpilz-glow, tuerkis-korridor, props-farben)
  berühren müssen — ohne Beleg verboten (Blind-Tuning-Regel), mit Beleg
  „minimal“.
- `PROP_PILZ_EMISSIVE_INTENSITY` = **0,9** — exakt „Richtung 0,9“ (Briefing);
  der verworfene 1,2-Kleckswert (art-director-FAIL requisiten-farben
  Korrektur 2) bleibt unterboten.
- Nach dem tris-budget-Merge ist der Emissive-Term **sichtbar belegt** (K4):
  Nah-Shots an echten moor-leuchtpilz-GLB-Instanzen zeigen den türkis
  Leucht-Spot am Hut; Pixelprobe Nah-2 an (886–891, 356–359):
  **rgb(1,209,177)** / rgb(41,216,192) → Hue ≈ 169°, sat hoch — in der
  Familie. Vor dem Merge war kein Pilz im Frame (glow-Lane-Befund).
- Korridor bleibt PASS (K4-Messung unten) — die im Briefing geforderte
  Nebenbedingung „im Korridor 3–12 % türkis-Anteil bleiben“ ist erfüllt.

## K4 — Nachher-Probe + Sichtbeleg (#22645)

Nachher auf dem gemergten Stand (Kontingent aktiv, 7 Pilz-GLB-Instanzen
feldweit statt 4, 0 JS-Fehler, RPL-S):

| Frame | before (ohne Kontingent) | after (mit Kontingent) | Korridor |
|---|---|---|---|
| game | 0,03 % | **0,03 %** | Zusatz-Blick |
| **ground (Gate-Frame)** | 10,11 % | **9,92 %** — Gate `corridor-3-12` **PASS** | 3–12 % ✓ |
| overview | 31,54 % | **31,58 %** | Zusatz-Blick |
| Near-White-worst | 2,19 % | **2,32 %** | < 4 % ✓ |

Belege: `~/games/.evidence/m11-render3d-pilz-emissive/
{tuerkis-korridor,pilz-emissive}-{before,after}.json` (korridor-Probe
eingefroren, 0 Edits; eigene Probe nach 2 Edit-Iterationen eingefroren).

**Nah-Shot-Sichtbeleg (git, shots/abnahme/):** m11-pilz-emissive-nah-{1,2,3}.png
(game-Kamera an echten Instanz-Positionen, setPose-Muster der tris-budget-Lane)
+ 4x-nearest-Crops (*`-zoom4x.png`); türkis-Anteil je Nah-Shot 0,03 % (~260 px),
lumaMean 60,6–61,3 — der Pilz-Emissive liest sich als türkis Leucht-Spot am Hut
(Geometrie 0,35 m → ~10 px im game-Frame; Geometrie-Re-Forge ≤ 750 Tris ist als
Schmiede-Bedarf gemeldet, requests.md/Team-Kanal 97007e).

**Kontext-Farbverwirrung ausgeschlossen:** die 102 detail_mushlight-Sprites
sind seit dem gemergten m11-worldgen-mushlight-tint ebenfalls türkis (Hut
0x62d6cc, Leucht 0x59ffe6) — die cyan Punkte im ground-Frame sind also
mehrheitlich Sprites; der GLB-Pilz ist zusätzlich an seiner 3D-Silhouette
(Stiel + Hut + Schatten) im Nah-Shot unterscheidbar.

art-director-Stichprobe (K4): **PASS, Note 4,0** (Grenze ≥ 4 erfüllt) —
„muss neu: nichts auf der Emissive-Seite“. Noten: (1) Hut liest als
selbstleuchtend türkis **4** (im 4x-Crop Hutkörper grün-oliv statt komplett
türkis), (2) Hue-Familie sauber, kein Warm-Mix **5**, (3) Toon-Plastizität **3**
(Beleg fehlt), (4) Lesbarkeit im ground-Frame **4**. Die drei
„nachbessern“-Punkte sind hier dispositioniert:

1. **Hut-Multiplikator Richtung #62d6cc ziehen** — als Folge-Bedarf an die
   Lane m11-render3d-requisiten-farben-zielbild gemeldet (PROP_ZIEL_PILZ_HUT
   ist deren gepinnter Stand; eine Änderung hier würde deren Literal-Pins und
   meinen Familien-Pin berühren, ohne dass der Emissive-Scope es verlangt —
   AD: „muss neu: nichts“).
2. **Plastizitäts-Beleg:** laut AD explizit dokumentiert — der Pilz ist im
   game-Frame ~10 px (GLB 0,35 m, Kamera dist 14); 3 Toon-Stufen sind bei
   10 px nativ prinzipbedingt nicht belegbar. Ein bildfüllender Debug-Shot
   gehört zur Geometrie-/Kamera-Nachbar-Lane (Re-Forge-Bedarf läuft).
3. **Mess-Diskrepanz (9,92 % vs 2,5 %):** zwei Definitionen — der
   **Korridor** (Gate) nutzt die gepinnte tuerkis-Metrik HSV-Hue 165–200°,
   sat ≥ 0,25, val ≥ 50 (ZIELBILD-kalibriert 8,39 %) auf der eingefrorenen
   korridor-Probe; der AD-scene-script misst `tealPct` mit engerer Definition
   (Ziel 9,3 %) — beide messen „türkisanteilig“, sind aber nicht dieselbe
   Metrik. Verbindlich für den Korridor-Gate bleibt die korridor-Probe;
   tealPct ist ein AD-internes Sichtwerkzeug.

Kontext-Beobachtung des AD (ground-Frame gesamt noch nicht ZIELBILD: Boden zu
hell/flächig, kein Held im Bild) — Nachbar-Lanes (Boden/Kamera), nicht
Emissive-Scope.

## Tests / Build (Abschluss)

- `npx tsc --noEmit` rc=0 · `npm test` **410 Files / 4286 Tests grün**
  (`~/tmp/m11-render3d-pilz-emissive-tests.log`) · `npm run build` rc=0.
- Bestehende Pins: leuchtpilz-glow (3), tuerkis-korridor (15), props-farben,
  pilz-tris-budget (7) alle grün — kein fremder Pin verschoben.

## Offen / ehrlich

- Grafik-Todo 1.4-Zielband „Pilze in Gruppen sichtbar ≥ 12 Instanzen“ bleibt
  mit Kontingent allein unerreichbar (Ruinen-Pins begrenzen Pilz+Moor auf 14
  Slots, Re-Forge ≤ ~750 Tris nötig) — Bedarf ist gemeldet (tris-budget K4,
  Team-Kanal 97007e). Diese Lane pinnt den Emissive-Seiten-Stand: Familie,
  Intensität 0,9, Verdrahtung, sichtbarer Beleg.
- Der türkis-Anteil im game-Frame bleibt 0,03 % (Pilz-Cluster liegen
  worldgen-bedingt außerhalb des wandernden Sim-Kamerabandes — Pin der
  leuchtpilz-glow-Lane); der Gate-Frame ist ground.

