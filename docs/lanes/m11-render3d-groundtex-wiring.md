# Lane m11-render3d-groundtex-wiring — Bodentextur-Wiring (groundtex → terrain.ts)

Briefing: Dom 17:05Z P1.3 „Bodentextur deutlich detaillierter“ (requests.md, Karte #22095-Folge).
Karten #22318–#22321. Belege: `~/games/.evidence/m11-render3d-groundtex-wiring/`.

## K1 — Vorher-Probe (Ist-Stand Lane-Worktree)

Instrument: `scripts/m11-render3d-groundtex-wiring-probe.mjs` (--label before, Standbild,
keine flock-Sperre). Beleg: `groundtex-wiring-probe-before.json`, Shots `groundtex-wiring-before-cam0/1.png`.

- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültige iGPU,
  kein SwiftShader; 0 JS-Fehler.
- Basis-Textur: **128 px → 32 Texel/m** (UV-Skala 4 m/Kachel), neutral (Kanalabweichung 0),
  RepeatWrapping + Nearest gesetzt, **nicht kachelbar** (Wrap-Kanten-Delta 133/140 von 255).
- Quelltext-Pins terrain.ts: `groundtexImport: false`, UV-Skala-Zeile `(…)/ 4` vorhanden.
- Sichtprüfung cam0: feinkörniges Rauschen, flache dunkle Fläche — keine Risse/Pfützen/
  Moos-Inseln (deckungsgleich mit dem K1-Befund der Vorgänger-Lane m11-world-boden-detail).

## K2 — Wiring-Status (Kern-Fix): bereits von Vorgänger-Lane umgesetzt, kein Doppelschritt

Belege (zwei Quellen):
1. `git diff` Lane-Stand vs. Branch `m11-world-boden-detail` (`src/render3d/terrain.ts`):
   einzige Änderungen = Import `makeGroundTextureData` + Wrapper `makeGroundTexture(_rng)`
   (Body: `img.data.set(px)`) + Kommentar/Konstanten-Kommentar. **UV-Schleife und BIOME_TINTS
   sind NICHT im Diff = bytegleich.**
2. Commit `b5e701a7` (Karte #22095, Lane m11-world-boden-detail, `.lane-done` 3684ea91) +
   requests.md-UPDATE 19:35Z: „Wiring wurde von der Lane selbst umgesetzt“.

Beleg-Auszug Diff (Lane-Stand → Vorgänger-Stand, `git diff` über terrain.ts):
```diff
+import { makeGroundTextureData } from "../worldgen/groundtex";
-function makeGroundTexture(rng: () => number): THREE.Texture {
+function makeGroundTexture(_rng: () => number): THREE.Texture {
+  const { size: s, data: px } = makeGroundTextureData(WORLD_SEED);
-  … 30 Zeilen Rausch-Loop …
+  img.data.set(px);
-tex.magFilter = THREE.NearestFilter; // 32 Texel/m
+tex.magFilter = THREE.NearestFilter; // 128 Texel/m
```
Nicht im Diff (= bytegleich): UV-Zeile `uv.setXY(i, (pos.getX(i) + ox + half) / 4, -(pos.getZ(i) + oz + half) / 4);`
und `export const BIOME_TINTS = [PAL[29], PAL[28], PAL[6]]`. Probe-Kreuzcheck (K1-Instrument,
--label after, Beleg `groundtex-wiring-probe-after.json`):
`uvScaleIdentisch: true`, `biomeTintsIdentisch: true`, `foreignWired: true`.

Generator-Messwerte (ausgeführt mit WORLD_SEED 1234, rein lesend aus dem Vorgänger-Worktree):
512 px, **128 Texel/m** (tileM 4), neutral (Kanalabweichung 0), **kachelbar** — Wrap-Naht
Mittelwert 22,36/24,45 ≤ Kontrolle 25,75 (Definition wie das gepinnte Vorgänger-Testkriterium
`tests/worldgen-boden-detail.test.ts` „Wrap-Naht nicht stärker als benachbarte Spalten“;
max-Pixel-Delta 109/123 zusätzlich im JSON — 2-px-Korngruppengrenze, kein Naht-Indiz).
Struktur: meanAbsGradient 11,49 (vor: 22,19 auf 128 px — feiner/strukturierter), 151 Graustufen.
Beleg-PNG: `groundtex-wiring-after-tex1x.png` / `-tex4x.png` (4x nearest).

Hinweis zur before-Messung: Kontrollspalten 201/202 liegen außerhalb der 128-px-Kachel
→ `wrapControlMean: null`, Kachelbarkeits-Urteil „false“ für den Ist-Stand ist über die
Naht-Mittel (48,73/49,55 vs. interior 22,19) dennoch eindeutig und korrekt (altes Rauschen
ist nicht gekachelt).

Entscheidung: KEINE zweite Implementierung in dieser Lane —
- `src/worldgen/groundtex.ts` liegt in meinem Worktree nicht (Claim worldgen/** der Vorgänger-
  Lane; Datei kommt mit deren Merge) → ein Import hier wäre nicht baubar/prüfbar,
- identischer Edit würde beim Lane-Merge mit b5e701a7 kollidieren bzw. doppelt landen.
Der ~10-Zeilen-Fix ist damit INHALTLICH ERFÜLLT und kommt mit dem Merge von
m11-world-boden-detail auf main. Diese Lane liefert die unabhängigen Belege (K1/K3/K4).

### Architektur-Hinweis (wichtig fürs Nach-Spuleit)

Die Vorgänger-Lane dokumentiert: der **Live-Boden läuft über `src/render3d/worldfield.ts`**
(prozeduraler Splat-Shader, main.ts `new WorldField`); der terrain.ts-CanvasTexture-Pfad ist im
Live-Scene **ungenutzt**. Das Wiring ist damit korrekt, aber im Live-Bild zunächst wirkungslos;
sichtbarer Hebel für Dom 17:05Z sind die Detail-Decals (SPRITE_CELL 128) + eine spätere
Anbindung des groundtex-Generators an den worldfield-Shader (Folge-Bedarf, requests.md 19:35Z:
„Bodenlicht multiplikativ“).

## K3 — Test-Pins

`tests/render3d-groundtex-wiring.test.ts`: pinnt UV-Skala (4 m/Kachel, Zeile aus terrain.ts),
BIOME_TINTS-Unverändertheit; groundtex-abhängige Pins (Import-Zeile, 512 px = 128 T/m,
Kachelbarkeit, Neutralität) sind aktiv, sobald `src/worldgen/groundtex.ts` im Stand liegt
(=`describe.skip` davor, Grund im Testkopf) — im Lane-Stand grün, nach dem Vorgänger-Merge
auf main voll wirksam.

## K4 — Struktur-Beleg + art-director

Probe --label after führt den Generator aus `m11-world-boden-detail` REIN LESEND aus
(esbuild-Transpile nach ~/tmp, kein Write in deren Worktree — begründete minimalfremd-Berührung):
Texeldichte/Neutralität/Kachelbarkeit + PNG der Textur (1x/4x nearest). art-director-Urteil
Boden gegen ZIELBILD (Ziel >= 4/5) via Subagent.
