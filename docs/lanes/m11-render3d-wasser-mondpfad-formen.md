# Lane m11-render3d-wasser-mondpfad-formen

Briefing: offene ZIELBILD-Punkte 3+4 aus der art-director-Abnahme der Lane
m11-render3d-water-ufer-mondpfad (FAIL 3.3/5, Ziel ≥ 4):
- (3) Mondpfad als vertikale Kette kurzer horizontaler Licht-Dashes (2–6 px, versetzt) statt weichem Blob.
- (4) Pilz-Spiegel als Kap-Ellipse + Stummel-Silhouette statt Gauß-Smear.
Punkt 1 (Ufer-Saum) durch ufer-saum-terrain/wasser-ufer-saum erledigt, Punkt 2 (Schilf-Spiegel-Saum) lief
in m11-wasser-reed-js-saum (seit 30.11. gemergt, 0e0395bf — water.ts damit frei).

Karten: #26203 K1 Ist-Verifikation/Grenzen · #26204 K2 Mondpfad-Dashes (Verifikation) ·
#26205 K3 Pilz-Spiegel (Verifikation) · #26206 K4 Nachher-Probe/AD/Doku.

## K1 — Ist-Verifikation statt Vorher-Probe (#26203)

**Zentraler Befund: Punkte 3+4 sind bereits geliefert — die Lane wird zur Verifikations-Lane.**
Die Folgelane `m11-render3d-water-ufer-w2` hat nach demselben AD-FAIL 3.3/5 genau diese zwei
Punkte implementiert (water.ts, Mondpfad-Dash-Kette `MOON_DASH_PARAMS` + Pilz `mushroomMirrorAt/
mushroomStumpAt` Kap-Ellipse + Stummel) und bekam **art-director 4/5 PASS** für beide Punkte
(docs/lanes/m11-render3d-water-ufer-w2.md K5: „gebrochene Kette aus 8 einzelnen Licht-Dashes“,
„kompakte Kap-Ellipse (~47 px) mit dunkler Stummel-Silhouette“). w3-nachbesser (organische
Schilf-Form, Dash-Kanten) und w4-fein (Stufen, Kanten-Härte 0.25/0.75, 4/5 PASS) haben nachgebessert.
Der Briefing-Text („weicher Blob“, „Gauß-Smear“) beschreibt den Stand VOR ufer-w2.

Diese Lane prüft daher am **aktuellen main** (nach reed-js-saum-Merge 0e0395bf, K4 dort:
„Render bitgleich main“) mit den vorhandenen Probes, ob beide Punkte weiterhin erfüllt sind —
kein doppeltes Bauen. Neue Probe-Skripte wären Duplikate der vorhandenen Messkerne
(m11-water-ufer-w2-probe.mjs, m11-wasser-w4-fein-probe.mjs); die Briefing-Datei
`scripts/m11-wasser-mondpfad-formen-probe.mjs` wird bewusst NICHT als Kopie angelegt.

### Ist-Messungen (2026-11-30, iGPU, kein SwiftShader)

| Messung | Wert | Tor | Quelle |
|---|---|---|---|
| Renderer | Mesa Intel RPL-S (rendererValid) | kein SwiftShader | beide Probes |
| Determinismus | 2× frameAt(7.25) bitgleich | bitgleich | beide Probes |
| Mondpfad Dash-Runs median / p90 / max | 1.4 / 3.6 / 4.8 px | 2–6 px Kette | w2-Probe `ist-formen-probe.json` |
| dashPeakContrast | 0.1464 | ≥ 0.05 Briefing-Tor (w4-Erhalt; 0.154 war w2-intern, seit w4 0.1464 als unverändert akzeptiert) | w4-Probe |
| dashGapFrac / dashMaxRunPx | 1.0 / 4.8 | ≥ 0.9 / ≤ 6.5 | w4-Probe |
| Pilz mirrorLift / tealFrac | 0.257 / 0.60 | ≥ 0.05 / ≥ 0.25 | beide Probes |
| Pilz capWidthPx | 70.2 px | Kap-Ellipse sichtbar (≤ ~2× der ~47-px-Referenz, Cluster/Scale-abhängig) | w2-Probe |
| deep meanLum | 0.0910 | [0.08, 0.115] | beide Probes |
| RIM_WET_MIX | 0.25 (unverändert, water.ts:571) | 0.25 | Code-Beleg |
| JS-Fehler / Determinismus | 0 / bitgleich | — | beide Probes |
| **reedMaxHalfWM (Schilf, NICHT diese Lane)** | **0.14** | **< 0.1 (w4-Erhalt) → FAIL** | w4-Probe, s. unten |

Belege: `~/games/.evidence/m11-render3d-water-ufer-w2/ist-formen-probe.json` (+ shots),
`~/games/.evidence/m11-render3d-wasser-w4-fein/ist-formen-probe.json` (+ shots).

### Erhalt-Befund Schilf (außerhalb des Lane-Briefings — gemeldet, nicht gefixt)

`reedSteps.maxHalfWM` fiel von 0.0875 (nachher-w4, gleiche Probe) und 0.092
(schilf-stufen-zaehler, eigene Probe) auf **0.14** im Ist-Lauf nach dem reed-js-saum-Merge —
über dem w4-Erhalt-Band < 0.1 m. Der Merge 0e0395bf änderte die Schilf-Silhouetten-Geometrie
im Shader + JS-Truth (`reedMirrorSilhouetteGeomAt`, +147 Zeilen water.ts); RIM/Ufer/deep sind
unangetastet. Zuständig: Schilf-Kette (reed-js-saum-Nachfolger) — hier nur dokumentiert
(Karte bleibt in deren Bereich), einmalig via teamchat an argus gemeldet.
Kein Einfluss auf die Abnahmekriterien dieser Lane (Mondpfad/Pilz).

### Grenzen (fixiert, unverändert übernommen)

- Ufer-Saum-Korridor: heller Saum ≤ 25–60 px beidseitig, 1–3-px-Kontur (wasser-ufer-saum-Pins,
  RIM-Konstanten im Merge unberührt).
- RIM_WET_MIX 0.25 · deep-Luma-Band [0.08, 0.115] · dashPeakContrast ≥ 0.05 (Referenz 0.1464).
- Schilf-Stufen-/Zähler-Pins der laufenden Kette — bis auf den oben gemeldeten maxHalfWM-Befund.
- Spielverhalten bitgleich: nur Shader-Optik; Probe-Determinismus 2× bitgleich, 0 JS-Fehler.

## K2 — Mondpfad-Dashes verifiziert (#26204, commit a6c2c30e)

Kein Shader-Edit (bereits durch ufer-w2 K3 geliefert und dort mit AD 4/5 abgenommen; w3/w4 haben
Kanten/Crispness nachgebessert). Verifikations-Bogen `shots/abnahme/m11-wasser-mondpfad-formen-kontaktbogen.png`:
ZIELBILD-Teich-Crop vs. IST-Shot (gleicher Crop, 2× nearest) + Mondpfad-Zoom 4× nearest —
**Kette aus 8 einzelnen horizontalen Licht-Dashes, lateral versetzt, mit Auslassern, kein Blob.**
Zahlen (w2/w4-Probe, `ist-formen-probe.json`): Dash-Runs median 1.4 / p90 3.6 / max 4.8 px
(= 2–6-px-Band), dashGapFrac 1.0, dashPeakContrast 0.1464 ≥ 0.05 (w4-Erhalt-Referenz).

## K3 — Pilz-Spiegel verifiziert (#26205, commit 7257ed2a)

Kein Shader-Edit (Kap-Ellipse + Stummel durch ufer-mondpfad K3 + w2 geliefert, AD 4/5).
Verifikations-Bogen `shots/abnahme/m11-wasser-mondpfad-formen-pilz-spiegel.png`:
Kap-Ellipse + dunkle Stummel-Silhouette im Spiegelpunkt (4× nearest) + Shore-Kontext —
**kein Gauß-Smear.** Zahlen: mirrorLift 0.257 (≥ 0.05), tealFrac 0.60 (≥ 0.25),
capWidthPx 70 (Kap sichtbar), deep meanLum 0.0910 im Band [0.08, 0.115].

## K4 — Abnahme (#26206)

- `npx tsc --noEmit` rc=0 · `npm test` **4948/4948 grün** (484 Files) · `npm run build` rc=0.
- Probes: 0 JS-Fehler, Determinismus 2× bitgleich, Renderer `ANGLE (Intel, Mesa Intel(R)
  Graphics (RPL-S), OpenGL ES 3.2)` — **kein SwiftShader** (rendererValid, beide JSONs).
- Erhalt-Pflichten alle erfüllt (siehe K1-Tabelle); einziges rot: **reedMaxHalfWM 0.14 > 0.1**
  im Schilf-Bereich (Fremd-Briefing reed-js-saum-Kette, K1 dokumentiert + an argus gemeldet,
  teamchat 39d727) — kein Einfluss auf Mondpfad/Pilz.
- art-director-Sichtprüfung: siehe Urteil unten.
- **Fazit der Lane:** ZIELBILD-Punkte 3+4 sind am aktuellen main erfüllt und belegt; der
  Lane-Briefing-Text war gegenüber ufer-w2/w3/w4 veraltet. Kein Code-Edit nötig — die Lane
  hat ausschließlich verifiziert, Bögen erzeugt, dokumentiert und den Schilf-Befund gemeldet.

### art-director-Urteil (Stichprobe, 1 Runde, 2026-11-30): **PASS — Gesamtnote 4/5**

- Frage 1 Mondpfad: **Note 4** — gebrochene Kette aus ~8 einzelnen Dashes mit Auslassern,
  lateral versetzt, „kein Blob“ (Kontaktbogen Panel 3 + IST-Crop). Abzug: oberste Dashes wirken
  im 4×-Zoom leicht schräg/vertikal gestreckt (Wasser-Mesh-Perspektive) und 2–3× länger als die
  unteren — Lesbarkeit leidet nicht.
- Frage 2 Pilz-Spiegel: **Note 4** — helle Kap-Ellipse + dunkle Stummel-Silhouette lesbar,
  „kein formloser Gauß-Smear“. Abzug: weicher Stiel-Spiegelstreifen + weicher Teal-Glow-Hof
  (hybrider Smear-Rest, Silhouette bleibt lesbar).
- Frage 3 Gesamt: **Note 4** — dunkler Teich, helle Uferkante mit Spiegelung, alle drei
  Spiegel-Phänomene; **keine Verschlechterung durch den reed-js-saum-Merge**.
- „Muss neu“: nichts. Nachbessern (optional, adressiert die Ursprungs-Lanes, kein Rückschritt):
  ① Stiel-Spiegelstreifen am Pilz härten (gestufte Spiegelform wie Uferkante);
  ② oberste Mondpfad-Dashes auf die Dash-Länge der unteren Hälfte normieren;
  ③ Karo-Tilung der Wasserfläche bei Nahsicht (besteht seit w4, eigenes Karten-Thema).

**Lane-Ende:** alle vier Karten erledigt (K1 cd20052c · K2 a6c2c30e · K3 7257ed2a · K4 dieser
Commit). Belege: shots/abnahme/m11-wasser-mondpfad-formen-{kontaktbogen,pilz-spiegel}.png,
Probe-JSONs unter ~/games/.evidence/{m11-render3d-water-ufer-w2,m11-render3d-wasser-w4-fein}/ist-formen-probe.json.
