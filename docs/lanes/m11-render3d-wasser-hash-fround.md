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

(offen)

## K3 — Nachweis (#26337)

(offen)

## K4 — Tests/Abschluss (#26338)

(offen)
