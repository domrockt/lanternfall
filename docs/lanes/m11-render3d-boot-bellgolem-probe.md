# Lane m11-render3d-boot-bellgolem-probe

Main-Lane: bell_golem (GLB `public/v2/bosses/bell_golem/`, Assets-Merge 29.11. 17:05Z)
im Boot-PropProbe-Entry verdrahten — exakt nach dem Muster der frisch gemergten
Moorkönig-Lane (`docs/lanes/m11-render3d-main-moorkoenig-bind.md`, main 8063e454 /
Merge-Kette in main, K4 "Offene Punkte": bootBellGolemPropProbe ebenfalls unverkabelt,
Mini-Karte `?propProbe=bell-golem`).

Worktree: `/home/ai/games/lf-lanes/m11-render3d-boot-bellgolem-probe`
(Branch gleichlautend, Start = main f2b094b645a4, Dateien main.ts/bosses.ts bitgleich).
Karten: #26395 (K1 Befund), #26396 (K2 Verkabelung), #26397 (K3 Abnahme),
#26398 (K4 Abschluss). Belege: `~/games/.evidence/m11-render3d-boot-bellgolem-probe/`.

Hinweis: `~/lf-runs/lanes/common.md` existiert in dieser Sandbox nicht (Pfad
geprüft, leer) — die Parallel-Lane-Regeln sind vollständig im Briefing enthalten
und wurden übernommen.

## K1 — Befund: Ist-Zustand (#26395)

Belege: `~/games/.evidence/m11-render3d-boot-bellgolem-probe/k1-befund-grep.txt`,
`k1-befund-main-bosses.txt`, `k1-vorher-probe.json`, `k1-vorher-propprobe-960x540.png`.

- `grep bootBellGolemPropProbe|propProbe src/render3d/main.ts` → kein Wiring:
  `?propProbe=moor-queen` ist verdrahtet (Z. 1500/1503-1504), bell-golem
  fällt durchs Quellen-Gate (Z. 1507). Import Z. 42 bindet NUR
  bootMoorQueenPropProbe.
- Vorher-Beleg (echter Entry `?propProbe=bell-golem`, kein Route-Intercept,
  960×540): Seite bleibt leer („render3d boot…"), `pageerror`:
  `[lf3d] Keine Quelle beim Boot: ?sim=bind … oder ?mock=1 … erforderlich.`
  (main.ts:1507), kein `__lf3d`. PASS.
- **proc-anim-Bindung auf MAIN:** `git grep` auf main → `bellGolemPose()`,
  `BellGolemPropLayer`, `bootBellGolemPropProbe()` sind vollständig in
  `src/render3d/bosses.ts` (Z. 1986-2300, Branch = main f2b094b645a4, Datei
  bitgleich). Türkis-SSOT 0x59ffe6 liegt als `MOOR_QUEEN_GLOW_COLOR` vor;
  bell_golem-Klöppel nutzt `BELL_GOLEM_CLAPPER_COLOR` (Eisen) — die proc-anim-
  Bindung selbst ist da, kein Nachtrag aus einer anderen Lane nötig.

**Ergebnis:** K3 nimmt VOLL ab (Entry-Shot + art-director ≥ 4/5); kein Eingriff
in bosses.ts (fremde Area). K2 verkabelt analog Moorkönig-Muster.

## K2 — Verkabelung (#26396)

## K3 — Abnahme (#26397)

## K4 — Abschluss (#26398)

## Offene Punkte / Folgebedarf
