# Lane m11-fx-atlas-rebake-84-guard

Worktree `/home/ai/games/lf-lanes/m11-fx-atlas-rebake-84-guard` (Branch gleichen
Namens). Anlass: `docs/lanes/m11-render3d-hit-evo-atlas.md` „Offene Punkte“ 3 —
`scripts/m11-fx-atlas-pixel-rebake.mjs` erwartet hart **83** Quelldateien,
seit `lantern-einschlag-f0.png` sind es **84**. Der Pfad „voller Rebake aus
einem Quell-Snapshot“ war damit nicht reproduzierbar.

Belege liegen unter `~/games/.evidence/m11-fx-atlas-rebake-84-guard/`
(nicht in git), Zwischenstände unter
`~/tmp/m11-fx-atlas-rebake-84-guard/`.

Bereich dieser Lane: `scripts/m11-fx-atlas-pixel-rebake.mjs`,
`tests/m11-fx-atlas-rebake-count.test.ts`, diese Doku, `.lane-done`.
`public/v2/fx/**`, `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`,
`src/render3d/groundFx.ts` bleiben unangetastet (Tabu/Queue-Claim).

---

## K0 — IST-Beleg (Karte #33838)

Reproduktion auf einem Snapshot der 84 Live-Dateien
(`~/tmp/m11-fx-atlas-rebake-84-guard/k0-src`, 1:1-Kopie von `public/v2/fx/`,
alle 128×128 RGBA8):

```
$ node scripts/m11-fx-atlas-pixel-rebake.mjs --bake \
    --src=$HOME/tmp/m11-fx-atlas-rebake-84-guard/k0-src \
    --dst=$HOME/tmp/m11-fx-atlas-rebake-84-guard/k0-dst
Error: erwartet 83 Sprites in .../k0-src, gefunden 84
    at file:///…/scripts/m11-fx-atlas-pixel-rebake.mjs:1193:34
rc=1
```
Log: `~/games/.evidence/m11-fx-atlas-rebake-84-guard/k0-84.log`.
Zielordner `k0-dst` existiert danach **nicht** — es wird vor jedem Schreiben
abgebrochen; der Abbruch liegt an der Zahl, nicht am Artwork
(`scripts/m11-fx-atlas-pixel-rebake.mjs:1193`).

Kontrolllauf mit denselben Dateien **ohne** `lantern-einschlag-f0.png`
(83 Stück, derselbe Snapshot, gleiche 128er-Quellen):

```
$ node scripts/m11-fx-atlas-pixel-rebake.mjs --bake \
    --src=$HOME/tmp/m11-fx-atlas-rebake-84-guard/k0-src83 --dst=…/k0-dst83
bake: 83 Dateien → …/k0-dst83
Verstoesse: 0
rc=0
```
Log: `…/k0-83.log`. Belegt: die einzige Ursache ist die harte Zahl; mit 83
läuft der volle Bake inkl. Vertragsprüfung fehlerfrei durch (0 Verstöße).

### Dateibestand und Atlas-Slots (83 + 1 = 84)

`public/v2/fx/`: **84** PNGs. Davon sind **69** Frames im Runtime-Atlas
gebunden (`FX_SPRITE_ATLAS_TILES × FX_SPRITE_ATLAS_ROWS = 8×10 = 80` Slots,
`src/render3d/fx.ts:212-236`):

| Quelle der Zuordnung | Frames |
|---|---|
| `WEAPON_VFX_SPRITES` (12 Signatur-Flipbooks, `src/render3d/weaponsVfx.ts:419`) | 59 |
| `FX_HIT_IMPACT_BASES` (5 Basis-Einschläge, `src/render3d/fx.ts:276`) | 5 |
| `FX_HIT_IMPACT_EVO_BASES` (5 Evo-/Lantern-Einschläge, `src/render3d/fx.ts:289`) | 5 |
| **Summe Atlas-Tiles** | **69** (11 Slots frei) |

Die übrigen **15** Dateien haben (noch) keinen Slot und sind in
`docs/lanes/m11-render3d-fx-atlas-pixel.md:161` als ungebundene
Zweit-/Satelliten-Art dokumentiert:

`flail-schwung-f0..f5` (6), `lantern-orbit-aura-f0..f5` (6),
`eternal-winter-eisspitzen-f0`, `soul-beacon-aura-f0`,
`thunder-seal-kettenblitz-f0`.

Zählprobe (kein Produktcode, `~/tmp/…/k0-classify.mjs`): 84 Dateien,
69 gebundene Namen, 15 ungebunden, 0 gebundene Namen ohne Datei.

Beleg-Integrität (sha256 der Logs, 6c109efed-Stand):
    381db42c461dbbaab6b6047057a420916173f17ee7b2ce3287c5774246aa91aa  k0-84.log
    f8dc532bd83767cd1c6b908c1a001424982fc696b1f59f386085a9198ff5ad6c  k0-83.log

---

## K1 — Erwartung abgeleitet + Guard-Test (Karte #33839)

### Was geändert ist (`scripts/m11-fx-atlas-pixel-rebake.mjs`)

| vorher | nachher |
|---|---|
| `if (files.length !== 83) throw` (Zeile 1193) | `assertSnapshotMatchesRepo(files, EXPECT)` — Mengendifferenz gegen die **Dateiliste** von `--expect` (Default `public/v2/fx`) |
| Fehlertext nennt nur zwei Zahlen | Fehlertext nennt **Namen**: „1 fehlen (lantern-einschlag-f0.png), 0 überzählig“ |
| `--check` gibt es nicht | Trockenlauf: decode → `bakeRgba` → `measureRgba` → Vertrag, **ohne** mkdir/writeFileSync |
| Vertragsliste doppelt (nur Bake) | `contractBreaches(rec)` — Bake und `--check` prüfen exakt dieselben 6 Kriterien |
| `sheet-83-*` als Dateiname | `sheet-<anzahl>-*` |

Neue Exporte (reine Funktionen, Test = Vertrag):
`FX_SOURCE_DIR`, `expectedFxSources(dir)`, `sourceDiff(expected, actual)`,
`checkSourceCoverage(files, atlasNames)`, `FX_NON_ATLAS_SOURCES` (15 Einträge
mit Grund, Quelle `docs/lanes/m11-render3d-fx-atlas-pixel.md:161`).
Kein Zähl-Literal mehr im Werkzeug (Guard-Test 1 prüft per Datei-Text, dass
`!== 83` / `erwartet 83` / `sheet-83-` nicht zurückkehren).

### Guard-Test `tests/m11-fx-atlas-rebake-count.test.ts` (9 Tests)

1. `expectedFxSources()` == `readdirSync(public/v2/fx)` (abgeleitet, nicht gezählt)
   und kein hartes Zähl-Literal im Skript.
2. Jede FX-Quelle ist **entweder** im Atlas-Slot (`fxSpriteTiles` +
   `fxHitImpactTiles` + `fxHitImpactEvoTiles` aus `src/render3d/fx.ts`)
   **oder** in `FX_NON_ATLAS_SOURCES` → `unclassified == []`.
3. Neue Datei ohne Slot/Tabelle: `checkSourceCoverage([...pngs, "neue-waffe-xyz-f0.png"])`
   → genau diese Datei ist `unclassified` (der Guard-Fall, ohne Repo-Touch simuliert).
4. Kein Atlas-Slot ohne Datei (`unboundAtlas == []`) und Nicht-Atlas-Liste
   nicht veraltet (`stale == []`, jeder Grund ≥ 8 Zeichen).
5. `sourceDiff`: Snapshot ohne `lantern-einschlag-f0.png` → `missing` nennt
   genau diese Datei; vollständiger Snapshot (auch verdreht) → leerer Diff;
   überzählige Datei → `extra`.

RoL/Grün-Beleg: `~/games/.evidence/m11-fx-atlas-rebake-84-guard/k1-rot.log`
(Import `FX_SOURCE_DIR === undefined` → `TypeError: path must be string`, 0
Tests gelaufen, rc=1, Stand ohne Ableitung) und `k1-gruen.log`
(9/9 passed, rc=0).

### Laufzeit-Beleg der Ableitung (dasselbe Skript, zwei Snapshots)

| Snapshot | Ergebnis | Log |
|---|---|---|
| 84 Dateien (`~/tmp/…/k0-src`) | `bake: 84 Dateien`, `Verstoesse: 0`, rc=0, 84 PNGs geschrieben | `k1-bake84.log` |
| 83 Dateien (ohne `lantern-einschlag-f0.png`) | `Error: Quell-Snapshot weicht von … ab: 1 fehlen (lantern-einschlag-f0.png), 0 überzählig`, rc=1, **kein** dst | `k1-bake83.log` |

`npx tsc --noEmit` rc=0. `npm test`: **6052/6053 Tests grün**; einziger Fail
`tests/bundle-chunks.test.ts` (vite build `ENOTEMPTY … rmdir dist/v2/enemies`
— Aufräum-Flake unter Volllast, Einzellauf danach **3/3 grün**, kein Bezug zu
dieser Änderung: kein Produktcode angefasst).

---

## K2 — Trockenlauf `--check`, Doku, Abschluss (Karte #33840)

### Aufruf und Ergebnis

```
$ node scripts/m11-fx-atlas-pixel-rebake.mjs --check --src=$HOME/tmp/m11-fx-atlas-rebake-84-guard/k0-src
… "writes": 0, "files": 84, "expected": 84, "passed": 84, "breaches": 0, "bad": []
check (Trockenlauf, 0 Schreibzugriffe): 84/84 Dateien geprüft, 0 Verstoesse
rc=0
```

- **84/84** Dateien gelesen und durch die volle Pipeline geschickt
  (decode → Area-/Alpha-/Palette-/Despeckle-Schritte → `contractBreaches`),
  **0 Verstöße** (8 Töne, 0 halbtransparente Pixel, Luma ≤ 250, 128×128,
  0 dunkle Inseln ≤ 2 px, ≤ 8 Glints), **rc=0**.
- Derselbe Lauf gegen das Repo-Verzeichnis (`--check` ohne `--src`, also
  `public/v2/fx` selbst): 84/84, 0 Verstöße, rc=0
  (`k2-check-repo.log`). Der ausgelieferte Bestand erfüllt den Vertrag
  ebenfalls — der Pfad ist reproduzierbar.

### Kein Schreibzugriff (drei unabhängige Belege)

1. `git status --short` vor und nach dem Lauf identisch; einzige Zeile ist die
   **vorbestehende** `.opencode/board.json` (Board-Werkzeug des Hosts, vor
   dieser Lane geändert, nicht von diesem Lauf).
2. Baum-Hash von `public/v2/fx` vor/nach gleich:
   `2aba97723abd72f24dac453272f46728b5bab10f9b2a9b2b9457f8e2978cde9b`
   (sha256 über `sha256sum` aller Dateien, sortiert).
3. Beleg-Verzeichnis unverändert, obwohl `--out=$EV` übergeben wurde:
   `ls -la --time-style=full-iso` vor/nach **bytegleich** (auch die mtimes der
   vorhandenen Belege) — `--check` schreibt nicht einmal sein JSON.

Logs: `~/games/.evidence/m11-fx-atlas-rebake-84-guard/k2-vor.log`,
`k2-check84.log`, `k2-nach.log`, `k2-check-repo.log`, `k2-ev-vor.log`,
`k2-ev-nach.log`.

### Was `--check` für den nächsten Bedarf bedeutet

Ein voller Rebake aus einem Quell-Snapshot ist jetzt so prüfbar, bevor
`public/v2/fx` angefasst wird:

```
node scripts/m11-fx-atlas-pixel-rebake.mjs --check --src=<snapshot>   # muss rc=0 sein
node scripts/m11-fx-atlas-pixel-rebake.mjs --bake --src=<snapshot> --dst=public/v2/fx
```

Fehlt im Snapshot eine Datei, die im Repo liegt (oder ist eine fremde drin),
bricht der Lauf **vor dem ersten Schreiben** mit Namensliste ab
(`k1-bake83.log`).

### Abnahme dieser Lane

| Kriterium | Beleg |
|---|---|
| Skript bricht nicht mehr an einer Zahl | kein Zähl-Literal mehr; Bake nimmt 84 Dateien (`k1-bake84.log`, rc=0) |
| Erwartung abgeleitet (Dateiliste/Atlas-Tabelle) | `expectedFxSources()` == `public/v2/fx`; `checkSourceCoverage()` gegen `fxSpriteTiles`+Hit/Evo-Tiles |
| Guard-Test rot vor / grün nach | `k1-rot.log` (rc=1, keine Ableitung) → `k1-gruen.log` (9/9) |
| Guard deckt „neue FX-Datei ohne Slot“ | Test 3 (`neue-waffe-xyz-f0.png` → `unclassified`), Test 4 (Slot ohne Datei / veraltete Liste) |
| Dry-Run 84/84, rc=0, kein Schreibzugriff | `k2-check84.log`, Baum-Hash + `git status` identisch |
| `npx tsc --noEmit` rc=0 | K1 (nach Test-/Skript-Änderung), keine Produktcode-Änderung |
| `npm test` | 6052/6053 (bundle-chunks-Aufräum-Flake, Einzellauf grün) |

### Offene Punkte

1. **15 ungebundene FX-Quellen** (`FX_NON_ATLAS_SOURCES`) haben weiter keinen
   Runtime-Atlas-Slot — das ist der Binde-Bedarf aus
   `docs/lanes/m11-render3d-fx-atlas-pixel.md:161` (HIT/Satelliten rendern
   prozedural), **nicht** dieser Lane. Eine Bindung ist jetzt billiger zu
   prüfen: Slot in `fx.ts`/`weaponsVfx.ts` eintragen → Eintrag aus
   `FX_NON_ATLAS_SOURCES` löschen, Guard bleibt grün.
2. Das Werkzeug hat **keine `.d.mts`**; der Guard-Test importiert es deshalb
   mit `@ts-expect-error` (Repo-Muster, z. B.
   `tests/render3d-gegner-8typen-import.test.ts`). Wenn das Skript öfter
   von TypeScript aus benutzt wird, lohnt eine `scripts/m11-fx-atlas-pixel-rebake.d.mts`
   (fremde Datei → nicht in dieser Lane angelegt).
3. `--check` prüft den **Vertrag** der gebackenen Pixel, nicht die Optik im
   Spiel (dafür bleiben AD-/Screenshot-Gates zuständig).
