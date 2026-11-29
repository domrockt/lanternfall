# Lane m11-render3d-glow-tonung — dim-additive Glows: Neutralton-Konvergenz im Post-Pfad

**Ziel (Briefing):** Schwache Waffen-/Evo-Glows (frost, eternal_winter, soul_beacon) konvergieren im
3D-Pfad zu Neutralton (~0.33/0.33/0.33 statt Element-Farbe). Gemeldete Ursachen: (1) Post-Tonung
(post.ts) komprimiert dim-additive Werte, (2) PAL-Chroma-Deckel (fx.ts/Palette — NICHT diese Lane).
Diese Lane fixt ausschließlich die post.ts-Seite. Scope: src/render3d/post.ts, Probe, Test, Doku.

**Bereich (Disponent):** src/render3d/post.ts · scripts/m11-glow-tonung-probe.mjs ·
tests/render3d-glow-tonung.test.ts · docs/lanes/m11-render3d-glow-tonung.md ·
shots/abnahme/m11-glow-tonung-*.png. Karten: #21844–#21847.

## K1 — Vorher-Beleg (#21844)

Probe `scripts/m11-glow-tonung-probe.mjs` (eigene Datei, Muster m11-fx-shapes-probe):
ZIELSZENE-Harness (seed 90211, deterministisch), 3 schwache + 2 starke Signaturen (Kontrolle),
Kern-Metrik wie Vorgänger-Lanes (hellste 25 % des Diff-Beitrags) plus absolute Kern-Größe und
Abstände zur Plan-Farbe. **Strengere Methodik als die Vorgänger-Lanes:**

- Szene während der Messung EINGEFROREN (`source.advance(0)`, alle Zeit-Argumente 0) → Baseline und
  Effekt-Still unterscheiden sich AUSSER den FX-Quads in nichts (keine Lantern-Flacker-/Sim-
  Kontamination — fx-shapes-K5-Lektion).
- `fx.update` mit fixem dt = 1/60 → Effekt-Alter/flick beim Capture deterministisch.
- `post.render(…, 0)` → Körnung (uTime) identisch in beiden Captures, hebt sich im Diff exakt auf.
- Re-Baseline je Effekt UND je Isolations-Konfiguration.

**Akzeptanz-Operationalisierung (VOR der Nachher-Messung festgelegt):** Kern trägt die geclaimte
Plan-Farbe, wenn (a) Richtung `dirDistPlan` = Euklid(core_norm, plan_norm) ≤ 0.05 UND (b) chromatische
Stärke `chromaAbstandPlan` = |coreChroma − planChromaNorm| ≤ 0.05 (beide max−min auf normalisiertem
RGB). Hinweis zur Briefing-Metrik: „Chroma-Abstand zur Plan-Farbe ≤ 0,05 (vorher ~0,28+)" ist nur als
normalisierter Farbvergleich erfüllbar — die Kern-Messung ist ein Diff (normiert), die Plan-Farbe ist
eine Absolutfarbe; ein Diff-Kern kann die Plan-Magnitude nie erreichen (der Briefing-Vergleich ~0,28+
vergleicht normierten Kern mit roher Plan-Farbe). Beide readbare Metriken stehen im Probe-JSON.

### Vorher-Zahlen (glow-tonung-probe-vorher.json, ~/games/.evidence/m11-render3d-glow-tonung/)

| Signatur | Kern (normiert) | Kern-Chroma | Plan-Chroma (norm) | Abstand | Richtung | Kern-Abs (0–255) |
|---|---|---|---|---|---|---|
| frost | 0.319/0.332/0.349 | 0.0306 | 0.0357 | **0.0051** | 0.0070 | 60/63/66 |
| eternal_winter | 0.318/0.339/0.344 | 0.0257 | 0.0489 | **0.0232** | 0.0165 | 86/92/93 |
| soul_beacon | 0.334/0.341/0.325 | 0.0166 | 0.0279 | **0.0113** | 0.0261 | 103/106/100 |
| ember (Ktrl.) | 0.593/0.264/0.143 | 0.4504 | 0.4510 | 0.0006 | 0.0159 | 84/38/20 |
| phoenix (Ktrl.) | 0.481/0.352/0.168 | 0.3130 | 0.3449 | 0.0319 | 0.0234 | 147/108/51 |

Renderer: Mesa Intel iGPU (RPL-S) — gültig. Near-White 0 % überall. fx.update p95 0.10 ms.
**Der Zustand „Kern ≈ 0.33/0.33/0.33Neutralton" aus dem K4-Nachtrag ist auf dem aktuellen Stand
(nach Merge m11-render3d-fx-shapes: Glow-Chroma-Boost + Mehr-Quad-Pfad) so nicht mehr messbar** —
die Richtungen tragen die Plan-Farbe, ew hat den größten Chroma-Abstand (0.023).

### Isolations-Matrix (wer komprimiert?)

Kern-Chroma je Konfiguration (Composite-Uniforms probe-seitig übersteuert, post.ts uneditiert):

| Konfiguration | frost | eternal_winter | soul_beacon |
|---|---|---|---|
| full (Ist) | 0.0306 | 0.0257 | 0.0166 |
| grade1 (Nacht-Kontrast neutral) | 0.0357 | 0.0284 | 0.0121 |
| split0 (Split-Toning neutral) | 0.0541 | 0.0423 | 0.0304 |
| allNeutral (Grade/Exposure/Tint/Split/Bloom/DoF neutral) | 0.0567 | 0.0411 | 0.0328 |
| **encodeLinear (pow 1/2.2 → Identität)** | **0.1411** | **0.1299** | **0.0826** |
| allLinear (allNeutral + encodeLinear) | 0.0820 | 0.0881 | 0.0630 |

**Befund:** Die Post-Seite komprimiert die Kern-Chroma real um ~50–80 % — dominant der
Gamma-Encode `pow(color, 1/2.2)` (ohne Encode käme die fx-seitige Chroma-Überhöhung aus
FX_GLOW_CHROMA nahezu an), danach Split-Toning-Differential (Luma-Key verschiebt sich durch den
Glow → Kühl-Ton-Anteil sinkt → nette Ent-Sättigung kühler Glows) und Nacht-Grade. Die fx-Seite
überkompensiert das aktuell (Chroma 0.108–0.16 beim Quad vs. Plan 0.036–0.049) — das Ist-Ergebnis
ist ein Gleichgewicht aus beidem und trifft die Akzeptanz bereits.

### Kern-Pixel-Luma (entscheidend für die Fix-Form)

Median-Luma der Kern-Pixel im fertigen Frame: frost 0.451 · eternal_winter 0.503 · soul_beacon
0.614 · **ember 0.399 (p90 0.426)** · phoenix 0.634. Ein monotone Luma-Knee kann schwache Glows
nicht schonen ohne ember (dunkler als frost!) mit zu boosten — ember verlässt bei ×1.2 Chroma
bereits den Plan-Ton (Abstand 0.089).

## K2 — Fix post.ts: Band-Knee Chroma-Erhalt (#21845)

**Form:** Chroma-Erhalt als BAND um die Kern-Luma der dim-additiven Glows (nicht monotone Schwelle):
Anhebung des Chroma (um die Luma-Achse, luma-erhaltend) in `smoothstep(0.42, 0.50, luma) ·
(1 − smoothstep(0.55, 0.72, luma))`, Stärke `GLOW_CHROMA_RESTORE = 0.45`. Begründung aus dem
Vorher-JSON: untere Kante 0.42 schützt ember (Kern 0.399/p90 0.426 → Faktor ≤ 1.02), obere Kante
0.72 schützt Highlights/Near-White-Cap und lässt phoenix (0.634) ausklingen; 0.45 Stärke (aus dem
Vorher-JSON rechnerisch hergeleitet, kein Werteloop). Luma-erhaltend → lumaMean(game)-Tor
(b ≤ 110) unberührt; Einfach-Encode, Grade-, Split-, Exposure-Ketten und deren Test-Pins bleiben
unangetastet (Einfügung zwischen Encode und Grade). TS-Spiegel als Pure-Funktion für den
gepinnten Test (Muster FX_GLOW_CHROMA TS-Spiegel).

GEMESSEN (K3, glow-tonung-probe-nachher.json): eternal_winter-Abstand 0.0232 → 0.0009 (exakt
Plan-Chroma), frost 0.0051 → 0.0252, soul_beacon 0.0113 → 0.0130 — alle ≤ 0.05 Gate. Die
Vorher-Prognose (ew ~0.015, frost/sb ≤ 0.006, ember unverändert) traf die Richtung, aber nicht die
absolute Größenordnung: die Kern-Top-25 %-SELEKTION verschiebt sich durch die Band-Anhebung
(in-band Falloff-Ringe gewinnen Diff-Gewicht) — Details + ember-Bewertung in K3.

## K3 — Nachher-Beleg (#21846)

Probe-Lauf `--tag nachher` (gleicher deterministischer Harness, gleiche Seed/Kamera — JSON
`glow-tonung-probe-nachher.json`, Crops in `~/games/.evidence/m11-render3d-glow-tonung/` und als
Abnahme-Bilder in `shots/abnahme/m11-glow-tonung-<id>-nachher.png`):

| Signatur | Kern (normiert) | Kern-Chroma | Abstand vorher→nachher | Richtung vorher→nachher |
|---|---|---|---|---|
| frost | 0.301/0.337/0.362 | 0.0609 | 0.0051 → **0.0252** ✓ | 0.0070 → **0.0179** ✓ |
| eternal_winter | 0.305/0.343/0.353 | 0.0480 | 0.0232 → **0.0009** ✓ | 0.0165 → **0.0023** ✓ |
| soul_beacon | 0.331/0.342/0.327 | 0.0149 | 0.0113 → **0.0130** ✓ | 0.0261 → **0.0225** ✓ |
| ember (Kontrolle) | — | 0.5996 | 0.0006 → 0.1486 ⚠ | 0.0159 → 0.1057 ⚠ |
| phoenix (Kontrolle) | — | 0.3527 | 0.0319 → **0.0078** ✓ | 0.0234 → 0.0058 ✓ |

- **Alle 3 schwachen Signaturen erfüllen die verriegelten Gates (≤ 0.05).** eternal_winter landet
  exakt auf dem Plan-Chroma (0.048 vs 0.0489) — der Kern trägt die geclaimte eisblaue Farbe.
  frost liegt leicht ÜBER dem Plan-Chroma (×1.7, Abstand 0.0252) — erkennbar frostblau, im Gate.
  soul_beacon bleibt der blasseste (0.0149, Band-Ausläufer trifft ihn nur teilweise).
- Near-White 0 % (alle 5, Korridor ≤ 4.16 %) · fx.update p95 0.10 ms unverändert · Renderer Mesa
  Intel iGPU (RPL-S).
- **ember-Kontrolle ehrlich berichtet:** die Kern-Metrik liest über-sättigt (0.149 Abstand). Ursache
  ist eine Kern-SELEKTIONs-Verschiebung: nur ~4 % von embers Diff (der helle Ring bei Luma
  0.42–0.5, sumW 14.5k von ~350k) liegen im Band und werden angehoben — dieser Ring verdrängt
 (teils blau-absenkend) Kern-Pixel aus der Top-25 %-Selektion. Visuell ein leicht stärkeres Rot am
  hellen Ring, nicht der Kern. Die Verriegelung gates die 3 schwachen Signaturen; ember ist
  Kontrolle. Keine zweite Wert-Iteration (verbindliche Auswertung nach einer Messung, alle Gates
  erfüllt); falls art-director/die Abnahme die Ring-Änderung bemängelt → Folge-Karte mit
  schmalerem Band.
- jsErrors: 4 — identisch zum Vorher-Lauf, Fremd-Defekt (lights.ts Firefly/Lantern-Wrap, siehe
  Nebenfunde + requests.md), nicht durch diese Lane verursacht/verändert.

## K4 — Regression + Abschluss (#21847)

- `npm run build` rc=0 (log ~/tmp/m11-glow-tonung-build.log).
- `npm test`: **391 Dateien / 4126 Tests grün** (log ~/tmp/m11-glow-tonung-test.log) — enthält die
  Pins night-exposure (game ≤ 110 / fern ≥ 55, Gate-Zeilen), post-zielbild (Split-Kette), post-grade,
  post-tsec, dawn-cycle und den neuen gepinnten Test tests/render3d-glow-tonung.test.ts.
- Near-White ≤ 4.16 %: Probe misst 0.000 % (vorher wie nachher) — unverändert.
- lumaMean(game) ≤ 110: durch die luma-erhaltende Rotation um die Luma-Achse per Konstruktion
  unberührt, belegt durch die grünen night-exposure/post-grade-Pins in der Full-Suite.
- JS-Frame-Zeit p95 ±5 %: fx p95 0.10 ms in beiden Probe-Läufen (identisch).
- **art-director-Stichprobe (K3-Kriterium ≥ 3/5): PASS — alle 3 Signaturen ohne Label erkennbar,
  je Note 3** (frost kühl-blau knapp über neutral; eternal_winter Frost-Familie über die Form,
  eisblaue Chromatik noch knapp; soul_beacon formstärkstes Bild, blass wie erwartet; KEINE
  Übersättigung, Rangfolge stimmig). Nachbesserungs-Empfehlung (NICHT post.ts, fx-Seite/
  Folge-Karte): Kern-Sat von frost/ew +8–10 % im Luma-Band, EW Kristall- statt Kugelform,
  soul_beacon Hue ~156°→~180°. Wichtig: eine weitere post-seitige Chroma-Anhebung würde ember
  (Kern-Luma 0.399, dunkler als frost) mit verletzen — siehe K2/K3-Begründung; die Empfehlung
  gehört auf die fx-/Plan-Seite.
- Team-Kanal: keine an die Lane adressierten offenen Nachrichten (tail/open geprüft 2026-11-29).
- Nebenfund lights.ts (vWorld-Shader-Fehler) in ~/games/.dispatch/requests.md gemeldet.
- .lane-done gesetzt.

## Nebenfunde (nicht Lane-Scope)

- **4 konsistente Shader-Kompilierfehler im Harness** (`vWorld : undeclared identifier` im
  FIREFLY/LANTERN-Wrap, src/render3d/lights.ts patchFireflyReaction ~Z. 1160): betrifft ein
  Welt-Shader-Material, dessen gepatchtes Fragment nicht kompiliert → Material rendert nicht.
  Tritt mit unverändertem post.ts auf, konsistent zwischen Baseline und Still (Messung nicht
  verzerrt), aber vermutlich live auf main. Gehört zu glow-punktlicht/props-matband (fremder
  Claim) → Meldung in ~/games/.dispatch/requests.md.
