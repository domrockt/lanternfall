# Lane m10-golden-frame-rebaseline-r4 — Golden-Frame-Schranke nach der Merge-Welle fx-medium-cap / fps-pacing-fix / ground-chunk-tex-dup (2026-11-28)

## Auftrag
Golden-Frame-Schranke nach der anstehenden Merge-Welle (**fx-medium-cap** `2d56e4a9`:
FxSystem/quality/config; **fps-pacing-fix** `329b58d6`: Run/main/fps-cap;
**ground-chunk-tex-dup** `b5cb3c6b`: GroundRenderer) wieder scharf stellen — etabliertes
Sicherungs-Muster (r2 16:38, r3 `docs/lanes/m10-golden-frame-rebaseline-r3.md`).
Bewusst: nur diese drei after-Merges als Grundlage — spätere Merges = r5.
**Keine src-Änderung.** Karten: #14497 (K1 Verdict), #14498/#14499 (K2/K3, bedingt),
#14500 (K4 Doku).

## Ergebnis: KEINE Divergenz — Schranke bleibt scharf, keine Rebaseline, kein Regress

Guard-Lauf **ohne** `--write-baseline` gegen die Baseline (`baselineAt: 761f274a`,
Rebaseline-Commit #12854, Capture-Stand `213b8494`), Worktree-HEAD `56d2f5da`
(Branch `m10-golden-frame-rebaseline-r4`), dist neu gebaut (ensureBuild):

```
node scripts/m10-golden-frame.mjs        # 3 Seeds × 2 Läufe × 600 Ticks, mira, dist-Build
```

| Seed | Hash (ist = Baseline) | matchesBaseline | lastMark (Tick 600) |
|---|---|---|---|
| 101 | `9d3f3b2aff8461fc` | ✅ | kills=14, level=3, enemies=3 |
| 202 | `b4555df0be113816` | ✅ | kills=10, level=2, enemies=1 |
| 404 | `a9f247a96b2e34d6` | ✅ | kills=16, level=4, enemies=1 |

**URTEIL: PASS** — `deterministic=true` (je Seed 2 Läufe bitgleich), `matchesBaseline=true` (3/3),
`jsErrors=0`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(iGPU-Pflicht erfüllt, kein SwiftShader). Verdict: `shots/m10-golden-frame-verdict.json`
(Commit `56d2f5da`). Laufzeit 39 s. Die Hashes sind **bitgleich** mit r2 (16:38), r3
(17:26) und der Rebaseline #12854 — die Merge-Welle hat den simulierten Spielstand nach
600 Ticks nicht verändert. Weder K2 (Rebaseline) noch K3 (Befundliste/Bedarfsmeldung)
greifen: kein Divergenz-Fall.

## K4: Delta ggü. r3-Baseline je betroffenem Bereich

`git diff --stat 489e7682..HEAD -- src/` (489e7682 = r3-Lauf-Stand): 11 Dateien,
538+/68−. Keine Änderung an `src/logic.ts`/Sim-Kern; alle Hebel sind FX-/Render-/Pacing-seitig —
erklärt die Bitgleichheit:

| Bereich | Merge | Hebel (Dateien) | Sim-Effekt |
|---|---|---|---|
| FX | fx-medium-cap `2d56e4a9` | `FxSystem.ts` (Caps), `quality.ts` (Budgets), `config.ts` (maxFxSprites 80, maxAddArea 4096, maxParticles 160), `CombatSystem.ts` (`hitParticlesFor` je Tier — High-Tier bitgleich crit 5/normal 2), `PickupSystem.ts`, `ProjectilePool.ts` | keiner: Partikel-/ADD-Flächen sind rein visuell; Merge-Commit belegt „HIGH bitgleich“; Guard bestätigt (Hash identisch) |
| Pacing | fps-pacing-fix `329b58d6` | `logic/fps-cap.ts` (neu), `logic/panel-hz.ts` (neu), `scenes/Run.ts` (Late-Frame-Toleranz im Substep-Loop, Fast-Forward-Ausnahme) | keiner: Frame-Pacing ändert Anzahl/Reihenfolge der Sim-Substeps nicht (Schrittfolge bitgleich, Lane-Doku fps-pacing-fix #13688) |
| Ground | ground-chunk-tex-dup `b5cb3c6b` | `gfx/GroundRenderer.ts` (310 Zeilen, Textur-Dedup) | keiner: Rendering-only, keine Sim-Lese-/Schreibpfade |

Delta-Gegenprobe: die Guard-Marken (elapsed/kills/level/xp/hp/Gegnerzahl/Spielerposition/
Gegner-Positionen/UID-Zaehler) sind an allen 10 Marken je Seed identisch (`firstDiff: null`
überall im Verdict-JSON) — der visuelle Deckel hat die Simulation exakt nicht berührt.

## Tests
- `npx vitest run tests/golden-frame.test.ts` — 4/4 grün.
- `npm test` (volle Suite) — 249 Dateien / 2688 Tests grün, rc=0.

## Belege (außerhalb des Repos)
- Guard-Log: `~/tmp/m10-golden-frame-rebaseline-r4-k1.log`
- Suite-Log: `~/tmp/m10-golden-frame-rebaseline-r4-suite.log`
- Rohe Marken je Lauf: `~/games/.evidence/m10-golden-frame-guard/<ts>/` (Skript-Standardpfad)

## Kartenstatus
- #14497 K1: erledigt (Verdict-JSON, Commit `56d2f5da`) — Urteil: keine Divergenz.
- #14498 K2 (Rebaseline): **entfällt** — kein Divergenz-Fall, Baseline unangetastet.
- #14499 K3 (Befundliste): **entfällt** — kein Regress, keine Bedarfsmeldung nötig.
- #14500 K4: diese Doku + `.lane-done`.

## Offene Punkte
- Keine. Schranke bleibt scharf gegen die nächste Merge-Welle (Baseline unverändert:
  `shots/m10-golden-frame-baseline.json`, `baselineAt: 761f274a`). Nächster Guard-Lauf = r5
  mit den Merges nach dieser Welle.
