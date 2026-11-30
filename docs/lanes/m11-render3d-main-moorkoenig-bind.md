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

## K2 — Verkabelung (#25916, Commit 02e629ab)

`src/render3d/main.ts` (Boot-Block, Muster der bestehenden Entry-Parameter ?sim/?mock):

- `?propProbe=moor-queen` → `bootMoorQueenPropProbe()` (bosses.ts; gleiche Szene/Licht-Welt
  wie bootBellGolemPropProbe: LightsRig + WorldField + findWalkableAnchor, Closeup- und
  game25-Kameramodus, __lf3d-Hooks setPoseTick/pose/setCam/screenRect/propReady) und
  umgeht den restlichen Boot-Pfad.
- `else`-Zweig = bestehendes Quellen-Gate **bitgleich** („Keine Quelle beim Boot",
  `?sim=bind` → SimBindSource Seed 90210, `?mock=1` → Debug-Mock). Ohne Param ist das
  Spielverhalten unverändert; keine anderen Entries angefasst (bootBellGolemPropProbe
  bleibt bewusst Probe-only).
- Pin-Test `tests/render3d-main-moorkoenig-bind.test.ts` (4 Pins: Import, Param-Zweig vor
  Quellen-Gate, Bestandsvertrag unverändert, bosses-Export). `npx tsc --noEmit` rc=0;
  gezielte Runs: neue Pins 4/4, render3d-mocksim-exit 14/14, main-attribution + sim-bind
  21/21 grün.

## K3 — Nachweis (#25917, Commit df4c5ccc)

Lauf gegen den **verdrahteten Entry** `…/src/render3d/index.html?propProbe=moor-queen`
(kein Temp-HTML, kein Route-Intercept), Frame 960×540 (Canvas 1280×720 per CSS exakt
skaliert), deterministische Phase über setPoseTick (keine Wanduhr). Probe-JSON mit
Renderer-String: `~/games/.evidence/m11-render3d-main-moorkoenig-bind/k3-nachweis.json`.

- `propReady = { source: "prop", fallback: false, heightM: 2.5 }` — kein v1-Sprite-Fallback.
- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
  gültig, kein SwiftShader/llvmpipe.
- Hover-Band: hoverM 0,15 m / 2,5 m Körperhöhe = **6,0 %** im Band 5–8 % (AD-Vorgabe
  procanim-Lane; SSOT MOOR_QUEEN_HOVER_M = 0,15 m). Ruhelage (Tick 0): hoverM 0.
- Glow-Ankerung: 3 Spots (Krone surface / Brust axis / Sockel surface, SSOT 0x59ffe6),
  glowMats 3/3 mit Opazität > 0 im Frame.
- 0 JS-Fehler (pageerror/console.error) im Probe-Run.
- Abnahme-Shot (git): `shots/abnahme/m11-moorkoenig-bind-nah-procanim.png`
  (Hover-Max, Tick 72). Ruhelage + Nah-Shot zusätzlich im Evidence-Ordner
  (`k3-nah-ruhe-960x540.png`, `k3-nah-960x540.png`).

## K4 — Doku + Pins (#25918)

- Lane-Doku: dieses Dokument (Vorher K1 / Verkabelung K2 / Nachweis K3).
- Entry-Pins: `tests/render3d-main-moorkoenig-bind.test.ts` (aus K2, im Commit 02e629ab).
- `npm run build` rc=0 (~/tmp/m11-render3d-main-moorkoenig-bind/k4-build.log), Suite
  482 Dateien / 4909 Tests rc=0 (k4-tests.log).
- Rest-Punkte aus der Vorläufer-Lane (Punkt 2 rosa GLB-Innenquadrat — im Nah-Shot sichtbar,
  Asset-Lane; Punkt 3 Boden-Rechteck — World-Lane) sind hier NICHT behandelt und bleiben
  bei den genannten Lanes; Punkt 4 Merge-Reihenfolge war erfüllt, Punkt 5 Framing-Feinschliff
  optional (AD, nicht blockend).

## Offene Punkte / Folgebedarf

- (neu) `bootBellGolemPropProbe` ist ebenfalls NICHT in main.ts verdrahtet (K1-Befund) —
  gleiche Verkabelung wäre eine Mini-Karte (`?propProbe=bell-golem`), hier bewusst nicht
  gemacht (kein Auftrag, Erhalt-Pflicht).

