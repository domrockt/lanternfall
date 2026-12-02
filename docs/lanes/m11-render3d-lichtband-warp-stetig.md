# Lane m11-render3d-lichtband-warp-stetig — Boden-Lichtbänder: Hash-Jitter → stetige Oktave

**Anlass:** Die Lane `m11-render3d-bodenband-bruch-r2` hat den Ring-Bruch der Boden-Lichtbänder
exakt lokalisiert und den Soll-Hebel belegt, aber NICHT gebaut (fremder Claim). Diese Lane baut ihn.

**Fundstelle (K0 gelesen, nicht verschoben):** `src/render3d/lights.ts:937-938`,
`patchTerrainBandsSource` → `lfToonPool`, Zeile `float warp = …` (Ist-Leerzeichen-normalisiert:
`(lfToonNoise(world.xz * 0.4) - 0.5) * 0.95 + (lfToonHash(floor(world.xz * 3.0)) - 0.5) * 0.3;`).

**Vorgänger-Belege (gelesen, nicht abgeschrieben):** `docs/lanes/m11-render3d-bodenband-bruch-r2.md`
(K1 + Soll-Hebel), `docs/lanes/m11-look-toon-lichtbaender-rest.md`,
`~/games/.evidence/m11-render3d-bodenband-bruch-r2/k1-formel-beleg.json` (2 934 Grenz-Paare,
`hashoff` 2 222, `warpoff` 2 188, 0 Doppelsprünge), `requests.md` 2026-12-02T04:31Z.

**Karten:** #36034 (K0) · #36035 (K1) · #36036 (K2) · #36037 (K3) · #36038 (K4).

**Belege (nicht in git):** `~/games/.evidence/m11-render3d-lichtband-warp-stetig/`.

**Mess-Regel dieser Lane:** Bild-Metriken sind KEIN Beweis (die eingefrorene Bild-Metrik misst das
Kachelkorn: `warpoff` 23,6 % vs `base` 21,1 %). Nachweis = FORMEL: Grenz-Paar-Zählung auf dem
3-cm-Gitter + Stetigkeits-/Knick-Test der Warp-Funktion.

---

## K0 — Vorher-Beleg reproduziert (#36034)

**Probe (neu):** `scripts/m11-lichtband-warp-probe.mjs`. Sie liest die Warp-Zeile **direkt aus der
GLSL-Quelle** (`float warp = …;` in `lights.ts`), übersetzt die vec2-Aufrufe
(`lfToonNoise(world.xz*k[+c])`, `lfToonHash(floor(world.xz*k))`) in eine bitgleiche JS-Transkription
(gleiches `fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453)` + Smoothstep-Bilinear) und wertet die
Band-Schwelle aus `lfToonPool` (R = 5,4 m, Schwellen 0,05/0,20/0,42, flacher Boden n = (0,1,0),
Laternenhöhe 1,7 m) auf demselben 3-cm-Gitter ±6,2 m wie der Vorgänger aus.
Unbekannte Warp-Formen brechen die Probe mit Fehler ab (kein stiller Fallback).

**Ist-Beleg:** `~/games/.evidence/m11-render3d-lichtband-warp-stetig/k0-base.json` (Label `base`).

| Metrik (3-cm-Gitter) | Ist (base) | Vorgänger-Beleg | Delta |
|---|---|---|---|
| Band-Grenz-Paare | **2 928** | 2 934 | −6 (−0,2 %, fp32/fp64-Randeffekt am Hash) |
| Gitter-Paare | 341 964 | 341 964 | identisch |
| max \|Δwarp\| je Gitterschritt | **0,2833** | – (neu) | Hash-Zellkante (Amplitude 0,3) |
| max \|Δ²warp\| (Knick/Zahn) | **0,2738** | – (neu) | Zellkante |
| max \|Δwarp\| an floor(x·3)-Kante | **0,2833** | – (neu) | = Gesamtmaximum → Sprung kommt aus dem Hash |
| Level-Anteile 0 / 0,32 / 0,62 / 1 | 68,2 / 17,7 / 8,0 / 6,2 % | 68,2 / 17,7 / 8,0 / 6,2 % | identisch |
| `hashTermPresent` | true | – | Quelle enthält `lfToonHash(floor(...))` |
| 5-cm / 10-cm-Grenz-Paare | 1 690 / 786 | 1 696 / 776 | ±0,4 / 1,3 % (Gitter-Endpunkt) |

**Toleranz (dokumentiert):** GLSL fp32 vs JS fp64; die Zählung ist gegen ±3 % robust
(Vorbeleg: 5-cm- und 10-cm-Gitter liefern dieselbe Reihenfolge). Ist-Abweichung 0,2 % → Reproduktion
gilt als getroffen.

**Ist-Stand Test:** `npx vitest run tests/m11-look-toon-lichtbaender.test.ts` → **23/23 grün**
(der bestehende Vertrag pinnt Band-Stufen/Gain, nicht die Warp-Form).

Status: K0 erledigt.

---

## K1 — Fix in `lfToonPool` (#36035)

**Diff (nur die Warp-Zeile + Kommentar, `lights.ts:935-941`):**

```glsl
float warp = (lfToonNoise(world.xz * 0.4) - 0.5) * 0.95
           + (lfToonNoise(world.xz * 1.7 + 13.7) - 0.5) * 0.30;   // vorher: lfToonHash(floor(world.xz*3.0)) * 0.3
```

Amplitude gleich (0,95 + 0,30), keine Zellkanten mehr. `lfToonBand3` (0,05/0,20/0,42), Gain 2,45,
Tint-Gain 1,25 und Farben sind **bytegleich** (Diff zeigt nur die Warp-Zeile + Kommentar).

**Keine tote Funktion (Grep):** `lfToonHash` wird weiter von `lfToonNoise` benutzt
(`lights.ts:926-929`, 4 Treffer inkl. Definition) — nichts entfernt.

**Gates K1:** `npx tsc --noEmit` rc=0 · Commit `5a2381d69`.

---

## K2 — Nachweis: Grenz-Paare −22,9 %, Warp stetig (#36036)

**Probe erneut** (gleiche Probe, gleiches Gitter; Beleg
`~/games/.evidence/m11-render3d-lichtband-warp-stetig/k2-after.json`, Ist `k0-base.json`):

| Metrik (3-cm-Gitter) | Vorher (Hash) | Nachher (stetig) | Änderung |
|---|---|---|---|
| Band-Grenz-Paare | 2 928 | **2 258** | **−22,9 %** (Gate ≥ 20 % → PASS; Zielkorridor ≤ 2 347) |
| max \|Δwarp\| je Gitterschritt | 0,2833 | **0,0303** | −89 % (Schranke im Test: < 0,06) |
| max \|Δ²warp\| (Knick/Zahn) | 0,2738 | **0,0042** | −98 % (Schranke im Test: < 0,01) |
| max \|Δwarp\| an floor(x·3)-Kante | 0,2833 | 0,0283 | keine 0,33-m-Stufe mehr (Wert = normales Noise-Gefälle) |
| Level-Anteile 0 / 0,32 / 0,62 / 1 | 68,2 / 17,7 / 8,0 / 6,2 % | 68,3 / 17,2 / 8,5 / 6,0 % | Δ ≤ 0,5 pp (Stufen bleiben) |
| 5-cm-Grenz-Paare | 1 690 | 1 354 | −19,9 % |
| 10-cm-Grenz-Paare | 786 | 676 | −14,0 % (grobes Gitter unterschätzt die Zellkanten) |

Die Reduktion ist auf dem Messgitter der Vorgänger-Lane (3 cm = 1 px @ 32 Texel/m) **22,9 %** und
liegt damit über der Schwelle 20 %; der Sprung je Gitterschritt fällt von der Hash-Amplitude 0,283
auf 0,030 (Faktor 9), die zweite Differenz von 0,274 auf 0,004 (Faktor 65). Der verbleibende
0,0283-Rest an der `floor(x·3)`-Kante ist das normale Gefälle der stetigen Oktaven — keine Stufe.

**Neuer Test `tests/m11-render3d-lichtband-warp.test.ts`** (6 Tests; liest die Warp-Zeile aus dem
gepatchten GLSL, damit er nicht gegen eine Kopie prüft):
- (a) `lfToonHash(floor(...))` kommt im Warp nicht mehr vor; `lfToonHash`/`lfToonNoise` bleiben definiert.
- (b) Stetigkeit: max |Δwarp| je 3-cm-Schritt < 0,06 und max |Δ²warp| < 0,01 auf ±2 m (Ist 0,0303 / 0,0042);
  Amplitude im Korridor (Gesamtspanne ≤ 1,25 m, > 0,5 m).
- (c) Band-Stufen 0,05/0,20/0,42 → Level [0, 0.32, 0.62, 1], Gain 2,45, Tint-Gain 1,25 und
  `lfToonBand3(att*att*(0.35+0.65*ndl), …)` im gepatchten Shader unverändert.

**Testlauf:** `npx vitest run tests/m11-look-toon-lichtbaender.test.ts tests/m11-render3d-lichtband-warp.test.ts`
→ **29/29 grün** (23 bestehende + 6 neue).

Status: K2 erledigt.

---

## K3 — Sicht-Abnahme Ring-Crop (#36037)

**Aufbau (Vorbild `scripts/m11-boden-licht-probe.mjs`):** echter Game-Entry
`render3d/index.html?res=host&sim=bind`, 1280×720 nativ, Game-Kamera am Sim-Anker
(`__lf3d.sight.setCamera("game")` + `setPose(anchor)`), gleicher Seed/Kamera in beiden Läufen.
Vorher-Lauf mit dem ALTEN Code (`git show 5a2381d69^:src/render3d/lights.ts`, Hash-Jitter),
Nachher-Lauf mit dem Fix — jeweils frischer `npm run build` (rc=0) + Preview-Server.

| Beleg | Pfad |
|---|---|
| Vorher-Frame | `shots/abnahme/m11-lichtband-warp-before-game.png` |
| Nachher-Frame | `shots/abnahme/m11-lichtband-warp-after-game.png` |
| 4×-Nearest-Crop vorher | `shots/abnahme/m11-lichtband-warp-crop4-before.png` |
| 4×-Nearest-Crop nachher | `shots/abnahme/m11-lichtband-warp-crop4-after.png` |
| Direktvergleich (links vorher, rechts nachher) | `shots/abnahme/m11-lichtband-warp-crop4-vergleich.png` |

Crop: 340×260 px um die linke/obere Bandkante des Pools, ganzzahlig 4× nearest
(`-filter point -resize 400%`), keine Verzerrung. JSON `boden-licht-before/after.json`
in `~/games/.evidence/m11-render3d-lichtband-warp-stetig/`.

**Renderer:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (kein SwiftShader).
**JS-Fehler:** 0 in beiden Läufen (`errors: []` in beiden JSONs).

**AD-Urteil: PASS, Note 4,5 / 5** (Kriterium „Bogen läuft ohne Knick", Mindestnote 4/5).
Art-director beschreibt: links (VORHER) läuft die Außen-Isophote an der linken Flanke in zwei waagerechten
Absätzen mit rechtwinkligem Knick nach unten, rechts (NACHHER) ist dieselbe Kante ein monotoner
Diagonalzug mit 1-px-Stufen. Belege für „nur Kanten, keine Flächen": mittlere Crop-Differenz 1,48/255,
nur 2,5 % der Crop-Pixel über 7 % geändert; Luma-Profil y=430 liefert in beiden exakt dieselben
Stufenwerte 24 / 43 / 61 / 31 / 73 mit 1-px-Übergängen.
- (a) 3 harte Band-Stufen bleiben lesbar: **JA** (Pegel unverändert, Übergänge 1 px; nur die x-Lage
  der ersten Kante wandert um ~8 px).
- (b) neues Artefakt: **NEIN** (kein hochfrequentes Wobble, Ring rundum geschlossen, kein Ausfransen;
  die 1-px-Unterbrechungen durch Grashalme sind Altbestand).
- Muss-neu: — · Nachbessern (nicht blockierend): 1-px-Rasterschale an stark diagonalen Kanten = reine
  Renderauflösung; Gras/Kanten-Überlappung Altbestand (eigene Karte, falls gewünscht).

Fundstellen im 340×260-Crop (4×-Datei = ×4): linke Flanke (30–58, 105–130) = gemeldete Terrasse;
Mittelband-Kante (195–235, 125–150) = Kerbe/Zunge vorher, gerundet nachher; zweite Terrasse
(40–70, 108–126) geglättet.

Status: K3 erledigt.


---

## K4 — Suite, Gates, Abschluss (#36038)

| Gate | Ergebnis |
|---|---|
| `npx vitest run tests/m11-look-toon-lichtbaender.test.ts tests/m11-render3d-lichtband-warp.test.ts` | **29/29 grün** |
| `npx vitest run` (Gesamtsuite) | **6415 passed + 1 skipped (6416), 593 Dateien, rc=0** |
| `npx tsc --noEmit` | rc=0 |
| `npm run build` (vorher- und nachher-Lauf der Sicht-Abnahme) | je rc=0 |
| Diff-Umfang gegen main | `src/render3d/lights.ts` (+9/−4, nur Warp-Zeile + Kommentar), `tests/m11-render3d-lichtband-warp.test.ts` (neu), `scripts/m11-lichtband-warp-probe.mjs` (neu), diese Doku, `shots/abnahme/m11-lichtband-warp-*`, Board — **keine Fremddatei** |
| Band-Stufen/Gain/Farben | bytegleich (K1-Diff + Test (c)) |

**Offene Punkte / Randnotizen:**
1. Die Bild-Metrik der Vorgänger-Probe bleibt korn-dominiert und ist hier bewusst KEIN Gate (nur Sicht-Beleg).
2. 10-cm-Gitter zeigt nur −14 % Grenz-Paare: das grobe Gitter tastet die 0,33-m-Zellkanten (11 Samples pro Zelle)
   schlechter ab; das Gate der Vorgänger-Lane steht auf 3 cm (= 1 px @ 32 Texel/m) und ist mit −22,9 % erfüllt.
3. `lfToonHash` bleibt als Baustein von `lfToonNoise` im Shader (kein toter Code, Grep-Beleg K1).

Status: K4 erledigt — Lane fertig (`.lane-done`).



