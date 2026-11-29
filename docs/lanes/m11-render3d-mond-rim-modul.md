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

**Mechanik (Silhouetten-Slab):** je Instanz wird ein `gain`-fach expandierter
Einheitswürfel gezeichnet, dessen Offset vom Zentrum KAMERA-AXIAL geflattened wird
(`o − camFwd·dot(o, camFwd)`) — Slab parallel zum Bildschirm auf Zentrumstiefe.
Die opake Requisite verdeckt die Slab-Mitte (Tiefe), sichtbar bleibt der Rand um
die Silhouette; der Offset zeigt zur SEHWANTEN-Kante (nicht gespiegelt wie bei
BackSide-Würfeln), daher trifft `dot(normalize(vOff), moonDir)` die MONDSEITIGE
Kante — oben bleibt oben, links bleibt links.

**Reine Hilfsfunktionen (Spaltbild des Shaders, testbar):**
- `moonRimNormalize(v)` — Richtung normieren
- `moonRimEdgeWeight(ox,oy,oz, mx,my,mz, edge?, topBias?)` — Kanten-Gewicht ∈ [0,1]
- `moonRimDistanceFade(distM, nearM?, farM?)` — Distanz-Gewicht ∈ [0,1]

Elite-Optik: unverändert (bitgleich durch Konstruktion — Diff zeigt nur Ergänzungen;
zusätzliche Absicherung über gepinnte Elite-Konstanten in K4).

## K3 — Probe + Kanten-Kontrastmetrik

*(folgt)*

## K4 — Test + Abnahme

*(folgt)*
