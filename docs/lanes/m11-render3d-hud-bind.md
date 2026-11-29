# Lane m11-render3d-hud-bind — UI auf die HD-2D-Darstellung (M11-port-Block)

**Ziel:** Das 3D-Entry (src/render3d) zeigt das Spiel-HUD: der framework-freie HUD-Kern
(main: src/ui/hud-core.ts + src/ui/hud.ts, reine ViewModels) wird als 2D-Canvas-Overlay
über dem WebGL-Canvas gebunden. Vorrat-Job nach m11-render3d-sim-bind.

**Stand: fertig (5/5 Karten committet).**

## area-Einhaltung
Geschrieben wurden nur die Disponent-Dateien: `src/render3d/hud.ts` (neu),
`src/render3d/main.ts`, `scripts/m11-render3d-hud-probe.mjs` (neu),
`tests/render3d-hud-bind.test.ts` (neu), `shots/abnahme/m11-render3d-hud-bind-*.png`,
diese Doku, `.lane-done`, `.opencode/board.json` (Karten). `src/ui/*` und
`src/scenes/UI.ts` wurden NUR gelesen (Belege: hud-core-Konstanten, UI.ts
create/refreshHud-Draw-Pfad als Spiegelquelle für Farben/Geometrie).

## Karten-Ergebnisse (eine Karte = ein Commit)

### K1 (#16889, d9f59fe3) — src/render3d/hud.ts (neu, Adapter)
- `planHudOverlay(vm, cache)` — rein & deterministisch: HudViewModel → Draw-Ops
  in v1-Reihenfolge (Streifen → XP → HP → Icons → Evo-Hinweis → Top-Texte).
- Layout NUR aus hud-core/hud konsumiert (hudAnchorBoxes, crispFillWidth,
  HUD_HP_FILL_W …); nichts kopiert. Gespiegelte v1-Draw-Details (nur gelesen
  aus UI.ts): XP/HP-BG = ink + 1-px nightSlate-Rahmen, XP-Füllhöhe 2, HP-Füllhöhe 4,
  Icon-BG nightDeep @0.6, Evo-Hinweis 8 px Zeilenabstand.
- `createHudTextCache` — Muster m10-ui-text-cost: Glyphen (5×7, Advance 6) pro
  (Farbe, Text) genau EINMAL gerastert; Frame-Pfad = fillRect + drawImage.
  `key()` ist rein (node-tauglich), `canvas()` rastert lazy und zählt Rasters.
- `applyHudOps` (dünner Canvas-Executor), `createHudOverlay` (Browser-Controller).
- Seams für sim-bind: `HudStateSource` + `demoHudCoreState(time)` — bis die echte
  SimView-Injection von m11-render3d-sim-bind auf main liegt, liefert der Mock
  einen deterministischen Zustand aus der Sim-Zeit; sim-bind ersetzt genau
  eine Zeile in main.ts (`const hudSource: HudStateSource = …`).

### K2 (#16890, 2057aa97) — main.ts
- `stage`-Wrapper (position:relative) hält WebGL-Canvas + HUD-Canvas exakt
  übereinander; #lf3d-status bleibt fixes Element darüber.
- HUD-Update pro Frame NACH dem Szenen-Render: `hudOverlay.draw(hudViewModel(
  lowRes.w, lowRes.h, hudSource()))`.
- Beleg-Hooks am `__lf3d`: `hud.opsCount/ops/rasters` (Probe + Verify).

### K3 (#16891, d4c50966) — Pixel-Genauigkeit (crisp), testgetrieben
- Nach Supervisor-Stopp (nicht blind an main.ts drehen): Skalierungsformel als
  reine Funktion `hudDisplayScale/hudDisplaySize` in hud.ts; main.ts konsumiert
  sie in `resize()` + `setResolution()`. Overlay-Größe = GANZZAHLIGES Vielfaches
  der Render-Auflösung; eine Skala für beide Canvases; nie < 1.
- `auditHudOps(ops, w, h)` — reine Crisp-Prüfung (ganzzahlig, im Puffer,
  Alpha). Liefert [] für alle Formate (Test + Probe).

### K4 (#16892, dc29fcd4) — tests/render3d-hud-bind.test.ts (13 Tests)
- Ops-Determinismus (gleicher Zustand → identischer Plan),
- Anker-Rechtecke === hudAnchorBoxes (hud-core-Konstanten) je Format,
- kein Glyph-Rebuild bei stehendem HUD (Raster-Zähler konstant); bei laufender
  Sim genau die geänderten Texte neu (Timer + Kills),
- crisp-Audit leer, Füllbreiten ganzzahlig ≤ Basisbreite.
- **Vollauf: npm test = 285 Files / 3089 Tests grün.**

### K5 (#16893, cb3364e6) — Probe + Abnahme
- `scripts/m11-render3d-hud-probe.mjs`: Headless-Chromium auf der iGPU,
  Sim läuft, HUD-Checks je Format + Screenshots.
- **Belege (außerhalb git):** `~/games/.evidence/m11-render3d-hud-bind/`
  (hud-probe.json + Kopien der 3 Shots).
- **Abnahme (git):** `shots/abnahme/m11-render3d-hud-bind-640x360.png`,
  `-780x360x3.png`, `-960x540.png`.
- Probe-JSON (pass: true):
  - Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
    — iGPU-Beleg, KEIN SwiftShader (Mess-Sperre gilt; §6 Renderer-Regel).
  - 640×360: 20 Ops, nonInt 0, Überlappungen 0, liveUpdates true
  - 780×360@3 (640×360-Render): 20 Ops, nonInt 0, Überlappungen 0, liveUpdates true
  - 960×540: 20 Ops, nonInt 0, Überlappungen 0, liveUpdates true
- **art-director-Urteil:** siehe unten (Review-Runde).

## Review-Runden (Kontrolleure)
- **reviewer (FAIL → behoben):** 2 Befunde, Fix in a3c262dd:
  1. Icon-Pitch war als Literal 17 gespiegelt → jetzt Value-Import `HUD_ICON_PITCH`
     aus hud-core (keine Konstanten-Kopie, kein Drift bei Pitch-Wechsel).
  2. `resize()` ↔ `setResolution()`-Desync (HUD-Backing wäre nach
     `setResolution(960,540)` + window-resize auf 640×360 zurückgefallen) →
     `lowRes` vor `resize()` gezogen; EIN `resize()` aus `lowRes` versorgt
     WebGL-CSS, Stage und HUD-Backing; `setResolution()` ruft nur noch `resize()`.
  Nach dem Fix: tsc grün, 13/13 Lane-Tests grün, build grün, Probe re-run PASS
  (RPL-S, alle 3 Formate ok). Reviewer-Nit 3 („Überlappungsfilter vacuous“)
  ist durch das Probe-JSON widerlegt: `texts` = ["LV 1","00:01","KILL n"] —
  die Prüfung läuft über alle 3 Top-Texte, overlaps=0 ist nicht leer gemittelt.
- **art-director (PASS, Note 4,5 — Grenze 4/5 erfüllt):** Alle 6 Kriterien in
  allen 3 Auflösungen pixelmessbelegt erfüllt (Farben lantern/candleWhite/bone/
  amber/crimson/ink/nightSlate korrekt, Timer exakt zentriert, 1-px-Rahmen,
  4 ganzzahlige Slots, 0 Überlappungen, keine Interpolation). „Muss neu":
  nichts. Optional (nicht blocking): XP-Track-Innenfläche nightSlate statt
  reinem Schwarz (kosmetisch); Follow-up-Empfehlung: Karte „HUD/Szene
  ganzzahlige Skalierungsstufen" für fraktionale DPRs (Android-Tablet 1,25/1,5)
  — im 960×540-Fenster bleibt das HUD bewusst 1:1 in Spielpixeln (scharf statt
  1,5×-Blur). Als Bedarf im offenen Punkt 5 dokumentiert.


## Offene Punkte / Hinweise für den Merge
1. **Sim-Bind-Abhängigkeit:** Die HUD-Zustandsquelle ist ein Seam
   (`HudStateSource`); main.ts nutzt `demoHudCoreState(sim.time)`. Läuft die
   Lane m11-render3d-sim-bind ein, ersetzt sie die Quelle — der Draw-Pfad
   bleibt unverändert. Bis dahin zeigt das 3D-Entry Demo-Werte (Level/Timer/
   Kills/HP/XP/Icons laufen deterministisch mit der Sim-Zeit).
2. **Icons sind Platzhalter** (16×16-Rahmen in ink/nightSlate): Icon-Atlas-
   Bindung (icon_*-Texturen) gehört in eine spätere ui-dev/v2-Karte.
3. Boss-Leiste/Banner sind im ViewModel vorhanden (src/ui/hud.ts), aber NICHT
   Teil dieses Bausteins (Briefing: Kernzeilen zuerst); die Ops-Stuktur nimmt
   sie ohne Umbau auf.
4. `GLYPH_W/H/ADVANCE` in hud.ts spiegeln src/gfx/font.ts (5/7/6) — font.ts
   importiert Phaser und konnte nicht importiert werden.
5. **Follow-up (art-director-Empfehlung):** ganzzahlige HUD-/Szenen-Skalierungs-
   stufen für fraktionale DPRs (Android 1,25/1,5). Diese Lane hält das HUD
   bewusst 1:1 zur Render-Auflösung (scharf, crisp-Regel); ob eine
   HUD-Skalierungsstufe (>1) auf dem Tablet besser liest, entscheidet die
   Gerät-Messung (m11-proto-device) mit Sichtprüfung.
