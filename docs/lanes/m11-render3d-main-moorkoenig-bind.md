# Lane m11-render3d-main-moorkoenig-bind — Moorkönig-Prop/ProcAnim im echten Entry verdrahten

Ziel: Folgebedarf Punkt 1 aus `docs/lanes/m11-render3d-moorkoenig-procanim-bind.md` — der
probe-geprüfte Entry `bootMoorQueenPropProbe` (bosses.ts, gleiche Szene/Licht-Welt wie
`bootBellGolemPropProbe`) wird in `src/render3d/main.ts` verdrahtet. Beide Vorläufer-Lanes
gemergt (assets-moorkoenig-prop-anim 12:59Z, procanim-bind 13:35Z) — Merge-Reihenfolge-Pflicht
(Punkt 4) erfüllt.

Karten: #25915 K1 Befund · #25916 K2 Verkabelung · #25917 K3 Nachweis · #25918 K4 Doku+Pins.

## K1 (#25915): Befund — Ist-Zustand main.ts-Entries (2026-11-30 13:58Z)

`grep bootMoorQueenPropProbe|bootBellGolemPropProbe src/render3d/main.ts` → **0 Treffer**
(rc=1). Auch `moor|queen|golem` taucht in main.ts überhaupt nicht auf. Die Probe-Entries
werden NUR von den Probe-Skripten über generiertes Temp-HTML aufgerufen, das direkt aus
`src/render3d/bosses.ts` importiert:

- `scripts/m11-moorkoenig-procanim-probe.mjs:50`
- `scripts/m11-bell-golem-procanim-probe.mjs:48`

**Vorher-Beleg** (echter Entry vor der Verkabelung, 960×540, Chromium headless):

- `~/games/.evidence/m11-render3d-main-moorkoenig-bind/k1-vorher.json` — URL
  `…/src/render3d/index.html?propProbe=moor-queen`: pageerror
  `[lf3d] Keine Quelle beim Boot: ?sim=bind … oder ?mock=1 erforderlich`, kein `__lf3d`,
  body „render3d boot…". Der Parameter ist unbekannt, die Moorkönig-Probe ist aus dem
  echten Entry NICHT erreichbar.
- Screenshot: `~/games/.evidence/m11-render3d-main-moorkoenig-bind/k1-vorher.png`
- Grep-Protokoll: `~/games/.evidence/m11-render3d-main-moorkoenig-bind/k1-grep-befund.txt`
- (Zweitbeleg: `k1-vorher-probe.json`/`k1-vorher-propprobe-960x540.png` — Root-URL `/`
  ohne Entry, leer. Hauptbeleg ist der index.html-Lauf.)

Befund-Konsequenz → K2: Verkabelung per URL-Param-Muster wie die bestehenden Entry-Parameter
(`?sim=bind`, `?mock=1`): `?propProbe=moor-queen` ruft `bootMoorQueenPropProbe()` und beendet
den Boot-Zweig (sonst bitgleich). `bootBellGolemPropProbe` bleibt bewusst Probe-only
(kein Auftrag dieser Lane; Erhalt-Pflicht bosses.ts).
