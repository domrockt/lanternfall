# Lane m11-proc-anim-toad-polish — toad-Restpunkte aus m11-proc-anim-quadrupede (Mini-Fix, 2026-11-29)

Auftrag: Lead 2026-11-29T02:10Z — die zwei nicht-blockierenden toad-Restpunkte aus
`docs/lanes/m11-proc-anim-quadrupede.md` (K5, art-director PASS 4,3/5, Abschnitt
„Nicht-blockierende Anmerkungen"): (1) Passing-Posen ±4° → ±6–7°, (2) toad-Schattenseite
zu nah am Bodenton. **NUR toad** — `bog-rat-prop.json` bleibt bit-identisch
(Abnahmekriterium 1, geprüft per `git status`/`git diff`: keine Änderung).

## Befund (Ausgangsstand)

- Passing-Posen Frames 1/3 des toad (±4°) ergaben nur 1 192 px AE-Differenz
  f1↔f3 (640×480, Palette-Snap) — f1 und f3 lasen sich fast identisch.
- Bodennahe toad-Parts (Sprungfüsse hinten) in `mossNight #16261E`; in der
  Toon-Schattenstufe (×0.55 → ≈ #0c1511) Abstand euklidisch ΔRGB ≈ 9.1 zum
  Bodenton `nightDeep #0A0E16` — Schattenseite las sich mit dem Boden verschmelzend.

## Änderung (Commit 3bfe6d5c, Karte #16716)

`assets/recipes/enemies/toad-prop.json`:
1. `legAnglesDeg` Frames 1/3: ±4° → **±7°** (Klassenkonvention Passing-Pose wie
   bog_rat, Restpunkt-Forderung ±6–7° erfüllt; Test-Guard ≥ ±6°).
2. Sprungfüsse hinten links/rechts: `mossNight` → **`mossDark`** (eine Stufe über
   dem Bodenton), Rolle im Rezept dokumentiert.
3. `note`/`forgeNotes` um die Restpunkt-Begründung ergänzt.

### Farbtafel Vorher → Nachher (RGB-Abstand als Zahl, euklidisch ΔRGB)

| Fläche | Rolle vor | Rolle nach | ΔRGB zu Bodenton `nightDeep #0A0E16` (Lichtseite ×1.0) | ΔRGB zu Bodenton (Schattenstufe ×0.55) |
|---|---|---|---|---|
| Sprungfuss hinten li./re. | mossNight `#16261E` | mossDark `#22382A` | 28.0 → **52.3** | 9.1 → **19.0** |
| Körper/Kopf-Schattenflanke | mossDark `#22382A` (unverändert) | — | 52.3 | 19.0; nach Palette-Snap auf `mossNight #16261E` quantisiert, ΔRGB 9.0 zur Probe-Bodenplatte `night #101724` |
| Warzen (Drüsenwarzen li./re.) | mossNight `#16261E` (unverändert) | — | 28.0 | liegen kopfoberseits auf der Lichtseite und lesen gegen den `mossDark`-Kopf (ΔRGB 24.9), nicht bodennah |

Ehrliche Einordnung: Die Körper-Schattenflanke landet nach Toon-Stufe 0.55 und
32-Farben-Snap weiterhin auf `mossNight #16261E` — das ist ein Klasseneffekt des
Snaps (gilt genauso für die bog_rat-Flanke aus `emberBrown`), nicht vom Rezept
trennbar, ohne den ganzen Farbwert der Kröte zu verschieben. Die bodennahen Parts
(Sprungfüsse) sind mit dem Fix eine volle Palette-Stufe + ΔRGB 52.3 (Lichtseite)
bzw. 19.0 (Schattenstufe) vom Bodenton entfernt; die ursprüngliche Empfehlung
„im Spiel-Layout mit Rim/Nebel prüfen" bleibt für die Körperflanke bestehen
(kein Rezept-Problem, Folge-Hebel: In-Game-Beleuchtung).

## Belege

- Probe: `scripts/m11-proc-anim-quadruped-probe.mjs`, Lauf `PROBE_ONLY=toad`
  (bog_rat-Frames unberührt; toad-Belege unter eigenem Präfix `m11-proc-anim-toad-*`).
- Nachher: `shots/abnahme/m11-proc-anim-toad-toad-frame-{0..3}.png` +
  `m11-proc-anim-toad-toad.gif` (Vollframes, 5 fps aus dem Rezept).
- Vorher (Vergleichsbeleg, bit-identisch aus der quadrupede-Lane):
  `shots/abnahme/m11-proc-anim-quadruped-toad-frame-{0..3}.png` + GIF.
- Evidence-JSON: `~/games/.evidence/m11-proc-anim-toad-polish/m11-proc-anim-toad-probe-evidence.json`
  — **Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`**
  (iGPU, kein SwiftShader/llvmpipe — Probe exit 1 bei Software-Renderer),
  **0 JS-Fehler**, Palette-Snap 32 Farben (Histogramm: nur Palettenfarben).
- Sichtprüfung Kontroll-Zoom (3× nearest, Crop 300×260 um Figur): Passing-Pose
  f1/f3 mit deutlich geschwenkten Beinpaaren; Sprungfüsse/mossDark klar vom
  Boden (blau-navy) getrennt lesbar. Zoom-Vergleiche:
  `~/tmp/m11-proc-anim-toad-polish/cmp-1.png`, `cmp-3.png` (links vor, rechts nach).

### Messwerte

| Metrik | vor | nach |
|---|---|---|
| AE f1↔f3 (Passing-Sichtbarkeit) | 1 192 px | **1 962 px** (+65 %) |
| AE f0↔f2 (Stance-Gegenphase, Referenz) | 3 678 px | 3 638 px (±1 %, unverändert erwartet — Stance-Frames 0/2 nicht angefasst) |
| AE alt-f1 ↔ neu-f1 (Pose geändert) | — | 1 049 px |

Alle AE-Werte dieser Tabelle mit ImageMagick `compare -metric AE` auf den
640×480-Vollframes (Palette-Snap) gemessen; der 1 192-px-Vorher-Wert für f1↔f3
stimmt mit der quadrupede-Lane-Doku überein (gleiche Metrik, gleiche Frames).

## Tests / Build (Karte #16718, Commit 181c4cd3)

- `tests/bog-rat-toad-proc.test.ts`: 2 neue Regression-Guards —
  (a) toad Passing-Posen f1/f3 = ±7° (≥ 6°, < swingDeg 12),
  (b) Sprungfüsse `mossDark` statt `mossNight`.
  **21/21** Tests der Datei grün; Full-Suite **3016/3016** (280 Files) grün;
  `npx tsc --noEmit` rc=0; `npm run build` rc=0; 0 JS-Fehler im Probe-Render.

## art-director-Abnahme (Karte #16719)

- Ausgangsstand: PASS 4,3/5 (m11-proc-anim-quadrupede K5).
- **Urteil 2026-11-29: PASS — Note 4,5/5** (kein „muss neu“, kein „nachbessern“
  im Rezept-Hebel). Belegt im Subagenten-Protokoll (art-director, 3× nearest
  Zoom auf Vorher/Nachher-Paar):
  - (a) Passing f1 ≠ f3 lesbar: Fuß-Winkel/Extension unterscheiden sich sichtbar;
    AE 1 192 → 1 962 px korroboriert; alt-f1↔neu-f1 1 049 px = Pose echt geändert.
  - (b) Sprungfüsse mossDark: hinteres Bein liest sich im Fuß-Crop klar gegen die
    Schattenplatte (vorher fast versunkene Flanke); Lichtseite ΔRGB 52 zu nightDeep.
  - (c) Keine Regression: Silhouette, Warzen, Maul-Band, Augen, Hopp-Bob, Palette
    identisch zum 4,3/5-Stand; GIF sauber, kein Flackern.
  - Belegkette: Evidence-JSON mit Renderer `ANGLE Mesa Intel(R) Graphics (RPL-S)`
    (kein SwiftShader), 0 JS-Fehler, Palette-Snap 32 Farben.
  - Verbleibender dokumentierter Hinweis (kein FAIL-Grund): Körper-Schattenflanke
    snappt weiterhin auf mossNight — Klassen-Effekt des 32-Farben-Snaps, nur per
    Rim/Nebel im Spiel-Layout zu trennen (außerhalb des Rezept-Hebels).
- Belegpfade: Vorher `shots/abnahme/m11-proc-anim-quadruped-toad-*`, Nachher
  `shots/abnahme/m11-proc-anim-toad-toad-*`, Evidence
  `~/games/.evidence/m11-proc-anim-toad-polish/m11-proc-anim-toad-probe-evidence.json`.

## Offene Punkte

- Körper-Schattenflanke nach Snap ≈ Bodenton: Klassen-effekt (32-Farben-Snap +
  Toon 0.55), Hebel liegt im Spiel-Layout (Rim/Nebel), nicht im Rezept —
  Bedarfsmeldung für eine In-Game-Licht-Karte.
- Texturierung/Detail (32 Texel/m) bleibt Folge-Asset-Karte (wie im
  quadrupede-Lane-Doc).
