# Lane m11-fx-light-pickups-chest (2026-12-01)

**Auftrag (Folgepunkt 2 aus `docs/lanes/m11-palette-fx-licht-gruppe.md`):** `FX_LIGHT`
in `src/palette.ts` ist SSOT für FX-Lichtfarben, aber die v1-Aufrufstellen lesen weiter
`PAL[C.x]` direkt. Diese Lane zieht **zwei claim-freie Dateien** nach:
`src/render3d/pickups.ts` (Glut/Glint/Sparkle-Pfade) und `src/systems/ChestSystem.ts`
(Truhen-Glow). **Verhaltens-null:** kein Farbwert ändert sich, nur die Quelle.

**Tabu (eingehalten):** `src/palette.ts`, `src/render3d/{water,lights,post,props,propsGltf,
terrain,billboards,worldfield,fx}.ts`, `src/scenes/Run.ts`, `public/v2/**`.

**Karten:** #32954 K0 · #32955 K1 · #32956 K2 · #32957 K3 · #32958 K4.

---

## K0 — VERIFY-FIRST: welche Stelle ist wirklich FX-Licht?

Regel (aus der Palette-Lane, unverändert): **FX-Licht** = emittierende Rolle — Glow-Kern,
Halo, Funke/Sparkle, Glint/Rim, Punktlicht, Beam. **Kein FX-Licht** = Albedo/Material,
Toon-Facette, Schattenstufe, UI-Text. `FX_LIGHT` = 9 Indizes
`[12 candleWhite, 13 lanternWhite, 16 emberBrown, 17 emberOrange, 18 flame,
19 flameBright, 20 amber, 21 lantern, 22 glow]` (`src/palette.ts:100-110`, PAL/C bytegleich).

Zusatz-Befund für `pickups.ts` (relevant für die Abgrenzung): der Pickup-Shader definiert
emissive **technisch** als `step(0.9, max(c.r,c.g,c.b))` (`pickups.ts:352`). Damit leuchten
auch Gold-/Amber-**Körper** (lantern/amber) — das ist eine Nebenwirkung der Helligkeit, keine
Licht-Rolle. K0 folgt der **Rolle** (Briefing: „Glut/Glint/Sparkle"), nicht der Shader-Zufälligkeit;
die Körper bleiben Albedo, damit die Elite-Körperfarbe nicht als „Licht" umetikettiert wird.

### `src/render3d/pickups.ts` — 31 Code-Referenzen auf `C.x`, davon 15 FX-Licht

| Datei:Zeile | Code (Ist) | Rolle laut Code/Kommentar | FX_LIGHT? |
|---|---|---|---|
| pickups.ts:178 | `const light = C.glow` | „Glow (0xffeeb0, emissive)" — Lichtfacette | **JA** → glow (22) |
| pickups.ts:181 | `const sparkle = C.candleWhite` | „blinkender Glanz (Shader-Duty)" | **JA** → candleWhite (12) |
| pickups.ts:210 | `P(15, top - 2, C.glow, 1)` | Glow-Halo (Kappe über Spitze) | **JA** → glow |
| pickups.ts:211 | `P(14, top - 1, C.glow, 3)` | Glow-Halo | **JA** → glow |
| pickups.ts:212 | `P(4, top + 10, C.glow, 1)` | Glow-Halo, linke Kante | **JA** → glow |
| pickups.ts:213 | `P(26, top + 10, C.glow, 1)` | Glow-Halo, rechte Kante | **JA** → glow |
| pickups.ts:214 | `P(9, top + 15, C.glow, 1)` | Glow-Halo | **JA** → glow |
| pickups.ts:215 | `P(21, top + 15, C.glow, 1)` | Glow-Halo | **JA** → glow |
| pickups.ts:216 | `P(14, top + 21, C.glow, 2)` | „Glut direkt unter der Spitze" | **JA** → glow |
| pickups.ts:225 | `const glow = C.glow` | „Laternen-Kern/Glasring (emissive)" | **JA** → glow |
| pickups.ts:226 | `const flame = C.flameBright` | Deckel-**Flamme** des Herz-Laternerls | **JA** → flameBright (19) |
| pickups.ts:227 | `const white = C.lanternWhite` | „Rim-Glints" | **JA** → lanternWhite (13) |
| pickups.ts:292 | `drawGem(ctx, 0, C.bone, C.boneLight, C.fogBlue, C.candleWhite)` | Arg 4 = `sparkle` | **JA** → candleWhite |
| pickups.ts:294 | `drawGem(ctx, 32, C.amber, C.lantern, C.flame, C.lanternWhite)` | Arg 4 = `sparkle` (Args 1–3 Albedo) | **JA** → lanternWhite |
| pickups.ts:296 | `drawGem(ctx, 64, C.crimson, C.hotRed, C.blood, C.candleWhite)` | Arg 4 = `sparkle` | **JA** → candleWhite |

Weitere bewusste Ausnahme (bzw. Klarstellung, beide vom Reviewer benannt):

- `pickups.ts:283 P(6, top, hot, 4)` — **Flammenspitze** des Herz-Laternerls, `hot =
  C.hotRed` (26): hotRed ist **nicht** in `FX_LIGHT` (dunkler Körper-Highlight-Ton, nicht
  im Licht-Band) und dieselbe Variable malt den Körper-Highlight (`:249`) — bleibt `C.x`.
- `pickups.ts:205 const light = halo` — die Toon-Lichtfacette des Elite-Gems wird aus
  `FX_LIGHT` gespeist. Sie ist **kein** Materialton: der Code nannte sie „Glow
  (0xffeeb0, emissive)" und es ist exakt der Halo-Ton derselben Zelle (eine Quelle statt
  zwei Lookups). Bitgleich, weil `halo` derselbe Index ist.

Bewusst **NICHT** umgestellt (Albedo/Toon, bleibt `C.x`):
`:177 body=C.lantern` (Elite-Körper), `:179 shade=C.flame` („Flame-Schatten"-Facette),
`:180 deep=C.emberOrange` (untere Spitze), `:221 body=C.crimson`, `:222 hot=C.hotRed`
(Toon-Lichtstufe des Körpers), `:223 mid=C.emberOrange`, `:224 dark=C.blood`,
`drawGem`-Argumente 1–3 (`body`/`light`/`shade` = Facetten: bone/boneLight/fogBlue,
amber/lantern/flame, crimson/hotRed/blood). Das sind Material-/Facettenfarben, keine
Licht-Rolle — und ein Umstellen würde die Palette-Absicht „Körperfarbe" verwischen.

### `src/systems/ChestSystem.ts` — 3 Stellen mit `PAL[C.x]`, alle FX-Licht

| Datei:Zeile | Code (Ist) | Rolle | FX_LIGHT? |
|---|---|---|---|
| ChestSystem.ts:224 | `.setTint(PAL[C.lantern])` | Randpfeil, `BlendModes.ADD` (Leuchtpfeil) | **JA** → lantern (21) |
| ChestSystem.ts:314 | `.setTint(PAL[C.amber])` | Truhen-Glow auf `light_radius`, `ADD` | **JA** → amber (20) |
| ChestSystem.ts:480 | `.setTint(spec.kind === "spark" ? PAL[C.lantern] : PAL[C.amber])` | Funken-Burst (spark = `ADD`); coin = amber-Burst | **JA** → lantern / amber |

Keine weiteren `PAL`-Treffer in der Datei (`grep -n PAL` → nur Import + diese 3 Zeilen).

### Zielwerte (numerisch, Vorher == Nachher)

| Ton | FX_LIGHT-Slot | PAL-Index | Int | Hex |
|---|---|---|---|---|
| candleWhite | 0 | 12 | 15920600 | `0xf2edd8` |
| lanternWhite | 1 | 13 | 16775398 | `0xfff8e6` |
| flameBright | 5 | 19 | 15700272 | `0xef9130` |
| amber | 6 | 20 | 16758861 | `0xffb84d` |
| lantern | 7 | 21 | 16766842 | `0xffd77a` |
| glow | 8 | 22 | 16772784 | `0xffeeb0` |

### Umsetzungsmuster (ohne `palette.ts` anzufassen)

`src/palette.ts` (in dieser Lane tabu) exportiert **keine Namenssicht** auf `FX_LIGHT`.
Deshalb steht in beiden Dateien derselbe 8-Zeilen-Helfer:

```ts
type FxLightName = { [K in keyof typeof C]: (typeof C)[K] extends FxLightIndex ? K : never }[keyof typeof C];
function fxLight(name: FxLightName): number {
  const slot = (FX_LIGHT as readonly number[]).indexOf(C[name]);
  if (slot < 0) throw new Error(`FX_LIGHT: "${name}" ist kein FX-Licht-Ton`);
  return FX_LIGHT[slot];
}
```

- Der **Wert kommt aus `FX_LIGHT`** (Rückgabe ist `FX_LIGHT[slot]`, nicht `PAL[...]`).
- Ein Ton außerhalb der Gruppe ist ein **Typfehler** (Mapping-Typ über `FxLightIndex`) —
  die Umstellung kann nicht stillschweigend auf Nicht-Licht-Farben ausweiten.
- Kein Duplikat der Farbwerte, keine neue Farbe, kein Hex-Token außerhalb `palette.ts`.
- Duplikat des Helfers in zwei Dateien ist bewusst: `palette.ts` ist tabu und ein
  gemeinsames Modul wäre eine dritte, nicht geclaimte Datei (Folgeauftrag: Namenssicht in
  `palette.ts` exportieren, dann Helfer löschen).

---

## K3a — VORHER-Messung (vor jeder Code-Änderung, Stand `dc62168b5`)

Probe = `scripts/m11-palette-fx-licht-gruppe.mjs` (Vorlage der Palette-Lane, unverändert;
Tick-Stopp 420 == absoluter rAF-Frame, virtuelle 60-Hz-Uhr), echter Pfad
`dist/render3d/index.html?sim=bind`, Viewport 1280×720. **Kein** FPS/Realtime → ohne flock.

| Metrik | vorher | vorher2 (Determinismus) |
|---|---|---|
| Tick / Frames | 420 / 420 | 420 / 420 |
| lumaMean | 64,34 | 64,34 |
| PNG sha256 | `cda599cf15e971d21af5b788519dea1749962bb89ff7c6230a7a01876186730a` | **identisch** |
| Renderer | Mesa Intel (RPL-S) — gültig | dito |
| JS-Fehler | 0 | 0 |
| Sim-State | 1024 Gegner, Player (72.24, 65.40) | dito |

Zwei Läufe mit identischem Code ⇒ **bytegleich**: die Probe ist diff-fähig (Gate
mean|ΔLuma| ≤ 2 / Anteil > 2 Luma ≤ 0,5 %). Belege:
`~/games/.evidence/m11-fx-light-pickups-chest/m11-palette-fx-licht-{vorher,vorher2}.{png,json}`.
`npm run build` vorher: rc=0 (`~/tmp/m11-fx-light-pickups-chest/build-before.log`).

---

## K1/K2 — Umstellung (Commits `5a4cb0d5a`, `da7491e03`)

`src/render3d/pickups.ts` (K1): `fxLightIndex(name)` + 11 Stellen umgestellt —
`halo`/`light` = glow, `sparkle` = candleWhite, Herz `glow`, `flame` =
flameBright, `white` = lanternWhite, 3× Sparkle-Argument der Atlas-Zellen.
Elite-Gem-Halo nutzt jetzt den einen lokalen `halo` statt 7 Einzel-Lookups
(gleicher Ton, gleiche Pixel). Albedo/Toon-Facetten unverändert `C.x`
(body/hot/mid/dark/shade/deep + `drawGem`-Argumente 1–3).

`src/systems/ChestSystem.ts` (K2): 3 Tints — Randpfeil `PAL[fxLightIndex("lantern")]`,
Truhen-Glow `PAL[fxLightIndex("amber")]`, Burst
`spark ? lantern : amber`. `grep "PAL\[C\."` in der Datei: **0** Treffer im Code.

Keine Änderung an `src/palette.ts` (`git diff --stat` dieser Lane: nur
pickups.ts, ChestSystem.ts, Test, Doku). `npx tsc --noEmit` nach K1 und K2: rc=0.
Pins grün: `render3d-pickups-{sparkle-tor,bind,wiring}` + `palette-fx-licht-gruppe`
= 32/32; `chest-arrow`/`chest-spawn-fair`/`sim-boss-chest-bind` = 28/28.

---

## K3 — NACHHER-Beleg (Bitgleichheit)

`npm run build` nachher rc=0 (`~/tmp/m11-fx-light-pickups-chest/build-after.log`);
Kontrolle, dass der Build die Änderung **enthält**: `grep -l "ist kein FX-Licht-Ton"`
trifft `dist/render3d/assets/render3d-*.js` **und** `dist/assets/Run-*.js`
(Build 16:35:04 nach den Src-Edits 16:31:54/16:33:12 — kein stale dist).

| Metrik | VORHER | NACHHER | Gate |
|---|---|---|---|
| Tick / Frames | 420 / 420 | 420 / 420 | gleich |
| PNG sha256 | `cda599cf…186730a` | **`cda599cf…186730a`** | **bytegleich** |
| Anteil Pixel \|ΔLuma\| > 2 | – | **0,00 %** | ≤ 0,5 % → PASS |
| mean \|ΔLuma\| | – | **0,00** | ±0,5 → PASS |
| Renderer | Mesa Intel (RPL-S) | Mesa Intel (RPL-S) | gültig (kein SwiftShader) |
| JS-Fehler | 0 | **0** | PASS |
| Sim-State | 1024 Gegner, Player (72.24, 65.40) | identisch | deterministisch |

**Grenze der Probe, ehrlich:** die Szenen-Probe (`?sim=bind`) zeigt den v2-Pfad;
`pickups.ts` ist darin nur sichtbar, wenn Gems im Bild liegen, und `ChestSystem.ts`
ist v1 (Phaser, nicht im v2-Scene). Darum zusätzlich zwei stellegenaue Readbacks:

1. **Pickup-Atlas (echter Code, Canvas-Stub)** — `tests/fx-light-pickups-chest.test.ts`
   baut den Atlas mit `makePickupAtlasTexture()` und sammelt jede `fillStyle`-
   Zuweisung: Farbmenge = exakt die 14 Palette-Ints der 5 Zellen, deterministisch,
   enthält glow/candleWhite/lanternWhite/flameBright. (Bitgleich, weil die Ints
   identisch sind — der Shader liest nur diese Textur.)
2. **ChestSystem-Tints (echter Int)** — dieselbe Testdatei liest die Ints, die in
   `setTint` gehen: lantern **16766842** (`0xffd77a`), amber **16758861** (`0xffb84d`)
   — identisch zu `PAL[C.lantern]`/`PAL[C.amber]` vorher.

Messwerte je Stelle als JSON (Testnamen tragen die gemessenen Werte):
`~/games/.evidence/m11-fx-light-pickups-chest/fx-light-consumers.json`
(`vitest --reporter=json`), 6/6 Messwert-Zeilen:

| Ton | FX_LIGHT-Index | Int | Hex |
|---|---|---|---|
| candleWhite | 12 | 15920600 | `0xf2edd8` |
| lanternWhite | 13 | 16775398 | `0xfff8e6` |
| flameBright | 19 | 15700272 | `0xef9130` |
| amber | 20 | 16758861 | `0xffb84d` |
| lantern | 21 | 16766842 | `0xffd77a` |
| glow | 22 | 16772784 | `0xffeeb0` |

---

## K4 — Test + Gates

`tests/fx-light-pickups-chest.test.ts` (19 Tests) pinnt:

- **Werte:** `fxLightIndex()` liefert bitgleich den alten Index (12/13/19/20/21/22)
  und `PAL[...]` den alten Int; die 6 Messwert-Zeilen tragen die gemessenen Zahlen
  im Testnamen (JSON-Beleg s. o.). Chest-Tints 16766842 / 16758861.
- **Quelle:** `pickups.ts` bündelt alle 15 FX-Licht-Referenzen in 8 `fxLightIndex(...)`-Aufrufen (6 Rollen) und
  **keine** direkte Referenz mehr auf `C.glow`/`C.candleWhite`/`C.lanternWhite`/
  `C.flameBright` (Kommentare werden vorher entfernt — Doc-Prosa zählt nicht);
  `ChestSystem.ts` hat **0** `PAL[C.` im Code und genau 4 `PAL[fxLightIndex(`.
- **Gegenprobe Albedo:** die bewusst belassenen Stellen (`C.lantern`-Körper,
  `C.flame`-Facette, `C.emberOrange`-Spitze, `C.crimson`/`C.hotRed`) sind gepinnt —
  ein versehentliches Mit-Umstellen fällt auf.
- **Atlas-Readback (2 Pins):** `makePickupAtlasTexture()` mit Canvas-Stub →
  (a) Farbmenge = exakt die 14 Palette-Ints der 5 Zellen, nur PAL-Farben;
  (b) **eingefrorene Farbsequenz**: 532 `fillStyle`-Zuweisungen, sha256
  `93154051dc4dece95a0c38a06d506b7452f9fc28992857a8c701f0ffdf44a16a` — pinnt
  Reihenfolge **und** Pixel-Operationen (Reviewer S3: eine reine Mengen-Prüfung würde
  vertauschte Töne oder geänderte Geometrie nicht sehen).
- **Palette unangetastet (literal):** alle 32 PAL-Töne als Hex-String gepinnt plus
  `Object.values(C)` = 0…31 (Reviewer S2: der alte `PAL[index] vs PAL[C[name]]`-Vergleich
  war tautologisch), `FX_LIGHT ≤ 10`.
- **Helfer-Drift (Reviewer S4):** `helperBlock()` extrahiert `type FxLightName` +
  `fxLightIndex()` aus beiden Dateien und vergleicht sie byte-gleich — die zwei Kopien
  können bis zur Namenssicht in `palette.ts` nicht auseinanderlaufen.

| Gate | Ergebnis |
|---|---|
| `npx vitest run tests/fx-light-pickups-chest.test.ts` | **19/19 grün** |
| `npx tsc --noEmit` | **rc=0** |
| `npm run build` | **rc=0** (`build-after.log`) |
| `npm test` | **541 Dateien / 5733 Tests grün, rc=0** (K4-Stand, `test-k4b.log`) |
| Reviewer (Subagent) | **PASS Code-Diff**, 4 Auflagen (S2–S4, N5) im K4-Commit umgesetzt |

**Reviewer-Urteil (Subagent, Diff-fokussiert):** Code-Diff inhaltlich PASS —
`git diff --word-diff` zeigt ausschließlich Identifier, kein Zahlen-/Geometrie-Token;
Typbeweis: `fxLightIndex("glow"/"lantern"/"emberBrown")` ok, `("ink"/"emberShadow"/
"emberDark")` = Typfehler; Tabu-Dateien 0 Diff-Zeilen; keine Allokation im Frame
(`indexOf` auf 9 Elementen, `throw` nur im Fehlerfall, Aufrufe nur bei Atlas-Bau/
Truhen-Spawn/Burst). Umgesetzt: S2 (PAL literal), S3 (Sequenz-Hash), S4
(Helfer-Bytegleichheit), N5 (Pins auf `*_CODE`, Kommentare gestrippt), N9 (Atlas-
Kommentar „4 Zellen" → 5). Offen gelassen (dokumentiert): N6 (`codeOnly` ist ein
einfacher Stripper — in diesen zwei Dateien unkritisch; ein AST-basierter Check wäre
eine eigene Karte).

## Restliste — weitere `PAL[C.x]`-Aufrufstellen (nächster Job)

Nicht in dieser Lane (fremde Claims, in `m11-palette-fx-licht-gruppe.md` K1
inventarisiert): `src/systems/CombatSystem.ts` (771/789/797 lanternWhite,
966/976 glow, 970/980/1082 amber, 1198/1202/1232 emberOrange, 1336/1347
flameBright, 514/543), `src/systems/DamageNumbers.ts` (188/338/373),
`src/logic/death.ts` (115/132/141/159), `src/render3d/lights.ts` (327/387),
`src/render3d/powerups.ts` (107), `src/render3d/eliteRim.ts` (flameBright).
Muster dafür: identischer `fxLightIndex()`-Helfer; **besser**: Namenssicht in
`palette.ts` exportieren (z. B. `FX = { glow: PAL[FX_LIGHT[8]], … }`), dann
entfallen die lokalen Helfer-Duplikate.

## Bilanz

- Ein Commit je Karte: `4e928364a` (K0) · `5a4cb0d5a` (K1) · `da7491e03` (K2) ·
  `2d83dc318` (K3) · K4 = dieser Commit.
- Angefasst: `src/render3d/pickups.ts`, `src/systems/ChestSystem.ts`,
  `tests/fx-light-pickups-chest.test.ts`, diese Doku. **`src/palette.ts` unverändert**
  (kein Hex, keine neue Farbe, kein neuer Export).
- Ergebnis: **optisch bitgleich** (PNG-sha256 identisch, Atlas-Farbmenge und
  Tint-Ints identisch) — nur die Quelle der FX-Lichtfarben ist jetzt `FX_LIGHT`.
- 2 Fix-Iterationen nicht ausgeschöpft (0 nötig); offene Punkte: Helfer-Duplikat
  (Folgeauftrag Namenssicht in `palette.ts`), Restliste oben.
