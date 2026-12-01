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
