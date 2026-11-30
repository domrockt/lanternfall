# Lane m11-render3d-main-moorkoenig-bind

Main-Lane: Moorkönig-Prop/ProcAnim im **echten Entry** verdrahten (Folgebedarf Punkt 1 aus
`docs/lanes/m11-render3d-moorkoenig-procanim-bind.md`). Beide Vorläufer-Lanes sind gemergt
(assets-moorkoenig-prop-anim 12:59Z, procanim-bind 13:35Z) — Merge-Reihenfolge-Pflicht (Punkt 4)
erfüllt.

Worktree: `/home/ai/games/lf-lanes/m11-render3d-main-moorkoenig-bind` (Branch gleichlautend).
Karten: #25915 (K1 Befund), #25916 (K2 Verkabelung), #25917 (K3 Nachweis), #25918 (K4 Doku+Pins).
Belege: `~/games/.evidence/m11-render3d-main-moorkoenig-bind/` (außerhalb des Repos).

## K1 — Befund: Ist-Zustand main.ts-Entries (#25915)

Grep-Beleg: `~/games/.evidence/m11-render3d-main-moorkoenig-bind/k1-befund-grep.txt`
und `k1-grep-befund.txt` (2026-11-30T13:58Z):

- `grep bootMoorQueenPropProbe|bootBellGolemPropProbe src/render3d/main.ts` → **0 Treffer** (rc=1).
- Auch moor/queen/golem generell: **0 Treffer** in main.ts.
- Die Probe-Entries werden bislang NUR aus den Probe-Skripten erreicht, die Temp-HTML erzeugen
  und direkt aus `src/render3d/bosses.ts` importieren:
  - `scripts/m11-moorkoenig-procanim-probe.mjs:50` → `bootMoorQueenPropProbe()`
  - `scripts/m11-bell-golem-procanim-probe.mjs:48` → `bootBellGolemPropProbe()`

**Befund:** Der verdrahtete Entry (main.ts) bietet keinen URL-Param, um die Moorkönig-
Prop/ProcAnim-Darstellung zu sehen — der Probe-Zugang läuft am echten Entry vorbei.

**Vorher-Beleg** (echter Entry, `?propProbe=moor-queen` VOR der Verkabelung):
`~/games/.evidence/m11-render3d-main-moorkoenig-bind/k1-vorher-probe.json` +
`k1-vorher-propprobe-960x540.png` — Seite bleibt leer („render3d boot…"), `pageerror`:
`[lf3d] Keine Quelle beim Boot: ?sim=bind … oder ?mock=1 … erforderlich.` (main.ts:1497),
kein `__lf3d`, keine Moorkönig-Probe. PASS.

Folgt: K2 verdrahtet `bootMoorQueenPropProbe` in main.ts (URL-Param-Muster wie ?sim/?mock).
`bootBellGolemPropProbe` bleibt Probe-only — kein Auftrag dieser Lane (Erhalt-Pflicht).

## K2 — Verkabelung (#25916)

(siehe unten)

## K3 — Nachweis (#25917)

(siehe unten)

## K4 — Doku + Pins (#25918)

(siehe unten)
