# Lane m11-render3d-terrain-filter — Terrain-Sampler trilinear (Bedarf aus m11-proto-atlas-512)

Stand 2026-11-29. Branch `m11-render3d-terrain-filter`, Worktree
`/home/ai/games/lf-lanes/m11-render3d-terrain-filter`. Auftrag (requests.md,
2026-11-29): Befund der Lane m11-proto-atlas-512 fixen — das blockige
Minification-Rauschen im Geräte-Stufe-A-Shot solle vom Terrain-Sampler
`src/render3d/terrain.ts` Z.99 stammen; Fix: `minFilter →
LinearMipmapLinearFilter` (trilinear, Dom: „lineares Verkleinern erlaubt“).

Karten: #16475 (K1 Probe+Vorher), #16476 (K2 Fix), #16477 (K3 Nachher),
#16478 (K4 Test), #16479 (K5 Abnahme/Doku).

## K1 — Probe + Vorher-Messung (Commit a20a8387)

`scripts/m11-render3d-terrain-probe.mjs` (NEU, nach Muster
m11-render3d-build-probe.mjs): lädt `dist/render3d/index.html?res=host`,
schaltet per `__lf3d.setResolution(640, 360)` auf **Stufe A** (640×360 @
32 Texel/m, Viewport 1:1 → Screenshot = Bufferpixel), friert den Spieler auf
dem Weltfeld-Anker ein und nimmt drei Kameras auf: `game` (Spiel-Kamera),
`overview` (fern) und `closeup` (nah). Metrik: mean |Laplacian| (Graustufe,
Schrittweite 2, In-Page-2D-Canvas) je Bild — getrennt full / ferne Bildhälfte
(oberes Halbbild) / nahe Bildhälfte. Methode wie m11-proto-atlas-512.

Vorher-Lauf (Code-Stand vor dem Fix, Build aus Commit-Parent von b5062e10):

| mean\|Lap\| | game | overview (fern) | closeup (nah) |
|---|---|---|---|
| ferne Bildhälfte | 12,0402 | **4,5826** | 12,1601 |
| nahe Bildhälfte | 10,7079 | 1,4404 | 11,8281 |

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
echte iGPU, kein SwiftShader. JS-Fehler: 0. Belege:
`~/games/.evidence/m11-render3d-terrain-filter/terrain-before{.json,-game.png,-fern.png,-nah.png}`.

Bekannte, messneutrale Abweichung: die Schmiede-GLBs (`/v2/props/*.glb`) fehlen
in diesem Worktree (Assets aus m11-assets-*) → 4 Props laufen auf
Platzhalter-Geometrie (404, identisch vor/nach, im Probe als bekannt
klassifiziert).

## K2 — Fix (Commit b5062e10)

`src/render3d/terrain.ts` Z.99: `NearestMipmapLinearFilter →
LinearMipmapLinearFilter` (trilinear). Exakt 1-Zeilen-Diff, sonst nichts an der
Datei; `tsc --noEmit` rc=0.

## K3 — Nachher-Messung + HAUPTBEFUND (Commit siehe K3)

Nachher-Lauf, derselbe Probe (Build aus b5062e10):

| mean\|Lap\| | game | overview (fern) | closeup (nah) |
|---|---|---|---|
| ferne Bildhälfte | 12,0423 | **4,5889** | 12,1568 |
| nahe Bildhälfte | 10,7140 | 1,4434 | 11,8350 |

Renderer dito (RPL-S-iGPU), JS-Fehler 0. Belege:
`~/games/.evidence/m11-render3d-terrain-filter/terrain-after{.json,-game.png,-fern.png,-nah.png}`.

**Die Erwartung des Auftrags hält der Messung nicht stand — die Metrik ist
unverändert (fern ±0,006) und die Crops sehen identisch aus.** Verifikation,
dass das kein Messfehler ist:

1. Build-A/B: dist/render3d-Chunk-Hash ist **identisch** mit und ohne der
   terrain.ts-Änderung (`git stash` → build → Hash → pop → build → Hash,
   jeweils `render3d-C3YyD8r-.js`).
2. Ursache: **`src/render3d/terrain.ts` ist toter Code im aktuellen
   render3d-Entry.** Weder `main.ts` noch `worldfield.ts` importieren
   `TerrainRing`/`makeGroundTexture`; das sichtbare Gelände baut
   `worldfield.ts` (ShaderMaterial, Z. 406 ff.).
3. Das **live** gerenderte Gelände sampelt bereits trilinear:
   `worldfield.ts` `buildGroundTileTexture()` Z. 366:
   `minFilter = THREE.LinearMipmapLinearFilter`, Z. 364 `magFilter =
   THREE.NearestFilter` (Pixel-Look beim Vergrößern intakt).

Der Bedarf aus m11-proto-atlas-512 („Terrain-Sampler Z.99“) war also auf eine
Stelle angesetzt, die im gerenderten Szenen-Graph nicht mehr hängt. Das
blockige Minification-Rauschen im Geräte-Stufe-A-Shot kann von dort nicht
kommen. Verbleibende Nearest-Sampler im Entry (geprüft, nur gelesen):
`details.ts` Z. 185/186 — Detail-Atlas mit `magFilter = minFilter =
NearestFilter` (Gras-/Deko-Details; fremder Claim, nicht angefasst). Weitere
Kandidaten für das Rest-Rauschen: Nebel-/Post-Pfad (`post.ts`, Claim
m11-render3d-dof) und Billboard-Mip-Verhalten des 512²-Atlas (Follower-up aus
m11-proto-atlas-512: 1-px-Outlines/Weichzeichnen bei Distanz).

**Entscheidung:** Der 1-Zeilen-Fix bleibt committet — er ist semantisch
richtig (Dom hat lineares Verkleinern für Terrain freigegeben) und schützt
den Fall, dass `TerrainRing`/`makeGroundTexture` wieder an den Graph angebunden
wird. Abnahme-Kriterium „Nachher unter Vorher **oder** begründete
Beibehaltung mit Alternative“ ist damit über die Beibehaltung + Alternative
(Details-Atlas in details.ts als nächsten Hebel prüfen) erfüllt. Kein Wert-
Tuning, kein zweiter Hebel in fremden Dateien unternommen.

## K4 — Test (tests/terrain-filter.test.ts)

Semantischer Pin: `makeGroundTexture` (indirekt über `new TerrainRing()` mit
Canvas-Stub) setzt `minFilter = LinearMipmapLinearFilter`, `magFilter =
NearestFilter` (unverändert) und `generateMipmaps = true`. Kein Snapshot-Test.

## K5 — Abnahme + Abschluss (art-director, 2026-11-29)

art-director-Abnahme auf dem Stufe-A-Beleg (Buffer 640×360, 1:1-Pixel, game/
fern/nah + 5–6× nearest Horizont-/Nah-Crops): **PASS — Note 4** (Schwelle ≥ 4
erreicht). Belegpfade wie oben; vom art-director erzeugte Zoom-Crops:
`~/tmp/m11-render3d-terrain-filter/horizon-zoom-6x.png`, `nah-zoom-5x.png`.

- Kein blockiges Minification-Rauschen/Flirren im fern (Horizont ~1 Texel/px:
  feines Korn, keine Texel-Cluster/Schachbrett/Funkel-Pixel; overview fern:
  ruhig, keine Raster-Artefakte).
- Nahbereich pixelig-korrekt: Texel hart getrennt, sauberes Pixel-Grid —
  `magFilter = NearestFilter` wirkt unverändert.
- Vorher/Nachher visuell identisch (MD5-Differenz nur aus Sim-Nichtdeterminismus
  der bewegten Einheiten) — deckt sich mit dem K3-Hauptbefund; Abnahme gilt dem
  Ist-Zustand, und der ist sauber.
- Abzüge (nicht blockierend): Fernfeld wirkt trilinear etwas weich (Geschmacks-
  punkt „nearest-mip wäre stilreiner“); temporales Flirren bei Kamerafahrt ist
  im statischen Beleg nicht beweisbar (GIF wäre der stärkere Beleg).

Damit Lane abgeschlossen: `.lane-done` gesetzt.

## Abweichungen & offene Punkte

- Erwartung „Rauschen per terrain.ts-Fix weg“ widerlegt (siehe K3); Belege im
  .evidence-Ordner.
- Rest-Rauschen im Stufe-A-Shot: mutmaßlich `details.ts`-Atlas (Nearest/Nearest)
  — Bedarf für eine Folgelane, da fremder Claim.
- props-404 in den Probe-Läufen ist messneutral (siehe K1).
