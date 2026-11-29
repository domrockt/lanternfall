# Lane m11-render3d-ambient-life — Welt-Lebendigkeit im HD-2D-Renderer

Dom-Qualitätslatte 21:50Z Punkt 5: die Szene soll nachts atmosphärisch und lebendig
wirken — leichte Bewegung und Licht-Streuung über den bestehenden Detail-Layer.
Kein Umbau, keine neuen Systeme: `src/render3d/details.ts` hat drei Verhaltensarten
(Wind, Glühwürmchen, Pilzlicht-Emissive) bekommen; `lights.ts`, `worldfield.ts`,
`terrain.ts`, `main.ts`, `water.ts` wurden **nicht** angefasst.

## Karten

### K1 (#18424) — Ist-Stand belegt (Commit 61b034ca)
- Neues Probe-Skript `scripts/m11-render3d-ambientlife-probe.mjs` (Muster
  `m11-render3d-wateranim-probe.mjs`: vite-Middleware + Mini-Szene aus den ECHTEN
  Renderer-Modulen LightsRig + WorldField + DetailLayer, Kamera-Mathematik 1:1 aus
  `main.ts` CAM_SETUP, Festzeit-Frames `frameAt(t)`).
- Liefert 2 Standbilder nativ 640×360 (Spieler-Nahaufnahme mit Pilz+Schilf, Ufer)
  + JSON-Zähler der Detail-Instanzen je Art (neu: `DetailLayer.countsByKind`,
  rein beobachtend; `makeReeds` exportiert für die Probe-Zielwahl).
- Vorher-Belege: `~/games/.evidence/m11-render3d-ambient-life/ambientlife-before-*.png|json`
  (total 5332 Instanzen: tuft 1950, pebble 1207, leaf 541, clod 895, mushlight 102,
  bone 528, reed 109).

### K2 (#18425) — Schilf/Gras-Wind (Commit 5aa5748a)
- `detailSwayPhase(x,z)`: reine Welt-Hash-Phase (früher inline im Instanzdaten-Bau),
  `swayAmplitude(sprite)`: Schilf 0.055, übrige aufrecht 0.02.
- Shader: zwei überlagerte Sinus (1.7 Hz + 2.9 Hz × 0.4), **weltfeste Windrichtung**
  (0.94, 0, 0.34) statt Kamera-Rechts, Bodenanker fix (Offset ∝ uv.y, kein Sprung).
- Belege: 2 Festzeit-Frames dt = 0.4 s → Band-Diff > 0 (ufer Band 2 = Schilf-Nähe:
  diffMean 8.788, 8323 px); gleicher Tick (2× frameAt(7.25)) **bitgleich**
  (Selbst-Vergleich = 0 bestätigt die Messmethode).
- Tests `tests/render3d-ambient-life.test.ts`: 5 Pins (Phase rein berechenbar,
  Amplituden-Grenzen, Stetigkeit/Determinismus, Instanzdaten = Hash-Phase,
  **keine Allokation pro Frame** — Instanz-Buffer bleiben dieselben Objekte).
- Probe-Fix (Iteration 2 von max. 2): Band-Diff aus PNG-Data-URLs, nicht vom
  WebGL-Canvas (Drawing-Buffer wird nach dem Compositing geleert).

### K3 (#18426) — Glühwürmchen (Commit 791ab2a7)
- 12 aktive Instanzen (Korridor 8–15, `FIREFLY_COUNT = 12`), Sprite 4 (SPRITE_GLOW,
  im Atlas vorhanden), **eigene additive Mesh-Ebene** im DetailLayer
  (AdditiveBlending, depthWrite = false, derselbe 256×32-Atlas — keine Zusatz-Textur).
- Platzierung deterministisch an Senken/Ufern (begehbare Zellen mit Wasser-Nachbar
  ODER Höhe < 0.2 m), Auswahl per Welt-Hash-Sortierung — Build-Zeit, kein Frame-Pfad.
- Drift (Lissajous ≤ 1.4 m horizontal, ±0.25 m Auf/Ab) und sanftes Blinken
  (Puls 0.15…1, quadratisch geglättet) sind **reine Shader-Funktionen** aus
  uTime + Welt-Hash-Phase — kein `lights.ts`-Eingriff, keine echten Punktlichter
  (das bleibt Folge-Karte, falls art-director echtes Licht fordert).
- Belege: Probe `counts.glow = 12`, Determinismus bitgleich; sichtbare Punkte in
  nah/ufer-Shots. Tests: Korridor, Drift-Grenzen, Platzierungs-Determinismus.

### K4 (#18427) — Pilzlicht-Emissive (Commit d1ed56a7)
- Sprite 6 wird im Fragment-Shader vom Nacht-Mist **komplett** und vom
  Distanz-Nebel zu 70 % ausgenommen (Glühkern leuchtet konstant, pulst nicht mit
  dem Nebel); Boost klein (×1.1) — kein Washout. Ferne Pilze behalten 30 % Nebel
  (keine falschen Lichtpunkte am Horizont).
- Mixel-Regel unberührt: eine Pixelgröße, magFilter bleibt Nearest, nie > 1x
  hochskaliert (Pinned im details-filter-Test).
- Beleg: gegen before sind bei sonst identischem Frame genau 128 Pixel im
  Pilz-Halo verändert (Rest des Diff = die neuen K3-Glühwürmchen);
  `DETAIL_FRAG` exportiert + 2 Test-Pins.

### K5 (#18428) — Abnahme
- Nachher-Belege: `~/games/.evidence/m11-render3d-ambient-life/ambientlife-after-*.png|json`
  (gleiche Kameras/Zeit wie before; Zähler: glow 15; Determinismus bitgleich; Wind-Diffs wie K2).
- Abnahme-Bilder in git: `shots/abnahme/m11-render3d-ambient-life-{vor,nach}-{nah,ufer}.png`
  + 10-s-GIF `m11-render3d-ambient-life-nach-ufer.gif` (40 Frames, native 640×360,
  Echtzeit-Takt 4 fps).

#### art-director Runde 1: FAIL 3/5 → Fix-Runde (Commit 37fbf507)
1. **Glühwürmchen nicht lesbar** (0 im Ufer-Still, 1 im Nah-Still): vorher
   Hash-Streuung über die ganze Welt + Kern zu klein + Blink-Boden 0.15. Fix:
   15 Tiere an die Anker-nächsten Schilf-Halme gekoppelt (±1 m Offset),
   Kern 0.25·scale (Zwischenstufe 1.0·scale = 68-px-Blobs → korrigiert),
   warme Tönung (emberOrange-Richtung), Blink-Boden 0.3, Puls 0.9 Hz.
   Nachweis: 3 Tiere im Ufer-Blickkegel (8–10 m), im Still sichtbar.
2. **GIF „Boil"**: GIF-Kette jetzt EINE Palette (palettegen Frame 0) +
   `paletteuse=dither=none` — Kodierung verlustfrei.
3. **Sway +1–2 px**: Reed-Amplitude 0.055 → 0.075 (Bodenanker fix geblieben).

#### art-director Runde 2: **PASS 4/5** (2026-11-29)
- Alle drei R1-Defekte substantiell behoben: Glühwürmchen 2-px-Kern + 1-px-Halo,
  warm (kein Grau), Blinken im GIF sanft lesbar; GIF ruhig; Schilf-Sway weich
  und wahrnehmbar. „Der Layer wäre so in einem kommerziellen Pixel-Art-Spiel
  auslieferbar."
- **Korrektur eines eigenen Befunds (wichtig):** Der oben notierte
  „Lantern-Flicker schaltet scene.background"-Befund war FALSCH — Ursache war
  ein Messbug im Lane-eigenen Analyse-Skript (bytes-vs-list-Vergleich ⇒ jeder
  Pixel zählt als diff). R2-Beleg: flacher Himmel in allen 39 GIF-Frame-Paaren
  bitgleich, Eckpixel konstant (10,14,22) in allen 40 Frames; sichtbare Diffs
  sind Halo-Pulsation (Mitte) und organische Wasser-Glints. **Kein
  Handlungsbedarf für die lantern-detail-Lane aus diesem Punkt.**
- Restschwäche (kein FAIL, als Folge notiert): 1 Glühwürmchen im Ufer-Still
  sofort lesbar, 2 schwach — Blink-Boden 0.3 macht den AUS-Zustand matt-braun.
  Empfehlung: floor 0.3 → ~0.45 und/oder AUS-Zustand wärmer tönen.

## Abnahme-Kriterien (Ergebnis)
| Kriterium | Ergebnis |
|---|---|
| Wind sichtbar + deterministisch | ✅ Band-Diff > 0 (dt 0.4 s), gleicher Tick bitgleich, Test-Pins grün |
| Glühwürmchen 8–15 aktiv, additiv, Textur ≤ Zielgröße | ✅ glow = 15, AdditiveBlending, gemeinsamer 256×32-Atlas |
| art-director ≥ 4/5 (Lebendigkeit/Mischung, Dom-Latte 21:50Z) | ✅ **R2 PASS 4/5** (R1 FAIL 3/5 → Fix 37fbf507) |
| tsc / build / Tests | ✅ rc=0 / rc=0 / grün (322 Dateien, 3461 Tests) |

## Offene Punkte / Folge-Karten
- **Glühwürmchen-AN-Dichte** (art-director R2-Empfehlung): Blink-Boden 0.3 →
  ~0.45 und/oder AUS-Zustand wärmer tönen, damit ≥ 3 Tiere im Ufer-Still ohne
  Rätselraten gleichzeitig glimmen. Kleine Folge-Karte, nur `details.ts`.
- Echte Punktlichter für Glühwürmchen/Pilze (Licht **streuend** auf Boden/Umgebung)
  bleiben offen — bewusst NICHT in dieser Lane (`lights.ts` fremd).
- Der Lantern-Halo im Ufer-Shot stammt aus der LightsRig (Szene, nicht Detail-Layer).
