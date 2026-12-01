# Lane m11-assets-enforced-sheets-import-ad (Karten #33262–#33267)

**Auftrag (Claude 2026-12-01T16:22Z):** Die 6 fertigen enforced Sheets der Forge-Runde 3
importieren, je Typ die bessere Variante wählen (AD), Rezept + Atlas binden, Ergebnis im Spiel
belegen. **Keine neuen Forge-Bakes, kein Umdesign.**

- Branch/Worktree: `m11-assets-enforced-sheets-import-ad` / `lf-lanes/m11-assets-enforced-sheets-import-ad`
- Werkzeug: `scripts/m11-enforced-sheets-import.mjs` (`--probe`, `--variants`, `--import`)
- Test: `tests/m11-enforced-sheets-import.test.ts` (21 Tests)
- Belege: `~/games/.evidence/m11-enforced-sheets-import/` (probe.json, import.json,
  varianten/, ingame/, probe-3d-*.json, billboards-sheet-bind.patch)
- Abnahme-Bilder in git: `shots/abnahme/m11-enforced-sheets-*.png` (4 Kontaktbögen + 4× 1280er und 640er In-Game)

## K0 Verify-first (Bake-Prüfung, #33262)

Alle 6 Bakes aus `~/games/.assetforge/done/` (Namensschema mit Zeitstempel-Präfix, z. B.
`20261201-124651-horror-5390`): `status = done`, `qa.snap = enforce`, `offpalette_pct = 0`,
Albedo 8×8-Kontaktbogen (2192²–2448², 8-bit RGBA, PNG colorType 6).

| Bake | Typ | Quelle | srcCell | Quell-Zelle berührt Kante | palette_out | Pixel opak |
|---|---|---|---|---|---|---|
| horror-5390 | horror | 2192² | 274 | **1** | 10 Farben Nacht+Rot | 62 027 |
| horror-8d16 | horror | 2448² | 306 | 0 | 10 (gleiche Palette) | 60 489 |
| toad-de5c | toad | 2248² | 281 | 0 | 8 Farben Moos+Amber | 45 936 |
| wolf-7f77 | wolf | 2232² | 279 | 0 | 8 Farben Blaugrau+Amber | 42 579 |
| wolf-a3f4 | wolf | 2264² | 283 | 0 | 10 Farben Blaugrau+Amber-Rampe | 43 358 |
| mudling-bd19 | mudling | 2216² | 277 | 0 | 7 Farben Moos+Creme | 74 583 |

**Vorher-Zustand:** `public/v2/enemies/{horror,toad,wolf,mudling}/` existierte nicht;
die Typen liefen über `RECIPE_CLASS_IDS` als Proc-Bake (`probe-3d-vor-bind.json`: `real=true`,
Blöcke 0–5, `mockBlock` ungenutzt, 0 JS-Fehler). Kein Mock-Klotz im engeren Sinn, aber ein
Runtime-Proc-Render statt der abgenommenen Forge-Sheets.

## Import-Methode (K1/K2)

1. Union-Bbox der 16 genutzten Zellen des 8×8-Bogens + 4 px Rand (`importAtlas` aus
   `m11-enemy-zellframing-rest-b.mjs`), Lanczos auf 96-px-Zellen, Zeile 3 = Spiegel von Zeile 1.
2. **Palette-Re-Snap NACH dem Downscale** (Claude): Lanczos mischt Nachbartöne, dadurch lagen nur
   26,5–52,6 % der opaken Pixel exakt auf `palette_out`. Nach dem Snap (nächster Nachbar in RGB
   auf die 7–10 Forge-Farben) sind **0 % off-palette**.
3. Harte Alpha: `a >= 128 → 255`, sonst `a = 0, RGB = 0` → **0 weiche Alpha-Texel**, kein Farb-Bleed.
4. Ergebnis je Typ: `atlas.png` 384×384 (4×4 à 96 px) + `sheet.json`; Sheet-Hash und Palette im
   `quelle`-Block, Rezept `assets/recipes/enemies/<typ>.json` um `_import` ergänzt.

| Typ | Bake | atlas-sha256 (16) | Farben | Zellen | Kantenbleed top/bot | weiche Alpha |
|---|---|---|---|---|---|---|
| horror | **5390** | `e53cd6366769e78c` | 10 | 16/16 | 0/0 | 0 |
| toad | **de5c** | `b64738972493b37b` | 8 | 16/16 | 0/0 | 0 |
| wolf | **a3f4** | `fe276aad0ca2e81f` | 10 | 16/16 | 0/0 | 0 |
| mudling | **bd19** | `b200428ac2e573e5` | 7 | 16/16 | 0/0 | 0 |

### Verworfene Varianten (mit Zahlen)

- **horror-8d16** (verworfen): 16/16 Zellen ok, aber Frontkopf flacher/breiter und die Augen
  sitzen tiefer und verschmelzen mit der Masse (Kontaktbogen `varianten/horror-8d16-kontakt.png`);
  Zellfüllung 3 780,6 px vs. **3 876,7 px** bei 5390 — 5390 liest als schwebende Masse mit zwei
  klaren Augen. 5390 hat dafür im Quellbogen **eine** Zelle, die die Quellzellenkante berührt
  (Fratzenzipfel) — im 96-px-Atlas ist die Zellkante trotzdem frei (0/0), die Silhouette bleibt
  vollständig lesbar (AD-Urteil unten).
- **wolf-7f77** (verworfen): 8 Farben (nur 1 Amber-Ton für die Augen), Front-/Seitenansicht ohne
  klar getrennten Schwanz, Beine verschmelzen mit dem Körper; Zellfüllung 2 661,2 px.
  **a3f4**: 10 Farben (3-stufige Amber-Rampe für die Augen), Schwanz in jeder Richtung als eigene
  Form, Beinlücke sichtbar; Zellfüllung 2 709,9 px. (`varianten/wolf-7f77-kontakt.png` vs.
  `wolf-a3f4-kontakt.png`)

## K3 Atlas-/3D-Bindung — BLOCKIERT (fremder Claim) + fertiger Patch

**Befund:** Der 3D-Pfad lädt echte Sheets ausschließlich für die Klassen in
`src/render3d/billboards.ts → SHEET_CLASSES` (`bindSheets()` → `/v2/enemies/<id>/atlas.png`).
`horror, toad, wolf, mudling` stehen dort in `RECIPE_CLASS_IDS` (Proc-Bake). Die vier Typen
müssen in `SHEET_CLASSES` wandern. **Diese Datei ist an den Job
`m11-render3d-gegner-hoehe-zellkompensation` geclaimt** (`.dispatch/claims.json`) — ich darf sie
nicht schreiben (Claim-Anfrage in `.dispatch/requests.md`, Kanal-Post an argus, Karte #33265 blocked).

**Fertiger, verifizierter Patch:** `~/games/.evidence/m11-enforced-sheets-import/billboards-sheet-bind.patch`
(22 Zeilen; 4 Einträge in `SHEET_CLASSES` mit `heightM` aus den `-prop.json`: horror 1,35 `hover`,
toad 0,74, wolf 0,72, mudling 0,94; dieselben 4 aus `RECIPE_CLASS_IDS` entfernt).

**Mit Patch lokal gemessen** (`probe-3d-patch.json`, danach Worktree wieder auf HEAD zurückgesetzt):

| | vor Patch | mit Patch |
|---|---|---|
| Atlas-Klassen (`real`) | 30 | **34** |
| horror | Block 5, 11 Farben, `real` (Proc) | **Block 30, 10 Farben** = Sheet-Palette |
| toad | Block 2, 9 Farben | **Block 31, 8 Farben** |
| wolf | Block 0, 10 Farben | **Block 32, 10 Farben** |
| mudling | Block 4, 9 Farben | **Block 33, 7 Farben** |
| JS-Fehler | 0 | 0 |

Die Block-Farbzahlen 10/8/10/7 stimmen exakt mit den importierten Sheet-Paletten überein →
die Sheets werden im 3D-Pfad gebunden. In-Game-Shots **mit Patch** liegen in
`~/games/.evidence/m11-enforced-sheets-import/ingame/` und als Abnahme-Bilder in
`shots/abnahme/m11-enforced-sheets-*-ingame-*.png`.

**Was der übernehmende Job noch tun muss (Reihenfolge):**
1. Patch anwenden (`git apply -p1 --check` gegen den aktuellen Stand prüfen).
2. Drei Fremd-Testdateien nachziehen (mit Patch rot, lokal belegt — 5 Tests):
   `tests/render3d-atlas-humanoid.test.ts` (22 → 26 Sheet-Klassen),
   `tests/render3d-gegner-klassen-bind-rest.test.ts` (22/8 → 26/4, Hover wisp+horror,
   Zellfüllungs-Pin 22 → 26 Dateien),
   `tests/render3d-zielgroesse-klassen.test.ts` (pre-bind-Klassen-heightM).
3. `npm run build` und `node scripts/m11-atlas-ktx2-bake.mjs` erneut laufen lassen, damit
   `atlas-combined.json/.ktx2` die neuen Blöcke enthält (sonst greift der Stale-Schutz des
   ASTC-Pfads und der RGBA8-Fallback bleibt — funktional korrekt, aber ohne VRAM-Gewinn).

**Was hier schon erledigt ist:** `atlas-combined.json` ist neu gebacken (27 per-Typ-Sheets,
`bakedAt` 2026-12-01T18:0xZ); die KTX2-Bytes sind unverändert, weil sich der Runtime-Bake ohne
den `SHEET_CLASSES`-Wechsel nicht ändert (der Manifest-Pin
`tests/render3d-atlas-ktx2-rebake.test.ts` ist damit grün, ohne eine falsche KTX2 zu behaupten).

## K4 AD-Abnahme

(Siehe Abschnitt „AD-Urteil" unten — Belege: 4 Kontaktbögen 2× und In-Game 1280×720/640×360.)

## Tests / Pins

- `tests/m11-enforced-sheets-import.test.ts` (21 Tests): Raster 384²/4×4 à 96, `framesSource`
  `[0,2,4,6]`, `dirsSource` `[0,2,4,mirror(2)]`, 16/16 Zellen belegt, 0 Ober-/Unterkanten-Bleed,
  0 weiche Alpha, **jeder** opake Texel exakt in der gepinnten Forge-Palette, Zeile 3 = Spiegel
  von Zeile 1, `quelle.atlasSha256` = Datei-Hash, Re-Snap idempotent (0 Pixel geändert),
  `VARIANTS` = genau die 6 Runde-3-Bakes.
- Aggregat-Pins nachgezogen (in beiden Commits begründet): `tests/enemies-figures-coverage.test.ts`
  COVERAGE_PIN 21 → 25 (`AD_PASS` bleibt für die 4 Typen `false`, bis das AD-Urteil eingetragen
  ist — der Pin zählt Verfügbarkeit), `tests/m11-gegner-harpy-imp-groesse.test.ts` erlaubte
  Typ-Verzeichnisse + 4 Namen (Hashes pinnt der neue Test).

## Abnahme-Belege

- `npx tsc --noEmit` rc=0
- `npm run build` rc=0 (`lf-3d-entry-build: 17 Prop-GLBs …`)
- `npm test`: 546 Testdateien / 5888 Tests grün
- 3D-Probe: Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig,
  kein SwiftShader), 0 JS-Fehler in beiden Läufen (vor/nach Patch).

## Offene Punkte

1. **K3-Bindung** (siehe oben): Patch + 3 Testdateien + KTX2-Rebake beim Claim-Inhaber; Karte #33265 `blocked`.
2. `horror-5390` hat eine Quellzelle, die die Quellkante berührt (Zipfel). Im 96-px-Atlas ist die
   Zellkante frei; falls AD den Zipfel als abgeschnitten bewertet, wäre 8d16 die Alternative
   (Zahlen oben) — kein Re-Forge.
3. Die In-Game-Abnahmebilder sind mit dem (nicht committeten) Bind-Patch gebaut; der committete
   Stand zeigt die 4 Typen noch als Proc-Bake, bis Punkt 1 erledigt ist.
