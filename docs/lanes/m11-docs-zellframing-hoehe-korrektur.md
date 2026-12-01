# Lane m11-docs-zellframing-hoehe-korrektur — Doku gegen den gemergten Stand

**Ziel:** Die Doku der bereits gemergten Lane `m11-assets-zellframing-hoehe-top6`
(`docs/lanes/m11-assets-zellframing-hoehe-top6.md`) enthaelt drei Aussagen, die gegen den
gemergten Stand falsch sind (Korrektur-Meldung 2026-12-01 05:3xZ):

1. „Figuren 15–24 % zu klein“ ist kein gueltiger Ist-Stand — der Renderer kompensiert bereits.
2. Testzahl ist **31** (1 + 6×5), nicht 37.
3. Die „Ziel-Quad-Hoehen“-Tabelle ist gegen den gemergten Renderer ungueltig (Doppelkompensation).

**Bereich:** reine Doku-Lane. Kein Code, kein Test, kein Asset. Einzige geaenderte Datei:
`docs/lanes/m11-assets-zellframing-hoehe-top6.md` (+ diese Lane-Doku + `.lane-done`).

## K1 Selbst verifiziert (2026-12-01) — #30381

Nicht abgeschrieben, sondern im Worktree gelesen (`/home/ai/games/lf-lanes/m11-docs-zellframing-hoehe-korrektur`,
Basis `a63fa37e`). Belege:

**a) Kompensationsformel im Renderer**

```
$ grep -n "ENEMY_ENVELOPE_TARGET_FACTOR\|enemyBillboardHeightM" src/render3d/billboards.ts
531:export const ENEMY_ENVELOPE_TARGET_FACTOR = 1.06;
535:  return classHeightM * ENEMY_ENVELOPE_TARGET_FACTOR;
546:export function enemyBillboardHeightM(classHeightM: number, contentFill: number): number {
567:  return (quadHeightM * fill) / ENEMY_ENVELOPE_TARGET_FACTOR;
1195:    return enemyBillboardHeightM(hClass, this.contentFillForType(type));
```

Gelesen: `src/render3d/billboards.ts:531` (`ENEMY_ENVELOPE_TARGET_FACTOR = 1.06`),
`:534-536` (`enemyEnvelopeHeightM(h) = h * 1.06`), `:546-551`
(`enemyBillboardHeightM(classHeight, fill) = envelope / fill` → **1,06 * classHeightM / fill**),
Aufruf im Produktionspfad `billboards.ts:1195`. Kommentar `:512-530` begruendet den Faktor
1,06 (Zielmitte 7 % bei 1,1 m, gemessene Quad-Projektion 6,61 %).

**b) `setInstanceOverride` umgeht genau diesen Pfad**

```
$ grep -n "InstanceOverride\|instanceOverride" src/render3d/billboards.ts
132:export interface BillboardInstanceOverride {      (Feld h?: number, ":139 Optionale Hoehe")
925:  private instanceOverride: BillboardInstanceOverride[] | null = null;
1019:      setInstanceOverride: (list: BillboardInstanceOverride[] | null) => {
1294:    if (this.instanceOverride) {
1379:  private writeOverrideInstances(list: BillboardInstanceOverride[], time: number): void {
```

Gelesen: `:1019-1020` speichert die Liste; `:1379`/`:1395`
`let h = this.billboardHeightFor(type, o.h);` → `:1190` `private billboardHeightFor(type,
explicitH?)` → **`:1192` `if (explicitH !== undefined) return explicitH;`** (Rueckkehr VOR
`:1195`). Das Messskript uebergibt `h` explizit:
`scripts/m11-zellframing-hoehe.mjs:254` (`B.setInstanceOverride([{ … h }])`, `h` aus
`messeTyp().worldHeightMAlt`, `:538`) und `:371` (Szene-Shot, `h: hs[i]`). Damit ist der
Kompensationspfad `:1195` in der `--ingame`-Messung **nie** betreten.

**c) Testzahl per Testrunner**

```
$ npx vitest run tests/render3d-zellframing-hoehe-top6.test.ts
 Test Files  1 passed (1)
      Tests  31 passed (31)
   Duration  727ms
```

31 = 1 Sammel-Test („deckt genau die 6 Lane-Typen ab“, Testdatei `:92`) + 5 Pruefungen je Typ
(`describe(typ)` ab `:97`: Struktur :101, (c) Rest-Keys :109, (a) worldHeightM==HEIGHT_BY_CLASS
:113, Zellfuellung :120, (b) Quad/Faktor :130) → **1 + 6×5 = 31**. Die „37“ im damaligen
Commit-Text war eine Fehlzaehlung; die Testdatei ist unveraendert.

**Folgerung (verbindlich fuer K2):** Sichtbare Silhouette auf main = `1,06 × classHeightM`
(~+6 % ueber Soll, gewollt). Die −15 … −24 % aus K4 sind der Stand **vor** Merge `7f8ce392`
(Bypass-Pfad), kein Ist-Stand.

## K2 Doku umgeschrieben (2026-12-01) — #30382, Commit `5fd2c2e7`

Geaenderte Datei: **nur** `docs/lanes/m11-assets-zellframing-hoehe-top6.md`
(`git diff --stat a63fa37e..HEAD` → 2 Doku-Dateien, 0 Code/Test/Asset).

### Vorher → Nachher (die drei falschen Aussagen)

| # | Vorher (Stand nach Merge) | Nachher (belegt) |
|---|---|---|
| 1 | K4: „Im heutigen Renderpfad ist die sichtbare Figur **15–24 % zu klein**“; K5: „Figuren 15–24 % zu klein“; „Offener Punkt: bis zum Merge rendert das Spiel 15–24 % zu klein“ | „Messstand **VOR Merge `7f8ce392`**, Messpfad umgeht den Kompensationspfad“ (`billboards.ts:1019`/`:1395`/`:1192` vs. `:1195`); auf main: Silhouette = `1,06 * classHeightM` ≈ **+6 %, gewollt** (`billboards.ts:531`, `:546-551`, Test `render3d-gegner-klassenband.test.ts:126`) |
| 2 | K3/K5/Checkliste: „37 Tests“, „37/37“ | **31 Tests** (1 + 6×5), `npx vitest run …` → `Tests 31 passed (31)` |
| 3 | Tabellen „Uebergebene Soll-Quad-Hoehen“ (1,449/1,371/1,504/1,288/1,260/1,885) und „Ziel-Quad-Hoehen“ (1,531/1,433/1,533/1,330/1,233/2,073) | beide **gestrichen**; Ersatz: „Quad = `1,06 * classHeightM / contentFill`, sichtbare Huellkurve = `1,06 * classHeightM` — der +6-%-Faktor ist gewollt“ (`billboards.ts:531`, `:546-551`, `:1195`) |

Zusatz: K4-Tabelle auf die gueltige historische Messung reduziert (Soll / Figur / Delta),
Kopf-Banner + Fussnote zur AD-Abnahme (die AD-Zahlen „+15–24 %“ beziehen sich auf die
Bypass-Bildpaare, nicht auf main), neuer Abschnitt **„Korrektur 2026-12-01“** mit allen
Belegstellen.

### Weiter gueltig (unveraendert stehen gelassen)

- `sheet.json` ist **nicht** der Renderpfad (`HEIGHT_BY_CLASS` aus `SHEET_CLASSES`/
  `REAL_CLASSES`, `billboards.ts:506-509`) — K2-Befund.
- PNG-/BBox-Messung per ImageMagick als unabhaengige zweite Implementierung bestaetigt
  (skeleton 77, golem 81.5, cultist 82 px) — K1-Gegenprobe.

## K3 Abschluss (2026-12-01) — #30383

- Doku-Note mit Belegstellen: Abschnitt „Korrektur 2026-12-01“ in
  `docs/lanes/m11-assets-zellframing-hoehe-top6.md` (jede Ersatzaussage mit Datei:Zeile bzw.
  Testlauf) + Protokoll oben (K1).
- `.lane-done` gesetzt.
- Kontrollen: `grep -n "37 Tests\|37/37"` in beiden Doku-Dateien → kein Treffer (rc=1);
  `git diff --stat a63fa37e..HEAD` → ausschliesslich `docs/lanes/*.md`.
- Hinweis fuer den Disponenten: Board-Karte **#30259** (todo, „… Doku-Korrektur: Ist-Stand ist
  +6 % …“) beschreibt denselben Auftrag, liegt aber ausserhalb meines reservierten Blocks
  (#30381-#30400) — nicht angefasst; dieser Auftrag ist mit #30381-#30383 erledigt.
