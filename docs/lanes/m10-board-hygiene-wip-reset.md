# Lane m10-board-hygiene-wip-reset (M10, 2026-11-28)

## Befund

board_move war REFUSED: 2 verwaiste `doing`-Karten belegten das WIP-Limit 2 und blockierten
damit alle Kartenbewegungen der Merge-Pipeline (v1.0-Kette).

Betroffene Karten (Bedarfsmeldung m10-panel-hz-k2-remeasure, requests.md 19:4xZ;
Board-Read von Dora 20:0xZ bestätigt):

- **#14011** „m10-passive-math-artifact-fix K2: Abhängige Tests/Leser prüfen + Suite grün“
- **#14013** „m10-passive-math-artifact-fix K4: Lane-Doku + .lane-done“

Beide gehören zur Lane `m10-passive-math-artifact-fix`, die **erledigt und gemerged** ist:

- Merge-Commit **e234ea25** „Merge branch 'm10-passive-math-artifact-fix' — generatedAt-Fix …
  (Karten lane #14010-#14013)“ liegt in `main` (2026-11-28 19:14:09Z) —
  `git log --oneline main | grep e234ea25` bestätigt.
- Lane-Doku `docs/lanes/m10-passive-math-artifact-fix.md` ist in `main` enthalten
  (`git ls-tree main docs/lanes/`) und dokumentiert den K2-Beleg (19:08Z: kein Leser der
  shots/m10-passive-math-*.json, Suite grün).
- `.lane-done` der Lane wird wie üblich nicht nach main gemergt (nur Signal an den Scheduler);
  der Merge-Commit + abgeschlossene Lane-Doku belegen den Abschluss.

Die Karten-Kriterien von #14011/#14013 sind damit durch die gelaufene Lane erfüllt →
zurücksetzen auf `done` mit Herkunfts-Note (K2 dieser Lane).

Vorher-Snapshot des Boards (nur doing + #14011/#14013):
`~/games/.evidence/m10-board-hygiene-wip-reset/m10-board-wip-before.json`
(2 doing-Karten: #14011, #14013).

## Bereich / Dateien (Disponent)

`.opencode/board.json`, `docs/lanes/m10-board-hygiene-wip-reset.md`, `shots/m10-board-wip-*`,
`.lane-done`. Board-Snapshots als Belege nach `~/games/.evidence/m10-board-hygiene-wip-reset/`
(nicht in git, Vera 28.11).

## Ablauf

- K1 (#14274): Befund belegen (oben) + Lane-Karten angelegt.
- K2 (#14275): #14011 + #14013 per board_move → `done`, je eine Note
  „zurückgesetzt von m10-board-hygiene-wip-reset — Lane m10-passive-math-artifact-fix mit
  e234ea25 erledigt“. Board-Diff nur diese 2 Karten + Notizen.
- K3 (#14276): Gegenprobe — board_move wieder funktionsfähig (eigene Karte hin/zurück,
  kein WIP-REFUSED); Nachher-Snapshot `~/games/.evidence/m10-board-hygiene-wip-reset/m10-board-wip-after.json`.
- K4 (#14277): Diese Doku + `.lane-done`.

## Ergebnisse

- **K2 (Commit 35142421):** `board_move #14011 → done` und `board_move #14013 → done`
  jeweils rc=0 mit Note „zurückgesetzt von m10-board-hygiene-wip-reset — Lane
  m10-passive-math-artifact-fix mit e234ea25 erledigt“. Board-Diff des Commits: nur diese
  2 Karten (column doing→done) + je 1 Note, sonstiger Board-Inhalt unangetastet.
- **K3 Gegenprobe:** `board_move #14276 → doing` (Probe 1/2) und erneutes `board_move #14276`
  (Probe 2/2) beide rc=0, **kein WIP-REFUSED**. Nachher-Snapshot
  `~/games/.evidence/m10-board-hygiene-wip-reset/m10-board-wip-after.json`:
  `doing_count = 1` (nur die eigene Probe-Karte #14276), #14011/#14013 in `done` mit Noten.
- Vorher→Nachher: doing 2 (verwaist #14011, #14013) → 1 (eigene Karte). Das WIP-Limit 2 ist
  wieder funktionsfähig; die Merge-Pipeline kann Karten wieder bewegen.
- Abnahme erfüllt: #14011/#14013 in `done`; Board-Diff enthält nur diese 2 Karten + Notizen;
  Probe zeigt board_move rc=0 ohne REFUSED. Belege außerhalb des Repos
  (`~/games/.evidence/m10-board-hygiene-wip-reset/`, überlebt den Worktree-Abbau).
