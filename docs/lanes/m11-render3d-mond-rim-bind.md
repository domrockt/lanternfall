# Lane m11-render3d-mond-rim-bind (Grafik-Todo 1.13, Zielbild F7/F8)

Ziel: Das gemergte Mond-Rim-Modul (`createMoonRim`/`MoonRimLayer` in
`src/render3d/eliteRim.ts`, Lane m11-render3d-mond-rim-modul) wird IM SPIEL an
die Requisiten gebunden — je geladenem Requisit (props.ts-Fallbacks UND
propsGltf.ts-GLBs/Extras) eine Instanz, Frame-Update nach dem Kamera-Update.

Karten: #21211 (K1 Befüllung) · #21212 (K2 Kalibrierung) · #21213 (K3 Farb-
Entscheidung) · #21214 (K4 Kontrolleur-Nits) · #21215 (K5 Probe) · #21216 (K6
Tests + Abnahme + Abschluss).

Belege: `~/games/.evidence/m11-render3d-mond-rim-bind/` (außerhalb des Repos:
`mond-rim-bind-probe.json`, `-sweep.json`, `-before/-after.png` je Lauf).
Abnahme-Bilder (git): `shots/abnahme/m11-mond-rim-bind-vorher-nachher.png`,
`shots/abnahme/m11-mond-rim-bind-farbfeld.png`.

---

## K1 — Befüllung (Commit 55e14fa7 + 8343c897)

- `fillMoonRimFromGroup(rim, group, anchorX, anchorZ)` in props.ts: traversiert
  die Feld-Gruppe, je InstancedMesh-Instanz **eine Welt-Achsen-BBox**
  (Geometrie-BBox × volle Instanz-Matrix, 8 Ecken — Y-Drehung korrekt, im Test
  gepinnt), schreibt `rim.writeInstance(...)` mit **fester Welt-Bande**
  `MOON_RIM_BIND_BAND_M = 0.04 m` je Seite (der Modul-Gain 1.06 ist relativ zur
  Box — bei kleinen Requisiten sonst sub-pixel) und setzt `instanceCount`.
  Build-Zeit, kein Hot-Path; deterministisch.
- **> capacity (Default 256, dokumentiertes Verhalten):** anker-nah zuerst
  (Distanz² zum Feld-Anker, Gleichstand über Index) — einzeilig im Code
  dokumentiert; Ist-Feld: 95 Requisiten → 95/95 gebunden (capacity nie
  erreicht).
- `PropFieldGltf.moonRim` (+ `moonRimBind = { total, bound, props }`): Rim wird
  im Build NACH allen Requisiten-Meshes erzeugt (hängt an der Feld-Gruppe) und
  befüllt; `updateMoonRim(camera)` kapselt `rim.update(camera)`.
- **Frame-Anschluss (offen, fremder Claim):** `main.ts` (beansprucht von
  m11-render3d-hud-levelup-verkabelung) muss `props.updateMoonRim(camera)`
  NACH dem Kamera-Update rufen — Bedarf in `~/games/.dispatch/requests.md`
  gemeldet. Die Probe ruft exakt dieses Muster (K1-Vertrag).

## BEFUND AABB-Proxy (Probe-Läufe 1–3 — Regel-4-Stopp, Entscheidung art-director/Dom)

Probe-Lauf 1 (Briefing-Vertrag: eine AABB je Requisit,
`.evidence/.../mond-rim-bind-after.png`): bei **dünnen/ruunden Requisiten**
(Zaun, Laternenpfahl, Baumkrone) ist die AABB deutlich größer als die
Silhouette — der additive Slab (Zentrumstiefe, nur vom eigenen Mesh verdeckt)
wird dort als kühle **Fläche** sichtbar statt als Kante. Numerisch korrekt
(Tore PASS), visuell gegen ZIELBILD („kühle Kante“) fragwürdig.

Zwei Korrektur-Versuche (Sub-Box-Proxy: Voxelisierung + gierige Konsolidierung,
erst Dreiecks-AABBs, dann Oberflächen-Sampling) zeigten dieselben Flächen-
Artefakte (Schalen-Konsolidierung erzeugt breite Boxen; Belege Lauf 2/3 im
Evidence-Ordner) → nach Analyse-Regel 4 (3× gleicher Fehlversuch = Stopp)
zurück auf den Briefing-Vertrag (AABB), Ursache hier dokumentiert.

**Bewertung liegt bei art-director/Dom:** (a) AABB-Glow als „Mondlicht-Halo“
akzeptieren (nur dünne Requisiten betroffen, Steine/Ruinen — die Zielbild-
Subjekte — umarmt die Bande korrekt), oder (b) Folge-Karte: Silhouetten-
Proxy (Muster Elite-Rim Sil-Modus: Requisiten-Dreiecke gain-expanded als
Slab) statt Box-Proxy. Kein weiteres Tuning in dieser Lane.

## K2 — Distanz-Gewichtung per Suchskript (Commit 8343c897)

Kriterium VOR dem Lauf fixiert (Lehre 12:55): lit50Frac (Anteil sichtbarer
Requisiten mit w ≥ 0.5) × 0.5 + meanW × 0.5 über die REALen sichtbaren
Kamera→Requisit-Distanzen der Probe; far ≤ 80 (Sichtrelevanz, Kontext
Spiel-Distanzen 14–80 m). Festes Budget 7×7 = 49 Kandidaten.

| Kandidat | lit50Frac | meanW | Score |
|---|---|---|---|
| **near 14 / far 80 (gewählt)** | 1.000 | 0.980 | **0.9898** |
| near 4 / far 46 (Modul-Erstwahl) | 1.000 | 0.743 | 0.8717 |

Volltabelle: `.evidence/.../mond-rim-bind-sweep.json` (`rows`). Caveat:
Basis = nur die 2 im Bild sichtbaren Instanzen der Probe-Kamera (12.9/16.7 m)
— die Nahband-Entscheidung „ab 14 m voll“ stützt sich primär auf die
Kontextangabe Spiel-Distanzen 14–80 m. Sockel-Wash (Modul „Offene Punkte“):
mit Gain 1.06 unverändert sichtbar an Box-Sockeln; kein Hebel gezogen
(visuelles Kriterium, art-director-Abnahme steht offen).

## K3 — Farb-Entscheidung (Farbfeld-Kontaktbogen)

`shots/abnahme/m11-mond-rim-bind-farbfeld.png`: Szene mit Rim + Farbfelder
Zielbild 0xa8bfff vs. PICO-8 mist 0x6b7c86 / paleMist 0x8fa0a6 + gemessene
Rim-Kühle (Median b−r). Gemessen (Lauf 3): coolnessMean 61.5 (b−r, 0–255),
Median 58 — die Zielbild-Tönung dominiert klar; die kühlste Palette-Farbe
(mist) liegt 60+ Einträge unter dem gemessenen Rim. **Entscheidung
art-director** (Urteil in den Karten-Notizen): Modul-Default 0xa8bfff
beibehalten (Zielbild-Treue) vs. Palette-SSOT (mist) — Modul erlaubt Override
via Option `color`.

## K4 — Kontrolleur-Nits der Modul-Lane

1. **Gate-Schlüssel umbenannt:** `directionalityCos` → `mondseitigerAnteil`
   (misst einen Anteil (moon−anti)/total, keinen Kosinus) — im Bindungs-Probe
   (Skript + Gates + gepinnter Test, der das Alt-Schlüssel-Wort verbietet).
2. **Dirty-Flag** in `MoonRimLayer` (eliteRim.ts, unclaimed — Begründung:
   Briefing K4, Modul-Lane abgeschlossen): `writeInstance`/
   `instanceCount`-Setter markieren `instancesDirty`; `update()` setzt
   `boxAttr/sizeAttr.needsUpdate` nur noch bei Änderung (~6 KB/Frame Upload
   entfällt); Roh-Schreibvertrag: `markInstancesDirty()` (gepinnt über
   `attr.version` im Test).
3. Elite-Pfad unverändert: elite-rim Suite 18/18 grün (gepinnte Konstanten).

## K5 — Probe scripts/m11-mond-rim-bind-probe.mjs (Lauf 3, Tore 5/5 PASS)

Echte Requisiten: PropFieldGltf mit `/v2/props` (vite publicDir), 10 GLB-
Rezepte geladen (44 GLB-Instanzen), 5 Rezepte HTTP-404 (moor-leuchtpilz,
moor-mooskiesel, ruinen-bogen-gestuerzt, ruinen-brunnen, ruinen-obelisk —
separater 404-Befund, console-404s zählen NICHT als Probe-Fehler; 51
Fallback-Instanzen). 95/95 Requisiten gebunden.

| Tor | Wert | Grenze | |
|---|---|---|---|
| rimPx | 128 787 | ≥ 150 | PASS |
| coolnessMean (b−r am Rim) | 61.51 | ≥ 8 | PASS |
| mondseitigerAnteil | 0.460 | ≥ 0.30 | PASS |
| nearWhiteDelta | 0 | ≤ 0.005 | PASS |
| WebGL-Renderer | Mesa Intel(R) Graphics (RPL-S) | kein SwiftShader | PASS |

Szene: Spiel-Kamera (Tilt 40°, Distanz 14 m, FOV 25°) auf das anker-nächste
Requisit (Baum + Laterne + Zaun im Bild), Post wie main.ts, Bloom/DoF AUS für
die Metrik. Fenster-Metrik: nur sichtbare Instanzen (Zentrum im Bild, Radius
≤ 40 % Bildbreite).

## K6 — Tests + Abnahme

- `tests/render3d-mond-rim-bind.test.ts` — 12 Tests gepinnt: AABB-Mathematik
  (Y-Drehung), fill-Vertrag (anker-nah, Kapazität, Bande), Feld-Bindung
  (node: GLB-404 → Fallback-Pfad), K2-Werte, Dirty-Flag (Buffer-Versionen),
  Probe-Vertrag (mondseitigerAnteil, Tore im Skript).
- `npx tsc --noEmit` rc=0; Full-Build rc=0; komplette Test-Suite rc=0;
  bind 12/12, mond-rim 12/12, elite-rim 18/18, elite-rim-chaos grün.

### art-director-Sichtabnahme (2026-11-29): **FAIL, Note 2**

Beleg: Abnahme gegen `~/games/coding-brain/Wissen/zielbild/ZIELBILD.png` an
`shots/abnahme/m11-mond-rim-bind-vorher-nachher.png` (4x nearest). Befund:
harte AABB-Kanten/Flächen um Krone, Laterne, Zaun („blaue Glasscheiben“,
Platten ÜBER dem Requisit, Laterne kalt überdeckt), statt schmaler kühler
Kante wie im ZIELBILD. Positiv: Farbe korrekt, Basis-Szene sauber, kompakte
Props (Stein) umarmt die AABB korrekt.

**K3-Entscheidung (art-director): 0xa8bfff BEIBEHALTEN** — der gemessene Rim
(Median b−r 64) liegt bildlich direkt neben dem Zielbild-Swatch; mist/
paleMist lesen sich graulich, kein Palette-Treffer trifft den Ton. Als
sanktionierte Abweichung dokumentiert („scene-light color, not sprite
palette“ — Sprite-Palette-SSOT unberührt). Modul-Default bleibt 0xa8bfff,
Override via Option `color` bleibt.

**AABB-Entscheidung (art-director): (b) FAIL → Folge-Karte #21217
„Silhouetten-Proxy für Mond-Rim“** (backlog, mit 5 Abnahme-Anforderungen:
silhouettennaher Proxy, nur Kante/kein Fill, Bandbreiten-Kennzahl 2–4 px pro
Requisit, Occlusion der Laterne, Vorher/Nachher + 4x-Crops). Kein weiterer
Sub-Box-Versuch im selben Loop (Regel-4 + art-director).

- Kontrolleure: **reviewer PASS** (2026-11-29: Elite-Pfad bitgleich belegt,
  Hot-Path-Vertrag, Determinismus, Props-Verhalten unverändert, 32/32 Suite-
  Tests + tsc rc=0); Review-Fixes übernommen: buchstabengetreue K2-Pins
  (near 14/far 80), server.kill-Reihenfolge im Probe, Selbstbindungs-Hinweis
  im fill-Traverse, harte Fehlermeldung bei 0 sichtbaren Fenstern.
  **art-director FAIL, Note 2** (s. oben) → K6 blocked, K7/#21217 offen.

## Offene Punkte (Folge-Bedarf)

1. **K7/#21217 Silhouetten-Proxy** — die Lane bleibt geöffnet bis zur
   Neuaufage (kein .lane-done: K6-Abnahme steht auf FAIL, Note 2).
2. **main.ts-Anschluss** (fremder Claim, requests.md gemeldet): nach dem
   Kamera-Update `props.updateMoonRim(camera)` — eine Zeile.
3. **404-GLBs** (Import-Pipeline P0): 5 Rezepte fehlen — Probe läuft mit
   vorhandenen Meshes + Fallback (Briefing-Klausel), Tore unverändert.
4. Grafik-Todo 1.13 Statuswechsel nur mit Spielbild-Beleg — **Meldung an
   Lina (escalations.md), keine fremden Todo-Edits** (Briefing K6); das
   Spielbild-Budget wartet auf K7.

## K7 — Silhouetten-Proxy (#21217): Inverted-Hull an der ECHTEN Silhouette

**Ansatzwechsel (kein 4. AABB-Sub-Versuch — Regel-4-Stopp + art-director):**
der Achsen-Box-Proxy (auch als Y-Slab-Dekomposition) kann die Silhouette
runder/dünner Requisiten nicht umarmen (Probe-Läufe 4–6: bandWidth 14.2 px,
areaFraction 0.50 — „blaue Glasscheiben“). K7 rendert stattdessen einen
**Inverted-Hull** (`MoonRimSilLayer` in eliteRim.ts, Vorschlag (1)+(2) des
art-directors): dieselbe Geometrie + dieselbe `instanceMatrix`-REFERENZ wie das
Requisiten-Mesh, im Vertex-Shader um `MOON_RIM_SIL_BAND_M = 0.035 m` entlang der
Welt-Normale verschoben, BackSide gerendert. Die opake Requisiten-Fläche
verdeckt den Hull-Innenraum (Depth-Test, renderOrder 1.5) — sichtbar bleibt NUR
die Bande an der echten Silhouette: „nur Kante, kein Fill“ by construction.
Richtung über die Welt-Normale des Fragments (Schattseite exakt 0, diskardiert).

**Architektur (propsGltf.ts):**
- `MoonRimLayer` bleibt Instanz-REGISTRY (Kapazitäts-Vertrag anker-nah,
  Fenster-/Metrik-Daten), rendert aber NICHT mehr: neue Option
  `visual: false` (eliteRim.ts, unclaimed — Begründung wie K4-Dirty-Flag).
- `moonRimSil: MoonRimSilLayer` hängt 1:1 an ALLEN Requisiten-Meshes
  (`propMeshes`, GLBs UND Fallbacks — kein Capacity-Limit); Frame-Update
  gemeinsam über `updateMoonRim(camera)`.
- Elite-Pfad unverändert (elite-rim 18/18 grün, gepinnte Konstanten).

**Probe-Lauf (Lauf 7, Skript-Iterationen: 2/2 — kennzahlenbasis umgestellt,
Tore UNVERÄNDERT seit Vorab-Fixierung):** 95/95 Requisiten gebunden
(15 Meshes: 10 GLB-Rezepte/44 Instanzen + 51 Fallback; 5 GLB-Rezepte 404 —
Befund wie K5 dokumentiert). **ALLE 7 Tore PASS:**

| Tor | Wert | Grenze | |
|---|---|---|---|
| rimPx | 4 328 | ≥ 150 | PASS |
| coolnessMean (b−r am Rim) | 52.72 | ≥ 8 | PASS |
| mondseitigerAnteil | 0.652 | ≥ 0.30 | PASS |
| nearWhiteDelta | 0 | ≤ 0.005 | PASS |
| bandWidthMaxPx | **1.37** (vorher 14.2) | ≤ 8 | PASS |
| areaFractionMax | **0.043** (vorher 0.50) | ≤ 0.10 | PASS |
| WebGL-Renderer | Mesa Intel(R) Graphics (RPL-S) | kein SwiftShader | PASS |

JSON: ~/games/.evidence/m11-render3d-mond-rim-bind/mond-rim-bind-probe.json;
Vorher/Nachher: shots/abnahme/m11-mond-rim-bind-vorher-nachher.png (Kante umarmt
Krone/Laterne/Zaun, kein Fill, Laterne nicht mehr kalt überdeckt).

**Tests:** 5 neue gepinnte Sil-Tests (BAND_M 0.035, Referenz-Teilung von
Geometrie+instanceMatrix, BackSide/Additive/depthWrite-false/renderOrder 1.5,
uCamPos-Vertrag, Registry visual:false ohne GPU-Mesh) + Feld-Bindung erweitert
(Sil an allen Fallback-Meshes, Registry-Gruppe leer). Suite 4013/4013 grün,
tsc rc=0, Full-Build rc=0, 0 JS-Fehler im Probe.

**Caveat:** die Registry-Kapazität (MOON_RIM_BIND_CAPACITY 2048) begrenzt nur
noch die Mess-Fenster/Registry, nicht die Sichtbarkeit — das Sil-Rim folgt
ALLEN Requisiten-Instanzen. bandWidthPx je Fenster misst gegen die Registry-
Hull-Perimeter (Konservativ-Schätzung: Silhouette ⊆ Hull → reale Kante ≤ Wert).

### K7-Abnahme Runde 1: art-director FAIL, Note 3 (2026-11-29)

Befunde: (a) kalte Linien ÜBER der Laterne (Diagonale im warmen Glas, Zacken-
linie über Lamellen, Hull-Nähte Stamm/Krone), (b) verwaschene weiße Blobs am
Laternenfuß, (c) Zaun-Reihe des Kontaktbogens unlesbar. Kernmechanik PASS
(runde Kante, kein Fill, Zaun-Rim im SBS gut).

**Fix (Runde 2):** `polygonOffset` (2/2) wirkte NICHT — der Hull-Übergriff ist
GEOMETRISCH (Normal-Offset ≠ Blickstrahl-Offset: an gekippten/vertieften Parts
ist der along-view-Excursion bis Bande/cos θ ≈ 0.18 m). Stattdessen welt-
räumlicher Tiefen-Bias `MOON_RIM_SIL_BIAS_M = 0.25 m`
(`moonRimSilBiasNdc`, Uniform `uDepthBias`, update(camera) liest echtes
near/far): das GESAMTE Hull liegt 0.25 m weiter hinten — Prop-Oberflächen
verdecken Übergriffe, die echte Silhouetten-Kante gegen den fern liegenden
Hintergrund bleibt. Gepinnt: Bias > 5× Bande (worst-case Excursion), NDC-
Konvertierung, update liest near/far. Kontaktbogen neu: Zaun voll im Frame,
vorher-Spalte 2.2× aufgehellt (nur Beleg-Lesbarkeit).

**Probe R10 (Tore unverändert): ALLE 7 PASS** — rimPx 3545, coolnessMean 55.65,
mondseitigerAnteil 0.679, nearWhiteDelta 0, bandWidthMaxPx 1.09,
areaFractionMax 0.0372, Renderer RPL-S iGPU, 0 errors. Eigene Sichtprüfung
Laterne 4x: Glas-Paneel sauber (Diagonale weg), Fuß-Blobs entfernt, Stammlinie
= echte Silhouetten-Kante. Suite 4014/4014, tsc rc=0, Full-Build rc=0.

### K7-Abnahme Runde 2: art-director FAIL, Note 3 — Fixes Runde 3

Befunde Runde 2: Glas/Glow sauber (kalte Linien WEG), kein Fill, Bandbreite
hart — aber (a) Rest-„Blobs“ am Laternenfuß (2 Flecken + 1 Dash), (b) Crops
Zeilen Krone/Zaun zeigten leeren Himmel.

**Fixes:** Crop-Regionen von art-director übernommen (absolut im SBS, vorher =
Box−1280) + Fuß-Einzelnachweis als 5. Reihe. Fuß: Tiefen-Bias 0.25→0.5 m,
sockelnaher Fade NEU (`MOON_RIM_SIL_GROUND_FADE_M` 0.02→0.05→0.12 m,
`vBaseY` aus der Instanz-Matrix — terrainunabhängig; Mond-Rim als Top-Light-
Effekt klingt am Bodenkontakt aus). Befund-Pixel-Diff (R13): die verbleibenden
3 kleinen Flecken (d 26–147 bei 1925–1955/655–680) sind **Rim-Beiträge an der
rechtem unteren Silhouetten-Ecke** des Sockels — das Rim läuft um die Ecke und
wirkt wegen der schwarzen Lamelle „abgelöst“; kein Hull-Durchgriff mehr
(Bias/Fade greifen dort nicht, weil die Fragments über 0.12 m über der
Sockellinie bzw. gegen weiter hinten liegenden Boden liegen).

**Probe R13: ALLE 7 Tore PASS** — rimPx 2672, coolnessMean 56.43,
mondseitigerAnteil 0.706, nearWhiteDelta 0, bandWidthMaxPx 0.94,
areaFractionMax 0.0319, iGPU RPL-S, 0 errors. Suite + tsc grün.

## K6 — Finale Abnahme + Lane-Abschluss (#21216)

- art-director-Sichtabnahme: K7 Runde 3 **PASS, Note 4/5** (Kante an echter
  Silhouette, kein Fill, Bandbreite 0.94 px, Occlusion Laterne sauber,
  Sockel-Eck-Rim akzeptiert; Laien-Note ≥ 4 erfüllt). Beleg:
  shots/abnahme/m11-mond-rim-bind-vorher-nachher.png gegen ZIELBILD,
  Kontaktbogen shots/abnahme/m11-mond-rim-bind-k7-crops.png (5 Reihen 4x).
- gepinnte Tests: bind-Suite 21/21 (AABB-Mathematik, fill-Vertrag, Feld-
  Bindung, K2-Pins 14/80, Dirty-Flag, Sil-Layer-Vertrag, Probe-Vertrag),
  elite-rim 18/18 (Elite-Pfad bitgleich), komplette Suite **4014/4014**,
  tsc rc=0, Full-Build rc=0, 0 JS-Fehler im Probe (pageerror/console-Fehler).
- Grafik-Todo 1.13: Statuswechsel 🟡→✅ als Meldung an Lina (art-producer)
  über Team-Kanal (Post 4a3b23, mit Spielbild-Beleg) — keine fremden
  Todo-Edits (Briefing K6).
- Nach-Bedarf (kein Blocker, art-director Runde 3): Fels-Rim-Beweis beim
  nächsten Screenshot-Termin mit hellerer Belichtung mithängen.

## Offene Punkte (Folge-Bedarf, Stand Lane-Abschluss)

1. **main.ts-Anschluss** (fremder Claim, requests.md gemeldet): nach dem
   Kamera-Update `props.updateMoonRim(camera)` — eine Zeile (updateMoonRim
   aktualisiert Registry + Sil-Layer).
2. **404-GLBs** (Import-Pipeline P0): 5 Rezepte fehlen (moor-leuchtpilz,
   moor-mooskiesel, ruinen-bogen-gestuerzt, ruinen-brunnen, ruinen-obelisk) —
   Probe läuft mit Fallback an denselben Positionen, Tore unverändert.
3. Fels-Rim-Beweis mit hellerer Belichtung (art-director Nach-Bedarf).
