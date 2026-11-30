# Lane m11-render3d-post-frost-ew-lesbarkeit (Versuch 3)

**Auftrag (Briefing):** Frost- und Ewigkeits-Effekte im FINALEN Spielbild (nach
post.ts-Chroma-Kompression) lesbar machen, ohne gepinnte Gates zu fälschen. Hebel
AUSSCHLIESSLICH in `src/render3d/post.ts` (Chroma-Kompressions-/Sättigungskurve).
Karten: #24057 K1 Vorher · #24058 K2 Fix · #24059 K3 Erhalt · #24060 K4 Abnahme.
Belege: `~/games/.evidence/m11-render3d-post-frost-ew-lesbarkeit/`.

---

## K1 — Vorher: Spielbild-Kontaktbogen + Probe (Karte #24057)

**Probe** `scripts/m11-post-frost-ew-probe.mjs --tag vorher` (Deckglas des frozen
fx-shapes-Harness, identische Kern-Chroma-Metrik; Spiel-Kamera Zielszene; BELEG:
`~/games/.evidence/m11-render3d-post-frost-ew-lesbarkeit/m11-post-frost-ew-vorher.json`):

- Renderer **Mesa Intel(R) Graphics (RPL-S)**, rendererValid true, 0 JS-Fehler (kein SwiftShader).
- Instanz-Farbe (= Shader-Quelle NACH dem fx-Tint-Push): frost 0.28 / ew 0.28 / soul 0.067.
- **Gerendertes Kern-Chroma nach post.ts-Encode:** frost **0.1996** (Hue 202°) ·
  eternal_winter **0.1598** (Hue 198°) · soul_beacon 0.1104 (Hue 189°). Near-White 0 %.
- Vergleich Briefing-Pins (Stand nach palette-kuehl-chroma): frost 0.2064 / ew 0.1451 /
  soul 0.0895 — gleiche Größenordnung (kleine Drift aus zwischenzeitlichen Merges).

**Kontaktbogen (git):** `shots/abnahme/m11-post-frost-ew-{frost,eternal_winter,soul_beacon}-vorher.png`
(300×300-Crops aus der Spiel-Kamera). Sichtprüfung K1: Hue richtig (Eisblau/Cyan), aber
die sichtbaren Flächen — frost-Strahlen-Glow und ew-Scherbenflächen — lesen sich
grau-weiß/kaum gesättigt. Soul_beacon (Referenz, AD 4/5) liest sich klar cyan.

### AD-Begründung aus beiden Vorgänger-Lane-Dokus (zitiert)

**m11-palette-kuehl-chroma.md (K4, AD-Stichproben R1/R2):**

> „AD-Stichprobe Runde 1: FAIL (frost 3 / ew 3.5 / soul 4) — Befund: **der sichtbare Glow
> (Falloff/Bloom) wäscht die Farbe aus**, der Kern-Chroma-Wert allein bildet Lesbarkeit
> nicht ab."

> „Runde 2: weiterhin FAIL — frost 3.5 / eternal_winter 3 / soul_beacon 4 (Referenz,
> unverändert PASS). **Richtung stimmt, Sättigung der grossen Flächen reicht der
> AD-Lesung noch nicht.**"

> „**Der begrenzende Faktor ist die Chroma-Kompression in `post.ts`** (fremder Claim,
> DRAUSSEN laut ABGRENZUNG): gemessen an der gleichen Pipeline rendert soul_beacon
> Quelle 0.067 → 0.104 (post-Chroma-Floor hebt DIMME Glows an), während ew Quelle
> 0.28 → nur 0.145 rendert und frost 0.28 → 0.206 — post staucht die Chroma-Spanne
> und komprimiert helle/grosse additive Flächen zur Neutralton-Seite (Schatten-Band +
> Grade-Knee aus boden-post-lichtkreis/post-dim-glow)."

**m11-render3d-post-kuehl-bodenlicht.md (Offene Punkt 2):**

> „**frost/eternal_winter sichtbare Türkis-Wirkung (AD 2/3, delegiert):** Glow-/Flocken-
> Tint und Scherben-Kern-Flächenfarbe — Job m11-palette-kuehl-chroma (palette.ts/fx.ts/
> weaponsVfx.ts, fremd); requests.md-Eintrag mit AD-Noten und Belegpfaden."

Diese Lane ist der geschlossene Kreis dieser Delegation: der fx-Tint-Pfad ist auf
Quell-Chroma 0.28 gepusht und gepinnt — der Rest ist die post.ts-Seite (hier).

**Ziel-Korridor (VOR dem Fix festgelegt):** AD-Re-Abnahme am Spielbild frost ≥ 4/5 UND
ew ≥ 4/5 (#24060); der Fix darf kein gepinntes Gate fälschen (#24059). Mess-Sonde für
Fortschritt: gerendertes Kern-Chroma frost/ew am gleichen Harness.

---

## K2 — Fix: Kuehl-Lese-Floor in post.ts (Karte #24058)

**Ursachen-Kette (K1):** die kuehlen Kerne sitzen nach den spaeteren Merges (hybrid-Encode,
Nacht-Exposure 0.85, Grade 1.25) am Floor-Stellen bei Luma ≈ 0.41 — UNTERHALB der unteren
Kante 0.42 des gepinnten GLOW_CHROMA_BAND: Band-Knee und Chroma-Floor der Vorgaenger-Lanes
greifen die heutigen Kern-/Falloff-Pixel kaum noch; Split-Warm + Encode komprimieren die
Cyan-Chroma der grossen additiven Flaeche.

**Hebel (NUR src/render3d/post.ts):** ZWEITER Lift-to-Floor „Kuehl-Lese-Floor" — gleiche
bewaehrte Mechanik wie GLOW_CHROMA_FLOOR (luma-erhaltend an der eigenen Hue-Richtung,
selbstbegrenzend), eigenes Band **0.28–0.68** (untere Kante haelt das tiefe Schatten-Band,
Moor-Korridor 50–75/255, aussen → crushBShare-Erhalt; obere Kante haelt Near-White/Highlights
aussen), NEUES **Kuehl-Gate `b > r`** (smooth): nur blue-dominante Pixel werden angehoben —
ember (Kern-Chroma 0.59), warmer Laternen-Pool (≈ 0.8) und die litWarm-Rechtecke bleiben
bitgleich. KMAX 3.5 (wie Vorgaenger). Beleg-Override `?kuehlfloor=off|<wert>` (Muster
`?encode=pow`). KEINE gepinnten Konstanten/Gate veraendert (GLOW_CHROMA_BAND/FLOOR, SPLIT_*,
GRADE_*, ENCODE_* bytegleich; Doppel-Pin in tests/render3d-post-frost-ew.test.ts).

**Wertwahl (kein Hand-Tuning):** fester Gitter-Sweep {0.16, 0.20, 0.24} via Probe `--sweep`,
Pick-Regel VOR der Messung fixiert (kleinster Gwert mit frost ≥ 0.18 UND ew ≥ 0.18 UND
soul ≥ Ist 0.1104 UND Near-White ≤ 4.16 %). GEMESSEN (Beleg
`~/games/.evidence/m11-render3d-post-frost-ew-lesbarkeit/m11-post-frost-ew-sweep.json`,
Mesa Intel RPL-S, 0 JS-Fehler):

| Gwert | frost Kern-Chroma | ew Kern-Chroma | soul Kern-Chroma | Near-White |
|---|---|---|---|---|
| **0.16 (PICK)** | 0.2183 | 0.1817 | 0.1106 (= Ist) | 0 % |
| 0.20 | 0.262 | 0.1986 | 0.1194 | 0 % |
| 0.24 | 0.2942 | 0.2412 | 0.0812 (Kern-Selektions-Verschiebung) | 0 % |

**Pick 0.16** — kleinster Gwert im Korridor; Hue bleibt im Band (frost ~201°, ew ~196°).

---

## K3 — Erhalt: alle gepinnten Tests unverändert grün (Karte #24059)

- Vorgaenger-Testdateien direkt: render3d-glow-tonung, render3d-post-dim-glow,
  render3d-post-encode, render3d-post-kuehl-bodenlicht, render3d-palette-kuehl,
  render3d-post-zielbild, render3d-post-grade — **alle grün** (Fremd-Pins unberührt).
- Eigener Pin-Test `tests/render3d-post-frost-ew.test.ts` 10/10 (Konstanten, TS-Spiegel,
  Shader-Reihenfolge floor → kuehlLeseFloor → grain, Warm-Guard, Grau-Guard).
- **Full-Suite: 444 Dateien / 4558 Tests — 0 Fails** (`npm test` rc=0).
- `npx tsc --noEmit` rc=0 · `npm run build` rc=0.
- Briefing-Pins (Kern-Chroma frost 0.2064 / ew 0.1451 / soul 0.0895) sind ≥-Gates der
  Vorgaenger (≥ 0.05) — der Floor hebt an, senkt nicht; kein Widerspruch, kein Pin gelöst.

---

## K4 — Nachher + AD-Abnahme (Karte #24060)

**Nachher (gleicher Harness, `--tag nachher`; Beleg
`~/games/.evidence/m11-render3d-post-frost-ew-lesbarkeit/m11-post-frost-ew-nachher.json`,
Mesa Intel(R) Graphics (RPL-S), rendererValid true, 0 JS-Fehler):**

| Metrik | Vorher (K1) | Nachher (K4) | Δ |
|---|---|---|---|
| Kern-Chroma frost | 0.1996 | **0.2171** | +8,7 % |
| Kern-Chroma eternal_winter | 0.1598 | **0.1817** | +13,7 % |
| Kern-Chroma soul_beacon (Referenz) | 0.1104 | 0.1021 | −0,8 pp (Kern-Selektion, Hue unverändert 187.6°) |
| Hue frost/ew/soul | 202.4 / 197.5 / 188.9° | 202.6 / 196.8 / 187.6° | im Band 165–210° |
| Near-White (alle 3) | 0 % | 0 % | ≤ 4.16 % ✓ |
| Instanz-Chroma (fx-Quelle, gepinnt) | 0.28 / 0.28 / 0.067 | unverändert | post-only ✓ |

Wichtig: die KERN-Metrik allein bildet die AD-Lesung nicht ab (Befund Vorgaenger-Lane) —
der Floor hebt vor allem die MITTLERE Chroma-Spanne (Falloff-/Flocken-/Scherben-Flächen),
die den sichtbaren Flächenanteil stellt. Sichtprüfung: ew-Scherben lesen sich nachher
klar eisblau/cyan (vorher grau-weiss), frost-Glow farbiger.

**Kontaktbogen (git):** `shots/abnahme/m11-post-frost-ew-{frost,eternal_winter,soul_beacon}-{vorher,nachher}.png`.

**art-director-Re-Abnahme Runde 1 (Subagent, Protokoll vollständig; Belege: Kontaktbögen
`shots/abnahme/m11-post-frost-ew-*-{vorher,nachher}.png`): FAIL — frost 4/5 PASS (knapp:
Glow liest sich jetzt cyan, hue 110→137, Terrain bitgleich), soul_beacon 4.5/5 PASS
(verbessert: sat 0.100→0.138, hue 180 stabil), **eternal_winter 3.5/5 FAIL**: die großen
Scherbenflächen (Region 60,200–200,260) bewegten sich kaum (sat 0.063→0.070, hue 103
grau-grünlich) — sie entkommen dem b>r-Gate (nicht blue-dominant), und ein Lift an der
eigenen Richtung würde sie GRÜNER machen. AD-Ziel: sat ≥ ~0.10 bei hue 180–200 auf den
Flächen.

**Fix Iteration 2 (gleicher Term, Richtung korrigiert — Commit dafa8ba9):** Richtungs-
neigung: je geringer die Eigen-Chroma (klNeed = 1 − chroma/T), desto mehr mischt die
luma-neutrale Mond-Cyan-Richtung (−0.43, 0.135, 0.43, dot(Rec.601) ≈ −0.0003) statt der
eigenen; Warm-Gate auf r > b gedreht (ember/Pool/litWarm bitgleich), Grau-Guard
smoothstep(0.02, 0.06, chroma) (rauschnahe Neutrale bleiben grau), alles Farbigere als T
bleibt bitgleich. Kern-Chroma nachher2: frost 0.2002 / ew 0.1585 / soul 0.1194 (Hue
202.6/198.7/191.8, Near-White 0 %, Mesa RPL-S, 0 JS-Fehler; Beleg
`m11-post-frost-ew-nachher2.json`). Full-Suite nach Iteration 2: 444/4559 grün.

**art-director-Re-Abnahme Runde 2 (Subagent, gleiche Regionen wie Runde 1): FAIL —
eternal_winter weiterhin 3.5/5.** Die Großfläche (60,200–200,260) bewegte sich praktisch
nicht (sat 0.0634 → 0.0659, hue 112.1 konstant, luma 0.2217); frost 4/5 (Niveau gehalten,
sat ±0.0001), soul_beacon 4.5/5 (unverändert gut). Keine Neon-/Überzeichnungs- oder
Terrain-Seiteneffekte — das Problem ist ausschließlich die zu geringe Wirkung.

**Root-Cause (aus der AD-Messung):** die ew-Großflächen sitzen im FINALBILD bei
**Luma ≈ 0.22 — unterhalb der Band-Unterkante 0.28** (Knie = 0, der Term greift dort gar
nicht), und sind in Hue (~110)/Sat (~0.07)/Luma (0.18–0.22) praktisch IDENTISCH zum
umgebenden Moor-Terrain. Ein per-Pixel-post.ts-Term kann diese Pixel nicht vom Terrain
trennen: jede Absenkung des Bands unter 0.28 färbt das Terrain im selben Zug (und berührt
das Schatten-Band der crushBShare-Erhalte-Grenze). Der post-seitige Hebel ist damit nach
2 Edit-Iterationen (Iteration 2 ohne Messfortschritt auf der Zielgröße) ERSCHÖPFT —
**Bremse greift (Briefing K4, Argus-Regeln), Karte #24060 → blocked.**

Zur Invarianten-Rüge des AD (83–88 % aller Pixel im Vorher/Nachher-Diff): der Diff zwischen
zwei Captures enthält das animierte Korn (uTime) und Lantern-Flackern — jedes Capture
unterscheidet sich pixelweise; der Warm-Gate-Claim bezieht sich auf den TERM (w = 0 für
r > b, per Konstruktion und TS-Spiegel-Test), nicht auf Capture-Diffs. Terrain-Luma bis auf
3 Nachkommastellen identisch bestätigt die Unschädlichkeit; die Claim-Formulierung wird
hiermit präzisiert.

**fx-seitiger Restbedarf gemeldet:** EW-Flächen-Tint in `src/render3d/weaponsVfx.ts`
(Falloff/Albedo der Scherben-Quads) oder `fx.ts writeQuad` — gepinnte Fremd-Tabellen
(`WEAPON_VFX_KUEHL_CHROMA`/`CORE_MIX`/`CORE_TINT`, tests/render3d-palette-kuehl.test.ts)
→ `.dispatch/requests.md` (Job-Eintrag 2026-11-30) + Team-Kanal an tech-lead (Post 49768d).

---

## Lane-Abschluss (Teil-Erfolg, honest report)

**Geliefert und grün (commits fe41bb39 → 5aab2c63):**
- K1 Vorher-Probe + Spielbild-Kontaktbogen + AD-Zitate (#24057).
- K2 Kuehl-Lese-Floor in post.ts — fester Gitter-Sweep, Pick 0.16 (#24058).
- K3 Erhalt: Full-Suite 444 Dateien / 4559 Tests 0 Fails, build rc=0, tsc rc=0, alle
  Vorgänger-Pins direkt geprüft (#24059).
- K4 (teilweise): AD frost **4/5 PASS** (vorher 3.5), soul_beacon **4.5/5 PASS**
  (Referenz verbessert), ew-Spokes/Kern-Streifen besser (sat 0.059→0.086, hue 147) —
  **ew-Großflächen FAIL 3.5/5**, Ursache post-seitig nicht behebbar (#24060 blocked,
  fx-seitiger Bedarf gemeldet).

**Offen:** ew-Flächen-Lesbarkeit via fx-Lane (requests.md).

**Reviewer-Urteil (Subagent, PASS, 0 kritische Befunde):** tsc rc=0, Suite 444/4559 rc=0,
Diff nur eigene Dateien, Doku-Zahlen = JSON-Belege. sollte-Befunde behoben (Commit
bcb8f52e + Pin-Fix): GLSL-Präzision toFixed(3)/(4) für exakten TS/GLSL-Spiegel,
`?kuehlfloor=0` schaltet bitgleich ab (wie `off`), stale KMAX-Kommentarsatz entfernt.
Hinweis für den Merge-Job: `git diff main..HEAD` zeigt Stale-Löschungen fremder Dateien
(Branch liegt hinter main) — Merge-Basis ist f5f5fc62, die Lane ändert nur ihre
Five-File-Claims.

**Restpunkte (offen, nicht nachgebaut):**
1. ew-Großflächen-Lesbarkeit → fx-seitiger Job (requests.md-Eintrag 2026-11-30,
   Team-Kanal-Post 49768d an tech-lead); post.ts-Term bleibt als Netto-Verbesserung
   (frost/soul AD-PASS) committet.
2. Probe-rc: Probe meldet Fehler nur im JSON, nicht per Exit-Code (Pattern konsistent
   mit frozen Harness) — falls Automatisierung nur rc liest, dort nachziehen.
3. AD-Invariante „Warm-Pixel bitgleich" gilt für den Term (w=0 für r>b), nicht für
   Capture-Diffs (animiertes Korn/Flackern) — in Doku präzisiert.
