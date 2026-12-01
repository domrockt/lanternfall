# Lane m11-render3d-terrain-minfilter — Boden-Sampler: Flimmern im Fernband

Stand 2026-12-01. Branch `m11-render3d-terrain-minfilter`, Worktree
`/home/ai/games/lf-lanes/m11-render3d-terrain-minfilter`. Quelle: Board-Karte
**#15987** („m11-proto-atlas-512 Follow-up: terrain.ts-Sampler trilinear").
Karten dieser Lane: **#31206** (K1 Probe/Vorher), **#31207** (K2 Fix),
**#31208** (K3 Test), **#31209** (K4 Nachher/Gates/AD), **#31210** (K5 Doku).

Auftrag: Fernband-Flimmern des 32-Texel/m-Bodens senken, Pixel-Look im Nahband
halten. Vorgeschlagener Hebel: `minFilter` bewusst setzen
(LinearMipmapLinear) + `anisotropy` 1–4, `magFilter` bleibt Nearest.

## Ergebnis in einem Satz

Der wirksame Hebel (**`minFilter = LinearMipmapLinearFilter`**) ist bereits seit
Lane `m11-render3d-terrain-filter` (Fix #16476) auf main; er senkt das
Zeit-Flimmern im Fernband gegenüber dem in #15987 genannten Zustand
(`NearestMipmapLinearFilter`) um **−80,4 % (game) / −48,7 % (overview)**.
Der zusätzliche Hebel `anisotropy` ist in **three r0.187 unter
`magFilter = NearestFilter` wirkungslos** (Früh-Return in
`WebGLTextures.js:756`) und würde bei linearer Vergrößerung das Flimmern sogar
**erhöhen** — er ist damit widerlegt, nicht nur neutral. Diese Lane pinnt den
wirksamen Sampler als `GROUND_SAMPLER`-Konstante + Regressionstest.

## Scope (wichtig, ehrlich)

Gemessen wird der **TerrainRing** aus `src/render3d/terrain.ts` — der einzige
Konsument der dort gebauten Boden-Textur (`makeGroundTexture`). Der
**Live-Entry** (`main.ts`) rendert den Boden über `worldfield.ts`; terrain.ts
ist dort toter Code (bereits belegt in
`docs/lanes/m11-render3d-terrain-filter.md`, K3-Hauptbefund — hier nicht erneut
untersucht). `worldfield.ts` ist in dieser Lane tabu und sampelt bereits
`minFilter = LinearMipmapLinearFilter` + `magFilter = NearestFilter`; die
Anisotropie-Sperre von three gilt dort genauso. **Kein Bedarf an einer
worldfield-Änderung für diesen Hebel.**

## K1 — Probe + VORHER-Messung (Commit `394a3b4c`, #31206)

`scripts/m11-terrain-minfilter-probe.mjs` (NEU, Werkzeug):

- TerrainRing standalone (Route-Interception statt main.ts-Boot), 1280×720,
  `setDebugBasic()` → reiner Textur-Sampler (kein Toon/Licht/Post im Diff),
  Wasser/Schilf im Masken-Pass aus → **nur Bodenpixel**.
- 2 Posen am Anker (48,48): `game` (ZIELSZENE_CAM_GAME = `CAM_SETUP.game`,
  dist 25 / tilt 50 / fov 25) und `overview` (dist 70 / tilt 60 / fov 40 —
  eigene feste Übersicht, weil `CAM_SETUP.overview` die Ring-Kante als Void im
  oberen Drittel hat, dort also keine Bodenpixel liegen).
- Je Pose 2 Frames A/B, die sich **nur** durch einen **1-Bildpixel-Yaw**
  (Bob/Atem) unterscheiden. Begründung: zwei Frames eines statischen Samplers
  sind bitgleich; Flimmern ist die Sampler-Reaktion auf Frame-zu-Frame-
  Bewegung. Sim-Zeit eingefroren, keine Objekte, kein Post-Grain.
- Metrik je Band (Fernband y < 35 %, Nahband y > 65 %): `meanAbs` (mittlere
  |RGB-Differenz|), `flickerPct` (Pixel mit max. Kanaldifferenz > 12), plus
  Sampler-Werte und Texturspeicher im JSON.
- **Gates vor der Messung im Skript gepinnt** (`GATE`): farFlicker ≤ 0,75 ·
  farMean ≤ 1,0 · nearMean ≤ 1,10 · texMem ≤ 1,40 · 0 JS-Fehler · AD ≥ 4/5.

Vorher-Lauf des Ist-Stands (min trilinear, mag Nearest, anisotropy 1) — **das
ist der Stand VOR dieser Lane, nicht der Zustand aus #15987** (der war schon
durch #16476 behoben; darum ist er bytegleich zum Nachher-Lauf):

| Pose | Fernband flicker | Fernband mean | Nahband flicker | Nahband mean |
|---|---|---|---|---|
| game | 1,312 % | 2,505 | 5,509 % | 3,954 |
| overview | 3,332 % | 2,867 | 4,460 % | 3,308 |

Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
maxAnisotropy 16, Texturspeicher 2,667 MiB (2× 512² + Mipmaps), 0 JS-Fehler.
Belege: `~/games/.evidence/m11-render3d-terrain-minfilter/minfilter-vorher.json`,
PNGs `shots/abnahme/m11-terrain-minfilter-vorher-{game,overview}.png`.

**Kartenstand-Kontrolle** (der in #15987 genannte Zustand,
`minFilter = NearestMipmapLinearFilter` — three-Konstante **1005**, vgl.
`node_modules/three/src/constants.js`: 1004 = NearestMipmapNearest, 1005 =
NearestMipmapLinear, 1006 = Linear, 1008 = LinearMipmapLinear. Der Wert wurde
nur für den Kontrolllauf temporär gesetzt und danach zurückgesetzt;
`minfilter-dbg.json`):

| Pose | Fernband flicker | Fernband mean | Nahband flicker | Nahband mean |
|---|---|---|---|---|
| game | 6,697 % | 3,563 | 19,236 % | 6,150 |
| overview | 6,492 % | 3,326 | 7,538 % | 4,228 |

## K2 — Fix (Commit `32f42f2d`, #31207)

`src/render3d/terrain.ts`: Sampler als **`export const GROUND_SAMPLER`**
(`magFilter Nearest`, `minFilter LinearMipmapLinear`, `anisotropy 1`,
`generateMipmaps true`); `makeGroundTexture` setzt daraus. Kein Shader-Umbau,
keine fremde Datei.

Warum `anisotropy 1` und nicht 4 (Messung, nicht Geschmack):

1. three r0.187 setzt `TEXTURE_MAX_ANISOTROPY` nur, wenn
   `magFilter !== NearestFilter` — `node_modules/three/src/renderers/webgl/
   WebGLTextures.js:756` (`if ( texture.magFilter === NearestFilter ) return;`).
   Unter dem geforderten Nearest-magFilter ist der Wert also wirkungslos.
2. Gemessen: anisotropy **1 / 4 / 16 bitgleich** (nur das JSON-Feld ändert
   sich; `minfilter-vorher.json`, `minfilter-nachher.json`, `minfilter-dbg16.json`).
3. Kontrolllauf mit `magFilter = LinearFilter` (nur temporär, nicht committet):
   anisotropy 4 **verschlechtert** das Zeit-Flimmern im Fernband
   (game 1,312 % → 5,307 %, mean 2,505 → 3,912; overview 3,332 % → 4,544 %;
   `minfilter-ctl-lin-a4.json`). Anisotropie schärft ferne Texel, die bei
   1-px-Bewegung dann mehr Differenz erzeugen — sie beruhigt das Bild nicht.

Der Wert 1 ist damit der einzige ehrliche Pin; die Konstante dokumentiert die
Absicht und schützt den wirksamen `minFilter`-Wert.

## K3 — Test (Commit `59b82e0b`, #31208)

`tests/render3d-terrain-minfilter.test.ts` (2/2 grün): pinnt `GROUND_SAMPLER`
und die instanziierte `CanvasTexture` (TerrainRing mit document-Stub) —
`minFilter = LinearMipmapLinearFilter` (kein Rückfall auf NearestMipmapLinear),
`magFilter = NearestFilter` (Pixel-Look), Mipmaps an, `anisotropy = 1`
(Begründung im Testkommentar).

## K4 — Nachher-Messung + Gates (Commit siehe Commit-Historie, #31209)

Gleiche Probe, `--tag nachher`, finaler Code (`anisotropy 1`, explizite
Konstante). Die PNGs sind **bitgleich** zu K1 (md5 gleich) — erwartbar, weil der
einzige zusätzliche Hebel nachweislich wirkungslos ist. Gates gegen den
**Kartenstand** (#15987: NearestMipmapLinear → Ist-Stand trilinear):

| Gate | game | overview | Urteil |
|---|---|---|---|
| Fernband-Flimmer ≤ −25 % | 6,697 → 1,312 % (**−80,4 %**) | 6,492 → 3,332 % (**−48,7 %**) | PASS |
| Fernband mean sinkt | 3,563 → 2,505 (**−29,7 %**) | 3,326 → 2,867 (**−13,8 %**) | PASS |
| Nahband mean ≤ +10 % | 6,150 → 3,954 (**−35,7 %**) | 4,228 → 3,308 (**−21,8 %**) | PASS |
| Texturspeicher ≤ +40 % | 2,667 → 2,667 MiB (**±0 %**) | — | PASS |
| 0 JS-Fehler | 0 | 0 | PASS |
| AD-Urteil ≥ 4/5 | siehe unten | | |

Gegen K1 (Ist-Stand vor dieser Lane) sind die Werte identisch (bytegleiche
PNGs/md5 und identische `posesResult`); das `compare`-Objekt im
`minfilter-nachher.json` bezieht sich bewusst auf `refTag: "dbg"`
(Gates gegen den Kartenstand), nicht auf K1. Der Kartenhebel war schon auf
main; diese Lane liefert Verifikation, Guard und die Widerlegung des
Anisotropie-Hebbels.

Belege: `~/games/.evidence/m11-render3d-terrain-minfilter/minfilter-nachher.json`,
`shots/abnahme/m11-terrain-minfilter-nachher-{game,overview}.png`,
Kontrollläufe `minfilter-dbg.json` (Kartenstand),
`shots/abnahme/m11-terrain-minfilter-kartenstand-{game,overview}.png`,
`minfilter-dbg16.json`, `minfilter-ctl-lin-a1.json`, `minfilter-ctl-lin-a4.json`
(Kontrollen schreiben ihre PNGs nur nach `.evidence`, nicht nach git).

### art-director-Abnahme

**Runde 2 (nach Faktenkorrektur): PASS — Sampler-Delta-Note 4/5** (A Fernband 4/4,
B Nahband 4/4, C Nähte/Artefakte 5/5; A/B in beiden Posen gleich bewertet).

- **A Fernband-Ruhe** (`game` y<252): Stipple/Blockcluster des Kartenstands weg
  (`lapStd` 24,7→19,7, `gradMean` 3,58→2,52), Flächenkontrast bleibt
  (`std` 14,31→13,76) — ruhig, nicht matschig. `overview`: gleiches Bild
  (`lapStd` 26,2→23,7, `std` 20,4→20,1), Tümpel-/Uferkonturen scharf.
- **B Nahband** (`game` y>468): Glättung gleichmäßig ohne Fransen
  (`lapStd` 32,7→23,8, `std` 15,3→14,4 = Struktur bleibt), Tümpelkanten hart
  gestuft; bei 1:1–3× nicht als Matsch lesbar. `overview`: grobes Speckle weg,
  Muster/Ufer-Saum unverändert.
- **C Nähte/Banding**: keine Mip-Nähte/Bänder (max. Zeilensprung 1,6/255);
  nur 0,15–0,18 % der Pixel mit *schärferem* Gradienten (max +28 an
  Tümpelkanten = 1-px-Kantenverschiebung, kein Halo/Ringing).
- **Residual (kein Blocker):** bei dist 25 / tilt 50 verliert das Nahband ~46 %
  Mikrokontrast — der Preis der Trilinear-Ruhe; hebelbar nur über
  Texturauflösung/Chunk-Varianten (Textur-/Detail-Karte, nicht Sampler).
- **Out of scope, hier vermerkt:** Kachelmuster (Periode 225 px `game` /
  64 px `overview`) = Textur-/UV-Karte; Live-Pfad `worldfield.ts` (tabu) —
  diese Messung sagt nichts über die APK-Sicht.
- Belege: `/home/ai/tmp/m11-render3d-terrain-minfilter/ad-crops/`
  (`diff-x8-game.png`, `diff-x8-overview.png`,
  `far-detail-dbg-vs-nachher-x6.png`, `near-detail-dbg-vs-nachher-x8.png`,
  `{dbg,nachher}-{game,overview}-{far,near}-x3.png`).

AD-Runde 1 (Note 2/FAIL) ist mit der Konstanten-Tabelle oben und dem korrekten
Delta-Bildpaar gegenstandslos; der art-director hat den Befund ausdrücklich
zurückgenommen.

**Beleg-Interpretation (zur Einordnung der AD-Runde 1):** Das K1-PNG
`minfilter-vorher-*.png` wurde **vor jeder Code-Änderung** dieser Lane
(Commit `394a3b4c`, Code = `32f42f2d^`) aus dem unveränderten Stand erzeugt.
Dass es bytegleich zum Nachher-PNG ist, ist genau der Beweis, dass diese Lane
den Sampler semantisch nicht verändert hat (nur Konstante + `anisotropy 1`).
Das eigentliche Delta-Bildpaar ist **Kartenstand (`minfilter-dbg-*`, three-
Konstante 1005 = NearestMipmapLinear, der in #15987 genannte Zustand) →
Ist-Stand (`minfilter-nachher-*`)**; es liegt als
`shots/abnahme/m11-terrain-minfilter-kartenstand-{game,overview}.png` bei.


## K5 — Abnahme / Doku (#31210)

- `npx tsc --noEmit` rc=0, `npm run build` rc=0,
  `npx vitest run tests/render3d-terrain-minfilter.test.ts` 2/2 grün.
- Volle Suite: **5506/5506 grün** im Reviewer-Lauf (522 Files). Ein früherer
  Volllauf zeigte 5505/5506, weil `src/worldgen/terrain.test.ts` unter 522
  parallelen Workern das 5-s-Limit riss — isoliert 9/9 grün (2,65 s), keine
  Berührung von `src/worldgen/**`.
- Probe-Läufe: 0 JS-/Console-Fehler, Renderer Mesa Intel RPL-S (kein
  SwiftShader).

## Offene Punkte / Empfehlung

- **#15987 kann geschlossen werden:** der dort genannte Zustand
  (NearestMipmapLinear) ist seit #16476 behoben; die neue Zeit-Flimmer-Metrik
  belegt −80,4 % / −48,7 % im Fernband. Der Guard-Test verhindert einen
  Rückfall.
- **Anisotropie als Folgeschritt streichen:** unter `magFilter = Nearest`
  (three r0.187, WebGLTextures.js:756) wirkungslos und bei linearem magFilter
  kontraproduktiv (Flimmern +305 %). Gilt auch für `worldfield.ts` — dort
  bereits trilinear, keine Änderung nötig.
- Kein Shader-/Mip-Bias-Hebel in dieser Lane (K2 verbietet Shader-Umbau); ein
  Bias-Hebel wäre nur mit Shader-Arbeit in `worldfield.ts` möglich und ist
  nach der Messlage nicht nötig.
- **AD-Residual (nicht Sampler, eigene Karte):** beim TerrainRing-Nahband
  (dist 25 / tilt 50) kostet die Trilinear-Ruhe ~46 % Mikrokontrast
  (`lapStd` 32,7→23,8). Hebel wären höhere Texturauflösung (>128 Texel/m) oder
  mehr Kachel-Varianten — Textur-/Detail-Karte, nicht diese Lane.
- **AD-Befund (nicht Sampler):** sichtbares Kachelmuster im TerrainRing
  (Periode 225 px `game` / 64 px `overview`); ebenfalls Textur-/UV-Karte.
