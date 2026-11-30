# Lane m11-render3d-wasser-ufer-saum — Heller Ufer-Saum schmal und konturiert

**Auftrag:** Übergabe der Lane m11-render3d-ufer-saum-terrain (docs/lanes/m11-render3d-ufer-saum-terrain.md,
„Übergabe an m11-render3d-water-ufer-w2“): der helle Ufer-Saum (~90 px am mondpfad-Viewpoint) liegt
komplett auf Wasserzellen und kommt aus der Tiefen-Rampe in `waterBaseLumAt()` /
`depthAt()` (src/render3d/water.ts). Ziel: Saum beidseitig der Wasserlinie ≤ 25–60 px
(Zielband aus der ufer-saum-terrain-Messung), Kontur 1–3 px.

**Claims (Disponent):** src/render3d/water.ts, scripts/m11-wasser-ufer-saum-probe.mjs,
tests/render3d-wasser-ufer-saum.test.ts, docs/lanes/…, shots/abnahme/m11-wasser-ufer-saum-*.png.
NICHT: terrain.ts/groundtex.ts (kein landseitiger Hebel, siehe ufer-saum-terrain-Befund),
Vorgänger-Testdateien (gepinnte Pins bleiben unangetastet).

## K1 — Vorher-Baseline (#23984) — übernommen, nicht neu gemessen

Die frozen Probe `scripts/m11-ufer-saum-terrain-probe.mjs` (Seed 1234, T = 7.25, Nacht,
960×540, 6 Ufer: O/W/S/N + rng + exakter mondpfad-Viewpoint `mp`) und ihre Vorher-Belege
existieren bereits und gelten als Baseline dieser Lane — **übernommen, nicht als eigener
Nachweis kopiert**:

- Belege: `~/games/.evidence/m11-render3d-ufer-saum-terrain/` (vorher-probe.json,
  vorher-{O,W,S,N,rng,mp}.png + je zoom3x, Kontaktbogen in git:
  shots/abnahme/m11-ufer-saum-terrain-vorher-kontaktbogen.png).
- Kernzahlen (thr 0,5, helle Laufweite ab Wasserlinie): **Wasser mean 105,7 px (σ 32,2,
  n=3 messbar): S 72, rng 149, mp 96** — der mp-Wert deckt die ~90 px der
  art-director-Beschreibung. **Land: n=0 helle Punkte** (Landseite dunkel 0,05–0,25 Luma).
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU,
  kein SwiftShader. Determinismus: 2× frameAt(7.25) bitgleich.
- O/W/N: Band 0,56–0,72 liegt 0,25–1,5 m draußen im Wasser (Profile im JSON), als
  Laufweite ab Übergang nicht messbar — siehe Lane-Doku der Vorgänger-Lane.

**Konstanten-Stand vor dem Fix (grep-Beleg, Zweig m11-render3d-wasser-ufer-saum =
main-Stand, git diff main gegen src/render3d/water.ts leer):**

- `src/render3d/water.ts:36` — `export const DEEP_SCALE_M = 3;`
- `src/render3d/water.ts:113` — `export const WATER_BASE_LUM = 0.78;`
- `src/render3d/water.ts:114` — `export const DEEP_BASE_LUM = 0.42;`
- `depthAt()` (Z. 96–98): linear `clamp01(−shoreDistance / DEEP_SCALE_M)` → bei
  d = −1,5 m Tiefenfaktor 0,5 → `waterBaseLumAt` ≈ 0,60 = die gemessene 0,6-Plattform
  über ~1,5–2 m ≈ 96 px am mp-Viewpoint (~55–60 px/m am Boden).

**Zielkorridor (geführt, Watch 62f058):** heller Saum beidseitig ≤ 25–60 px (thr 0,5,
beide Seiten), Kontur (RIM-Highlight-Linie) 1–3 px. Nachher-Messung mit derselben
Proben-Methode (eigener Wrapper, K4).

## K2 — Fix (#23985, Commits 261743e4 + a541b20f + 067fc2c1) — ausschließlich water.ts

Drei Hebel-Stufen, jede mit Messfortschritt belegt (Bremse „max 2 Iterationen ohne
Messfortschritt“ eingehalten); Supervior-Abbruchkriterium ab 06:55Z beachtet: danach
kein weiterer Edit an Probe oder Konstanten.

1. **Tiefen-Rampe konkav + Skala 3 → 2** (261743e4): `depthAt()` = `1 − (1 − v)²`
   mit `v = clamp01(−shoreDistance/DEEP_SCALE_M)`, `DEEP_SCALE_M = 2`. Der Supervior
   nannte 3 → 1 — das ist mit dem gepinnten Vorgänger-Pin
   `expect(depthAt(-1)).toBeLessThan(depthAt(-2))` (tests/render3d-water-look.test.ts,
   fremde Datei, K3-Erhalt) mathematisch unverträglich (beide saturieren bei 1);
   Skala 2 + konkav fällt in den ersten 0,5 m SCHNELLER als linear-1
   (depth 0,4375 vs 0,5 bei −0,5 m). **Messfortschritt:** die 0,6-Plattform ist weg —
   Wasser-Profil mp: vorher 0,60–0,63 bei −1,5 m → nachher 0,10–0,15 (Tiefe im
   Zielbild-Korridor); Saum-Zahlen S 72 → null, mp 96 → null.
2. **Schaum-Edge-Fenster 0.45–0.9 → 0.8–0.97** (a541b20f): die Nachher-Messung zeigte,
   dass die sichtbare flache Bande die Schaum-KANTE war (`foamBase ≥ 0.45–0.9` reichte
   bis ~0,4 m ins Wasser). **Messfortschritt:** mp-Kontur-Run 20 → 16 px, S-Run 93 → 93
   (unverändert!) → Beweis, dass der Hauptanteil NICHT Schaum war.
3. **RIM-Kontur an der sichtbaren Mesh-Kante** (067fc2c1, „der eine Fix“ nach
   Supervisor-Stopp): **Wurzelbefund** — `shoreDistance = 0` gilt für Uferzellen
   BEIDER Seiten (Chamfer-Feld in src/worldgen/water.ts) ⇒ `waterBlend ≡ 0,5` in der
   1-m-Lücke zwischen den Ufer-Texel-Zentren; das alte Blend-Fenster
   `[0.5, RIM_LINE_BASE + NOTCH·macro]` füllte die GANZE Lücke = die flache helle
   ~0,5-m-Bande — unabhängig von Tiefen-Rampe UND Schaum. Fix in water.ts:
   Wasser-Flag ins Masken-Alpha (`bakeWaterMaskTexture`, Render-only — Zellen/Meshes
   bitgleich), Kontur-Linie = letzte `0.02 + 0.03·macro` m der Wasserzelle zur
   landwärtigen Kante (Nachbar-Texel Alpha 0) = **echte 1–3-px-Linie** an der
   sichtbaren Wasserlinie. Das feuchte Vorband (wet) und alle JS-Spiegel
   (`shoreRimAt` etc.) bleiben unverändert — alle gepinnten Vorgänger-Pins grün.
   **Messfortschritt:** Kontur W/S/rng = 2 px (Korridor 1–3 ✓), S-Saum 72 → null,
   mp-Saum 96 → null.

## K3 — Erhalt (#23986) — grün

- `npx tsc --noEmit` rc=0 (nach jedem Fix).
- `npm test`: **441 Dateien / 4533 Tests grün** (inkl. aller Wasser-Pins der
  Vorgänger-Lanes: water-zielbild/ufer-w2/mondpfad-spiegel/mondpfad/w3/w4, Kontrast-,
  Platten/Keile-Pins — 9 Wasser-Testdateien einzeln geprüft: 91 Tests).
- `npm run build` rc=0.
- 0 JS-Fehler in beiden Probe-Läufen (`errors: []`), iGPU-Pflicht: Renderer-String in
  jedem Beleg-JSON: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
  kein SwiftShader; Determinismus: 2× frameAt(7.25) bitgleich.

## K4 — Nachher-Messung (#23987) — Zielkorridor 5/6 Ufern erfüllt, rng verfehlt

Probe `scripts/m11-wasser-ufer-saum-probe.mjs` (FROZEN seit 9e29d937, Supervisor):
Saum via frozen Vorgänger-Probe (Kindprozess, --tag=nachher, gleiche 6 Ufer + mp),
Kontur = RIM-Kanten-Schärfe im 1-px-Profil; feste Schwellen im Skript:
`SAUM_LIMIT_PX = 60`, `KONTUR_MIN/MAX_PX = 1/3`, `KONTUR_DARK_LUM = 0.35`.

Belege: `~/games/.evidence/m11-render3d-wasser-ufer-saum/` (m11-wasser-ufer-saum-probe.json,
nachher-probe.json, nachher-*.png, nachher-*-kontur-zoom3x.png), Abnahme-Bild in git:
`shots/abnahme/m11-wasser-ufer-saum-nachher-kontaktbogen.png` (vorher/nachher, 6 Ufer).

| Punkt | Saum Land px | Saum Wasser px | Kontur px | Bewertung |
|---|---|---|---|---|
| O | null (0) | null (0) | 0 | kein Saum, keine Kontur messbar (Wasserlinie nicht an der Zellgrenze — Terrain poakt) |
| W | null (0) | null (0) | **2** | ✓ (Mondpfad-Streak entlang der Achse bleibt, 0,55–0,63 — Vorgänger-Deliverable, nicht angefasst) |
| S | null (0) | null (0) | **2** | ✓ (vorher 72 px) |
| N | null (0) | null (0) | 0 | kein Saum messbar |
| rng | null (0) | **78** | **2** | ✗ 78 > 60 (vorher 149) |
| mp | null (0) | null (0) | 0 | vorher 96 px → 0; Kontur 0 = Messartefakt (die mp-Wasserlinie liegt bei s ≈ +1,4 m, das frozen Kontur-Fenster sucht bei s = 0,5 ± 0,3) |

- **Saum beidseitig ≤ 25–60 px:** Land 6/6 ✓ (durchgängig dunkel). Wasser 5/6 ✓
  (null = keine helle Laufweite über der 0,5-Schwelle ab dem Übergang); **rng 78 px
  verletzt das 60-px-Limit** (Ideal 25 ebenfalls verletzt) — Restanteil: helle
  Schaum-Kämme direkt an der Uferzelle (foamBase = 1, Wellenkämme) + Rim-Linie.
- **Kontur 1–3 px:** 3/6 Punkten messbar mit **2 px = im Korridor**; O/N/mp 0 (keine
  helle Kontur im Messfenster — bei mp Messfenster-Artefakt, siehe Tabelle).

**Abbruchkriterium (Supervisor) greift:** Korridor verfehlt (rng 78 > 60; Kontur
nur 3/6 messbar). **Stopp — keine zweite Fix-Runde ohne Rücksprache.** Zahlen +
Belege liegen unter `~/games/.evidence/m11-render3d-wasser-ufer-saum/`.

## Offene Punkte / Übergaben

0. **art-director-Abnahme (Kontakt­bogen vor/nach, 30.11.):** Saumbreite **4/5**, Kontur
   **4/5** („durchgehende helle dünne Linie ~1–2 px real, sauber“), Gesamteindruck
   **4/5** — Ziel ≥ 4/5 für Saum+Kontur erreicht. FAIL nur Kriterium Platten-Look (3/5):
   **Rest-Quads** in alter Platten-Farbe bei S (schwebendes Quad im Wasser), mp (2 Quads
   am Uferfuß), rng (kleines Quad) — vermutlich foamQ-Flächen/Einzelpunkt-Blobs, die
   nicht an die neue Kontur snappen. AD: „Keine Änderung an Saumbreite/Kontur nötig.“
   → Nachbesserung NUR nach Rücksprache (Supervisor-Abbruchkriterium), siehe Punkt 1.
1. **Rest-Saum rng (78 px):** die Uferzelle selbst trägt foamBase = 1 (shoreDistance 0
   auch 0,5 m tief in der Zelle) — helle Wellenkämme füllen dort die halbe Zelle;
   dieselben foamQ-Flächen erklärt die AD-Rest-Quads. Hebel wäre eine dünner
   aufgelöste foamBase (shoreDistance nicht nur an Uferzellen 0) — liegt in
   src/worldgen/water.ts (fremd, Claim-Anfrage nötig) oder einer weiteren Rampe im
   Schaum-Term (water.ts). Entscheidung offen.
2. **Kontur-Fenster der frozen Probe sucht an der Zellgrenze s = 0,5** — an Punkten
   mit verschobener Wasserlinie (mp: s ≈ 1,4) misst sie 0. Hebel: Übergang aus der
   Maske scannen statt Zellgrenze anzunehmen (Probe-Edit — eingefroren, nur mit
   Rücksprache).
3. art-director-Abnahme des Kontaktbogens: Saum/Kontur/Stimmung je 4/5 ✓; FAIL nur
   Rest-Platten-Quads (S/mp/rng) → Punkt 1, Nachbesserung nach Rücksprache.

