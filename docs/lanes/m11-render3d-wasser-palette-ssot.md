# Lane m11-render3d-wasser-palette-ssot (K0–K3)

Branch `m11-render3d-wasser-palette-ssot` · Worktree `/home/ai/games/lf-lanes/m11-render3d-wasser-palette-ssot`
Karten #33758–#33761 · Anlass: `docs/lanes/m11-render3d-fx-licht-ssot.md` §6 Punkt 4 —
`src/render3d/water.ts` trug die Palette-Töne `0x3a4a5c` (= `PAL[C.fogBlue]`) und
`0x101724` (= `PAL[C.night]`) als eigene Literale (letzte bekannte Paletten-Duplikat-Stelle im
Wasserpfad; die SSOT-Lane ließ sie aus, weil `water.ts` damals fremder Claim war).

## K0 — Ist-Inventar (verify-first)

### Inventar: alle `0x`-Literale in `src/render3d/water.ts` (Code, ohne Kommentare)

| Zeile (Ist-Stand) | Literal | Stellen | PAL-Name | bytegleich? | Entscheidung |
|---|---|---|---|---|---|
| 44, 46, 48 | `0x27d4eb2d`, `0x165667b1`, `0x9e3779b1`, `0x2c1b3c6d`, `0x297a2d39` | 5 | — (8 Hex-Stellen) | nein (keine Farbe) | **bleibt**: Zell-Hash-Konstanten (`Math.imul`-Kette der Reed-/Ripple-Deterministik), keine RGB-Farbe |
| 693–695 | `0x3a4a5c` | 3 | `PAL[C.fogBlue]` (Index 6) | **ja** | **umgestellt** auf `PAL[C.fogBlue]` (K1) |
| 698–700 | `0x101724` | 3 | `PAL[C.night]` (Index 2) | **ja** | **umgestellt** auf `PAL[C.night]` (K1) |

Restliste (begründete Ausnahmen, bleiben stehen): **keine** — nach K1 trägt `water.ts` im Code
kein 6-stelliges `0x`-RGB-Literal mehr. Die fünf 8-stelligen Hash-Konstanten sind keine Farben
und werden vom Guard (`HEX6` = genau 6 Hex-Stellen) nicht erfasst.

Abgleich mit `WATER_LOOK_COLORS` (SSOT der Lane): `water: 6` = fogBlue, `deep: 2` = night, `foam: 9`,
`glint: 12`. Die beiden Shader-Konstanten `PAL_RGB_WATER`/`PAL_RGB_DEEP` waren die einzige
Stelle, die diese Indizes noch als Hex-Literal statt über `PAL[...]` führte.

### Guard-Test (rot auf Ist-Stand)

`tests/m11-wasser-palette-ssot.test.ts` liest `src/render3d/water.ts` als Quelle (Kommentare
entfernt) und fordert:
(a) `0x3a4a5c`/`0x101724` kommen im Code nicht mehr vor,
(b) jedes 6-stellige `0x`-Literal steht in der Allowlist (mit Grund) **und** in dieser Tabelle,
(c) (K1) die Float-Ableitung ist byte-exakt `PAL[C.fogBlue]`/`PAL[C.night]`.

Rotlauf auf Ist-Stand (K0, vor dem Umbau):

```
$ npx vitest run tests/m11-wasser-palette-ssot.test.ts
 ❯ m11-wasser-palette-ssot (a) … 0x3a4a5c (= PAL[C.fogBlue]) steht nicht mehr als Literal in water.ts
 ❯ m11-wasser-palette-ssot (a) … 0x101724 (= PAL[C.night]) steht nicht mehr als Literal in water.ts
 ❯ m11-wasser-palette-ssot (b) … Ist-Inventar von water.ts entspricht exakt der Allowlist
   - []
   + [ "0x101724", "0x3a4a5c" ]
 Test Files  1 failed (1) · Tests  3 failed | 2 passed (5)
```

### Vorher-Beleg (echter Dev-Page-Shot)

Probe: `scripts/m11-wasser-palette-probe.mjs` (kein FPS → ohne flock), statischer Server auf
`dist/` (nach `npm run build`), `dist/render3d/index.html?res=host&sim=bind`, Kamera-Preset
`shore` aus `CAM_SETUP`, Pose am Anker eingefroren, 1280×720, 90 Frames Settle.

| Messwert (VORHER) | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` |
| JS-Fehler | 0 |
| Wasser-ROI (kühle dunkle Wasser-Familie) | 35,8 % des Bildes |
| Luma Wasser (Mittel / Median) | **31,51 / 28,07** |
| Luma Vollbild (Mittel / Median) | 46,00 / 51,81 |
| Draw-Calls / Dreiecke | 28 / 609 642 |

Belege (außerhalb git): `~/games/.evidence/m11-wasser-palette-ssot/before.{png,json}`;
Abnahme-Kopie `shots/abnahme/m11-wasser-palette-before.png`.

## K1 — Umbau (bytegleich, kein Verhaltenswechsel)

`src/render3d/water.ts` (Commit `69e0b092e`):

```ts
const palRgb = (index: number): { r: number; g: number; b: number } => {
  const v = PAL[index];
  return { r: ((v >> 16) & 255) / 255, g: ((v >> 8) & 255) / 255, b: (v & 255) / 255 };
};
export const PAL_RGB_WATER = palRgb(WATER_LOOK_COLORS.water); // PAL[C.fogBlue]  = 0x3a4a5c
export const PAL_RGB_DEEP = palRgb(WATER_LOOK_COLORS.deep);   // PAL[C.night]    = 0x101724
```

- Rechnung identisch (`((v>>16)&255)/255`), keine Float-Rundung, kein Shader-/Uniform-Umbau,
  kein neuer Uniform, keine Änderung an Wellen/Schaum/Geometrie.
- `tests/m11-wasser-palette-ssot.test.ts` (c) pinnt byte-exakt: `round(r*255)<<16 | …` = `0x3a4a5c`
  bzw. `0x101724` und die Float-Kanäle `=== ((v>>16)&255)/255`. Guard (a)/(b) grün → **9/9**.
- **Fremddatei (unvermeidbar, dokumentiert in `.dispatch/requests.md` 20:27Z):**
  `tests/m11-fx-licht-ssot.test.ts` führte `water.ts` in seiner Allowlist mit genau diesen zwei
  Literalen als „Folgebedarf". Der Test vergleicht die Ist-Liste **exakt**; ohne die Zeile wird er
  durch die gewollte Änderung rot (belegt: `1 failed | 11 passed`), mit Entfernen des Eintrags
  grün (keine Assertion geändert, nur die eingelöste Altlast-Zeile entfernt). Datei war von keinem
  Job beansprucht (`claims.json` geprüft).

Gate dieser Karte: `npx tsc --noEmit` rc=0 · `npm run build` rc=0 · `npm test` **6053/6053** grün.

## K2 — Nachher-Beleg: Wertneutralität

Zwei Belege, weil der Live-Render **zeitabhängig** ist (Wellen/Glints/HUD; ein Live-Pixel-Diff
misst die Animation, nicht die Farbänderung — Befund siehe unten):

1. **Live-Dev-Page** (`before.json` / `after.json`, Kamera `shore`, Wasser-ROI 35,8 %):

   | Messwert | VORHER | NACHHER | Delta |
   |---|---|---|---|
   | Luma Wasser (Mittel) | 31,51 | 31,50 | **−0,01** |
   | Luma Wasser (Median/Mittelton) | 28,07 | 28,07 | **0,00** |
   | Luma Vollbild (Mittel) | 46,00 | 46,00 | 0,00 |
   | Renderer | Mesa Intel RPL-S | Mesa Intel RPL-S | — |
   | JS-Fehler | 0 | 0 | — |

   (Der Live-Vollbild-Pixel-Diff ist **kein** Gate: zwei Läufe derselben Seite zeigen 81,4 % geänderte
   Pixel bei identischer Luma — Animation, nicht Farbe. Deshalb Beleg 2.)

2. **Deterministischer Einzelframe** (`before-det.json` / `after-det.json`): Vite-Dev-Page mit den
   Produktionsmodulen (`TerrainRing` + `WaterSurface` + `LightsRig`), feste Zeit **T = 7,25 s**,
   feste Kamera über Wasser (Zelle 28/50, 50,1 % Wasseranteil), 2× Render in derselben Page
   **bitgleich** (Determinismus-Beleg). Pixelvergleich gegen das VORHER-Bild derselben Bühne
   (VORHER-Lauf mit `git show <K0>:src/render3d/water.ts`, danach zurückgespielt):

   | Gate (vorab fixiert) | Grenze | Ist |
   |---|---|---|
   | Pixel-Diff (Anteil Pixel mit Kanal-Delta > 0) | ≤ 0,05 % | **0,000 %** (0 von 921 600 px) |
   | max. Kanaldelta | — | **0** |
   | mittlere Luma-Änderung Wasser | ≤ 0,5 | **0,000** (ROI 460 771 px) |
   | Luma-Änderung Vollbild | — | 0,000 (19,314 → 19,314) |
   | SHA-256 `before-det.png` vs `after-det.png` | — | **identisch** (`0f170a6b…`) |
   | Renderer-String | kein SwiftShader | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` |
   | JS-Fehler | 0 | 0 |

Belege (außerhalb git): `~/games/.evidence/m11-wasser-palette-ssot/{before,after,before-det,after-det}.{png,json}`;
Abnahme-Kopien in git: `shots/abnahme/m11-wasser-palette-{before,after,det}.png` + `…-{before,after,det}.json`.

## K3 — Abschluss, Restliste, Folgebedarf

**Restliste im Wasserpfad: leer.** Nach K1 enthält `src/render3d/water.ts` im Code kein
6-stelliges `0x`-RGB-Literal; die fünf 8-stelligen `Math.imul`-Hash-Konstanten (Zell-Hash der
Reed-/Ripple-Deterministik) sind keine Farben und bleiben. Der Guard scannt bewusst nur `water.ts`
(Scope dieser Karte) — ein projektweiter Farb-Literal-Scan existiert bereits als
`tests/m11-fx-licht-ssot.test.ts` (b) über `src/render3d/**`; dessen Allowlist ist durch diese Lane
um `water.ts` kürzer geworden.

**Begründete Ausnahmen (bleiben stehen, keine stille Farbänderung):** keine Farb-Ausnahme im
Wasserpfad. Die Hash-Konstanten sind als „keine Farbe" in der K0-Tabelle dokumentiert.

**Offene Punkte / Folgebedarf (nicht Teil dieser Karte):**

1. Weitere Paletten-Duplikate außerhalb `water.ts` sind unverändert offen (Stand der SSOT-Lane,
   `docs/lanes/m11-render3d-fx-licht-ssot.md` §6): `lights.ts` (`0x59ffe6`, `0x8fa0a6`),
   `bosses.ts` (`MOOR_QUEEN_GLOW_COLOR`, 4. Kopie), `props.ts` Ziel-/Nacht-Tint-Töne — alle
   fremde Claims bzw. eigene Lanes (`m11-render3d-fx-licht-ssot-rest` läuft parallel auf
   `lights.ts`/`bosses.ts`).
2. Ein Frame-Freeze-Hook (`?frame=T`) für die echte Dev-Page fehlt weiterhin (fx-licht-ssot §6.7);
   deshalb läuft das Pixel-Gate dieser Lane auf dem deterministischen Einzelframe (Produktionsmodule,
   feste Zeit), nicht auf der Live-Seite. `src/render3d/main.ts` ist fremder Claim.
3. `PAL_RGB_WATER`/`PAL_RGB_DEEP` sind seit K1 exportiert (nur für den Wert-Pin); kein weiterer
   Konsument — falls später jemand die Wasserfarben im JS braucht, ist das der SSOT-Ort.

### Abschluss-Gates (K3)

- `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npm test` grün (Zähler im K3-Commit).
- Guard: `0x3a4a5c`/`0x101724` stehen nur noch in einem Kommentar von `water.ts` (Code-Scan grün),
  neue Literale nur mit Allowlist-Eintrag + Doku-Zeile.
- Belege ohne SwiftShader (Mesa Intel RPL-S in jedem JSON), 0 JS-Fehler in allen vier Läufen.
