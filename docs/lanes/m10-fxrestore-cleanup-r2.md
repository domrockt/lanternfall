# Lane m10-fxrestore-cleanup-r2 — FX-Restore-Cleanup (Befund m10-lod-min-restore)

Datum: 2026-11-28 · Branch: `m10-fxrestore-cleanup-r2` · Board: #14433–#14436

## Befund

`Run.setFxRestore` / `Run.FX_RESTORE_ALPHA` waren seit der Umstellung des lod.ts-Werts
auf 0,65 (Lane m10-lod-min-restore) **wertidentische No-ops**:
`fxAlphaFor("minimal") === FX_RESTORE_ALPHA === 0.65`. Der Restore-Zweig
(`this.fxRestore > 0 && lod.level === "minimal" ? FX_RESTORE_ALPHA : fxAlphaFor(...)`)
lieferte in beiden Ästen denselben Wert — toter Code in `src/scenes/Run.ts`.

Re-Queue des verlorenen Laufs `m10-fxrestore-cleanup` (06:5x enqueued, kein run1.log,
kein Merge, Run.ts unverändert — Ancestor-Bug-Muster).

## Vorher-Beleg (K1, git 4fc40ab9 / Baseline 821ddfd7)

`grep -n 'FX_RESTORE_ALPHA|setFxRestore|fxRestore' src/scenes/Run.ts`:

```
388:    this.fxRestore = 0;
753:  static readonly FX_RESTORE_ALPHA = 0.65;
754:  private fxRestore = 0;
757:  setFxRestore(stage: number): void {
759:    if (next === this.fxRestore) return;
760:    this.fxRestore = next;
770:    const active = this.fxDampingEnabled && this.fxRestore > 0 && this.lod.level === "minimal";
771:    const a = active ? Run.FX_RESTORE_ALPHA : this.fxDampingEnabled ? fxAlphaFor(this.lod.level) : 1;
1784:        ? (this.fxRestore > 0 && this.lod.level === "minimal" ? Run.FX_RESTORE_ALPHA : fxAlphaFor(this.lod.level))
```

Weitere Referenzen: `tests/vfx-restore.test.ts:131–145` (Verdrahtungs-Checks),
`scripts/m10-vfx-restore.mjs:241–245` (setFxRestore via page.evaluate).
Vollständiger Beleg: `~/games/.evidence/m10-fxrestore-cleanup-r2/k1-grep-before.txt`.

Wertidentitäts-Test (K1): `tests/fxrestore-cleanup.test.ts` fixiert
`fxAlphaFor("minimal") === 0.65` und die monotone Kette 0.65 < 0.72 < 1.

## Änderung (K2, git ad7bdbaa)

- `src/scenes/Run.ts`: `FX_RESTORE_ALPHA`, `fxRestore`-Feld, `setFxRestore()`,
  `applyFxRestore()` und der Verbraucherzweig in der fxAlpha-Statistik entfernt;
  `this.fxRestore = 0` im Reset entfällt.
- Verbleibende FX-Pfade nutzen ausschließlich `fxAlphaFor(this.lod.level)`:
  - Licht-Alpha in `Run.setFxDamping()` (neu direkt gesetzt, vorher via applyFxRestore),
  - Licht-Alpha in `applyLod()` (unverändert),
  - `stats.fxAlpha` (Ternär auf `fxAlphaFor` reduziert).
  FX-/Partikel-Pools deckt `CombatSystem.applyFxDamping()` ab (setLod/setFxDamping
  → `fxAlphaFor`), weshalb der Frame-Loop-Aufruf von applyFxRestore redundant war.
- `tests/vfx-restore.test.ts`: Verdrahtungs-Checks auf den fxAlphaFor-Pfad umgestellt
  (inkl. `not.toContain("setAlphaScale")` in Run.ts).
- `scripts/m10-vfx-restore.mjs`: Stage-Shot prüft jetzt `stats.fxAlpha === 0.65`
  (fxAlphaFor-Pfad) statt `setFxRestore` via evaluate; Header-Kommentar aktualisiert.
- **`src/logic/lod.ts`, `src/systems/FxSystem.ts`, Balancing: unangetastet.**

## Nachher-Beleg (K3)

`grep -rn 'setFxRestore|FX_RESTORE_ALPHA|fxRestore' src/` → **0 Treffer**.
`grep -n 'fxAlphaFor(' src/scenes/Run.ts` → genau 3 Stellen (Z.748, 761, 1748).

Checks (alle rc=0, siehe `~/games/.evidence/m10-fxrestore-cleanup-r2/k2-k3-grep-after.txt`):

| Check | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| `npm test` | 249 Files / 2682 Tests, 0 fail |
| `tests/golden-frame.test.ts` | grün — Verhalten wertidentisch, **keine Divergenz** |
| `tests/fxrestore-cleanup.test.ts` | 5/5 grün |
| `tests/vfx-restore.test.ts` | grün |
| `npm run build` | rc=0 (`~/tmp/m10-fxrestore-cleanup-r2-k3-build.log`) |

## Abnahme

- ✅ `setFxRestore`/`FX_RESTORE_ALPHA`/`fxRestore`: 0 Treffer in `src/`
- ✅ tsc + Tests + Build grün
- ✅ FX-Verhalten wertidentisch belegt (Test K1: `fxAlphaFor("minimal") === 0.65`;
  golden-frame grün in K3 — identisches Verhalten, kein STOP nötig)
- ✅ keine Änderung an `lod.ts`, `FxSystem.ts` oder Balancing (`git diff --name-only`:
  nur Run.ts, beide Testdateien, Skript, Board, Doku)

## Offene Punkte

- Keine. Stufe 2 (Glows +0,1, braucht `gfx/gen-fx.ts`) bleibt als separater Bedarf
  in `.dispatch/requests.md` (siehe docs/lanes/m10-vfx-restore.md) — nicht Teil dieser Lane.
