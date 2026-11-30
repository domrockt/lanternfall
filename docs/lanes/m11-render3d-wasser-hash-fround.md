# Lane m11-render3d-wasser-hash-fround — GPU-Hash-Divergenz im Wasser-SSOT schließen (fround)

Bedarfsmeldung der Lane `m11-wasser-schilf-zaehler-v2` (requests.md 30.11., 14:4xZ,
Belege `~/games/.evidence/m11-wasser-schilf-zaehler-v2/`): Der Shader-`cellHash`
(fract(sin(dot)·43758.5453)) rechnet float32 — der dot liegt bei den Schilf-Spiegel-
Hashs bei ≈ 7 000–16 000, ulp ≈ 0.002 — und ist damit gegenüber dem
float64-JS-`waterCellHash` vollständig dekorreliert (15/16 (ri,cell)-Paare divergent,
gemessene Profile über 48 Horste unkorreliert mit der JS-Truth, median r ≈ 0).

Lead-Entscheid 14:26Z: das „0 dev>1“-Tor bleibt streng, kein Lineal-Anpassen.
Bedarf (1) der Meldung: float32-konformer JS-Hash (dot per Math.fround + an
GPU-sin-Genauigkeit gekoppelt) macht `reedMirrorSilhouetteAt` zur echten Render-Truth.

**Umfang:** nur die JS-Seite (`waterCellHash` in `src/render3d/water.ts`) — Shader-
Seite bytegleich (kein GLSL-Edit). Erhalt-Pflicht: ufer-/mondpfad-Gates der
Vorgänger-Lanes (`m11-wasser-reed-js-saum`, `m11-render3d-wasser-mondpfad-formen`
warte als Nächste auf dieselbe Datei), frozen Zähler-Probe der v2-Lane wird
unverändert übernommen.

## K1 — Vorher-Node-Check (#26335)

**Methode** (`~/tmp/m11-render3d-wasser-hash-fround/k1-node-check.mjs`, Beleg
`~/games/.evidence/m11-render3d-wasser-hash-fround/k1-vorher-node-check.json`,
Node-only — kein WebGL-Bezug; die f32-Emulation steht für die GPU-Auswertung):

- Referenz f64 = exakte aktuelle SSOT-Formel (`Math.sin(x·12.9898 + y·78.233)·43758.5453`, fract).
- Emulation f32 = shadergetreue Auswertung in float32: `Math.fround` nach jeder Op
  (Produkte, Summe, sin-Ergebnis, Produkt mit f32(43758.5453), fract).
- Primärmetrik: 16 (ri,cell)-Paare — Wobble-Hash (Zelle 0) je Horst ri 0..15
  (`rSeed = ri·7.31 + 91`), genau die Argumentklasse dot ≈ 7 000–16 000.

**Ergebnis (vorher):**

| Metrik | Wert |
|---|---|
| divergente (ri,cell)-Paare (Primärmetrik, 16 Paare) | **16/16** |
| alle drei Hash-Stellen (wobble/step/fleck, rCi 0..5 × ri 0..15 = 288 Paare) | **288/288 divergent** |
| Profil-Korrelation f64 vs f32 (wobble / step / fleck) | r = −0.0348 / −0.0095 / −0.0618 |

Die Meldung der Probelane (15/16 auf deren Paar-Set, median r ≈ 0) ist reproduziert:
volle fract-Dekorrelation, Profile unkorreliert. Der Vorher-Stand gilt damit als
Baseline; der Zähler des „0 dev>1“-Tors bleibt unverändert (frozen Probe).

## K2 — waterCellHash fround-konform (#26336)

Commit d8d562af, `src/render3d/water.ts`:

- Konstanten als float32-Literale (`Math.fround(12.9898)`, `fround(78.233)`,
  `fround(43758.5453)`) — GLSL-Literale laden ebenfalls als f32.
- `waterCellHash`: Produkte `fround(x)·K`, Summe, sin-Ergebnis (double-sin →
  fround = an f32-Genauigkeit gekoppelt), Produkt mit KC und fract je Op
  per `Math.fround` gerundet — dieselbe Argument-Bitfolge wie der Shader.
- **Shader-Seite bytegleich** (kein GLSL-Edit, diff nur an der JS-Funktion).
- `tests/render3d-wasser-w4-fein.test.ts` (fremd, aber claim-frei — Beleg
  `claims.json`): der lokale f64-Hash-Spiegel `waterCellHashLocal` dekorreliert
  gegenüber dem neuen SSOT-Hash (K1: 16/16) und wurde auf den SSOT-Import
  umgestellt; Testzweck (Formgleichheits-Pin der Dash-Geometrie) bleibt
  erhalten, da der Import die Formgleichheit garantiert.
- `npx tsc --noEmit` rc=0, Full-Suite 486 Dateien / 4 975 Tests grün.

## K3 — Nachweis (#26337)

**(a) Node-Check nachher** (`~/tmp/m11-render3d-wasser-hash-fround/k3-node-check.mjs`,
SSOT per rolldown-Bundle direkt importiert — keine Formel-Kopie; Beleg
`~/games/.evidence/m11-render3d-wasser-hash-fround/k3-nachher-node-check.json`):

| Metrik | vorher (K1) | nachher (K3) |
|---|---|---|
| divergente (ri,cell)-Paare (16 Primärpaare) | 16/16 | **0/16** |
| alle drei Hash-Stellen (288 Paare) | 288/288 | **0/288** |
| Profil-Korrelation SSOT vs f32-Referenz | r ≈ 0 (−0.03/−0.01/−0.06) | **r = 1.000000** |

**(b) GPU-Lauf mit der frozen Zähler-Probe** (unverändert übernommen,
`scripts/m11-wasser-schilf-zaehler-v2.mjs` der v2-Lane, Tag
`hash-fround-nachher`, cwd = dieser Worktree → SSOT mit fround-Hash; Beleg
`~/games/.evidence/m11-render3d-wasser-hash-fround/hash-fround-nachher-probe.json`,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
rendererValid=true, Determinismus 2× bitgleich, 0 JS-Fehler):

| Metrik (Gegenprobe, 48 Horste) | vorher (v2-lauf6-legc-ripple) | nachher (fround) |
|---|---|---|
| devMean je Seed (1234/5555/90210) | 0.8125 / 0.9375 / 1.0625 | 0.5625 / 0.625 / 0.5625 |
| devMax | 2 / 3 / 2 | 2 / 2 / 3 |
| within1Frac | 0.8125 / 0.8125 / 0.875 | 0.875 / 0.875 / 0.875 |
| Profil-Korrelation GPU↔JS über 48 Horste (median r) | **−0.027** (mean −0.060) | **+0.793** (mean +0.727), 45/48 Horste mit r ≥ 0.3 |

**Tor-Bewertung (ehrlich):** das „0 dev>1“-Tor bleibt FAIL
(`gegenprobeDevMax1` = 3, `mainStandDevMax1` = 3) — ABER die Hash-Dekorrelation
selbst ist geschlossen: die GPU-Profile sind nach dem fround-Fix stark mit der
JS-Truth korreliert (median r −0.03 → +0.79; vorher 33/48 Horste unkorreliert,
nachher 3/48). Die verbleibenden dev>1-Fälle sind die bereits von der
Probelane dokumentierten Systemgrenzen der Messkette, nicht Hash-Rauschen:

- **Sättigung:** 3/16 main-Stand-Horste mit maxHalfW 0.104 > HALF_W_MAX 0.095
  (clipping der Halbbreite erzeugt Zusatz-/eingedrückte Stufen),
- **Vertex-Ripple** (±0.033 m laterale Verschiebung, vergleichbar mit der
  Halbbreite selbst) und **Pixel-Quantisierung** (~0.007 m/px) des Readbacks,
- **GPU-sin-Restabweichung:** der JS-sin ist double-sin → fround (korrekt
  gerundet); die GPU macht eigenes Argument-Reduction bei dot ≈ 7 000–16 000 —
  ein Rest-Delta bleibt hardwarebedingt möglich und ist hier NICHT Ziel von
  Gates-Tuning.

Nach Briefing: Befund mit Zahlen zur Entscheidungsebene Lead — **KEIN
Gate-Tuning**. Das Tor bleibt streng (Lead-Entscheid 14:26Z); die
Lead-Entscheidung über die definitive Tor-Bewertung (z. B. Kopplung an
Sichtbarkeits-Semantik, drittes Messbein Silhouetten-Maske, oder
Toleranz-Korridor für die dokumentierte Messkette) steht aus und wird hier
NICHT vorweggenommen.

## K4 — Tests/Abschluss (#26338)

(offen)
