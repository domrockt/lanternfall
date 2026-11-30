# Lane m11-render3d-fx-wisp-kante — Form-5-Wisp-Maske: Schnittkanten-Verifikation

Ziel (Briefing): art-director-Fund 6 (Runde 1, Lane m11-render3d-post-dim-glow) + Nebenfund der
Lane m11-render3d-billboard-kanten — harte gerade Schnittkanten im Gradienten an den
Billboard-Quads des soul_beacon-Wisp. Root-Cause: Form-5-Wisp-Maske des Quad-Shaders
(`src/render3d/fx.ts` QUAD_FRAG + TS-Spiegel `quadGlowMask`), tail-Term `max(0,-p.y)*0.55`
am unteren Quad-Rand maximal (Probe: edgeAlphaBottomMax 0.433 vs. radiale Kontrolle 0.144).

## Lane-Kontext (wichtig, vor K1 geklärt)

Der Briefing-Text ging von einer **laufenden** Lane m11-render3d-billboard-kanten aus. Diese
hat den Fix inzwischen selbst gebaut, gemessen und gemergt — **dieser Lane-Worktree enthält
den Fix bereits** (Merge 5fe11a08 auf dem Branch-Head, Fix-Commit 46cd8904):

- Fix im Form-5-Zweig von QUAD_FRAG **und** 1:1 im TS-Spiegel `quadGlowMask`:
  `edgeFade = 1 - maskSmoothstep(0.78, 0.98, |p.y|)`, multipliziert auf `core + tail + glow*0.20`.
  Tail verlischt weich im 20-%-Randband, exakt 0 an/über der 0.98-Kante.
- `billboards.ts` wurde von jener Lane NICHT angefasst (bleibt unberührt — Briefing eingehalten).
- Abnahme dort: Probe nachher 0.0901, AD-Urteil PASS 4/5, Tests `tests/render3d-billboard-kanten.test.ts`
  (5 Pins) grün.

Diese Lane dupliziert den Fix nicht. Sie **verifiziert** die Abnahmekriterien des Briefings
eigenständig (eigene Probe, eigene Identitäts-Prüfung gegen die alte Formel aus git 46cd8904^,
eigener art-director-Bewegtbild-Check) und dokumentiert den Ist-Stand:

## K1 — Probe: Vorher (Analyse, alte Formel) vs. Ist (gerendert) — #22950

Probe `scripts/m11-fx-wisp-kante-probe.mjs` (Muster m11-billboard-kanten-probe: ZIELSZENE
Seed 90211, Sim gefroren, fx-dt = 1/60 fix, post tSec = 0, Re-Baseline je Effekt, Diff =
reine FX-Beiträge). Zusätzlich Maskenraster (u,v ∈ [-1,1], Schritt 0.02, Zeilen-MAX-Profil
normalisiert): IST = `quadGlowMask` (fix), ALT = alte Formel aus git 46cd8904^.

**Zielwert edgeAlphaBottomMax <= 0.16 (Begründung):** die radiale Kontrolle ember liegt am
Rand bei ~0.134–0.144 (AA-/Rauschboden, Messungen beider Proben: 0.1444 vorher, 0.1337
nachher, 0.1386 hier) — Gate = Kontrolle + Toleranz ≈ 0.16. Vor Messung festgelegt.

Ergebnis (`~/games/.evidence/m11-render3d-fx-wisp-kante/wisp-kante-probe.json`,
Renderer `Mesa Intel(R) Graphics (RPL-S)` — echte iGPU, kein SwiftShader, 0 JS-Fehler,
Probe PASS im ersten Lauf):

| Metrik | vorher (ALT, Raster) | nachher (IST, Raster) | nachher (gerendert, Diff) | Gate |
|---|---|---|---|---|
| soul_beacon edgeAlphaBottomMax | **0.4391** | **0.0040** | **0.1159** | <= 0.16 PASS |
| soul_beacon edgeAlphaBottom | — | — | 0.0457 | <= 0.16 PASS |
| soul_beacon edgeAlphaTopMax | 0.0741 | 0.0009 | 0.0679 | <= 0.16 PASS |
| soul_beacon edgeStepBottom | — | — | 0.0228 (kein Sprung) | — |
| ember (Kontrolle) bottomMax | — | — | 0.1386 (unverändert, Vgl. 0.1337–0.1444) | informativ |

Gerendert liegt die Wisp-Kante **unter** dem Rauschboden der radialen Kontrolle — der
Gradient läuft weich aus (harte Schnittkante behoben). Zoom-Beleg:
`~/games/.evidence/m11-render3d-fx-wisp-kante/zoom-kante-soul_beacon.png` (4x nearest,
untere Quad-Kante: weicher Auslauf, keine Schnittlinie), `crop-soul_beacon.png`,
`still-soul_beacon.png`; Bewegtbild-Basis `seq-soul_beacon-{0,1,2}.png` (K3).

## K2 — Fix-Verifikation + Identität (Befund bereits gemergt) — #22951

Keine Code-Änderung in dieser Lane: der Fix (edgeFade, nur Form 5, GLSL + TS-Spiegel) ist
via Merge 5fe11a08 / Fix-Commit 46cd8904 (Lane m11-render3d-billboard-kanten) im Tree.
Verifikation per Probe (gleicher Lauf wie K1, Maskenraster + Identitäts-Gitter):

- **Probe-Identität Formen 0..4** (radial/ring/beam/splitter/kristall): maxDiff **0** über
  Punktgitter (u,v ±0.9 Schritt 0.3, Varianten 0/2/6/7) — **bitgleich**, die übrigen
  Maskenformen sind unverändert (Briefing-Kriterium erfüllt).
- **Form-5-Kern** (|v| <= 0.78): maxDiff **0** über 117 Punkte — innerhalb des Bands
  bitgleich zur alten Formel (Kern-Form/-Farbe unberührt), nur der Randband-Falloff ist neu.
Verifikat (`wisp-kante-probe.json`, gatesResult):

| Gate | Grenze | Ist | PASS |
|---|---|---|---|
| edgeAlphaBottomMax | <= 0.16 | 0.1159 | PASS |
| edgeAlphaBottom | <= 0.16 | 0.0457 | PASS |
| edgeAlphaTopMax | <= 0.16 | 0.0679 | PASS |
| maskIdentity (Formen 0..4) | bitgleich (1e-12) | maxDiff 0 | PASS |
| maskIdentity (Form-5-Kern) | bitgleich (1e-12) | maxDiff 0 | PASS |
| Renderer | != SwiftShader | Mesa Intel RPL-S | PASS |
| JS-Fehler | 0 | 0 | PASS |

- ew-Kristallmaske (Form 4, ~1:2.5): **unverändert** — Teil der bitgleichen Formen 0..4.
  Die optionale Verschmaelerung (~1:4, Folge-Empfehlung fx-kern-sat K4) wird NICHT
  angefasst: das Briefing erlaubt sie nur bei belegtem Bewegtbild-Urteil EINER eigenen
  Fix-Runde; hier existiert keine solche (Verifikations-Lane). Als Bedarf notiert (K4).

## K3 — Bewegtbild-Beleg + Kontaktbogen + art-director — #22952

Belege: `shots/abnahme/m11-fx-wisp-kante-kontaktbogen.png` (oben Crop 2x VORHER/NACHHER,
unten 4x-nearest-Zoom der unteren Quad-Kante; VORHER-Pendants aus der belegenden Probe der
Quell-Lane, `~/games/.evidence/m11-render3d-billboard-kanten/`), Bewegtbild-Basis
`~/games/.evidence/m11-render3d-fx-wisp-kante/seq-soul_beacon-{0,1,2}.png` (3 Frames fixer
fx-Alter-Schritte; AD-Verifikation: Frame-Diffs 6 708 / 9 132 / 2 532 px — Sway/Alter-Animation
echt vorhanden, kein Standbild).

**art-director-Urteil (Subagent, 2026-11-30): PASS — Note gesamt 4,5/5, Note Bewegtbild
4,5/5, Muss-Punkte: nichts.** Belege je Teilbild:
- Kontaktbogen: VORHER endet der Schweif an einer geraden sichtbaren Kante, NACHHER weicher
  Auslauf in den Boden; die grüne Truhe (VORHER) bzw. das Skelett (NACHHER) sind
  Szeneninhalte der Festaufnahmen, keine FX-Defekte.
- 4x-nearest: harte horizontale Schnittlinie im VORHER-Panel, im NACHHER-Panel vollständig
  verschwunden, gleichmäßiger Gradient.
- Bewegtbild 3 Frames: keine Schnittkante an Haupt- oder Satelliten-Wispen, kein popping
  zwischen den Frames.
- Zoom NACHHER: sauberer Falloff ohne Banding/Dither/Stufen (edgeStepBottom 0.0228).
- Kern-Identität erhalten (kühles Türkis-Grau, schmaler Kern + Schweif, Sway sichtbar).

AD-Optional-Hinweis (nicht blockierend, keine Karte in dieser Lane): der Frame-zu-Frame-Sway
ist dezent; eine Lesbarkeitsänderung wäre eine eigene Balance-/FX-Karte — die Identitäts-Gates
(bitgleicher Kern) erlauben hier bewusst keine Änderung.

**Folge-Bedarf (aus Briefing K3, hier bewusst NICHT angefasst):** optionale Verschmaelerung der
ew-Kristallmaske (~1:4 statt ~1:2.5, Folge-Empfehlung fx-kern-sat K4). Begründung: das Briefing
erlaubt sie nur bei belegtem Bewegtbild-Urteil einer eigenen Fix-Runde in dieser Maske; diese
Lane ist eine Verifikations-Lane ohne eigenen Masken-Eingriff, und die Kristallmaske ist Teil
der bitgleichen Formen 0..4 (Probe-Identität). Eine Änderung hätte die Identitäts-Gates
gebrochen. Bedarf als Backlog-Empfehlung an fx-kern-sat-Kontext notiert.

## K4 — Tests, Doku, Abschluss — #22953

- **Kanten-Metrik-Band + Identitäts-Pins:** abgedeckt durch `tests/render3d-billboard-kanten.test.ts`
  (bereits gemergt, 5 Pins: Rand exakt 0 an/über 0.98, Band unter alter Formel + monoton/glatt,
  Kern |v|<=0.78 bitgleich, Formen 0..4 bitgleich, Determinismus). Diese Lane schreibt KEINE
  Duplikat-Test-Datei: `tests/render3d-fx-wisp-kante.test.ts` würde dieselben Assertionen
  gegen dieselbe Formel nochmal pinen — Wartungsdebt ohne Mehrwert. Beleg gezielter Lauf:
  5/5 grün (392 ms); die Probe deckt die Kanten-Metrik zusätzlich auf Gerendert-Ebene ab.
- `npx tsc --noEmit` rc=0, `npm run build` rc=0, volle Suite **414 Dateien / 4313 Tests grün**.
- Belege (außerhalb git): `~/games/.evidence/m11-render3d-fx-wisp-kante/` —
  `wisp-kante-probe.json`, `still/crop/zoom-kante-{soul_beacon,ember}.png`,
  `seq-soul_beacon-{0,1,2}.png`. Abnahme-Bild (git): `shots/abnahme/m11-fx-wisp-kante-kontaktbogen.png`.
- `git status --ignored` geprüft: keine Reste im Worktree (Temp-Daten in `~/tmp/m11-render3d-fx-wisp-kante/`).

## Bilanz / offene Punkte

- **Abnahmekriterien des Briefings — alle erfüllt:**
  - Probe `edgeAlphaBottomMax` 0.1159 <= 0.16 (Zielwert begründet: radiale Kontrolle ember
    ~0.134–0.144 + Toleranz; gerenderte Wisp-Kante liegt UNTER der Kontrolle).
  - Alle anderen Maskenformen bitgleich (Probe-Identität: Formen 0..4 maxDiff 0; Form-5-Kern
    maxDiff 0) — GLSL und TS-Spiegel tragen denselben edgeFade.
  - AD-Bewegtbild-Urteil PASS 4.5/5, "muss neu: nichts".
  - Tests grün, Doku + `.lane-done`.
- **Wesentlicher Befund:** der Briefing-Gegenstand (Fix) war bei Lane-Start bereits von der
  Lane m11-render3d-billboard-kanten gemergt (46cd8904, Merge 5fe11a08 im Lane-Head); diese
  Lane hat nichts doppelt gebaut, sondern eigenständig verifiziert (eigene Probe, eigene
  Identitäts-Prüfung gegen die alte Formel aus git, eigener AD-Bewegtbild-Check).
- **Offen: nichts aus dieser Lane.** Folge-Bedarf (nicht blockierend): optionale Verschmaelerung
  der ew-Kristallmaske (~1:4 statt ~1:2.5, Folge-Empfehlung fx-kern-sat K4) — bräche hier die
  Identitäts-Gates, gehört in eine eigene Karte mit eigenem AD-Bewegtbild-Urteil. Desweiteren
  (AD-Optional): Sway-Lesbarkeit des Wisp — eigene Balance-/FX-Karte, falls gewünscht.
- fx.ts wurde von dieser Lane NICHT geändert; billboards.ts unberührt (Briefing eingehalten).
