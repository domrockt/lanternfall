# Lane m11-render3d-mond-rim-modul (Zielbild F7/F8-Vorstufe)

Ziel: Das Zielbild zeigt **kühle Mondkanten** — Requisiten und Figuren am Lichtrand
bekommen ein blaues Rim (#a8bfff-Tönung, Mond von oben links), Monster „kommen aus
der Dunkelheit". Diese Lane verallgemeinert den gemergten Elite-Rim
(`src/render3d/eliteRim.ts`) zu einem **wiederverwendbaren Mond-Rim-Modul** (Modul +
Probe + Test). Die BINDUNG an Requisiten (`props.ts`/`propsGltf.ts`) bzw. Billboards/
Held (`billboards.ts`/`hero.ts`) folgt in Folge-Karten — die Export-API dieser Lane ist
die Schnittstelle dafür. **Harte Grenze (Claims 12:xxZ): nur `eliteRim.ts` + Probe/Test/
Doku/Shots.**

Belege: `~/games/.evidence/m11-render3d-mond-rim-modul/` (außerhalb des Repos).
Abnahme-Bilder: `shots/abnahme/m11-mond-rim-*.png`.

---

## K1 — Ist-Bild: Elite-Rim-Mechanik (Befund)

Quelle: `src/render3d/eliteRim.ts` (Stand d9be0a34; letzter Funktions-Commit
5122d220 10:22Z — **nur Kommentar-Korrekturen**, Shader/Werte unverändert → der
06:05Z-Probe-Beleg ist gültig für den Ist-Stand).

**Anbindung**
- `new EliteRimLayer(scene, core: EnemyCoreArrays, options)` — liest die SoA-Flags
  des S1-Kerns NUR LESEND (`isEliteSlot = alive|elite` im selben Flag-Byte, via
  `src/sim/view.ts`). Bewusst NICHT der SimEventRing (wird von FxLayer drainiert —
  zweiter Consumer wäre eine Rennbedingung).
- Options: `heightForType` (Bind-Pfad: defIndex → Atlas-Reihe), `atlas` (Billboard-
  Atlas {texture, blocks, blockForType}), `frame`/`facing` (Render-Sicht,
  mirrorRenderView — SoA-Felder sind bewusst unbefüllt).
- main.ts-Verkabelung existiert NOCH NICHT (fremder Claim); bekanntes Loch:
  `simSource.ts:335` markiert `elite: false` hart. Probe arbeitet mit dokumentiertem
  SYNTHETISCHEM SoA.

**Zwei Render-Modi**
1. **Silhouetten-Modus** (primär, `options.atlas` gesetzt): je Elite wird DIESELBE
   Atlas-Zelle (Block/Frame/Facing wie das Billboard) als flach farbige Kopie
   gezeichnet — gleiche Plane-Ausrichtung wie billboards.ts (statische 180°-Y-Drehung,
   Ursprung am Fuß), aber `gain`-fach skaliert (1.15). Opake Liste (renderOrder 1.5)
   VOR den alpha-getesteten Billboards (renderOrder 2, Tiefe schreibend) → die
   Billboard-Kopie überdeckt die Rim-Kopie; sichtbar bleibt das Band um die Kontur.
   `depthWrite: true` (sonst übermalen nachstehende Nachbar-Billboards das Band).
   Sampling exakt wie Billboard-Shader (flipY/mx-Flip, ATLAS_COLS/ATLAS_DIRS).
   Alpha-Min 0.15 statt Billboard-0.5 (sub-pixel Sprite-Texels, Konturfringe).
2. **Band-Modus** (Fallback ohne Atlas): kamera-zugewandtes Quad (1.6× Höhe, Lift
   0.5) mit hartem Ringband in SCREEN-Pixeln (fwidth, innen 0.6, 2.5 px). Haftet
   NICHT an der echten Kontur — nur Notfall-Sichtbarkeit.

**Farbe / Intensität / Zeitverhalten**
- Farbe = `PAL[C.flameBright]` = 0xef9130 (Orange, PAL 19 — art-director-Korrektur:
  Amber kollidiert mit den gelben Sprite-Augen). Shader rechnet LINEAR
  (`palTripleLinear`, pow 2.2), Post macht 1/2.2 — ohne Wandlung dunkles Braun.
- Intensität 0.7 (ADD) + Output-Clamp `min(color·x, 1.0)` — Kern bleibt Orange,
  kein Near-White/Clip.
- 2-Stufen-Puls 0.85/1.0 @ 0.9 Hz über dt-akkumulierte Zeit (deterministisch, keine
  Wanduhr, kein RNG).
- Fade-In 0.12 s, konstant lebendig, Fade-Out-TTL 0.30 s nach Tod (Slot-Zustände
  FREE/ACTIVE/FADING, keine Leichen-Instanzen).

**Dichte-Skalierung** (Lane elite-rim-chaos): ab 120 Gegnern linear bis 320 —
Band-Gain ×0.85 (wirksame Skalierung 0.9775 → Kopie knapp INNERHALB der BBox, Band
verschwindet; Sichtbarkeit über die alphaMin-Konturfringe-Lücke) und Puls-Amplitude
×0.4. Intensität bewusst UNSKALIERT (K1-Sweep: Intensität ↑ verschlechtert die
Zuordnung). Rein via `eliteRimDensityScale(count, out)` — allokationsfrei.

**Hot-Path/Perf-Vertrag**: KEINE Allokation im Frame (alle Slot-/Instanz-Arrays im
Konstruktor vorallokiert, Kapazität = `ENEMY_SOA_CAPACITY`); 0 Instanzen = 0 Draw-Calls.

**Lücke zum Zielbild F7/F8 (warum ein NEUES Modul)**
- Elite-Rim ist **richtungslos** (Vollumrandung der Silhouette). Das Zielbild will
  ein **richtungsbezogenes** Rim: Lichtrand Richtung Mond (oben links), Schattseite
  bleibt dunkel („Monster kommen aus der Dunkelheit").
- Elite-Rim ist an SoA-Gegner + Billboard-Atlas gebunden; das Zielbild will das Rim
  auf **Requisiten (3D-Meshes)** und **Figuren**. Es braucht eine Zell-/Atlas-unabhängige
  Grundform (Box-/Proxy-Modus) plus optionale Atlas-Anbindung.
- Zielfarbe kühl-Blau (#a8bfff-Tönung) statt Orange; Paletten-SSOT: die Palette hat
  keinen 0xa8bfff-Treffer (kühlste Töne: mist 0x6b7c86, paleMist 0x8fa0a6) — das
  Modul nimmt die Zielbild-Farbe als Default und erlaubt Override; Entscheidung
  Palette-vs-Zielbild-Farbe liegt bei der Bindungs-/Abnahme-Karte (art-director).

**Vorher-Beleg (heutiger Elite-Rim)**
- `~/games/.evidence/m11-render3d-mond-rim-modul/k1-vorher-eliterim-heute.png`
  (Kopie von `~/games/.evidence/m11-render3d-elite-rim-3d/elite-rim-with.png`,
  Probe vom 2026-11-29T06:05Z, alle Tore PASS, Renderer `Mesa Intel(R) Graphics
  (RPL-S)` = iGPU, kein SwiftShader) + `k1-vorher-eliterim-probe.json` (Vollmetrik).
- Zusätzlich frische Abnahme-Paare der Chaos-Lane in git:
  `shots/abnahme/m11-elite-rim-chaos-voll-{vor,nach}.png`.

---

## K2 — Mond-Rim-Modul (createMoonRim)

Umsetzung in `src/render3d/eliteRim.ts`, Sektion „Mond-Rim-Modul" (reine Ergänzung
am Datei-Ende — **Elite-Pfad bitgleich**, kein Bestands-Code angefasst; Elite-Suiten
18/18 grün unverändert).

**Konstanten (Defaults):**
| Name | Wert | Bedeutung |
|---|---|---|
| `MOON_RIM_COLOR` | 0xa8bfff | kühle Zielbild-Tönung (Palette hat keinen Treffer — Override möglich, Entscheidung bei Bindung/Abnahme) |
| `MOON_RIM_DIR_SOURCE` | (−0.8, 0.3, −0.52) | = MOON_DIR aus lights.ts (NW-Mond, „oben links"), wird normiert |
| `MOON_RIM_INTENSITY` | 0.55 | ADD linear, bewusst < Elite 0.7 (Stimmung, keine Gefahr-Markierung) |
| `MOON_RIM_GAIN` | 1.06 | Silhouetten-Expansion (~3 % Rand je Seite) |
| `MOON_RIM_EDGE` | 0.55 | Ramp-Sättigung: dot ≤ 0 → exakt 0 (Schattseite dunkel) |
| `MOON_RIM_TOP_BIAS` | 0.25 | Lichtrand-Gewichtung „Mond von oben" (Oberkanten zusätzlich) |
| `MOON_RIM_DISTANCE_NEAR/FAR` | 4 / 46 m | optionale Distanz-Gewichtung (Nahband voll, Fernband 0) |
| `MOON_RIM_CAPACITY` | 256 | Instanz-Deckel (per Option erhöhbar) |

**API (Schnittstelle für die Folge-Bindungen):**
```ts
const rim = createMoonRim(scene, {
  dir?: [x,y,z], color?: 0xRRGGBB, intensity?, gain?, edge?, topBias?,
  distanceFade?: { near, far } | null, capacity?,
});
rim.writeInstance(i, cx, cy, cz, sx, sy, sz); // Zentrum + VOLLE Ausdehnung (m)
rim.instanceCount = n;   // auf capacity geklemmt
rim.params.intensity = …; // u. a. gain/edge/topBias — Uniforms, kein Recompile
rim.update(camera);      // je Frame, allokationsfrei; ohne Kamera: Test-Pfad
```
Klasse `MoonRimLayer`, rohe Arrays `rim.box`/`rim.boxSize` (Float32Array) für
direkte SoA-Befüllung, `rim.metrics.instances` für Probe/Tests.

**Mechanik (Silhouetten-Slab, bildpositionstreu):** je Instanz wird ein `gain`-fach
expandierter Einheitswürfel gezeichnet; dessen Vertices Q werden auf den Strahl
Kamera→Q an die ZENTRUMSTIEFE zurückprojiziert (`P = E + (Q−E)·dc/|Q−E|`) — P behält
den Bildpixel von Q und liegt in der Ebene durch das Instanzzentrum ⊥ zum eigenen
Blickstrahl. Die opake Requisite verdeckt die Slab-Mitte (Tiefe), sichtbar bleibt
der Rand um die Silhouette; der Offset `vOff = P − Zentrum` zeigt zur SEHKANTEN-Kante
(nicht gespiegelt wie bei BackSide-Würfeln), daher trifft `dot(normalize(vOff),
moonDir)` die MONDSEITIGE Kante — oben bleibt oben, links bleibt links.
*Korrektur R2 (Probe):* die erste Version flattenede entlang der globalen
Kamera-Achse — das scherte Off-Axis-Slabs um Dutzende Pixel vom Objekt weg
(gestreute Glow-Flächen statt Bänder); die bildpositionstreue Strahl-Projektion
behebt das und ist exakt für alle Objektpositionen.

**Reine Hilfsfunktionen (Spaltbild des Shaders, testbar):**
- `moonRimNormalize(v)` — Richtung normieren
- `moonRimEdgeWeight(ox,oy,oz, mx,my,mz, edge?, topBias?)` — Kanten-Gewicht ∈ [0,1]
- `moonRimDistanceFade(distM, nearM?, farM?)` — Distanz-Gewicht ∈ [0,1]

Elite-Optik: unverändert (bitgleich durch Konstruktion — Diff zeigt nur Ergänzungen;
zusätzliche Absicherung über gepinnte Elite-Konstanten in K4).

## K3 — Probe + Kanten-Kontrastmetrik

`scripts/m11-mond-rim-probe.mjs` (Muster m11-render3d-eliterim-probe: vite build →
statischer Server → Chrome headless, Intel-iGPU `--use-angle=gles-egl`):

**Szene (eigenständig, keine Zielszene-Abhängigkeit):** dunkler Boden + 3
Requisiten-Boxen (1.2×0.9×1.2 / 0.8×1.6×0.8 / 2.0×0.7×1.0) + Figur-Proxy
(0.55×1.7×0.35) als Lambert-Meshes, Mond-K.TRUE-Licht (0xbfd0ff, 2.2) entlang der
Modul-Mondrichtung, Ambient 0.35, Post-Pipeline wie main.ts (Nacht-Grade +
1/2.2-Encoding), Bloom/DoF AUS für die Metrik. Die Instanzen des Moduls = dieselben
Boxen (der spätere Bindungspfad von props.ts).

**Tore (VOR der Messung fixiert) — alles PASS:**
| Tor | Wert | Grenze |
|---|---|---|
| rimPx (Diff-Pixel |A−B| > 6) | 34 157 | ≥ 150 |
| Kühlheit am Rim (b−r, 0-255) | 54.55 | ≥ 8 (kühl-blau, nicht grau/weiß) |
| Richtungsbelegung (Mondseite−Schattseite)/gesamt | 0.692 (84.6 % mondseitig) | ≥ 0.30 |
| nearWhiteDelta (Auswaschung) | 0 | ≤ 0.005 |
| WebGL-Renderer | Mesa Intel(R) Graphics (RPL-S) | kein SwiftShader |

Je Instanz mondseitig dominiert: Truhe 9066/1430, Stele 5967/1062, Ruinen-Block
7620/2645, Figur 6245/122. JSON: `~/games/.evidence/m11-render3d-mond-rim-modul/
mond-rim-probe.json`; Vollbilder `mond-rim-before.png`/`mond-rim-after.png` dort.
Abnahme-Shot (git): `shots/abnahme/m11-mond-rim-vorher-nachher.png` (Side-by-Side,
einmalige Sichtprüfung: kühle blaue Lichtränder mondseitig, Schattseiten dunkel).

**Befunde während der Probe (in Modul/Metrik gefixt, nicht wegdiskutiert):**
1. **Modul R2 — Slab-Scherung:** das anfängliche Flattening entlang der globalen
   Kamera-Achse verschob Off-Axis-Slabs um Dutzende Pixel vom Objekt weg
   (Glow-Flächen statt Bänder). Fix: bildpositionstreue Strahl-Projektion
   (`P = E + (Q−E)·dc/|Q−E|`) im Vertex-Shader (s. K2).
2. **Szene zu dunkel:** die Post-Nacht-Grade (Pivot 0.5 linear, Kontrast 1.25)
   crusht alles unter ~0.1 linear auf Schwarz — die erste Szene (Lambert
   0x3a3733, Mondlicht 1.0) war komplett schwarz. Licht/Albedo auf spielähnliche
   Sichthelligkeit gehoben (0x9a9488, 2.2/0.35).
3. **Metrik R3/R4:** nearest-center-Zuordnung ließ Fremd-Rims in Instanz-Fenster
   laufen → Instanz-Fenster (rmax·1.12) mit Mond/Schatt-Split; readPixels-Zeilen
   laufen von UNTEN nach OBEN — FB/Screen-Koordinaten mussten getrennt werden
   (y-Flip had die Richtungs-Polarität invertiert).

## K4 — Test + Abnahme

- `tests/render3d-mond-rim.test.ts` — 12 Tests, gepinnt:
  - Rein-Funktionen als Shader-Spaltbild: moonRimNormalize (Default =
    lights.ts-MOON_DIR, normiert; Nullvektor → +Z-Fallback), moonRimEdgeWeight
    (Schattseite EXAKT 0, Ramp/Sättigung, topBias nur auf +y), moonRimDistanceFade
    (Nah/Fern/linear/Klemm, degenerates Fenster ohne NaN).
  - API-Vertrag: Defaults (#a8bfff linear pow 2.2, MOON_DIR, Intensität/Gain/
    Edge/TopBias), Optionen in Uniforms/Params, renderOrder 1.45, AdditiveBlending,
    depthWrite false, Kapazitäts-Klemme, writeInstance, allokationsfreies update
    mit/ohne Kamera (uCamPos).
  - Elite-Pfad bitgleich: 9 gepinnte Elite-Konstanten (Farbe PAL 19, Sil-Gain,
    Intensität, AlphaMin, Puls, Dichte-Kurve) — Regression gegen versehentliche
    Elite-Änderungen.
- `npx tsc --noEmit` rc=0; `npm run build` rc=0; Suites: mond-rim 12/12,
  elite-rim 18/18 (Elite-Pfad unverändert).
- Kontrolleure: reviewer (Code), test-auditor (Tests) — Urteile in den Karten.

## API-Signatur (Ansatzpunkt für die Folge-Bindungen)

```ts
// Bindung an Requisiten (props.ts/propsGltf.ts, Folge-Karte):
const rim = createMoonRim(scene, { /* optional: dir, color, intensity, gain,
  edge, topBias, distanceFade: {near, far}|null, capacity */ });
// je Requisite (Achsen-Box-Proxy um das Mesh —Bounding-Box genügt):
rim.writeInstance(i, cx, cy, cz, sx, sy, sz); // Zentrum + VOLLE Ausdehnung (m)
rim.instanceCount = n;                        // ≤ capacity (Default 256)
// im Frame (nach dem Kamera-Update):
rim.update(camera);                           // allokationsfrei
// Laufzeit-Tuning ohne Recompile: rim.params.{intensity,gain,edge,topBias}
// Bindung an Billboards/Held (Folge-Karte): Atlas-Anbindung wie EliteRimLayer
// (Atlas-Zelle als flache Kopie + Richtungs-Gewicht) — der Sil-Modus des
// Elite-Rims ist das Muster; diese Lane hat bewusst nur den box-basierten
// Pfad implementiert (Elite-Pfad bitgleich).
```

## Offene Punkte (für Folge-Karten)

- **Paletten-SSOT:** die Zielbild-Farbe 0xa8bfff hat keinen PICO-8-Treffer
  (kühlste: mist 0x6b7c86, paleMist 0x8fa0a6). Modul-Default = Zielbild-Farbe
  (Override via Option `color`); Entscheidung Palette-vs-Zielbild bei der
  Bindungs-/Abnahme-Karte (art-director).
- **Sockel-Wash:** an Box-Sockeln wächst der Band-Saum zur Ecke hin (Perspektiv-
  Gewichtung, ~2-3× Bandbreite) — visuell „Mondlicht am Sockel", kann per
  `gain` (kleiner) oder späterer Boden-Clip-Karte engestellt werden.
- **Distanz-Gewichtung** (near 4 / far 46 m) ist eine Erstwahl aus dem Zielbild
  (Nahband-Vorrang); Bindungs-Karte sollte gegen die Spiel-Distanzen kalibrieren.
- **Billboard/Held-Anbindung** fehlt bewusst (Elite-Pfad bitgleich halten) —
  Muster steht im Elite-Rim (Silhouetten-Modus).
- **Kontrolleur-Nits (kein Blocker):** (1) der Gate-Schlüssel `directionalityCos`
  misst einen Anteil `(moon−anti)/total`, keinen Kosinus — bei der Bindungs-Karte
  umbenennen; (2) `update()` setzt `boxAttr/sizeAttr.needsUpdate` je Frame
  (~6 KB Upload) auch ohne Instanz-Änderung — dirty-Flag bei der Bindungs-Karte
  mitdenken; (3) board.json war durch die Lane-Commits minifiziert — mit
  47021a4e-Nachfolger wieder pretty-print (indent 2, Format wie main).
