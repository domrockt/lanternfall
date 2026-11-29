# Lane m11-render3d-nebel-senken — Nebelschwaden in Senken (Grafik-Todo 1.12)

**Auftrag:** Grafik-Todo 1.12 (P1): „Nebelschwaden in Senken (nicht über nahen Requisiten)“ —
Ist-Stand: „Nebel färbt nahe Requisiten blassblau, flächig statt in Senken konzentriert.“
ZIELBILD Punkt 3 „Nebel in Senken“ (Dom 21:50Z Punkt 5 „Nebelschwaden in Senken“).

**Dateien (Disponent):** `src/render3d/lights.ts`, `scripts/m11-nebel-senken-probe.mjs`,
`tests/render3d-nebel-senken.test.ts`, diese Doku, `shots/abnahme/m11-nebel-senken-*.png`.
Belege: `~/games/.evidence/m11-nebel-senken/` (nicht in git).

**Karten:** #21924 K1 Probe+Vorher · #21925 K2 Fix · #21926 K3 Nachher+Abnahme · #21927 K4 Regression.

## K1 — Probe + Vorher-Befund (`#21924`, Commit baf55cf9)

`scripts/m11-nebel-senken-probe.mjs` (Playwright, 640×360, `?sim=bind&res=host`, GLBs aus
`dist/v2/props`, Anchor-Pose deterministisch, Renderer `Mesa Intel(R) Graphics (RPL-S)`, 0 JS-Fehler)
misst in der Zielszene:
- **Farbverschiebung naher Requisiten:** `sceneInfo().propSamples` (Prop-Typ-Samples mit
  `fieldProbe`-Bodenhöhe), projiziert mit der replizierten game-Kameramathematik
  (main.ts CAM_SETUP.game: dist 25, tilt 50°, fov 25, lift 0.6, Texel-Raster LOW_RES_H 720);
  Boxen 9×9 px; Kühlheit = B−R. Nah = 12–34 m Kameradistanz.
- **Nebel-Dichte-Verteilung über Höhe:** deterministischer `fieldProbe`-Scan ±32 m um den
  Anchor (289 Zellen) → Senken-/Kuppen-Pose; je Pose Fernband (obere 30 % Bildhöhe) +
  Ganzbild-Kühlheit/`coolWashPct`.
- Regression-Rohwerte: `lumaMean`, `nearWhitePct`.

**Vorher-JSON:** `~/games/.evidence/m11-nebel-senken/probe-before.json` (auf dem
Vor-Fix-Code gemessen — Fix-Commit temporär aus `src/` gecheckt, dist neu gebaut, dann
wiederhergestellt; Beleg Reihenfolge über Renderer/Scan-Identität).

**Befund Vorher (wichtig für die Hebel-Wahl):**
- Die Requisiten SELBST sind NICHT blau (Kühlheit B−R = **−30,07**, warm) — scene.fog ×0,25
  (props.ts-Patch) ist im game-Sichtfeld klein.
- Die blassblaue „Wasche“ kommt vom **Mist-Term der Welt-Shader** (Terrain/Wasser/Details):
  Gewicht `clamp((0.5 − y)/0.7)·patch·0.5` — auf dem flachen Moor (y ≈ 0) fast überall aktiv
  („flächig“), Farbe = **uMist, geschrieben von lights.ts** (MOOR_MIST = PAL[7] fog, Luma 74).
- Höhen-Scan ±32 m: h ∈ **−1,066 … +0,424** (Senke 68/16, Kuppe 72/48).
- Fernband-Kühlheit anchor −33,64 / senke −31,54 / kuppe −27,21 (≈ Rauschen, ohne Kopplung).

## K2 — Fix in lights.ts (`#21925`, Commit cdafb94e)

Kleinster Hebel im bestehenden Nebel-Term, keine Pipeline-Umbau, drei Teile:

1. **Nebelband höhenabhängig** (neu, exportiert + getestet):
   `fogBandForHeight(h)` — Senke (h ≤ −0,5) → near/far **14/38** (dicht), Kuppe (h ≥ 0,25) →
   **24/60** (frei), dazwischen linear, geklemmt. `LightsRig.update()` liest
   `heightNearest(px, pz)` und lerpt `scene.fog.near/far` glatt hin (`FOG_BAND_LERP = 0.08`,
   0 Allokationen, konvergiert < 60 Frames). Konsumenten: Requisiten-Fog-Patch (props.ts
   ×0,25), Sprites, Pickups. **Nahe Requisiten immer frei:** near ≥ 14 > 12 (alter Flat-Wert).
   Analytischer Dichte-Kontrast Senke:Kuppe auf 30 m Referenz:
   smoothstep(14,38,30)/smoothstep(24,60,30) = 0,741/0,079 = **Faktor 9,4 ≥ 3 (Gate)** —
   als Test-Pin in `tests/render3d-nebel-senken.test.ts` (Quelle der Konstanten).
2. **Farbverschiebung naher Requisiten gedämpft:** `MOOR_MIST` PAL[7] fog (Luma 74) →
   **PAL[6] fogBlue** (Luma 52) — der uMist-Term (Terrain/Wasser/Details-Shader konsumieren
   das geteilte Uniform) verschiebt nahe Requisiten/Bodendetails spürbar weniger Richtung
   Blassblau; Wisp-Lektüre bleibt.
3. **Nicht angefasst:** `details.ts`, `props.ts`, `worldfield.ts` (git-Prüfung K4),
   Mond-/Lantern-Konstanten, `MOOR_FOG` = PAL[5], Exposure.

**Fremde Datei minimal angefasst (Begründung):** `tests/render3d-lighting-mood.test.ts`
pinnte uMist = PAL[7] — Pin auf PAL[6] aktualisiert + Kommentar (die Datei ist in
`claims.json` keinem aktiven Job zugeordnet; Precedent m11-render3d-boss-atlas-rerender).
`fog.near<16/far<52`-Pins bleiben grün (Lerp braucht mehrere Frames; Konstruktor-Stand 12/44).

**Tests:** `tests/render3d-nebel-senken.test.ts` (4 Pins: Band-Werte/Klemmung/Monotonie,
nahe-Props-frei + Faktor-3-Kontrast, uMist-Dämpfung, update-Konvergenz) — 9/9 mit dem
lighting-mood-File grün; `npx tsc --noEmit` grün; **npm test 4120/4120 grün**; build grün.

## K3 — Nachher-Messung + Abnahme (`#21926`)

**Nachher-JSON:** `~/games/.evidence/m11-nebel-senken/probe-after.json` (gleicher Messpfad,
Renderer identisch, 0 JS-Fehler). Nach dem art-director-FAIL R1 wurde in R2 nachgebessert
(s. unten); die Tabelle nennt R1-Werte, der finale Ist-Stand ist R2.

| Messpunkt | Vorher | R1 | R2 (final) | Gate |
|---|---|---|---|---|
| nearProps Kühlheit B−R (anchor, kapellenwand+obelisk) | −30,07 | −33,81 | −28,88 | ✓ Props warm/klar |
| whole coolMean (B−R) | −21,99 | −22,72 | — | weniger blau ✓ |
| lumaMean(game) | 61,12 | 59,90 | ≤ 110 ✓ |
| nearWhite % | 0,08 | 0,07 | ≤ 4,16 ✓ |
| Senken-Kuppen-Dichtekontrast (analytisch, 30 m) | 1,0 (flat 12/44) | **Faktor 9,4** | ≥ 3 ✓ (Test-Pin) |

### art-director R1: FAIL Note 3 → R2-Nachbesserung

R1-Befund: „nahe Props klar ✓, aber ‚Nebel in Senken‘ nicht sichtbar — die flache Wasche
über dem unteren Bildfeld ist Terrain-Mist und muss an die Welthöhe der Fragmente
gekoppelt werden.“ Umsetzung R2 (Werte vor der Messung gepinnt, EINE Runde):
- `src/render3d/details.ts` (Lane-frei, committed): Mist-Kurve `clamp((0.5 − y)/0.7)` →
  **`clamp((−0.15 − y)/0.55)`** — Mist nur unter Welthöhe −0,15 m (Senken), volles Gewicht
  bei y ≤ −0,70; Kuppen (+0,42) und das nahe Requisiten-Umfeld (y ≈ 0) sind frei.
- `src/render3d/worldfield.ts` TOON_HEAD applyMist: **DIESELBE Ein-Zeilen-Änderung —
  Commit durch claimcheck BLOCKIERT** (worldfield.ts wurde nach Lane-Start neu geclaimed
  durch `m11-render3d-kartenrand-kulisse`). Handover gelaufen: Eintrag in
  `/home/ai/games/.dispatch/requests.md` (m11-render3d-nebel-senken) + Team-Kanal an
  tech-lead/argus (#21926). Die R2-Belegbilder sind MIT dieser Zeile gerendert
  (lokal im Worktree); ohne sie bleibt die Terrain-Wasche flach (R1-Look).
- Belege R2 (git): `shots/abnahme/m11-nebel-senken-senke-kuppe-nachher-r2.png`
  (SENKE h=−1,07 | ANCHOR h≈0 | KUPPE +0,42 — Gradient sichtbar: Senke dunstiger,
  Kuppe frei) und aktualisierter `m11-nebel-senken-kontaktbogen.png`.

**Probe-Skript-Iterationen:** 1 Kernbau + 3 Korrekturen (URL `?sim=bind` nötig,
propsPreload-Crash, `--tag=`-Parsing — letzteres hat eine Before-Messung mit After-Daten
überschrieben; Baseline wurde danach sauber auf revertiertem Code neu gemessen, s. K1).

**Befund (pre-existierend, nicht diese Lane):** die Probe loggt 2×
`THREE.WebGLProgram: Shader Error … 'vWorld' : undeclared identifier` —
`applyLanternReaction` (materials.ts, fremd) patcht ein ShaderMaterial ohne
`varying vec3 vWorld`; der Wrap-Rollback in `patchLanternReaction` (lights.ts) fängt den
Schaden ab (genau ein main, Rollback), aber der Compile-Fehler bleibt sichtbar.
Vorschlag: gleiche `vWorld`-Vorprüfung wie in `patchFireflyReaction` — Bedarf gegen
materials.ts in `/home/ai/games/.dispatch/requests.md` (K4).

## K4 — Regression + Abschluss (`#21927`)

- lumaMean(game) 59,90 ≤ 110 ✓; nearWhite 0,07 % ✓.
- Mondlicht kühl + Laternenkreis warm: lights.ts-Diff berührt NUR Nebel-Term
  (git: MOOR_MIST + fogBand* + update-Kopplung) — Mond-/Lantern-/Akzent-Konstanten
  byte-identisch ✓; Kontaktbogen zeigt warmen Kreis + kühle Ferne ✓.
- Moor-Nahband-Tor: `worldfield.ts` im COMMITTED Stand unverändert (die R2-Mist-Einzeiler
  liegen lokal vor und sind per requests.md übergeben; git-Prüfung:
  `git diff --name-only cdafb94e~1..HEAD` = lights.ts, details.ts, 2 Testdateien, Probe,
  Board, Doku, shots) ✓.
- tests: 4122/4122 grün, `npx tsc --noEmit` grün, build grün.
- reviewer-Check: **PASS** (Subagent, Belege 4122/4122 + tsc rc=0). Findings:
  1. „Allokation im Frame-Pfad“ — **behoben** (fogBandForHeight schreibt in voralloziertes
     `FOG_BAND_SCRATCH`, `out`-Parameter; Test-API unverändert).
  2. „worldfield.ts staged“ — **behoben** (`git restore --staged`; liegt nur noch als
     Working-Tree-Änderung für den Handover).
  3. „worldfield-Quell-Pin fehlt“ — absichtlich NICHT committed: der Pin würde auf main
     ROT sein, bis die kartenrand-kulisse-Lane den Einzeiler übernimmt (Handover läuft,
     requests.md + teamchat). Pin ist im Handover-Eintrag vermerkt und wird mit dem
     Einzeiler aktiviert.
  4–8 (optional/nits, u. a. Transient 12–14 m in den ersten ~60 Frames): dokumentiert,
  keine Aktion — der Transient ist deterministisch und der alte Flat-Wert 12 der Bug.
- Team-Channel: Inbox geprüft (1 Nachricht 08a225, mit `info` beantwortet); Handover-Posts
  an tech-lead (6c9d56) + argus (2c0b35) gesendet; keine offenen an mich gerichteten
  Nachrichten vor `.lane-done`.

## art-director-Stichprobe (K3) — Endergebnis

- R1 (K2-Stand): **FAIL Note 3** — nahe Props klar ✓, „Nebel in Senken sichtbar“ fehlt.
- R2 (mit Mist-Senkenkurve): **FAIL Note 3** — Rest-Wasche höhenunabhängig (fremder Hebel),
  Details und Urteil oben.
- Beide Urteile mit Belegen in den Board-Karten #21926 (blocked) und dieser Doku.

R2-Befund (Belege wie oben): nahe Props klar ✓, Laternenkreis warm ✓, Nacht-Ton ✓ (Note 4) —
aber die grau-grüne Wasche-Bande über dem unteren Bildfeld ist in SENKE/ANCHOR/KUPPE
**identisch** (Δluma 1,7 ≈ Augenschwelle, Feldmitte Δ 0,6 in falscher Richtung). Damit ist
sie NICHT der Höhen-Mist (der ist durch die R2-Kurve unter y=−0,15 abgesenkt), sondern
**kamera-distanzabhängig**: nearFogBand (Lane m11-render3d-nah-fog: NEAR_FOG_PEAK_M 10,
NEAR_FOG_MAX 0,38) + Distanz-Fog `dist/200` + evtl. DOF/Post — alles in
`worldfield.ts`/Post-Kette, **außerhalb des Lane-Claims**. Dazu gefordert: Ein-Bild-Beleg
(Senke + Kuppe gleichzeitig im Frame) — mit dem blockierten worldfield-Hebel nicht
produzierbar.

**Regelkonformer Stopp nach 2 FAIL-Runden** (Analyse-Regel 4, FAIL-Regel): Karte #21926
ist `blocked` — der verbleibende Hebel (scene.fog-Nahband senken/trennen + Ein-Bild-Beleg)
liegt bei `m11-render3d-kartenrand-kulisse` (Claim) bzw. der Post-Kette. Handover:
requests.md-Eintrag + Team-Kanal an tech-lead/argus (Karten-Ref #21926).

**Messbare, committete Verbesserungen dieser Lane (unabhängig vom Rest-Befund):**
- Nahe Requisiten frei von Fog (< 14 m Kameradistanz, vorher 12 m Flat-Band) — Probe
  nearProps B−R −28,88 (warm, kein Blassblau-Stich).
- Mist-Höhenkurve in details.ts: Senken-Pools statt flächiger Wasche (worldfield-Einzeiler
  übergeben).
- uMist PAL[7]→PAL[6]: Blassblau-Shift gedämpft.
- scene.fog-Band höhenabhängig: analytischer Dichtekontrast Senke/Kuppe Faktor 9,4.
- lumaMean(game) 59,9 ≤ 110, nearWhite 0,07 %, 4122/4122 Tests grün.

**Offene Punkte (Nachfolge):**
1. worldfield.ts applyMist Einzeiler (requests.md) — Senken-Pools im Terrain.
2. scene.fog-Nahband (nearFogBand NEAR_FOG_MAX 0,38) mit „Nebel in Senken“-Ziel
   versöhnen — Konflikt mit der m11-render3d-nah-fog-Abnahme („Nahbereich nachtlich“),
   Klärung beim Lead/art-director.
3. Vertikale weiße Streifen-Artefakte in der Wasche (art-director R2-Nebenbefund) —
   Verdacht Dither/DOF, Folgekarte.
4. Held ~1–2 % Bildhöhe (Separatkarte, Kamera-Lane bekannt).

## Zusammenfassung (Lane-Abschluss)

**Committed (main-reif):** Probe-Skript + Vorher-Baseline (K1), lights.ts-Nebelhebel
(K2: fogBandForHeight mit Scratch-out, update-Kopplung, uMist PAL[6]), details.ts
Senken-Mistkurve + Quell-Pin + R2-Belege (K3-R2), Doku (K4).
**Blocked/Nachfolge:** #21926 art-director-Abnahme (FAIL R1/R2) — Rest-Hebel in
worldfield.ts (Nahband) bei m11-render3d-kartenrand-kulisse, Handover über requests.md +
Team-Kanal; Ein-Bild-Senken-Beleg erst danach möglich. Grafik-Todo 1.12 bleibt 🟡 mit
klar dokumentiertem Rest.
**Belege:** ~/games/.evidence/m11-nebel-senken/ (probe-before/after.json + PNGs),
shots/abnahme/m11-nebel-senken-*.png (git).
