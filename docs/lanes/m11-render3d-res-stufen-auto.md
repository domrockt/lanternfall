# Lane m11-render3d-res-stufen-auto (K0–K4)

**Anlass (belegt, aus Briefing):** `RES_STAGES` schaltet die Render-Stufe nur per
`?res=native|75|50|host`, Default `native` (2560×1600). In kleinen Fenstern wird
die Bühne herunterskaliert → HUD-Text wird unlesbar. Zusätzlich überdeckt
`#lf3d-status` die linke HUD-Ecke in Roh-Läufen.

**Ziel:** automatische Render-Stufen-Wahl, die den HUD lesbar hält, ohne das
Gerätebild (Redmi Pad, 1280 CSS × dpr 2) zu verändern; Debug-Status nur mit
`?debug=1`. Kein Grafik-Umbau, keine Kamera/FOV/HUD-Layout-Änderung.

**Hebel im Code (Ist-Stand vor dieser Lane):**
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
