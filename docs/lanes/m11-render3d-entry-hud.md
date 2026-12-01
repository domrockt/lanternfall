# Lane m11-render3d-entry-hud — HUD-Kern im Bind-Entry sichtbar

**Ziel:** Der 3D-Bind-Entry (`?sim=bind&combatMode=player`) zeigt Herzen/HP,
XP-Leiste, Level und Timer. Vorgaenger-Lanes belegten: HUD-Subsystem läuft
(Level-up-Panel + Boss-Banner erscheinen), aber der HUD-Kern fehlt in den Shots.

**Basis:** main `94028c444` (Merge `m11-render3d-decal-lichtterm`, nach
`5495f45cc` / `4c42c8f83`).

## area-Einhaltung
Nur Disponent-Dateien: `src/render3d/main.ts`, `src/render3d/hud.ts` (nur wenn
noetig), `tests/render3d-entry-hud.test.ts` (neu),
`scripts/m11-entry-hud-probe.mjs` (neu), `docs/lanes/m11-render3d-entry-hud.md`,
`shots/abnahme/m11-entry-hud-*`, `.lane-done`, `.opencode/board.json`.
`src/render3d/simSource.ts`, `src/ui/*`, `src/render3d/index.html` NICHT
geschrieben (nur gelesen).

---

## K0 (#33778) — Verify-first: Ist-Stand, Zahlen

Messwerkzeug: `scripts/m11-entry-hud-probe.mjs` (headless Chromium, iGPU).
Pose/Seed fix: `?sim=bind&combatMode=player&probe=1`, warten bis Tick >= 240,
dann 700 ms einschwingen. Je Format wird zusaetzlich ein **Viewport-Composite**
gerechnet (WebGL-Canvas + HUD-Canvas an ihren CSS-Rechtecken in einen
Viewport-Puffer kopiert, Pixel-Diff je HUD-Zone = „was der Spieler sieht").
Zonen-Geometrie kommt aus dem echten Op-Plan, nicht aus Doku-Werten.

Rohdaten: `~/games/.evidence/m11-render3d-entry-hud/vorher.json`
(+ `vorher-<format>-composite.png`, `-hudonly.png`), Kopie in git:
`shots/abnahme/m11-entry-hud-vorher.json`.
Renderer in allen 4 Laeufen: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — kein SwiftShader/llvmpipe. **0 JS-Fehler** in allen Laeufen.

### Tabelle: Kette Quelle → ViewModel → Canvas → Anzeige

| Lauf | lowRes | Inhalt k | HUD-Canvas CSS-Rechteck | HUD-Pixel (Strip/HP/XP/Level/Timer) | **auf dem Schirm** (Pixel-Diff) | p95 | draw calls |
|---|---|---|---|---|---|---|---|
| 1280x720, `res`=native (Default) | 2560x1600 | 2 | 2560x1600 @ (-640,-440) | 61440 / 3816 / 25440 / 672 / 840 | **0 / 0 / 0 / 0 / 0** | 17,5 ms | 34 |
| 640x360, `res`=native (Default) | 2560x1600 | 2 | 2560x1600 @ (-960,-620) | 61440 / 3816 / 25440 / 672 / 840 | **0 / 0 / 0 / 0 / 0** | 17,3 ms | 36 |
| 1280x720, `?res=host` | 1280x720 | 1 | 1280x720 @ (0,0) | 15360 / 954 / 6360 / 168 / 210 | 15360 / 954 / 5080 / 168 / 210 | 17,5 ms | 36 |
| 640x360, `?res=host` | 1280x720 | 1 | 1280x720 @ (-320,-180) | 15360 / 954 / 6360 / 168 / 210 | **0 / 0 / 0 / 0 / 0** | 17,3 ms | 34 |

`HUD-Pixel` = deckende Pixel der HUD-Canvas in der Zone (0 = nie gezeichnet),
`auf dem Schirm` = Pixel, die das HUD im Viewport-Composite veraendert
(0 = Zone liegt ausserhalb des Fensters).

### Was liefert die Quelle/VM zur Laufzeit? (Hook `__lf3d.hud`, Tick 241)
`hud.lastState()` (`hudSource`, `src/render3d/main.ts:1116-1120`) liefert
vollstaendige Kernfelder: `hp 268 / maxHp 270`, `xpRatio 0,3347`, `level 1`,
`kills 14`, `time 4,02 s`, `weapons 2`, `passives 2`.
`hud.ops()` = 17 Ops, Texte `HP`, `LV 1`, `00:04`, `KILL 14`, `BOSS IN …`;
Zonen-Rechtecke: Strip `(0,0,2560,24)` @k=2, HP-Box `(5,15,106,9)`,
XP `(5,8,2550,4)`, Level `(5,1,24,7)`, Timer zentriert `y=1`.
→ **Quelle und ViewModel sind vollstaendig, der Draw laeuft** (HUD-Canvas hat
61440/3816/25440/672/840 deckende Pixel). Level-up-Panel/Boss-Banner sind im
selben Plan — deshalb waren sie in den Vorgaenger-Shots sichtbar.

### Ursache (Kette bricht an der Anzeige, nicht am HUD)
`hudDisplayScale` (`src/render3d/hud.ts:829`) gibt bei Geraete-Stufe 0
(Viewport kleiner als das Backing) bewusst die **Legacy-CSS-Stufe 1** zurueck
(`hudDprStep < 1` → `return 1`). `resize()` (`src/render3d/main.ts:888-896`)
setzt damit Stage + beide Canvases auf Backing-Groesse (2560x1600 bzw. 1280x720)
— **groesser als das Fenster**. `body { display:flex; align-items:center;
justify-content:center }` (`src/render3d/index.html:9`) zentriert die
ueberlange Buehne: bei 1280x720 sitzt sie bei `y=-440`, bei 640x360 bei
`y=-620`/`-180`. Der HUD-Kern ist oben am Frame verankert (`HUD_TOP_Y=1`,
Strip y=0, HP y=15, Timer y=1) → er liegt **komplett oberhalb des Viewports**
(0 sichtbare Pixel). Zentral liegende Elemente (Level-up-Panel, Boss-Banner in
der Bildmitte) bleiben sichtbar — genau das Muster der Vorgaenger-Befunde.

Die Zone `hp` ist im Diff 954/954 px, weil der HUD-Kern dort flaechig deckt;
Level/Timer sind nur 168/210 Glyph-Pixel — beide Zahlen sind in `host` exakt
gleich der HUD-Canvas-Zahl, d. h. 1:1 auf dem Schirm.

### K0-Fazit
1. Der HUD-Kern ist im Bind-Entry **vollstaendig geplant und gezeichnet**;
   unsichtbar ist er nur, weil die Buehne groesser als der Viewport ist und
   zentriert wird (Kern oben ⇒ ausserhalb).
2. Betroffen sind **alle** Viewports, die kleiner als die Render-Stufe sind
   (Default `res`=native 2560x1600 an 1280x720 UND 640x360; mit `?res=host`
   zusaetzlich 640x360). Auf dem Geraet selbst (2560x1600-Viewport, CSS-Stufe
   1) traegt der Stand — deshalb fiel es nur in Host-Shots auf.
3. Fix-Hebel: die CSS-Anzeige darf den Viewport nie ueberschreiten → in
   `resize()` (`main.ts`, eigene Datei) auf den exakten Fit klemmen, wenn die
   ganzzahlige Stufe 0 ist. `hudDisplayScale`/`hudDprStep` bleiben unveraendert
   (Bestands-Pins `tests/render3d-hud-dpr.test.ts:54,64`).
