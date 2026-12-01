# Lane m11-palette-fx-licht-gruppe (P7, 2026-12-01)

**Ziel (Dom/Claude, Entscheidung 14:30Z zu Teamchat `073dab`, Option b):** FX-Lichtfarben
bekommen in `src/palette.ts` eine Gruppe `FX_LIGHT` als Single Source of Truth —
**maximal 10 Töne**. Reine Struktur-/SSOT-Lane: **kein Rebake, keine Neubewertung der
Palette, keine Optikänderung**.

**Karten:** #32709 K1 Inventar+Vorher-Shot · #32710 K2 FX_LIGHT-Gruppe · #32711 K3 Test ·
#32712 K4 Nachher+Diff · #32713 K5 Doku+GAME.md-Satz. Board-Block #32709–#32728.

**Tabu:** `public/v2/**`, Rebakes, alle `src`-Dateien außer `palette.ts`, `GAME.md`.

---

## K1 — Inventar (Stand `f7a7129f4` + Supervisor-WIP, 2026-12-01)

### Ist-Stand in `src/palette.ts` (94 Zeilen)

grep auf `FX|LICHT|LIGHT|Licht|licht|PAL` liefert **keine** FX-/Licht-Gruppe und keine
FX-Konstante. Die Datei exportiert heute nur:

| Export | Inhalt | Zeilen |
|---|---|---|
| `PAL` | 32 Palettenfarben `as const` | 13–46 |
| `C` | sprechende Namen → Index | 49–82 |
| `ColorIndex` | Typ | 84 |
| `css(i)` / `hex(i)` | Helfer | 87–94 |

Es gibt also **0 distinkte FX-Licht-Töne als eigene Gruppe** — die Töne existieren nur
implizit als Indizes 12–22 im warmen „Licht"-Band von `PAL`. Genau diese Lücke schließt
die Lane.

### Kandidaten: warmes Licht-Band in `PAL` (11 Töne, Indizes 12–22)

Verwendungszählung = `grep -rn "C\.<name>\b" --include=*.ts src/` (Distinkt-Referenzen,
Stand Worktree):

| Idx | Name | Hex | Refs | Dateien | Rolle |
|---|---|---|---|---|---|
| 12 | candleWhite | 0xf2edd8 | 31 | 12 | UI-Text, Damage-Numbers, Lichtkern |
| 13 | lanternWhite | 0xfff8e6 | 22 | 9 | Glow-Kern (CombatSystem 7×, lights.ts 3×, chest.ts 2×) |
| 14 | emberShadow | 0x2b1410 | 7 | 3 | **Kontur/Naht/Innenraum** (chest.ts 5×) — Schatten, kein Licht |
| 15 | emberDark | 0x4d2214 | 5 | 4 | **dunkles Band** (chest.ts Holzband, Dawn-Band) — kein Licht |
| 16 | emberBrown | 0x7a331a | 11 | 4 | Material (Gegner-Sprites 6×) + **Rim-Licht** `lights.ts:327` |
| 17 | emberOrange | 0xa84a21 | 13 | 7 | Funken/Trail (CombatSystem 3×, Run 3×) |
| 18 | flame | 0xcf6b26 | 9 | 6 | Flamme/Gem-Shade, Dawn-Band |
| 19 | flameBright | 0xef9130 | 12 | 7 | Tod-Funken, Elite-Rim (`eliteRim.ts`) |
| 20 | amber | 0xffb84d | 58 | 20 | Haupt-Lichtakzent (UI 11×, Run 10×, CombatSystem 6×) |
| 21 | lantern | 0xffd77a | 66 | 20 | Laternen-Licht (UI 16×, Chest, Pickups, Lights) |
| 22 | glow | 0xffeeb0 | 17 | 7 | Glanz (pickups.ts 10×, CombatSystem 2×) |

### Entscheidung: FX_LIGHT = 9 Töne {12, 13, 16, 17, 18, 19, 20, 21, 22}

Kriterium (in `palette.ts` als Kommentar dokumentiert): **Licht-Rolle** = Glow-Kern,
Halo, Funke, Beam, Punktlicht, Rim. Ausgeschlossen bleiben 2 Töne, weil sie in der
Palette ausdrücklich **Schatten/Material** sind und nie als Licht emittieren:
`emberShadow` (14, Kontur/Naht/Innenraum) und `emberDark` (15, dunkles Holz-/Dawn-Band).
Damit bleibt 1 Platz bis zum Deckel von 10 — kein Ton wird neu erfunden, kein Hex-Wert
ändert sich; die Gruppe referenziert **nur PAL-Indizes**.

### FX-Verwendungsstellen (Auswahl, Datei:Zeile)

Licht-Rollen der Töne im FX-Pfad (nur gelesen, unverändert):
`src/systems/CombatSystem.ts:771/789/797` (lanternWhite Bögen/Kettenblitz),
`:966/976` (glow Kern), `:970/980/1082` (amber), `:1198/1202/1232` (emberOrange),
`:1336/1347` (flameBright Tod), `:514/543` (amber/candleWhite/lantern),
`src/systems/ChestSystem.ts:224/314/480` (lantern/amber Lichtstrahl),
`src/systems/DamageNumbers.ts:188/338/373` (candleWhite/amber/lantern),
`src/logic/death.ts:115/132/141/159` (amber/flameBright/glow/flame),
`src/render3d/lights.ts:327` (emberBrown Rim) + `:387 FIREFLY_LIGHT_COLOR = PAL[C.amber]`,
`src/render3d/pickups.ts:179/294` (flame/amber/lantern/lanternWhite),
`src/render3d/powerups.ts:107` (lantern/flame), `src/render3d/eliteRim.ts` (flameBright).

### Befund: FX-Licht-Farben außerhalb `palette.ts` (NICHT angefasst)

Der v2-Renderpfad (`src/render3d/**`) arbeitet mit eigenen RGB-Konstanten statt mit
`PAL`; das ist Bestand und bleibt tabu (nur `palette.ts` in dieser Lane). Beispiele:
`lights.ts:387 FIREFLY_LIGHT_COLOR = PAL[C.amber]` (sauber), dagegen
`props.ts:254 PROP_PILZ_EMISSIVE = 0x59ffe6`, `water.ts:621 MUSHROOM_MIRROR_COLOR`,
`propsGltf.ts:1207 PROP_GEROELL_LICHT = {r,g,b}`, `lights.ts:266 GLOW_SCREEN_BLEND`.
→ als Zeile in `~/games/.dispatch/requests.md` gemeldet (kein Fix in dieser Lane).

### Mess-Vorrichtung (`scripts/m11-palette-fx-licht-gruppe.mjs`)

Echter Pfad `dist/render3d/index.html?sim=bind` (Seed 90210, 1024 Gegner),
Viewport 1280×720, Screenshot nach `--wait`, Metriken lumaMean / Near-White / P02 / P98,
optional Pixeldiff gegen ein Baseline-PNG (Anteil |ΔLuma| > 2, mean|ΔLuma|, max).

**Wichtig (Befund, festgehalten vor dem Umbau):** der `?sim=bind`-Pfad tickt nach
Echtzeit. Zwei Läufe **mit identischem Code** (`before` vs `before2`, je `--wait 4000`)
differierten um **26,89 %** der Pixel > 2 Luma (mean 5,53, max 214) — das K4-Gate
≤ 0,5 % wäre damit nicht messbar. Die Probe treibt deshalb rAF mit einer virtuellen
60-Hz-Uhr (`performance.now` = 16,667 ms/Frame) und **stoppt bei absolutem Tick 420**;
alle Ticks sind deterministisch (Tick == Frame). Verifikation: zweiter Lauf gleicher
Code-Stand → **Tick 420 == 420, ΔLuma 0,00 % (mean 0,00, max 0,00)**.

### VORHER-Messung (Tick 420, Stand vor dem Umbau)

| Metrik | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` → Mesa iGPU, gültig |
| JS-Fehler | 0 |
| lumaMean | **64,34** |
| lumaP02 / lumaP98 | 10,39 / 116,68 |
| Near-White (min RGB ≥ 200) | 0,02 % |
| PNG sha256 | `cda599cf15e971d21af5b788519dea1749962bb89ff7c6230a7a01876186730a` |

Belege (nicht in git): `~/games/.evidence/m11-palette-fx-licht-gruppe/m11-palette-fx-licht-before.png`
+ `-before.json` (+ `-before2.*` als Determinismus-Beleg).
Abnahme-Bild in git: `shots/abnahme/m11-palette-fx-licht-before.png`.

---

## K2/K3 — Umbau und Test (Commits `b9abf5763`, `fbc7c2964`)

`src/palette.ts` **rein additiv** (+42 Zeilen, `git diff --stat`): `FX_LIGHT` (9 PAL-Indizes
12, 13, 16, 17, 18, 19, 20, 21, 22), `FX_LIGHT_MAX = 10`, Typ `FxLightIndex`. `PAL` und `C`
bytegleich (kein Hex-Wert angefasst), keine neuen Funktionen, kein Import in andere Dateien
→ kein Renderpfad berührt. `npx tsc --noEmit` rc=0.

`tests/palette-fx-licht-gruppe.test.ts` pinnt (a) Existenz/≤10, (b) gültige, eindeutige
PAL-Indizes mit echtem 0xRRGGBB, (c) Quell-Pin „kein Hex-Token außerhalb des PAL-Blocks"
(**negativ geprüft**: eingefügtes `0xff00ff` wird erkannt), (d) Rollen-Pin 12/13/16–22,
14/15 nicht enthalten. `tests/palette-compliance.test.ts` unverändert; zusammen 20/20 grün.

## K4 — NACHHER-Messung (Tick 420, gleicher Stand + Umbau)

| Metrik | VORHER | NACHHER | Gate |
|---|---|---|---|
| Tick / Frames | 420 / 420 | 420 / 420 | gleich |
| lumaMean | 64,34 | **64,34** | ±0,5 → PASS |
| Anteil Pixel \|ΔLuma\| > 2 | – | **0,00 %** | ≤ 0,5 % → PASS |
| mean \|ΔLuma\| / max | – | **0,00 / 0,00** | – |
| PNG sha256 | `cda599cf…186730a` | `cda599cf…186730a` | **bytegleich** |
| Renderer | Mesa Intel (RPL-S) | Mesa Intel (RPL-S) | gültig (kein SwiftShader) |
| JS-Fehler | 0 | **0** | PASS |
| `npx tsc --noEmit` | rc=0 | rc=0 | PASS |
| `npm run build` | – | **rc=0** | PASS |
| `npm test` | – | **536 Dateien / 5656 Tests grün, rc=0** | PASS |

Ergebnis: **Optik unverändert (bitgleich)** — wie erwartet, weil die Änderung rein deklarativ
ist und von keinem Codepfad gelesen wird. Belege (nicht in git):
`~/games/.evidence/m11-palette-fx-licht-gruppe/m11-palette-fx-licht-{before,after}.png|.json`
(+ `-before2.*` als Determinismus-Beleg). Abnahme-Bilder in git:
`shots/abnahme/m11-palette-fx-licht-before.png`, `…-after.png`.

---

## K5 — GAME.md-Satz zur Übernahme beim Merge

Beim Merge in `GAME.md` (Abschnitt „Einheitliche Palette", heute Zeilen 93–94) einzusetzen —
**1–2 Zeilen, wörtlich übernehmbar**:

> **FX-Licht** (Glow-Kern, Halo, Funke, Beam, Punktlicht, Rim) nutzt ausschließlich die
> Gruppe `FX_LIGHT` in `src/palette.ts` — maximal 10 Töne als PAL-Indizes (aktuell 9:
> 12/13/16–22; 14/15 sind Schatten-/Materialtöne). Kein Rebake, kein Tuning: neue
> FX-Licht-Farben nur über diese Gruppe.

## Offene Punkte / Befunde (nicht gefixt, bewusst)

1. **v2-Pfad ist nicht PAL-/FX_LIGHT-gebunden.** `src/render3d/**` führt eigene
   RGB-Konstanten: `props.ts:254 PROP_PILZ_EMISSIVE=0x59ffe6`, `water.ts:621
   MUSHROOM_MIRROR_COLOR`, `propsGltf.ts:1207 PROP_GEROELL_LICHT={3.2,3.5,3.9}`,
   `lights.ts:266 GLOW_SCREEN_BLEND`; sauber dagegen `lights.ts:387
   FIREFLY_LIGHT_COLOR = PAL[C.amber]`. Ein v2-SSOT wäre eine eigene Lane (diese Dateien
   sind hier tabu). Zeile in `~/.dispatch/requests.md` (2026-12-01T15:20Z).
2. **Nutzung nachziehen (Folgekarte).** `FX_LIGHT` ist SSOT, aber die v1-Aufrufstellen
   (CombatSystem/ChestSystem/DamageNumbers/death.ts/render3d-lights/pickups) referenzieren
   weiterhin `PAL[C.x]` direkt. Ein Umstellen auf `FX_LIGHT` ist Verhaltens-null, berührt aber
   fremde Dateien → nicht in dieser Lane.
3. **Mess-Vorrichtung:** `?sim=bind` ist ohne Uhr-Stopp **nicht** diff-fähig (26,89 % der
   Pixel streuten zwischen zwei Läufen desselben Codes). Wer künftig „Optik unverändert"
   belegen will, muss den Tick fixieren (`--frames`, virtuelle 60-Hz-Uhr in
   `scripts/m11-palette-fx-licht-gruppe.mjs`).

## Bilanz

- Ein Commit je Karte: `f7f2d8be1` (K1) · `b9abf5763` (K2) · `fbc7c2964` (K3) · `6a7a75167` (K4).
- `src/palette.ts` +42 Zeilen additiv, `PAL`/`C` unverändert; nur 1 src-Datei angefasst
  (Briefing-Tabu eingehalten: kein `public/v2/**`, kein Rebake, `GAME.md` unverändert).
- Optik **bitgleich** (PNG-sha256 identisch), alle Gates grün.
