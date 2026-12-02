# Lane m11-render3d-propsgltf-distanz-lod — Distanz-LOD im Prop-Pfad

**Quelle:** Lane m11-v2-endurance-guard, K4 Befund B + Fix-Empfehlung 1
(`docs/lanes/m11-v2-endurance-guard.md` Z. 125-137): `props.group` = 33/57 Draw-Calls
und 290k/364k Dreiecke (80 %), Mond-Schatten-Pass 3 Calls/57 176 Tris (16 %). Hebel:
„Distanz-Cull/fade für ferne Prop-Instanzen", erwarteter Gewinn 40–60 % der Dreiecke.

**Board:** #35545 (K0) · #35546 (K1) · #35547 (K2) · #35548 (K3) · #35549 (K4).
**Dateien (Disponent):** `src/render3d/props.ts`, `src/render3d/propsGltf.ts`,
`tests/m11-propsgltf-distanz-lod.test.ts`, `scripts/m11-propsgltf-lod-probe.mjs`, diese Doku,
`shots/abnahme/m11-propsgltf-lod-*`, `.lane-done`.

## K0 — Baseline (Minute-25-äquivalent, native 1280×720, Pose 64/64, Seed 90210)

Belege: `~/games/.evidence/m11-render3d-propsgltf-distanz-lod/`
(`propsgltf-lod-vorher.json` + PNGs, `surface-anchor.json`).

**Renderer:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig),
0 JS-Fehler, fps p50/p95 = 16,7/16,8 ms (frame-gebunden, fpsMin 59,5), Heap 25,2 MB.

**Wichtiger Befund (Architektur, korrigiert die Annahme der Vorgänger-Lane):** Der
GLB-Pfad zeichnet seit der Atlas-Backe-Lane (`propsGltf.ts` K1-w2) **nicht** mehr
InstancedMesh, sondern je (Atlas, castShadow) ein **gemergtes Mesh**. Nur 2 Props bleiben
InstancedMesh (`propfb:ruin_fence`, `prop:moor_mushroom`) — der bestehende
`onBeforeRender`-Distanz-Cull (`props.ts`, `PROP_CULL_FAR_M = 90`) greift deshalb nur auf
diesen 2 Meshes und kann die gemergte Kulisse gar nicht erreichen.

Reale Zeichenfläche `props.group` (frame info per rAF, `props.group.visible=false` als
A/B; Beleg `surface-anchor.json`):

| Posten | Calls | Tris |
|---|---|---|
| `propbake:atlas0:shadow` (castShadow) | 1 | 61 604 |
| `propbake:atlas1:shadow` (castShadow) | 1 | 69 624 |
| `propbake:atlas1..4:solid` | 4 | 120 270 |
| `prop:moor_mushroom` (InstancedMesh) | 1 | 10 500 |
| `propfb:ruin_fence` (InstancedMesh) | 1 | 3 276 |
| `moonRimSilStatic` (Sil-Rim, 1 Mesh) | 1 | 283 046 |
| **props.group gesamt** | **10** | **679 548** |
| davon Schatten-Pass (Mond-Licht) | 2 | 131 228 |

Frame gesamt 777 444 Tris / 35 Calls (30×-Sim-Fenster), ohne `props.group` 98 150 / 25.
`props.group` = **87 % der Frame-Tris**; der Sil-Rim allein = 36 % der Props-Last.

Instanz-Tris nach Distanz zum Spieler-Anker (Summe 283 046 = Rim-Größe):

| Band | Instanzen | Tris |
|---|---|---|
| ≤ 8 m | 3 | 4 491 |
| 8–15 m | 11 | 16 450 |
| 15–30 m | 55 | 92 466 |
| 30–45 m | 48 | 58 013 |
| 45–60 m | 63 | 27 782 |
| 60–90 m | 91 | 83 844 |

Dominante Ferntypen: `geroell-steine` (48 × 974 Tris, d50 = 77 m) und `geroell-platte`
(24 × 953, d50 = 76 m) = 69 624 Tris — das ist genau `atlas1:shadow`.

## K1 — Distanz-LOD im Prop-Pfad

**Architektur-Entscheidung (belegt in K0):** Ein Frame-Cull kann die Kulisse nicht mehr
erreichen — `propsGltf.ts` backt die GLB-Instanzen je (Atlas, castShadow) in EIN gemergtes
Mesh (Lane m11-render3d-propsgltf-instancing-w2, Draw-Call-Budget). Ein gemergtes Mesh hat
keine Instanzen für `mesh.count`/`setDrawRange`-Auswahl (Distanz ist kameradynamisch).
Deshalb **Build-Zeit-LOD deterministisch aus Weltposition + Seed** — exakt der Briefing-
Wortlaut „kein Zufall pro Frame": die Auswahl ist statisch, es gibt kein Pop-In durch den LOD.

Umsetzung `src/render3d/props.ts` (SSOT, rein + getestet):
- `propLodAnkerQuote(distM, struktur)` / `propLodAnkerSichtbar(distM, hashUnit, struktur)`:
  ≤ 30 m 1,00 · 30–45 m 0,60 · 45–60 m 0,40 · 60–90 m 0,25 · > 90 m 0.
  Quoten EINMALIG aus der K0-Anker-Verteilung gerechnet (Analyse-Regel 3):
  30–45 m 58 013 Tris, 45–60 m 27 782, 60–90 m 83 844 (davon Geröll-Wandfuß 69 624).
- `propLodStruktur(key)` + `PROP_LOD_STRUKTUR_KEYS`: Zäune/Mauern/Säulen/Treppen/Torbögen/
  Obelisk bleiben vollständig (keine Löcher in geschlossenen Linien).
- `propLodHashUnit(x, z, salt)` + `propLodSalt(key)`: stabiler 32-bit-Hash (Math.imul,
  Avalanche) → gleiche Instanz = gleiche Entscheidung in jedem Lauf, je Typ gesalzen.
- `propRimSichtbar` (Rim-Band 45 m), `propShadowSichtbar` (Schatten-Band 25 m),
  `propLodQuote`/`propLodSichtbar` (Frame-LOD für den InstancedMesh-Rest: Pilz + Zaun-Fallback,
  Kamera-Nahband 45 m — dadurch kann der Frame-LOD nie eine Instanz ≤ 8 m um den Spieler
  treffen: Kamera dist 25 + 8 ≤ 33 m < 45 m).

Verdrahtung `src/render3d/propsGltf.ts`: Filter VOR Registry/Bake (`lodKeep`), Zähler
`status.lodSkipped`; `glbInstances`/`fallbackInstances` zählen weiter die Budget-Auswahl
(Trefferquote unverändert). Bake in drei Distanz-Eimern (nah/ring/fern), Sil-Rim nur aus
nah+ring.

**Messung (Beleg `~/games/.evidence/m11-render3d-propsgltf-distanz-lod/surface-nachher.json`,
A/B `props.group.visible=false`, rAF-genaue `renderer.info`-Lesung, gleiche Pose 64/64):**

| Messgröße | K0 (vorher) | K1/K2 (nachher) | Δ |
|---|---|---|---|
| Frame-Dreiecke | 777 444 | 455 120 | **−41,5 %** |
| `props.group` Dreiecke | 680 586 | 356 988 | **−47,5 %** |
| Draw-Calls Frame / props | 35 / 11 | 34 / 9 | **−1 / −2** |
| Sil-Rim (`moonRimSilStatic`) | 283 046 | 145 794 | −48,5 % |
| Schatten-Pass | 131 064 (16,9 %) | 30 334 (**6,7 %**) | −77 % |
| fpsMin (p95-basiert) | 59,52 | 59,88 | +0,36 |
| Heap (CDP nach GC) | 25,2 MB | 25,3 MB | +0,4 % |

## K2 — Schatten-Pass mitziehen

`merged.setDrawRange` + `mesh.onBeforeShadow`/`onAfterShadow` (three r0.187,
WebGLShadowMap.renderObject): der Bake legt die Instanzen ≤ 25 m als **Prefix** vorn in die
Gruppen-Geometrie; der Schatten-Pass zeichnet nur diesen Prefix, der Haupt-Pass danach wieder
die volle Geometrie — **0 zusätzliche Draw-Calls**. Atlas-Gruppen ohne Nahband-Caster
(Geröll-Wandfuß bei d50 ≈ 76 m) verlieren `castShadow` vollständig (`atlas1:shadow`
castShadow = false, Geometrie bleibt sichtbar).

Beleg Schatten-Anteil: `props.group`-Delta (356 988) − Summe der sichtbaren Prop-Meshes
(326 654) = **30 334 Tris = 6,7 %** der Frame-Tris (K0: 131 064 = 16,9 %). Abnahme-Ziel
≤ 10 % erfüllt. Hinweis Ehrlichkeit: der Direkt-A/B „DirectionalLight ausblenden" ist auf
diesem Stand unbrauchbar (Hiding ändert die Call-Zahl und entfernt nur 88 Tris — Shader-
Recompile), deshalb die Differenz-Methode; die Regel selbst ist als Prefix-Pin getestet.

## K3 — Naht-/Pop-In-Prüfung

`scripts/m11-propsgltf-lod-probe.mjs --walk --tag walk` (Beleg
`propsgltf-lod-walk.json`): 30 Posen diagonal (56,56)→(72,72) ≈ 2-s-Fahrt, je Pose LOD AN vs.
LOD AUS (`__lf3dPropLod.setEnabled`) **am selben Frame**:
Nahband (≤ 8 m zur Kamera) **Diff 0 in 30/30 Frames** (`nah8DiffMax = 0`), 0 JS-Fehler,
Renderer RPL-S. Zusätzlich strukturell: `propLodAnkerQuote(d ≤ 30 m) = 1` für jede Hash-Lage
(Unit-Pin „Anker-LOD Nahband ≤ 30 m") ⇒ keine Instanz im Nahband kann ausgedünnt werden.
Empirisch je Typ (K0 vs. K4, `anchorBands.perType`): nur Typen jenseits ihrer 30-m-Grenze
verlieren Instanzen (Geröll 48→12, Platte 24→6, Totholz 14→9, Wurzel 18→13, Totholzast 20→16,
Bush 6→2, Stone 8→2); der jeweils nächste Vertreter jedes Typs bleibt erhalten.
Standbilder: `shots/abnahme/m11-propsgltf-lod-nachher-1280.png`, `…-nachher-640.png`,
`…-nachher-overview.png`, Kontaktbogen `…-kontaktbogen-nahband.png` (VORHER|NACHHER, 2×).

## K4 — Nachmessung + art-director-Abnahme

Nachmessung: dieselben Werkzeuge, `--tag nachher` bzw. `surface-nachher.json` (Tabelle in K1).
Alle Tore im selben Lauf: Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`, 0 JS-Fehler,
fpsMin 59,88 (K0 59,52), Heap 25,3 MB (K0 25,2 → +0,4 %), Draw-Calls 34 (K0 35),
Bestand/Trefferquote unverändert (`glbInstances` 199 / `fallbackInstances` 72 in beiden Läufen),
`status.lodSkipped` zählt die ausgedünnten Instanzen separat.

**art-director-Urteil: 4,0/5 → PASS** (≥ 3,8). Kernergebnis des Urteils (Belege
`shots/abnahme/m11-propsgltf-lod-*`): keine Löcher, Zäune/Steinreihen/Grabringe durchgehend
(Struktur-Ausnahme greift), Mittelgrund liest als dieselbe Welt (obere Bildhälfte: helle
Platten/Kiesel ~20 → ~12, Trägerdichte kommt aus dem Farn-Layer), kein Band-/Gittermuster an
den Quotengrenzen, Rim-Verlust ab 45 m unauffällig (ferne Platten flach, aber auf fast
schwarzem Grund), keine schwebenden Requisiten ab 25 m ohne Mond-Schatten, kein sichtbarer
Schattenring an der 25-m-Grenze. Abzug: A/B-PNGs sind nicht lichtgleich (Sim-Zeit/Kamera
driften), und der Nachweis hängt an der Spawn-Pose — deshalb zusätzlich
`shots/abnahme/m11-propsgltf-lod-gelaufen-1280.png` (Kamera-Pose 100/40 = 36 m+ vom Bau-Anker):
Streuung intakt, keine Löcher, Strukturen vollständig.

## Abnahme (Zahl + Einheit)

| Kriterium | Soll | Ist | Verdict |
|---|---|---|---|
| Dreiecke M25 | ≤ −35 % (Zielband 40–60 %) | **−41,5 %** | PASS |
| Draw-Calls | +0 (nicht mehr) | 35 → 34 | PASS |
| Nahband ≤ 8 m Instanzen | Diff 0 | Diff 0 (30/30 Frames, strukturell garantiert) | PASS |
| Schatten-Pass-Anteil | ≤ 10 % | **6,7 %** (vorher 16,9 %) | PASS |
| fpsMin | +0 oder besser | 59,52 → 59,88 | PASS |
| Heap | ±3 % | +0,4 % | PASS |
| JS-Fehler / Renderer | 0 / Intel-Mesa | 0 / RPL-S (kein SwiftShader) | PASS |
| art-director | ≥ 3,8/5, keine Pop-In/Löcher | **4,0/5** | PASS |
| tsc / build / vitest | rc=0 / rc=0 / grün | 0 / 0 / 6396 grün (1 skipped) | PASS |

## Offene Punkte (ehrlich, nicht blockierend)

1. **Anker ist die Build-Pose.** Der LOD dünnt relativ zum Spawn-Anker (64/64) aus; läuft der
   Spieler 45 m+ hinaus, ist die Streuung um ihn dünner als am Start (Quote 0,25 ab 60 m vom
   Anker). Beleg `m11-propsgltf-lod-gelaufen-1280.png` zeigt: weiterhin Streuung, keine Löcher —
   aber ein *mitwandernder* Anker wäre der nächste Hebel (Rebuild beim Passieren einer 16-m-Zelle,
   ~1× je 16 m statt je Frame). Bedarf für eine Folgekarte, nicht in dieser Lane.
2. **Messwerkzeug-Grenzen** von `scripts/m11-propsgltf-lod-probe.mjs` (eingefroren nach
   2-Edit-Regel, an den Lead gemeldet): `renderer.info` per `setTimeout` trifft den Frame mittig
   (Per-Kind-A/B unbrauchbar), Distanzbänder am Kamera-Auge statt am Spieler. Die Abnahme-Zahlen
   stammen deshalb aus dem rAF-genauen A/B (`surface-*.json`, ~/tmp-Werkzeug, kein Deliverable).
3. **A/B-Lichtgleichheit:** ein zeit-/posefixiertes Vorher-Bild braucht einen Sim-Freeze-Hook im
   Entry (main.ts, fremder Claim) — als Bedarf notiert.
4. Der Direkt-A/B „DirectionalLight ausblenden" ist auf diesem Stand kein gültiges Schatten-Maß
   (Shader-Recompile ändert Calls); Schatten-Anteil ist als Differenz
   `props-Delta − sichtbare Prop-Meshes` belegt, die Regel selbst per Prefix-Pin getestet.

## Messwerkzeug

`scripts/m11-propsgltf-lod-probe.mjs` (Werkzeug, aus der Vorgänger-Lane kopiert):
feste Spieler-Pose, `?sim=bind`, Renderer-Pflicht, Props-Band-Attribution, Nahband-Multiset,
fps/Heap, PNG 1280×720 + 640×360; `--walk` = 30 Posen diagonal mit LOD AN/AUS am selben
Frame (K3). Zwei bekannte Werkzeug-Grenzen (an den Lead gemeldet, Probe eingefroren):
`renderer.info` per `setTimeout` gelesen trifft den Frame mittig (Per-Kind-A/B unbrauchbar),
Distanzbänder am Kamera-Auge statt am Spieler. Die belastbaren K0-Zahlen oben stammen
deshalb aus dem rAF-Beleg `surface-anchor.json`.
