# Lane m11-render3d-billboard-tint-abnahme

Ziel: die offene Abnahme der Billboard-Punktlicht-Tintung (K4 der
Vorgänger-Lane `m11-render3d-billboard-punktlicht-tint`, vom Supervisor
gestoppt BEVOR die Abnahme lief) nachholen UND dabei beheben, was dabei als
unbelegt/defekt auffällt — kein zweites Implementieren. Der Tint-Shader steht
bereits in `src/render3d/billboards.ts` (Commit 0e0f678b) und ist mit 13 Pins
unit-gepinnt; `after` auf den Merge von `m11-render3d-main-probe-nan`
(Resize-Rennzustand in main.ts gefixt — echte Code-Abhängigkeit des
Nah-Shot-Harness).

Regel-Hinweis: `~/lf-runs/lanes/common.md` existiert in dieser Umgebung nicht
(Pfad alt); die Regeln sind vollständig im Lane-Briefing enthalten und werden
hier befolgt.

Bereich (Disponent): `src/render3d/billboards.ts`,
`scripts/m11-billboard-tint-abnahme-probe.mjs`,
`tests/render3d-billboard-tint-abnahme.test.ts`,
`docs/lanes/m11-render3d-billboard-tint-abnahme.md`,
`shots/abnahme/m11-billboard-tint-abnahme-*.png`.
Board-Karten: #24109–#24112 (reservierter Block).

Belege: `~/games/.evidence/m11-render3d-billboard-tint-abnahme/`
(billboard-tint-abnahme-after.json + Nah-Shot-PNGs).
Abnahme-Bilder: `shots/abnahme/`.

---

## K1 — Nah-Shot IM Pool (#24109) — PASS

Probe: `scripts/m11-billboard-tint-abnahme-probe.mjs` (neu aufgebaut; der
Vorgänger-Probe ist eingefroren). Mock-Entry `?sim=mock&mock=1`, Kamera
`game`, Pose 1,2/0,8 versetzt zu WISP_VIEW_CENTER (52.8/57.6, main.ts SSOT),
deterministisch (MOCK_SEED, feste Pose).

Beleg `billboard-tint-abnahme-after.json` (2026-11-30):

- **≥ 6 Billboards im Pool-Radius: PASS — 7 Instanzen** in der in-Band-Klasse
  (≤ 0,7 r je Licht-ART: WISP r 3,5 m / Pilz r 4,0 m — Fix ggü. Vorgänger-Probe,
  der beide Klassen an r_wisp normalisierte), Rand 16, out 17.
- **NaN-Guard PASS**: Kamera-Projektionsmatrix vor der Metrik auf Fintheit
  geprüft (`proj0 [2.819, 4.511]`, finite) — der NaN-Projektions-Defekt
  (K4-Punkt 5 der Vorgänger-Lane) ist mit dem gemergten main-probe-nan-Fix
  behoben; Metrik `metricFinite: true`, keine NaN-Werte im JSON.
- **A/B am lebenden Objekt (Tint an vs. Uniform-Objekte durch Nullwert-Klone
  ersetzt)**: in meanAbs **23,5**/255 (max 75,3), türkis-Verschiebung
  meanDGmR **+9,1**; Rand 5,6 (+3,9); out 11,2 (+1,6). Gradient in > out in
  der türkis-Achse — der Tint ist messbar und farbseitig richtig. Das absolute
  out-Niveau ist Animations-Drift zwischen den beiden Frames (Mock-Gegner
  laufen weiter; Vorgänger-Probe maß 0,86/255 im statischen ground-Frame) —
  für die K3-AD-Abnahme zählt der on/off-Vergleich am selben Motiv.
- WISP-Lichter aktiv: 3 um den Cluster (52.9–55.2, 57.6–60.4). Renderer:
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig,
  kein SwiftShader. 0 JS-Fehler.

Shots: `~/games/.evidence/m11-render3d-billboard-tint-abnahme/
m11-billboard-tint-abnahme-after-near.png` (NACHHER, Tint aktiv) und
`-near-vorher.png` (VORHER, Billboard-Pools null); Kopien als Abnahme-Bilder
in `shots/abnahme/` (gleiche Dateien, siehe K3).

## K2 — Pilz-Tint am lebenden Objekt (#24110) — ROOT-CAUSE erbracht, Fix fremd → blocked

Beide Vorgänger-Probe-Läufe: 0 aktive Pilz-Lichter trotz gesetztem
GLB-Routing. Laufzeit-Beleg (dieselbe Probe, `pilzInventory` + `lights`):

- Szene enthält Leuchtpilz-GLB-Meshes: **1 InstancedMesh, 17 Instanzen,
  MeshToonMaterial, Emissive 0x59ffe6** (= `PROP_PILZ_EMISSIVE`, props.ts,
  gesetzt via `zielEmissive("pilz")` in beiden Pfaden, propsGltf.ts Z. 763).
- `lights.pilz` = 3 Slots **alle w=0** → 0 aktive Pilz-Lichter.
- WISP-Bezug läuft (3 Lichter aktiv) — der Defekt ist pilz-spezifisch.

**Root-Cause (Kette, mit Datei/Zeile):**
1. `src/render3d/lights.ts` `isPilzMesh()` (Z. ~386) vergleicht
   `mat.emissive.getHex() === PILZ_LIGHT_COLOR` mit `PILZ_LIGHT_COLOR =
   0x3fd0c9` (Z. 358) — der eigene Kommentar behauptet fälschlich, beide
   Prop-Pfade setzen „exakt PROP_PILZ_EMISSIVE (0x59ffe6)". Tatsächlich ist
   die Runtime-Farbe seit `m11-render3d-requisiten-farben-zielbild` 0x59ffe6
   (props.ts Z. 254; Alt-Wert 0x3fd0c9 laut Kommentar Z. 245).
2. → `isPilzMesh` findet KEIN Pilz-Mesh → `pilzClusters = []` →
   `updatePilzLights()` (lights.ts Z. ~983): Leere-Cluster-Pfad setzt alle 3
   `uPilzLights` auf 0.
3. → Pilz-Wrap wirkt im Spiel nie (auch am Billboard nicht — `uPilzLights`
   referenz-shares die leere Liste).
4. Unit-Test `tests/render3d-pilz-punktlicht.test.ts` (Z. 59, 81) baut sein
   Test-Mesh selbst mit `PILZ_LIGHT_COLOR` und pinnt 0x3fd0c9 — der Test
   Pinnt den falschen Wert, deshalb bleibt die Suite grün während das
   lebende Objekt 0 Lichter zeigt.

**Hebel-Ort: `src/render3d/lights.ts` — FREMD (nicht in meinem Disponent-
Bereich; billboards.ts ist sauber: Uniform-Deklaration, Falloff und Tint sind
implementiert und unit-gepinnt).** Kein Fremd-Claim. Meldung:
- Eintrag in `~/games/.dispatch/requests.md` (Fix: isPilzMesh gegen
  `PROP_PILZ_EMISSIVE` (0x59ffe6) vergleichen — idealerweise props.ts
  importieren oder die Konstante 0x59ffe6 übernehmen; Test-Pins 0x3fd0c9
  → 0x59ffe6 anpassen; danach ist der Pilz-Tint am lebenden Objekt
  nachweisbar, Mechanismus + Pins stehen bereit).
- Team-Kanal-Post an argus/engine-dev (Karte #24110).
Karte #24110 → `blocked` mit dieser Begründung.

## K3 — AD-Abnahme (#24111) — PASS, ø ≈ 4,3 (Ziel ≥ 4)

art-director (unabhängig, 2026-11-30) beurteilte die Nah-Shots
`shots/abnahme/m11-billboard-tint-abnahme-vorher.png` /
`-nachher.png` gegen `~/games/coding-brain/Wissen/zielbild/ZIELBILD.png`
(Crops 3–4× nearest in `~/games/.evidence/m11-render3d-billboard-tint-abnahme/
n-wolfs-pool-top.png, v-wolfs-pool-top.png, n-wolf-smallpool.png`):

| Kriterium | Note | Beleg (AD) |
|---|---|---|
| Tint im Pool-Radius sichtbar (A/B) | 5 | Pool-nahe Wölfe NACHHER cyan-teal, VORHER pechschwarz bei gleichem Setup |
| Plausibel/lesbar, kein Washout | 4 | Silhouetten + Beine lesbar, helle Pixel bleiben Mittelton, DARK-Kompensation sichtbar |
| Tint-Stärke vs. Terrain-Pool | 4 | etwas entsättigter als Pool-Scheibe, plausibel „vom Pool beleuchtet" |
| Stimmung vs. ZIELBILD | 4 | türkis Lichtsprache trägt ins Figurenfeld, Warm-/Kalt-Kontrast zur Laterne bleibt |

**Urteil PASS (ø ≈ 4,3).** Der frühere AD-Mangel („Licht wirkt nur auf
Terrain/Wasser, nicht auf Billboards") ist am lebenden Objekt behoben. Keine
Pin-Justierung nötig — die optionale Feinjustierung (TINT/GAIN +10–15 %
Sättigung) ist dokumentiert als Rückweg, nicht umgesetzt: GAIN/ADD/TINT sind
an lights.ts-SSOT gekoppelt (keine Kopie im Shader), DARK bleibt benannte
Konstante `BILLBOARD_WISP_DARK_ADD = 0.30` in billboards.ts (Rückweg: Konstante
senken;unit-gepinnt in tests/render3d-billboard-tint.test.ts). AD-Rest-Hinweis
(kein Blocker): Gras-Tuffs in Pools bleiben dunkel — Billboard-only-Scope,
Folgeauftrag wäre details.ts/weltseitig (fremd).

Karte #24111 → review (AD-Urteil + Belege in Karten-Notiz).

## K4 — Erhalt (#24112) — PASS

- 13 Pins `tests/render3d-billboard-tint.test.ts` + `render3d-billboards-compile`
  + `render3d-billboard-licht` + `render3d-billboard-kanten`: **34/34 grün,
  unverändert** (kein billboards.ts-Edit in dieser Lane).
- Neu: `tests/render3d-billboard-tint-abnahme.test.ts` **7/7** — koppelt die
  Probe-GEPINNTEN Werte (Radien 3,5/4,0 m, Bänder 0,7/1,4, inPoolMin 6,
  A/B-Detach-Mechanik uBlocks-Fingerprint + Nullwert-Klone, NaN-Guard) an die
  lights.ts-SSOT und pinnt die K1-Kriterien.
- Originale-Shader-Pfad bytegleich: Tint steht hinter
  `if (lfWf > 0.0 || lfPzF > 0.0)` (Branch, K2-Grenze Vorgänger-Lane) — von
  dieser Lane NICHT angefasst.
- `npx tsc --noEmit` rc=0; `npm run build` rc=0; **volle Suite 447 Dateien /
  4575 Tests grün** (0 Fails).
- 0 JS-Fehler im Probe-Lauf (pageerror/console-Filter, Beleg-JSON `errors: []`).
- iGPU-Pflicht: Renderer-String in JEDEM Beleg =
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig,
  kein SwiftShader/llvmpipe.

## Zusammenfassung / offene Punkte

- K1 PASS (7 ≥ 6 Billboards im Pool, NaN-frei), K3 AD-PASS (4,3 ≥ 4),
  K4 Erhalt komplett grün. K2: Root-Cause erbracht, Fix fremd → blocked
  gemeldet (lights.ts `isPilzMesh` Farbvergleich 0x3fd0c9 vs. Runtime
  0x59ffe6; siehe oben + requests.md + Team-Kanal).
- Der Billboard-Pilz-Tint bleibt unit-gepinnt implementiert; der Lebendbeleg
  folgt 1:1 nach dem lights.ts-Fix (Probe steht bereit).
- Ehrlich notiert: A/B-Frames unterscheiden sich durch weiterlaufende Mock-Sim
  (Gegnerpositionen) — die Aussage ist trotzdem eindeutig (AD-Noten 5/4);
  out-Klassen-Niveau (11,2/255) ist Animations-Drift, nicht Tint.
- Regel-Hinweis: `~/lf-runs/lanes/common.md` existiert nicht — Regeln aus dem
  Briefing befolgt.

