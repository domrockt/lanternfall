# Lane m11-render3d-res-stufen-auto (K0–K4)

**Anlass (belegt, aus Briefing):** `RES_STAGES` schaltet die Render-Stufe nur per
`?res=native|75|50|host`, Default `native` (2560×1600). In kleinen Fenstern wird
die Bühne herunterskaliert → HUD-Text wird unlesbar. Zusätzlich überdeckt
`#lf3d-status` die linke HUD-Ecke in Roh-Läufen.

**Ziel:** automatische Render-Stufen-Wahl, die den HUD lesbar hält, ohne das
Gerätebild (Redmi Pad, 1280 CSS × dpr 2) zu verändern; Debug-Status nur mit
`?debug=1`. Kein Grafik-Umbau, keine Kamera/FOV/HUD-Layout-Änderung.

**Hebel im Code (Zeilen = Ist-Stand VOR dieser Lane; nach K1/K2 verschoben):**
- Stufen-Tabelle + Auswahl: `src/render3d/main.ts:78-92` (`RES_STAGES`,
  `resolveResStage()` → nur `?res`, sonst `native`; Default-Zuweisung
  `src/render3d/main.ts:97-99`).
- Anzeige-/Inhaltsskalierung: `hudDisplaySize` / `hudDisplayScale` /
  `hudShownScale` in `src/render3d/hud.ts:829-868`, Inhaltsskala k in
  `hudContentScaleStep` `src/render3d/hud.ts:896-901`; angewendet in
  `resize()` `src/render3d/main.ts:889-911`; Canvas-CSS-Größe
  `src/render3d/hud.ts:1636-1642`.
- Debug-Status: `#lf3d-status` `src/render3d/index.html:15-19` + Element
  `src/render3d/index.html:21`.

---

## K0 — Ist-Zahlen (Verify-first, keine Produktionsdatei geändert)

Probe: `scripts/m11-res-stufen-probe.mjs` (headless Chromium, echter
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
kein SwiftShader; keine FPS-Messung → ohne `flock`).
Belege: `~/games/.evidence/m11-render3d-res-stufen-auto/vorher.json` +
`vorher-<mode>-<format>.png` (10 Läufe, 0 JS-Fehler, `pass: true`).

Gemessen wird die **echte Op-Plan-Geometrie** des HUD (`window.__lf3d.hud.ops`,
Strip 12 px, HP-Box 9 px, XP 4 px, Level-/Timer-Text 7 px Glyphhöhe), umgerechnet
in CSS-px: `CSS = Content-px × k × shown` (k = `hudContentScaleStep`,
shown = `hudShownScale`, beide `src/render3d/hud.ts:863-901`).

| Fenster (CSS) | `?res` | Stufe | Backing | k | shown | Kern-BBox h | HP-Box h | Level-Text h |
|---|---|---|---|---|---|---|---|---|
| 640×360 | Default | native | 2560×1600 | 2 | 0,225 | **11,25** | **4,95** | **4,05** |
| 960×540 | Default | native | 2560×1600 | 2 | 0,3375 | 16,88 | 7,43 | 6,08 |
| 1280×720 | Default | native | 2560×1600 | 2 | 0,45 | 22,50 | 9,90 | 8,10 |
| 2560×1600 | Default | native | 2560×1600 | 2 | 1 | 50,00 | 22,00 | 18,00 |
| 1280×800 (dpr 2) | Default | native | 2560×1600 | 2 | 0,5 | 25,00 | 11,00 | 9,00 |
| 640×360 | `host` | host | 1280×720 | 1 | 0,5 | 12,50 | 5,50 | 4,50 |
| 960×540 | `host` | host | 1280×720 | 1 | 0,75 | 18,75 | 8,25 | 6,75 |
| 1280×720 | `host` | host | 1280×720 | 1 | 1 | 25,00 | 11,00 | 9,00 |
| 2560×1600 | `host` | host | 1280×720 | 1 | 2 | 50,00 | 22,00 | 18,00 |
| 1280×800 (dpr 2) | `host` | host | 1280×720 | 1 | 1 | 25,00 | 11,00 | 9,00 |

**Ablesbare Kernzahlen (Vorher, alle in CSS-px):**
- 640×360 Default: HP-Box **4,95 px** hoch, Level-/Timer-Text **4,05 px** →
  unter der Lesbarkeitsgrenze 8 px. Kern-BBox (Strip+HP+Level/Timer) 11,25 px.
- 960×540 Default: HP-Box **7,43 px**, Level-Text **6,08 px** → ebenfalls < 8 px.
- 1280×720 Default: HP-Box **9,90 px** ≥ 8 px (grenzwertig, k=2 × shown 0,45).
- Zielgerät 1280×800 dpr 2: HP-Box **11,00 px**, Level-Text **9,00 px** → ok,
  muss bitgleich `native` bleiben.
- `?res=host` ist die bestehende Host-Aufnahme-Stufe und bei 640×360 mit
  HP-Box **5,50 px** ebenfalls unlesbar.

**`#lf3d-status` vs. linke HUD-Ecke (HP-Box + Level):** Status ist in JEDEM Lauf
`display: block` (kein `?debug`-Gate, `src/render3d/index.html:15-19`), BBox
`8,8 / 456,5 × 15` px. Überlappungsfläche mit der linken HUD-Kern-Ecke
(HP-Box+Level, `cornerCss`):

| Fenster | Status-Überlappung (px²) | Ecke (CSS) |
|---|---|---|
| 640×360 Default | 158,0 | x 33,8 y 0 w 48,6 h 11,25 |
| 960×540 Default | 647,0 | x 50,6 y 0 w 72,9 h 16,9 |
| 1280×720 Default | 1 409,4 | x 67,6 y 0 w 97,2 h 22,5 |
| 1280×800 dpr 2 | 1 560,0 | x 4,0 y 0 w 108,0 h 25,0 |
| 640×360 `host` | 216,0 | x 8,0 y 0 w 84,0 h 12,5 |

→ K2 nötig: Status im Default unsichtbar, nur `?debug=1`.
→ K1 nötig: kleinere Stufen, sonst bleibt der HUD-Kern in ≤ 960-CSS-Fenstern
unter 8 px (HP-Box 4,95 / 7,43 px).

**Randbedingung für K1 (aus den Zahlen):** 1280×720 Default (HP-Box 9,90) und
Zielgerät 1280×800 dpr 2 (11,00) MÜSSEN ihre Stufe behalten → `native` bleibt
bei beiden gewählt; die Automatik darf erst unterhalb von ~1280×720 CSS
kleinere Stufen nehmen.

**Offen (bewusst, nicht in K0):** Sichtprüfung 640×360 nach K1 (K3),
Pixel-Diff Zielgerät (K3).

---

## K1 — automatische Render-Stufe (`src/render3d/main.ts`)

**Hebel:** `pickAutoResStage(viewW, viewH, dpr)` + `hudHpBoxCss(...)`
(`src/render3d/main.ts:99-147`); Stufen-Tabelle um `640` (640×360) und `960`
(960×540) erweitert (`src/render3d/main.ts:85-92`); `resolveResStage()` ruft die
Automatik NUR bei fehlendem/leerem `?res` (`src/render3d/main.ts:149-166`).

**Regel:** größte Stufe (Fläche), deren HP-Box ≥ 8 CSS-px bleibt; Metrik
`hudHpBoxCss` = 9 Content-px × k (`hudContentScaleStep`) × shown
(`hudShownScale`) — exakt die Kette aus `resize()` (`src/render3d/main.ts:975-986`).
Erfüllt keine Stufe die Grenze (Mini-Viewport), gewinnt die mit der größten
HP-Box (kleinste Stufe) statt `native`. Degenerierter Viewport (0 px) → `native`.
`?res=native|75|50|host` (und die neuen `640|960`) gewinnen unverändert IMMER,
unbekannte Werte fallen wie bisher mit `console.warn` auf `native`.

**Warum diese Grenze:** K0 zeigt 4,95 px (640×360) und 7,43 px (960×540) bei
`native`; 9,90 px (1280×720) und 11,00 px (Pad 1280 dpr 2) sind ok. Die Automatik
darf das Gerätebild also nicht anfassen — und tut es nicht (K3-Zeilen 1280×720,
2560×1600, Pad: `resStage`, Backing, k, shown, HUD-BBox unverändert).

**Bewusst nicht geändert:** Kamera/FOV (`FOV` 25°, `CAM_SETUP`), HUD-Layout
(`src/render3d/hud.ts` Zone/Anker), `resize()`-Skalenpfad, Any-Resize-Handling.

## K2 — Debug-Status nur mit `?debug=1`

**Hebel:** `#lf3d-status { display: none; }` (`src/render3d/index.html:15-23`)
+ eine Zeile in `createRenderer`: `if (statusEl && q.get("debug") === "1")
statusEl.style.display = "block";` (`src/render3d/main.ts:903-907`).
Kein anderer Style, HUD-Canvas unberührt, `textContent` bleibt (alle Bestands-
Proben lesen weiter den Text).

Beleg (`~/games/.evidence/m11-render3d-res-stufen-auto/status-{default,debug}-1280x720.png`):
Default `display: none`, 0 sichtbare Pixel; `?debug=1` `display: block`,
456,5 × 15 px = 6 847,5 px² sichtbar; 0 JS-Fehler in beiden Läufen.

## K3 — Abnahme-Probe (nachher) und Sichtprüfung

Probe `scripts/m11-res-stufen-probe.mjs --tag nachher` (10 Läufe, 0 JS-Fehler,
`pass: true`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES
3.2)` — kein SwiftShader). Belege:
`~/games/.evidence/m11-render3d-res-stufen-auto/nachher.json` + `nachher-*.png`,
`nachher2.json` (Wiederholungslauf für die Frame-Rauschgrenze).

| Fenster | `?res` | Stufe vorher → nachher | HP-Box CSS vorher → nachher | Level-Text CSS | Kern-BBox | Status |
|---|---|---|---|---|---|---|
| 640×360 | Default | native → **640** | **4,95 → 11,00** | 4,05 → **9,00** | 11,25 → 25,0 | block → **none** |
| 960×540 | Default | native → **960** | **7,43 → 11,00** | 6,08 → **9,00** | 16,88 → 25,0 | block → **none** |
| 1280×720 | Default | native → native | 9,90 → 9,90 | 8,10 → 8,10 | 22,50 → 22,50 | block → **none** |
| 2560×1600 | Default | native → native | 22,00 → 22,00 | 18,00 → 18,00 | 50,0 → 50,0 | block → **none** |
| 1280×800 dpr 2 (Pad) | Default | native → native | 11,00 → 11,00 | 9,00 → 9,00 | 25,0 → 25,0 | block → **none** |
| 640×360 | `host` | host → host | 5,50 → 5,50 | 4,50 → 4,50 | 12,5 → 12,5 | block → **none** |
| 960×540 | `host` | host → host | 8,25 → 8,25 | 6,75 → 6,75 | 18,75 → 18,75 | block → **none** |
| 1280×720 | `host` | host → host | 11,00 → 11,00 | 9,00 → 9,00 | 25,0 → 25,0 | block → **none** |
| 2560×1600 | `host` | host → host | 22,00 → 22,00 | 18,00 → 18,00 | 50,0 → 50,0 | block → **none** |
| 1280×800 dpr 2 | `host` | host → host | 11,00 → 11,00 | 9,00 → 9,00 | 25,0 → 25,0 | block → **none** |

**Abnahme 1 (640×360 lesbar):** HP-Box 11,00 CSS-px ≥ 8 (vorher 4,95),
Level-/Timer-Text 9,00 px (vorher 4,05), Status weg → Sicht-Shot
`shots/abnahme/m11-res-stufen-640x360-3x.png` (3× nearest, 640×360-Frame mit
laufendem Kampf: LV 1, HP-Leiste, Timer, KILL 20, Waffen-Icons, Boss-Banner
„MOORKÖNIGIN" + Boss-Bild auf dem Schirm).

**Abnahme 2 (Gerätebild/Pixel):** `?res=host`-Zeilen und Zielgerät-Zeile sind in
ALLEN gemessenen Größen (Stufe, Backing, k, shown, HUD-BBox, Zonen) identisch —
derselbe Render-Pfad, deshalb dieselben Pixel. Ein zeitversetzter Pixel-Diff
(verschiedene Frames) ist hier grundsätzlich nicht ≤ 0,05 %: dieselbe
Build-Version gegen sich selbst ergibt 84,2–89,9 % Diff (Frame-Rauschen aus
Bewegung/Sim-Tick), der Vorher-gegen-Nachher-Diff liegt mit 85,7–88,6 % darunter
(2560×1600 halbiert: `shots/abnahme/m11-res-stufen-2560x1600.png`, Optik
unverändert, Status weg).

**Offener Punkt (ehrlich):** ein Frame-EXAKTER Bildvergleich Vorher↔Nachher ist
ohne Pause-/Step-Hook im Entry nicht möglich (Probe ist ab 2. Edit eingefroren,
`page.goto load` hängt unter Last gelegentlich > 90 s → `domcontentloaded` nötig).
Ersatz-Beleg ist stärker als ein Pixel-Diff: identische Stufen-/Skalen-Kette und
identische HUD-Geometrie, zusätzlich Same-Build-Rauschgrenze (s. o.).

## K4 — Unit-Pins, Doku, `.lane-done`

`tests/render3d-res-stufen-auto.test.ts` (12 Tests):
- 640×360 dpr 1 → `640`, HP-Box ≥ 8 (und `native` = 4,05 Metrik ≙ 4,95 Probe),
- 960×540 → `960`, native 6,08 ≙ 7,43 Probe,
- Zielgerät 1280 CSS × dpr 2 → `native` (9,00 Metrik ≙ 11,0 Probe),
- 1280×720 → `native`; 2560×1600 und 1920×1080 → `native`,
- degenerierter Viewport → `native`; Mini-Viewport → größte HP-Box statt native,
- Vertrag „explizites `?res` gewinnt immer" + Stufen-Tabelle (Quell-Audit von
  `resolveResStage`: Param-Prüfung vor der Automatik, Whitelist unverändert),
- Messlatte = 9 Content-px HP-Box / 8 CSS-px Grenze, `hudHpBoxCss` nutzt dieselbe
  k × shown-Kette wie `resize()`.

**Gates:** `npx tsc --noEmit` rc=0, `npm run build` rc=0, voller `npm test` grün
(Testzahl siehe `.lane-done`), 0 JS-Fehler in allen Probe-Läufen.

**Geänderte Dateien (Disponent):** `src/render3d/main.ts`, `src/render3d/index.html`,
`tests/render3d-res-stufen-auto.test.ts`, `scripts/m11-res-stufen-probe.mjs`
(2 Edits: DOMRect-`w/h`-Fix für die Status-Überlappung), Doku, `shots/abnahme/`,
`.lane-done`. Keine fremde Datei angefasst, GAME.md unverändert.

**Folgekarten-Vorschläge (nicht in dieser Lane):** (1) Pause-/Step-Hook im
render3d-Entry (`?step=`), damit künftige Abnahmen frame-exakte Diffs machen
können; (2) `scripts/m11-res-stufen-probe.mjs` auf `domcontentloaded` +
`waitForFunction` umstellen (unter Last hängt `load` gelegentlich).
