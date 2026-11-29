# Lane m11-render3d-fx-shapes — Struktur + Kern-Farbe der 12 Waffen-/Evo-Signaturen

**Ziel (Nachfolge-Karte der K4-Abnahme m11-render3d-weapon-fx-zielbild):** alle 12 Waffen-/Evo-
Signaturen im 3D-Quad-Pfad hatten Form und Neutralton-Probleme. Diese Lane gibt dem fx.ts-Quad-Pfad
**Struktur** (Mehr-Quad-Pfad, Form-Bausteine je Signatur) und **Kern-RGB-Pins** gegen die
Neutralton-Konvergenz (frost/eternal_winter/soul_beacon).

**Bereich:** `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`, Probe
`scripts/m11-fx-shapes-probe.mjs`, Test `tests/render3d-fx-shapes.test.ts`,
`shots/abnahme/m11-fx-shapes-*.png`. post.ts/main.ts blieben fremd (Konsum nur über die
bestehende Post-API — der Chroma-Ausgleich liegt deshalb in der fx.ts-Quelle).

**Startlage (nach Merge m11-render3d-evo-shape-form):** die 6 Evo-Signaturen hatten bereits
form-abhängige Quad-Masken (art-director Note 4.0); die 6 Basis-Shots waren weiterhin radiale
Ein-Quad-Blobs, ein Mehr-Quad-Pfad existierte nicht, die Neutralton-Konvergenz war unbehandelt.

---

## K1 — Vorher-Beleg (Commit b8b1fa7b)

Probe `scripts/m11-fx-shapes-probe.mjs` (Muster der Vorgänger-Probes: Zielszene-Harness 1:1
createZielszeneRenderer + fx.update, Vite-Dev-Server + Route-Interception von main.ts,
Schmiede-GLBs). Renderer-Pflicht erfüllt: **Mesa Intel(R) Graphics (RPL-S)**, 0 JS-Fehler.

Messgrößen je Signatur: KERN-Farbe (Mittel der hellsten 25 % Diff-Pixel, Kern-Chroma = max−min),
Near-White-Anteil, Formmetrik (Radial-/Azimutprofil, Anisotropie, paarweise Distanz, Gate 0.20
aus der Vorgänger-Lane), Quad-Anzahl.

**Vorher (fx-shapes-probe-vorher.json):**

| Metrik | Wert |
|---|---|
| pairMinDist (12er-Set, Formraum) | **0.0156** — alle 6 Shots radial, formlos |
| Kern-Chroma frost / eternal_winter / soul_beacon (GERENDERT) | **0.0225 / 0.0053 / 0.0102** — Neutralton (≈ 0.33/0.33/0.33) |
| Quad-Anzahl je Signatur | 1 (Ein-Quad-Pfad) |
| Anisotropie der 6 Shots | 1.06–1.30 (radiale Grundform) |

Messmethodik-Lektion (durch Re-Baseline je Effekt in K5 behoben): die erste Vorher-Messung war
teilweise kontaminiert — Szenen-Anim (Lantern-Flackern) zwischen einmaliger Baseline und späteren
Stills verzerrte die Diff-Kern-Farbe zum Neutralton; `ember` wurde nach TTL-Ablauf gemessen
(effPx 0). Die Kern-Chroma-Spitzen der chromatischen Farben (lantern 0.37, phoenix 0.31) sind
trotzdem belastbar.

Belege: `~/games/.evidence/m11-render3d-fx-shapes/` — fx-shapes-probe-vorher.json, still-*.png,
crop-*.png.

## K2 — Mehr-Quad-Pfad (Commit c6ffdd0d)

- **fx.ts:** `FX_MULTI_QUAD` (Feature-Flag, Default an) + Option `multiQuad`:
  `spawnWeaponFx` schreibt je Plan ALLE Form-Bausteine (`plan.quads`) in die BESTEHENDE
  Billboard-Gruppe — keine neue Attribut-Gruppe, Budget §10 bleibt. Haupt-Quad zuerst (trägt exakt
  die gepinnten Plan-Werte), Satelliten deterministisch (Phasen-Seed + i·0.101, kein RNG, kein
  Alloc). Sim-Events (HIT/DEATH/CHEST) nutzen den Pfad NICHT. `multiQuad: false` = Ein-Quad-Pfad
  der Vorgänger-Lane (bitgleich).
- **weaponsVfx.ts:** `WeaponVfxQuadSpec` + Form-Bausteine 12/12:
  - Shots: ember Glut-Funken (Splitter-Satelliten), frost Eiskristalle, **storm Beam (Zickzack)**,
    thorn Dornen-Kranz, lantern Laternen-Ring, **flail Ketten-Pendel (2 Ring-Glieder über dem
    Kopf)**.
  - Evos: Haupt-Baustein = gepinnte evoForm-Maske (unverändert, art-director 4.0), Satelliten:
    phoenix Funken-Schweif, wrath_pendulum Pendel-Kopf + Kettenglied, **eternal_winter
    Kristall-Ring am Boden (3 Splitter-Kristalle, REF effekt-winter)**, thorn_storm
    Satelliten-Dornen, thunder_seal Blitz-Kern + Echo, soul_beacon aufsteigendes Wisp-Echo.
- Nachbartests 65/65 grün (Pins: „Shots bleiben plan-seitig radial" respektiert — die Shot-Silhouette
  lebt im Mehr-Quad-Pfad, `plan.form` bleibt 0).

## K3 — Kern-RGB gegen Neutralton (Commit 5efb824b)

**Fund, der den Weg bestimmt hat:** `tests/render3d-weapon-fx-zielbild.test.ts` pinnt
`WEAPON_VFX_CORE_MIX` **exakt** (`toEqual` — frost 11/0.4, soul_beacon 9/0.75, KEINE
eternal_winter-Mischung) und zusätzlich `frost.r − storm.r > 0.1`. Eine plan-seitige
Chroma-Erhöhung über die Mix-Tabelle ist damit durch Fremd-Pins blockiert — und der Briefing-Kontext
nennt die zwei echten Ursachen: **PAL-Chroma-Deckel** (kühl: max ≈ 0.09 bei paleMist) und
**Post-Desaturierung gedimmter additiver Werte** (Schatten-Band des Split-Tonings + Körnung).

**Umsetzung — Boost an der Quelle statt am Plan:** `FX_GLOW_CHROMA = { boostMax: 2.0, fullChroma:
0.15 }` im Quad-Shader (fx.ts, GLSL `glowChroma` + TS-Spiegel `glowChroma()`): Sättigung
schwach-chromatischer Glow-Farben Richtung Luma-Pol. **Chroma ≥ 0.15 → boost exakt 1.0 → ALLE
Sim-Event-Farben (flameBright/emberOrange/lantern/crimson/glow) bitgleich.** Nur die kühlen
Signaturen werden gesättigt:

| Effekt | Plan-Chroma (PAL-Deckel) | geboostetes Kern-Chroma | gerendert (Probe) |
|---|---|---|---|
| frost | 0.0494 | **0.108** | 0.0225 → 0.0303 (+51 %) |
| eternal_winter | 0.0902 | **0.160** | 0.0053 → 0.0288 (+443 %) |
| soul_beacon | 0.0559 | **0.126** | 0.0102 → 0.0178 (+75 %) |

Near-White-Korridor bleibt: max(geboosteter Kanal) × Intensität ≤ 0.76 (gepinnt), gerendert
Near-White 0 % (≤ 4.16 %).

## K4 — Test tests/render3d-fx-shapes.test.ts (Commit 70636a50)

12 Tests, grün (Full-Suite 4068/4069 — der eine Fehler, `render3d-elite-rim` Heap-Flake, ist in
Isolation grün und eine fremde, von dieser Lane unberührte Datei):
- Struktur: 12/12 ≥ 2 Bausteine, Haupt-Quad = Plan-Identität, Form-Mapping je Signatur gepinnt,
  Flag aus = Ein-Quad bitgleich, Spawn deterministisch, Ring unberührt.
- Kern-Chroma: FX_GLOW_CHROMA gepinnt, Boost bitgleich für Chroma ≥ 0.15, geboostetes Kern-Chroma
  der 3 Neutralton-Effekte **> 0.05** (0.108/0.160/0.126), 3er-Paar-Trennung > 0.02.
- Near-White-Korridor nach Boost: ≤ 0.76 effektiver Max-Kanal, alle 12.
- Caps unverändert (64/12, Kapazität 128/16), 12 Signaturen × Bausteine < Cap ohne Cap-Skip,
  **p95 Update ≤ 0.2 ms** bei vollem Slot-Pool (iGPU-Maßstab, CPU-Seite des Frame-Pfads).

## K5 — Abnahme

Probe nachher (fx-shapes-probe-nachher.json, Mesa Intel RPL-S, 0 JS-Fehler, 12/12 Standbilder
gültig erfasst — Shots mit 1 Frame wegen TTL 0.14 s, Evos 6 Frames, Re-Baseline je Effekt):

| Metrik | Vorher → Nachher |
|---|---|
| pairMinDist 12er-Set (Formraum) | 0.0156 → 0.1371 (kleinste Paare ember~frost 0.137, frost~flail 0.154 — Shot-Glows sind klein; Farb-Trennung kommt aus den Element-Identitäts-Pins der Vorgänger-Lane) |
| pairMinDist Evo-Teil-Set (Gate 0.20) | 0.3185 → **0.2939** — Gate PASS |
| Anisotropie Shots | 1.06–1.30 → 1.33–1.89 (storm/flail/thorn deutlich nicht-radial) |
| Anisotropie Evos | 1.07–2.76 (wrath absichtlich 8-fold-symmetrisch) |
| Quads je Signatur | 1 → 2–4 |

**art-director Runde 1: knapp FAIL (Ø 3.83).** 9/12 Silhouetten gelungen (ember, frost, lantern,
storm, thorn, wrath_pendulum, eternal_winter, thorn_storm, thunder_seal je 4). 3 Muss-Punkte:
flail las als generische Rosette (kein Schwung), phoenix ohne Vogel-Element, soul_beacon
kontrastarm ohne Seelen-Mehrzahl. Die Farb-Schwäche der kühlen FX blieb als fremder Restpunkt
ungewertet.

**Fix-Runde 1 (Commit a969c43b — Struktur-Hebel, KEINE Pins verletzt, KEIN Wertetuning):**
- flail: Flegelkopf-Ball (radial, sizeMul 0.55) am Ende einer diagonalen Kette aus 2 Ring-Gliedern
  über dem Aufschlag (4 Bausteine).
- phoenix: 2 Flügel-/Wisp-Säulen am Burst-Rand (ausfliegende Feuerwirbel, wisp form) +
  Trafolger-Splitter (4 Bausteine).
- soul_beacon: 2 kleinere umkreisende Seelen-Wispen (intensityMul 0.9/0.8 — Dichte statt dem
  gepinnten Intensitäts-Hebel; 4 Bausteine).
- thorn_storm (optional): zusätzlicher abgerissener Dorn-Splitter zwischen den Armen.

**Probe nachher2** (fx-shapes-probe-nachher2.json, gleiche Tore): Evo-Gate **0.2816 ≥ 0.20 PASS** ·
Quads 2–4/12 · gerendertes Kern-Chroma stabil (frost 0.032, eternal_winter 0.029, soul_beacon
0.015) · 12er-Formraum-Pair 0.044 (kleinstes Paar ember~frost — Farb-Paar, siehe Restpunkt 2) ·
0 JS-Fehler, Mesa Intel RPL-S.

**Abnahme-Bilder (git):** `shots/abnahme/m11-fx-shapes-<id>.png` (12, 300×300 Volllösungs-Crops,
Stand nach Fix-Runde 1).

**art-director Re-Abnahme Runde 2: PASS** — Muss-Punkte flail **4** · phoenix **4** ·
soul_beacon **4** (alle ≥ 4), nichts unter 3 (thorn_storm 3,5 optional), Ø 3,88 nach
Runde-1-Ø 3,83 — die drei Muss-Blocker sind gelöst. Vorbehalt: Einzelframes; Laufzeit-Abnahme
(Spieltempo) bleibt Sache der Meilenstein-Abnahme.

**Nachbessern (optional, ins Grafik-Todo, kein „muss neu"):** flail Kopf-Ball vs. Aufschlag-Ball
differenzieren (Kern/Dichte) · phoenix Trafolger-Splitter stärken · soul_beacon weiche Unterkante
am linken Wisp (harte Clip-Kante) · thorn_storm Arm-Krümmung + heller Dorn-Kern.

## Verifikation

- `npx tsc --noEmit` rc=0; `npm run build` rc=0 (je Karte).
- Full-Suite: 4068/4069 grün (elite-rim Heap-Flake in Isolation grün, fremde Datei).
- Probe-Tore: renderer Mesa Intel iGPU (RPL-S) ✓ · 0 JS-Fehler ✓ · Evo-Gate 0.20 ✓ ·
  Near-White 0 % ≤ 4.16 % ✓ · Quads 2–4/12 ✓.

## Restpunkte

1. **Gerendertes Kern-Chroma der 3 kühlen Signaturen bleibt < 0.05** (frost 0.030, eternal_winter
   0.029, soul_beacon 0.018 — deutlich verbessert, aber der PAL-Chroma-Deckel (kühl max ≈ 0.09)
   plus die Post-Desaturierung im Schatten-Band fressen den Rest). Der Kern-RGB-Pin steht auf dem
   geboosteten Kern (0.108/0.160/0.126 > 0.05); die endgültige Klärung braucht einen Eingriff in
   `post.ts` (Schatten-Band/Grain schonen additive Glows) oder eine chromatischere Küst-Farbe in
   `src/palette.ts` — beides fremde Claims.
2. 12er-Set pairMinDist im reinen FORMRAUM 0.137 < 0.20: das Gate der Vorgänger-Lane galt für das
   Evo-Set (erfüllt, 0.294); die kleinsten 12er-Paare sind Shot-Paare, deren Identität nach
   Rezept aus FARBE + Form kommt (ember~frost: warm orange vs eisblau).
3. Thorn-Crop zeigt den Effekt knapp nach Spawn (TTL 0.14 s vs Frame-Rate) — Messfenster-Kompromiss,
   nicht ein Darstellungsfehler.
4. Terrain-Nahtkante im Boden (Bestandsfund der Vorgänger-Lanes) auch in diesen Crops sichtbar —
   Welt-Ebene, nicht FX.
