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

**Einzige Ausnahme (begruendet, `.dispatch/requests.md`):**
`tests/main-bossmirror-live.test.ts` Z.136 pinnte den Rohtext
`hudViewModelWithBoss(lowRes.w, lowRes.h, lastHudState)` — also die
RENDER-Aufloesung als HUD-VM-Aufloesung. Nach der AD-R1-Nachbesserung plant das
HUD auf `hudRes` (Anzeige-Geraetepixel, Commit d8c3206a9); der Vertrag des
Waechters (VM ueber `hudViewModelWithBoss` + Banner-Hook, kein Demo-Doppelbau)
ist unveraendert, nur die Dimensionsquelle. Der Pin akzeptiert deshalb jetzt
`lowRes|hudRes` (Kommentar im Test nennt Lane/Commit/Grund). Alle 560
Testdateien / 6055 Tests gruen.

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

---

## K1 (#33779, aa66242a9) — Fix: Anzeige-Skala auf Viewport-Fit klemmen

**Aenderung (2 Dateien, beide Disponent-Dateien):**
- `src/render3d/hud.ts`: neue reine Funktion `hudShownScale(viewW, viewH, resW,
  resH, scale)` — gibt `scale` unveraendert zurueck, ausser die Anzeige waere
  groesser als der Viewport (`fit = min(viewW/resW, viewH/resH)`); dann `fit`.
  `hudDisplayScale`/`hudDprStep` bleiben unangetastet (Bestands-Pins
  `tests/render3d-hud-dpr.test.ts:54,64` gruen).
- `src/render3d/main.ts` (`resize()`, Z. 888-908): `shown = hudShownScale(...)`
  fuer WebGL-CSS, Stage und HUD-Backing. Szene und HUD behalten EINE Skala
  (deckungsgleich), der Kern sitzt an der Fenster-Oberkante.
- Kein `src/render3d/simSource.ts`-Edit (fremder Claim) — war nicht noetig.

**Wirkung (K3-Probe, gleiche Pose/Seed, native = Default):**

| Lauf | HUD-Canvas CSS (vorher → nachher) | sichtbare Kern-Pixel (vorher → nachher) |
|---|---|---|
| 1280x720 native | 2560x1600 @(-640,-440) → **1152x720 @(64,0)** | 0/0/0/0/0 → **12672 / 760 / 4572 / 126 / 162** |
| 640x360 native | 2560x1600 @(-960,-620) → **576x360 @(32,0)** | 0/0/0/0/0 → **2880 / 192 / 572 / 44 / 56** |
| 1280x720 host | 1280x720 @(0,0) (unveraendert) | 15360/954/5080/168/210 → **unveraendert** |
| 640x360 host | 1280x720 @(-320,-180) → **640x360 @(0,0)** | 0/0/0/0/0 → **3840 / 212 / 1270 / 36 / 45** |

Reihenfolge der Zonen: Strip / HP (Box inkl. Fuellung) / XP (Track) / Level / Timer.

**Kosten (K3, 2 Laeufe):** Draw-Calls unveraendert (34 bzw. 36 Calls je Lauf,
gleiche Szene/Tick wie K0 — die Aenderung fasst nur CSS-Groesse an, keinen
Render-Aufruf). p95 Frame-Zeit nachher 17,0-17,4 ms (Wiederholungslauf
17,3-17,6 ms); K0 17,3-17,5 ms. Ein erster Nachher-Lauf zeigte 22,7/27,1 ms —
Wiederholung mit identischem Code: 17,3 ms ⇒ Lastrauschen der geteilten
Maschine (Probe läuft ohne flock, keine Echtzeit-Messung). Renderer in allen
Laeufen `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
**0 JS-Fehler**.

## K2 (#33780, ed8b36cde) — Test tests/render3d-entry-hud.test.ts

10 Tests, alle gruen (Datei einzeln + volle Suite 560 Dateien / 6054 Tests gruen):
1. `hudShownScale`: 1280x720 native → 0,45 (CSS 1152x720 ≤ Fenster), 640x360
   native → 0,225, host → 0,5; Geraete-Stufe 0,5 (Redmi Pad 1280x800 CSS, dpr 2)
   und ganzzahlige Stufen (3) bleiben unveraendert; 0-px-Viewport klemmt nicht.
2. Kernzonen liegen nach dem Klemm-Fit im Viewport (Oberkante >= 0, sichtbare
   Hoehe >= 1 px, Unterkante <= Fensterhoehe) fuer 1280x720/native, 640x360/
   native und 640x360/host.
3. Bind-Entry-Zustand plant Strip, HP, XP, Level und Timer deckend
   (`opAreaInZone > 0` je Zone, in 1280x800, 640x360, 1280x720), HP-Fuellung
   > 0, XP-Fuellung > 0, Texte `HP`/`LV n`/`MM:SS` vorhanden, `auditHudOps` = [].
4. Level-up-Panel (Karten, Slots, Rahmen, Titel) und Boss-Banner (Platte,
   Titel, Leiste — `active` und Countdown-Phase) ueberlappen KEINE Kernzone
   (Rechteck-Vergleich, halboffene Intervalle) in allen drei Formaten.

## K3 (#33781) — Nachher-Probe + Belege

- Roh-JSON: `~/games/.evidence/m11-render3d-entry-hud/nachher.json`,
  `nachher2.json` (p95-Wiederholung); Composite-/HUD-only-Shots
  `nachher-<stage>-<format>-composite.png` / `-hudonly.png`.
- Abnahme (git, explizit adden): `shots/abnahme/m11-entry-hud-1280x720.png`,
  `m11-entry-hud-640x360.png` (Default `res`=native), `…-1280x720-host.png`,
  `…-640x360-host.png`, Rohdaten `m11-entry-hud-vorher.json` /
  `m11-entry-hud-nachher.json`.
- Sicht: HUD-Kern (LV, Herzen/HP-Leiste, Icon-Reihe, XP-Track, Timer, Kills,
  Boss-Countdown) steht in beiden Aufloesungen oben im Bild; Debug-Status
  `#lf3d-status` wird fuer die Shots entfernt (Muster
  `m11-render3d-hudboss-probe`; reines DOM-Element, HUD-Canvas unbeteiligt).

## Offene Punkte
1. **640x360 mit native-Backing ist eine 0,225-Anzeige** (2560x1600 → 576x360):
   der HUD-Kern ist messbar (2880/192/572/44/56 px), aber 3-6 CSS-px hoch.
   Die Lesbarkeit haengt an der Render-Stufe, nicht am HUD: auf dem Zielgeraet
   (Redmi Pad, 2560x1600 / CSS 1280x800, dpr 2) ist die Stufe 1 → HUD 1:1
   lesbar; `?res=host` in 1280x720 ebenfalls. Folgekarte empfohlen:
   automatische Render-Stufen-Wahl, wenn der Viewport kleiner als das Backing
   ist (Hebel `RES_STAGES`, `main.ts:76-95`) — bewusst NICHT in dieser Lane.
2. **Debug-Status ueberdeckt die linke HUD-Ecke** in Roh-Laeufen
   (`#lf3d-status`, fix bei 8,8, z-index 10; `index.html:15-23`, fremde Datei).
   Abnahme-Shots ohne ihn. Produktseitig: Status nur mit `?debug=1` zeigen
   oder unter den Topstreifen verschieben (index.html/main.ts) — Folgekarte.
3. `res`=native auf einem kleineren Host-Fenster zeigt jetzt das GANZE Frame
   (0,45) statt eines zentrierten Ausschnitts — gewollte Folge des Fixes
   (vorher war der Ausschnitt ein 2,2x-Zoom ohne HUD).

## Abnahme (messbar) — Stand
1. HUD-Kern im 1280-Shot messbar: ja (12672/760/4572/126/162 px, Default-native;
   `res=host` 15360/954/5080/168/210 px). 640-Shot: ja
   (2880/192/572/44/56 px bzw. host 3840/212/1270/36/45 px).
2. Level-up-Panel/Boss-Banner ueberlappen keine Kernzone: Test
   `tests/render3d-entry-hud.test.ts` (3 Formate x Panel/Banner), gruen.
3. `npx tsc --noEmit` rc=0, `npm run build` rc=0, Suite 560/6054 gruen,
   0 JS-Fehler in K0/K3, Renderer Mesa/ANGLE (kein SwiftShader).
4. Draw-Calls 34/36 = K0, p95 17,0-17,6 ms <= K0 (17,3-17,5 ms, Toleranz 0,1).
5. Nur Disponent-Dateien angefasst (main.ts, hud.ts, Test, Probe, Doku, Shots,
   Board, .lane-done).

---

## AD R1 (#33782) — Urteil 3/5 FAIL, ein Hebel, eine Nachbesserung

AD-Urteil (art-director, Skill `scene-review-vs-target`): **„sichtbar" erfüllt,
„lesbar" nicht — 3/5.** Kriterien-Tabelle des AD: HP-Platte/Label/Füllung ok
(1-px Slate-Kontur, #B8303F 4 px), XP ok, Kontrast >= 8:1, Palette sauber
(nur PAL 0/4/10/20/21/25), 0 Ueberlappungen (HUD-Band endet y=21, Boss-Countdown
y=52-58, KILL eigene Zone). **Hauptmangel:** Level „1" und Timer-Glyphen sind
im Native-Shot ohne Pixelraster („1" nur 1-px-Stamm + 1 Punkt), weil das HUD im
2560x1600-Backing lebte und mit 0,45 auf 1152 CSS heruntergerechnet wurde —
zusammen mit Inhalts-Stufe k=2 ein **0,9-Nearest-Downscale**, dem pro Glyphe
eine Zeile + zwei Spalten fehlen. Host-Shot (1:1) bewies: Design v1-konform.
AD-Hinweis: 640x360 sei „derselbe HUD-Layer-Fehler" (LV-Text am oberen Rand
abgeschnitten, „HP" 1 px) — **nicht** Render-Stufen-Frage; derselbe Hebel
behebt es.

**Umgesetzt (genau eine Nachbesserung, Commit folgt):**
`hudOverlaySize()` (`src/render3d/hud.ts`) legt das HUD-Canvas in
**Anzeige-Geraetepixeln** an (`resW*shown*dpr`), CSS-Skala = `cssW / w`;
`main.ts` haelt `hudRes` in `resize()` aktuell und plant das ViewModel damit
(frueher `lowRes`). Auf dem Zielgeraet (Backing = Anzeige-Geraetepixel, dpr 2)
ist das bitgleich (2560x1600, Skala 0,5); im Fit-Fall rastert das HUD 1:1.

**Zahlen nach der Nachbesserung (K3-R2, gleiche Pose/Seed):**

| Lauf | HUD-Backing (vorher → jetzt) | sichtbare Kern-Pixel (Zonen 12/9/4/7/7 px hoch) |
|---|---|---|
| 1280x720 native | 2560x1600 → **1152x720, k=1** | 13824 / 954 / 4568 / 168 / 210 (Level-Zone 24x7 px 1:1) |
| 640x360 native | 2560x1600 → **576x360, k=1** | 6912 / 954 / 2264 / 168 / 210 (Level-Zone 24x7 px 1:1) |
| 1280x720 host | 1280x720 (unveraendert) | 15360 / 954 / 5080 / 168 / 210 |
| 640x360 host | 1280x720 → **640x360, k=1** | 7680 / 954 / 2520 / 168 / 210 |

Draw-Calls 34/36 unveraendert, p95 17,1-17,5 ms, 0 JS-Fehler, Renderer
ANGLE Mesa RPL-S. Tests 11/11 (`hudOverlaySize`-Pin: Zielgeraet bitgleich,
1152/640 je k=1, CSS-Rechteck == Szenen-Rechteck).
Belege: `~/games/.evidence/m11-render3d-entry-hud/nachher-r2.json` + Shots.

## AD R2 — Urteil 4/5 PASS

AD (art-director, Skill `scene-review-vs-target`), nach der einen Nachbesserung:
**4/5 PASS** fuer „HUD-Kern im Bind-Entry sichtbar UND lesbar".
Belege des AD: HUD-Backing = CSS-Groesse in allen vier Shots (1152x720, 1280x720,
576x360, 640x360; `contentScale` 1, kein Sampling); Level-Zone 24x7 px,
**bitgleich** in allen Shots, 34 Glyph-Pixel, 2 Farben (#101318/#FFD77A), 1-px
Strich, keine Zwischenwerte → echtes 1:1-Raster; „1" hat wieder 2-px-Flagge und
3-px-Fuss. Timer „00:05" 210/210 px, 15,3:1; HP 106x9 (954/954 px, Fill
#B8303F auf #1E2A3A); XP 4-px-Band, Fill-Grenze 1-px-scharf; Kontrast 13,5:1
(Level) / 15,3:1 (Timer) / 10,7:1 (Kills); 0 Ueberlappungen (Level y<=7, XP ab
y=8, Timer 625-655, Kills 1169-1211, Boss y=58). **640x360 ausdruecklich
akzeptiert** (Stage 576x360, Level/Timer/HP/Kills identisch scharf, p95 17,5 ms,
Mesa RPL-S). „Muss neu": nichts.

### AD-Offenpunkte (neue Hebel, bewusst NICHT in dieser Lane umgesetzt)
1. **HUD-Groesse vs. v1:** v1 zeichnet 5x7 im 640er-Buffer (auf 720p ~14 px
   Cap-Height), v2 zeichnet 7 px Cap in Anzeigepixeln → bei 1280/1080 ist der
   Kern halb so gross wie v1. Hebel: Inhalts-Stufe an die Anzeigehoehe koppeln
   (`hudContentScaleStep`, 1280-Referenz) — Aufloesungs-/Skalierungs-Hebel,
   kein Resampling-Bug. Als Backlog-Karte `m11-render3d-entry-hud-groesse`
   angelegt.
2. **Device-Shot dpr 2 (2560er-Backing, k=2)** nicht fotografiert — „bitgleich
   zum Zielgeraet" ist Code-/JSON-Aussage, kein Bildbeleg. Gehoert auf die
   Geraete-Messung (Redmi Pad) / `m11-proto-device`.
3. Kosmetik: 0-px-Abstand Level/XP wirkt gedraengt; Safe-Area (Notch) auf
   Geraeten ungeprueft (hud-safearea-Lane deckt die Inset-Geometrie ab, hier
   nicht erneut gemessen).

## Merge (main) — Quelle: Triage K0 #1 (`docs/lanes/m11-merge-strand-triage.md`)

Merge-Job `merge-m11-render3d-entry-hud-r2`, Arbeit auf `main` (Branch im Lane-Worktree
`~/games/lf-lanes/m11-render3d-entry-hud`).

**Vorpruefung (K1)**
- `git merge-base --is-ancestor m11-render3d-entry-hud main` → **rc=1** (nicht auf main).
- `git show main:src/render3d/hud.ts | grep hudOverlaySize` → **leer**; die K2-Klemmung
  (`hudShownScale`) liegt dagegen schon auf main. Nur die K4-Nachbesserung fehlt.
- `git diff --numstat main...m11-render3d-entry-hud`: `src/render3d/hud.ts` (+24),
  `src/render3d/main.ts` (+14/−2), `tests/render3d-entry-hud.test.ts` (+22),
  `tests/main-bossmirror-live.test.ts` (+8/−1), Doku + 4 PNG + `nachher.json`.

**Rebase (K2)**
- `git rebase main` (main = `3e387c30a`): 5 Lane-Commits → **3**; die beiden
  `.lane-done`/Board-Only-Commits fielen leer weg.
- `.lane-done` per `git rm` entfernt (gehoert nicht nach main); `board.json`-Konflikt in
  beiden Runden mit dem **main-Stand** geloest (`git checkout --ours`).
- Nach Rebase: `git diff --numstat main...HEAD` enthaelt **nur** Produktcode, Test, Doku,
  Shots; `git merge-tree --write-tree main HEAD` → **rc=0** (konfliktfrei).

**Merge (K3)**
- `git merge --no-ff m11-render3d-entry-hud`; einziger Konflikt: diese Doku (beide Seiten
  hatten angehaengt) — Branch-Fassung uebernommen, dieser Abschnitt angehaengt.
- `.lane-done` nicht uebernommen; `board.json` bleibt main-Stand.

**Nachweis auf main (K4, nach Merge `1124e6c22`)**
- `npx tsc --noEmit` → **rc=0**.
- `npm run build` → **rc=0**, 2 s (vite „built in 1.19 s", 17 Prop-GLBs kopiert).
- `npx vitest run` → **rc=0**, **588 Dateien / 6372 Tests gruen**, 1 skipped, 42 s.
  Darunter `tests/render3d-entry-hud.test.ts` (11) und
  `tests/main-bossmirror-live.test.ts` (12) — gezielt vorab: 2 Dateien / 23 Tests gruen.
- Kontroll-Shots (Bind-Entry `?sim=bind&combatMode=player&debug=1`, `--wait 4000`,
  0 JS-Fehler): `shots/merge-m11-render3d-entry-hud-check-640x360.png` und
  `…-check-1280x720.png`. Sicht: „LV 1" 1:1 scharf, „HP"-Label + rote HP-Leiste,
  XP-Band, Timer „00:03" mittig, „KILL 0" rechts.
- HUD-Messwerte aus dem gemergten Branch-JSON (`shots/abnahme/m11-entry-hud-nachher.json`,
  `pass=true`, Renderer **ANGLE Mesa Intel RPL-S** — kein SwiftShader):

| Lauf | HUD-Backing (= CSS, k) | Strip | HP | XP | Level | Timer |
|---|---|---|---|---|---|---|
| native-1280x720 | 1152x720 (k=1) | 13824 | 954 | 5720 | 168 | 210 |
| native-640x360 | 576x360 (k=1) | 6912 | 954 | 2840 | 168 | 210 |
| host-1280x720 | 1280x720 (k=1) | 15360 | 954 | 6360 | 168 | 210 |
| host-640x360 | 640x360 (k=1) | 7680 | 954 | 3160 | 168 | 210 |

**Fremddatei-Ausnahme `tests/main-bossmirror-live.test.ts`:** der Waechter pinnte den
Rohtext `hudViewModelWithBoss(lowRes.w, lowRes.h, lastHudState)` (auf `3e387c30a` noch
woertlich vorhanden). Mit der Nachbesserung plant das VM auf `hudRes` — der exakte Pin
waere rot geworden, obwohl der Vertrag (VM ueber `hudViewModelWithBoss` + Banner-Hook,
kein Demo-Doppelbau) unveraendert ist. Deshalb wurde der Pin auf
`(?:lowRes|hudRes)` gelockert (im Lane-Commit `e40a5a4d4` begruendet), **nicht** geloescht.
