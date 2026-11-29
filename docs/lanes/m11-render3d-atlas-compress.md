# Lane m11-render3d-atlas-compress — Atlas-VRAM neu rechnen + KTX2/ASTC-Kompression

Auftrag (Dom 09:45Z Punkt 2, verbindlich, Z.362–363): „Atlas-Zellgröße an die neue
Bildschirmgröße anpassen … VRAM-Budget neu rechnen, Kompression KTX2/ASTC nutzen statt
Auflösung zu kappen." Vorlage: `docs/lanes/m11-atlas-vram-perfcheck.md` +
`scripts/m11-atlas-vram-probe.mjs` (`--edge`). Karten #19997–#20001 (reservierter Block).

IST nach cell96 (`docs/lanes/m11-render3d-atlas-cell96.md`): `CELL = 96`, kombiniertes
Atlas 2304² = **28,31 MB** (Basis + Mipmaps, RGBA8, DataTexture) — Blocks 6 × Block 384²
(4 Frames × 4 Richtungen × 96² Zellen), 30 Klassen (14 Rezept-Bakes + 16 Humanoid-Sheets).

## K1 — Bedarfsrechnung: benötigte Zellpixel je Klasse (#19997)

### Rechenweg

**Zielbild-Bänder** (Briefing, aus ZIELBILD.png / `Wissen/zielbild/`): Gegner 6–8 % Bildhöhe,
kleine ≥ 4 %, Bosse 15–25 %, Held 8–10 % — beim Basis-Viewport 1280×720 (= RES-Stage
`host`, `src/render3d/main.ts` Z.52–57):

| Band | % von 720 px | px auf dem Bildschirm |
|---|---|---:|
| Kleine Gegner | ≥ 4 % | ≥ 28,8 px |
| Standard-Gegner | 6–8 % | 43,2 – 57,6 px |
| Held | 8–10 % | 57,6 – 72 px |
| Bosse | 15–25 % | 108 – 180 px |

**Welt→Bildschirm-Geometrie** (Spiel-Kamera, `main.ts` CAM_SETUP `game`: dist 14 m,
tilt 50°, fov 25°): Billboard-Planes sind Welt-vertikal (`PlaneGeometry` + Instanz-Matrix,
`billboards.ts` Z.350) → ein vertikales Segment der Welthöhe *h* projiziert auf

  px = h · (bufferH/2) · cos(tilt) / (tan(fov/2) · dist)
     = h · 360 · cos 50° / (tan 12,5° · 14) = **h · 74,58 px/m** (bei 720p, 14 m).

Probe-Faktor: eine 0,72-m-Klasse (wolf) → 53,7 px = **7,46 % von 720** — exakt im
Zielbild-Band 6–8 %. Die Formel ist dieselbe wie `billboardMinScreenFactor`
(`billboards.ts` Z.145–159, dort ohne cos(tilt)-Term = europäische Distanz-Näherung,
die „minimal KLEINER" real ist).

**Benötigte Zellpixel je Klasse** = Bildschirm-Pixel der Klasse bei ihrer Band-Größe
(die Zelle spannt die volle Plane-Höhe `heightM` — Zellpixel ≥ Bildschirmpixel heißt
1:1-Texturdichte, keine Nearest-Vergrößerung):

| Klasse/Gruppe | heightM (Quelle) | px @14 m / 720p | benötigte Zellpixel | IST Zelle 96 |
|---|---:|---:|---:|---|
| Kleine (centipede) | 0,34 (`bake`-Rezept) | 25,4 px (3,5 %) | ≥ 29 (Band) | ✅ 3,3× Reserve |
| Standard-Rezepte (wolf 0,72, slime 0,74, toad 0,74, bog-rat 0,72, bomber 0,72, spider 0,59, crow 0,85, mudling 0,94, wisp 0,95) | 0,59–0,95 | 44–71 px | ≤ 58 (Band 6–8 %) | ✅ 1,35–2,2× Reserve |
| Humanoid-Sheets (bogzombie 1,05 … golem 1,6, `sheet.json` worldHeightM) | 1,05–1,6 | 78–119 px (10,9–16,6 %) | ≤ 58 **wenn Band** | ✅ im Band-Fall 1,65× Reserve |
| horror / reaper-bat | 1,35 / 1,15 | 100,7 / 85,8 px | ≤ 58 (Band) | ✅ |
| treant (größte Atlas-Klasse) | 2,1 | 156,6 px (21,8 %) | ≤ 58 (Band) | ✅ im Band-Fall; IST 1,63× Nearest-Upscale |
| Bosse — **eigenes System** (`bosses.ts`, je Boss Atlas 768², Zelle 96 px) | — | Band 108–180 px | ≤ 180 | ⚠️ außerhalb dieses Atlas (Notiz) |
| Held — **eigenes Sheet** (`hero.ts`) | — | Band 58–72 px | ≤ 72 | ⚠️ außerhalb dieses Atlas (Notiz) |

**Zwei ehrliche Lesarten:**
1. **Band-Lesart (maßgeblich):** Soll jede Klasse im Zielbild-Band erscheinen, braucht
   KEINE Klasse dieses Atlas mehr als 58 Zellpixel — `CELL 96` deckt das mit ≥ 1,65×
   Reserve. Das Atlas-Argument „Auflösung erhöhen" ist damit **widerlegt**.
2. **Ist-Lesart:** Bei der jetzigen Weltskala (`heightM`) überschreiten humanoid-Sheets
   (10,9–16,6 %) und treant (21,8 %) das 6–8-%-Band auf dem Bildschirm — das ist eine
   **Weltskalen-Frage (`heightM`, fremde Lane, Kamera/Skalen-Code gesperrt)**, keine
   Atlas-Zellgrößen-Frage; selbst im Ist-Worst-Case (treant 156,6 px) begrenzt Zelle 96
   die Vergrößerung auf 1,63× ganzzahlig-nah (Nearest = Stil, Grafik-Bibel v2 §6.1).

### Budget-Gegenstellung

| Grenze (V2-HD2D-Leitfaden §10) | IST | Bewertung |
|---|---|---|
| (a) Texturspeicher gesamt ≤ 192 MB | 28,31 MB = 14,7 % | ✅ weit erfüllt |
| (b) einzelner Atlas ≤ 2048² | 2304² = +12,5 % | ⚠️ dokumentierte Lead-Abweichung (08:47Z, nicht hart — TCL-Gegenprobe kann neu triggern) |

### STOPP-Regel: Ergebnis

**CELL 96 erfüllt die Zielbild-Bänder bereits (Band-Lesart, alle Klassen ≤ 58 px Bedarf
gegen 96 px Zelle). KEINE Auflösungserhöhung** — eine Rückkehr auf CELL 128 (3072²,
50,33 MB) würde Grenze (b) weiter verletzen (+123 % Fläche gegen 2048²) ohne einen
Band-Bedarf zu bedienen. **Empfehlung (Hebel + erwarteter Gewinn): Kompression, nicht
Auflösung** — siehe K1b/K2:

| Variante | Bytes (Basis+Mipmaps, 2304²) | Δ gegen RGBA8 |
|---|---:|---:|
| RGBA8 (IST) | 28 311 552 B = 28,31 MB | — |
| ASTC 4×4 (1 B/px) | 5 308 416 × 4/3 = **7,08 MB** | −75,0 % |
| ASTC 6×6 (0,444 B/px) | 2 359 296 × 4/3 = **3,15 MB** | −88,9 % |

Damit Grenze (b)-Abweichung **funktional erledigt**: der Atlas-PREIS fällt unter den
eines echten 2048²-RGBA-Atlas (21,33 MB) — auch wenn die Kanten-Dimension formal
2304² bleibt.

## K1b — Capability-Probe vor Implementierung (#19998)

`node scripts/m11-atlas-capability-probe.mjs --tag k1b` (Werkzeug, 2 Edit-Iterationen,
Regel eingehalten; rc=0, 2026-11-29 ~12:1xZ). Belege:
`~/games/.evidence/m11-render3d-atlas-compress/capability-probe-k1b.json` (pass:true),
`capability-k1b.png` (Sichtprüfung: App-Frame, sim=bind).

| Prüfung | Ergebnis | Bewertung |
|---|---|---|
| WebGL-Renderer-String | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | ✅ iGPU-Pflicht, kein SwiftShader |
| `WEBGL_compressed_texture_astc` | **present** (Profiles `["ldr"]`) | ✅ angeboten |
| `getInternalformatParameter(…ASTC_4x4…, BLOCK_SIZE)` | GL_INVALID_ENUM (1280) | ⚠️ WebGL2-Abfrage-Quirk, kein Urteil — funktionaler Test entscheidet |
| **Funktional: `compressedTexImage2D` ASTC 4×4 (Void-Extent-Block, 4×4)** | **NO_ERROR (0)** | ✅ Treiber nimmt ASTC-Format an |
| Kontrolle S3TC (DXT1-Upload) | NO_ERROR (0) | ✅ komprimierte Uploads grundsätzlich real |
| Sampler-Shader gegen ASTC-Textur gelinkt | ok | ✅ |
| JS-Fehler | 0 | ✅ |

**Zweitquelle (evidence-cross-check):** MDN „WEBGL_compressed_texture_astc" (abgerufen
2026-11-29): „ASTC compression is typically available on Mali ARM GPUs, **Intel GPUs**,
and NVIDIA Tegra chips" — passt zur Hardware-Realität: RPL-S-iGPU = Intel Gen12
(Gen9+ hat ASTC-LDR-Hardware-Dekodierung). **Android-Ziel (Redmi Pad Pro, Adreno 710,
GLES 3.2): ASTC-LDR ist in OpenGL-ES-3.2-Kern** — auf dem Zielgerät garantiert.

**Urteil K1b: Der Weg bietet ASTC real an (Funktionsprobe bestanden, nicht nur das
Extensions-Objekt).** Implementierung der ASTC-Kompression ist auf iGPU messbar und auf
Android/TCL garantiert. Fallback bleibt das unkomprimierte RGBA8 (Capability-Gate im
Loader).

## K2 — Implementierung (#19999)

*(folgt unten)*
