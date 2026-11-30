# Lane m11-render3d-wasser-w3-nachbesser — Wasser/Mondpfad Feinjustierung (w2-K5-Nachbesserungen)

Folgelane von m11-render3d-water-ufer-w2 (art-director K5: **4/5 PASS**, drei kleine
Nachbesserungen ①②③ als Backlog gemeldet) und m11-render3d-water-mondpfad-spiegel
(K6-Muss-Korrekturen, water.ts-Stand `d6f14ff7` = Ist-Baseline dieser Lane).
Ziel: Wasser/Mondpfad auf art-director **≥ 4/5** feinjustieren:

- ① oberste zwei Mondpfad-Dashes an die Crispness der unteren angleichen (Weichzeichner-Urteil K5).
- ② Spiegel-Silhouette unter dem rechten Schilf-Horst aus dem „Kasten" in eine organische Horst-Form.
- ③ Kap-Ellipse-Glow-Kante um 1 Stufe härten (Kap + Stummel bleiben, keine Rückkehr zum Gauß-Smear).
- ABNAHME (Watch-Item w2, Pflicht): 1–2 s Bewegungs-GIF des Mondpfads bei Kamerabfahrt
  als Flacker-Beleg (Determinismus beweist nur Statik).

## Abnahme-Grenzen (VOR der Messung fixiert, 2026-11-30)

Messwerkzeug: `scripts/m11-wasser-w3-probe.mjs` (Kopie/Erweiterung des frozen
w2-Probe `scripts/m11-water-ufer-w2-probe.mjs` — gleiche Messwege, plus Dash-Crispness-
Metrik; KEIN FPS-Skript → OHNE flock; T=7.25, Determinismus 2× frameAt bitgleich,
iGPU-Pflicht: `rendererValid` true, kein SwiftShader).

**Erhalt-Pflicht (Vorgänger-Lanes, unverändert verletzt-frei):**

| Pin | Gate | Referenz (k6fix3/after3) |
|---|---|---|
| Pilz mirrorLift | ≥ +0.05 | +0.195 |
| Pilz tealFrac | ≥ 0.25 | 0.6 |
| deep meanLum | [0.08, 0.115] | 0.090 |
| Schilf-Spiegel-Pixelanteil accentFracMean | > 0 | 0.337 |
| Schilf silLiftMean | < 0 (dunkle Silhouette) | −0.036 |
| Dash-Form: maxRunPx | ≤ 6.5 px (2–6-px-Fenster) | 4.68 |
| Dash-Kette gebrochen: gapFrac | ≥ 0.9 | 0.98 |
| Dash-Sichtbarkeit dashPeakContrast | ≥ 0.05 (Briefing-Tor) | 0.1423 |
| Determinismus (2× bitgleich) | ✓ | ✓ |

**Zum dashPeakContrast-Gate:** das w2-Pass-Gate 0.154 ist nach dem Fleck-Basis-Anker
(K6, mondpfad-spiegel-Doku „Offene Punkte" 3) strukturell nicht mehr äquivalent zur
reinen Dash-Sichtbarkeit — der Probe-Wert misst dort keinen Schilf-Glint-Beitrag mehr.
Gate dieser Lane ist das absolute Briefing-Tor 0.05 mit Referenz 0.1423; **keine**
Anpassung der Dash-Werte, um 0.154 zu erreichen (kein Evidence-Gaming).

**Neue Feinwerte (K2–K4, werden nach Umsetzung in K5 gepinnt):**

| Feinwert | Gate |
|---|---|
| ① Dash-Plateau-Garantie: Dash-Maske hat bei jeder Entfernung/Kette einen t=1-Kern ≥ dLen/4 | JS-Pin + Shot |
| ② Schilf-Silhouette organisch: Taper (Basis → Spitze) + interpoliertes Zell-Wellenprofil, schmal | JS-Pins (Halfweite < 0.1 m an jeder Stelle) |
| ③ Kap-Kantenprofil: Plateau im Kap-Inneren (smoothstep LO), Ellipsenform/-radius unverändert, Kante < 0.03 am Ellipsenrand | JS-Pins |

Vorher-Beleg: `~/games/.evidence/m11-render3d-wasser-w3-nachbesser/vorher.json`
(tag=vorher-w3, Vorgänger-Probe unverändert).

## Karten

### K1 — Vorher-Probe + Grenzen (#23329, Commit 56a2df3d)
Grenzen oben fixiert (vor der Messung). Probe-Lauf (Vorgänger-Probe unverändert,
iGPU `Mesa Intel(R) Graphics (RPL-S)`, Determinismus 2× bitgleich):
`~/games/.evidence/m11-render3d-wasser-w3-nachbesser/vorher.json` — mirrorLift
+0.190, tealFrac 0.6, deep 0.0900, accentFrac 0.143, silLift −0.0356, Runs
1.34/4.68 px, gapFrac 0.984, dashPeak 0.1423. Alle Erhalt-Bänder grün. Probe-
`pass:false` NUR wegen des w2-internen 0.154-Gates (siehe oben, erwartungsgemäß).

### K2 — w2-K5-① Dash-Crispness (#23330, Commit 5abc1974)

Hebel: Weichkanten-Cap `MOON_DASH_SOFT_CAP = 0.25` — `dSoft ≤ dLen/4`. Ohne Cap
war die smoothstep-Rampe (2·dSoft) bei schwachen fernen Gliedern (kleines h2 →
kurzes dLen) breiter als das Glied selbst → reiner Weichzeichner-Bump (K5-
„Weichzeichner"-Urteil). Mit Cap hat jede Kette einen garantierten t=1-Plateau-
Kern (≥ dLen/4); nahe Glieder bleiben praktisch unverändert. JS+Shader
formgleich. Dash-Kette unverändert (lenK/stepK/fill/gain — kein Werte-Tuning).

### K3 — w2-K5-② organische Schilf-Horst-Form (#23331, Commit dddb70fd)

Hebel: Taper `REED_MIRROR_TAPER_TIP = 0.45` (Strich verjüngt sich zur gespiegelten
Halm-Spitze) + interpoliertes Zell-Wellenprofil (`REED_MIRROR_ORGANIC_M 0.18`,
Faktor 0.7–1.25, pro Horst über reedIndex gesät) — statt konstanter Halbbreite
(„Kasten"). Zwischen Zellen LINEAR interpoliert → kontinuierliche Kante, keine
neue harte Stufe. JS+Shader formgleich; effektive Halbbreite bleibt < 0.1 m
(schmal, w2-Punkt), Fleck-Anker/Akzente unangetastet.

### K4 — w2-K5-③ Kap-Kante 1 Stufe härter (#23332, Commit f6d1f96b)

Hebel: Kap-Gewicht mit smoothstep(0, `MUSHROOM_CAP_EDGE_LO 0.35`, x) — Plateau
im Kap-Inneren, Abfall komprimiert auf den äußeren Radiusanteil. Ellipsenform/
-radius, Kantenwert 0 am Rand (w2-Pin < 0.03), Halo 0.02, Mix 0.6 und Stummel
unverändert — keine Rückkehr zum Gauß-Smear. JS+Shader formgleich.

### K5 — Nachher-Probe + Pins + Kontaktbogen + Flacker-GIF + Abnahme (#23333)

Nachher (`~/games/.evidence/m11-render3d-wasser-w3-nachbesser/nachher.json`,
tag=nachher-w3, gleicher unveränderter w2-Probe-Messweg wie vorher, iGPU Mesa
RPL-S, Determinismus 2× bitgleich):

| Metrik | vorher | nachher | Gate |
|---|---|---|---|
| Pilz mirrorLift | +0.190 | **+0.257** | ≥ +0.05 ✓ (Kap-Plateau wirkt) |
| Pilz tealFrac | 0.6 | 0.6 | ≥ 0.25 ✓ |
| Pilz capWidthPx | 68.0 | 70.2 | Info (Plateau, Form bleibt) |
| deep meanLum | 0.0900 | **0.0909** | [0.08, 0.115] ✓ |
| Schilf accentFracMean | 0.143 | 0.143 | > 0 ✓ |
| Schilf silLiftMean | −0.0356 | −0.0356 | < 0 ✓ |
| Dash Runs median/max | 1.34/4.68 | 1.34/**4.80** | 2–6-px-Fenster ✓ |
| gapFrac | 0.984 | 0.984 | ≥ 0.9 ✓ (Kette bleibt Kette) |
| dashPeakContrast | 0.1423 | **0.1435** | ≥ 0.05 ✓ |
| Determinismus | ✓ | ✓ | ✓ |

**Supervisor-Steer (30.11.) eingehalten:** die drei Feinwerte ①②③ je EIN
gezielter Edit gegen die fixierten Grenzen (kein Werte-Hin-und-Her); nach dem
Nachher-Lauf keine weiteren water.ts-Edits (0 von max. 2 genutzt), kein Pin
verletzt — kein offener Punkt, kein Restrisiko dokumentiert.

**Tests:** `tests/render3d-wasser-w3.test.ts` 8 Pins (Plateau-Garantie + Kette-
Erhalt, Taper/Wellenprofil/Determinismus, Kantenplateau + Smear-Erhalt);
`render3d-water-ufer-w2` 10/10, `render3d-water-mondpfad-spiegel` 7/7,
`render3d-water-ufer-mondpfad` grün; Full-Suite 4406/4406 rc=0; build rc=0; tsc rc=0.

**Kontaktbogen:** `shots/abnahme/m11-wasser-w3-kontaktbogen.png` (2884×544, drei
Panels je 2× nearest: ZIELBILD-Teich-Crop 480×270+0+660 · vorher-shore ·
nachher-shore, Spiel-Crop 480×270+240+135). Dash-Zoom vorher|nachher 4×:
`~/tmp/m11-render3d-wasser-w3-nachbesser/zoom-paar.png`.

**Flacker-Beleg (Watch-Item w2, Pflicht):**
`~/games/.evidence/m11-render3d-wasser-w3-nachbesser/mondpfad-fahrt.gif` — 2 s,
24 Frames @ 12 fps, Kamerabfahrt ~2 m auf das Wasser (Skript
`scripts/m11-wasser-w3-gif.mjs`, iGPU Mesa RPL-S, keine JS-Fehler): die Dash-
Kette bleibt bei Fahrt als gebrochene Kette lesbar (Dash-Drift 0.3 m/s + Glint-
Schimmer laufen real); kein Stroboskop-/Flacker-Artefakt der harten weißen
Dashes sichtbar. Restrisiko: hartes Flackern im 60-fps-Spiel wurde NICHT
gemessen (GIF 12 fps) — als offener Punkt für die nächste Bewegungs-Abnahme
notiert.

**art-director-Urteil (K5, Runde 1): Gesamtnote 4/5 — PASS** (Ziel ≥ 4/5 erreicht,
Vorgänger-Stand gehalten, keine Regressionen im Diff — Diff sauber lokalisiert auf
die drei Zielregionen):
- ① Oberste zwei Dashes: **Note 4** — härtere, stufenhafte Kanten, passen jetzt zur
  Crispness der unteren Paare; Rest-Abstand „haarfein", fällt nicht mehr auf.
- ② Schilf-Silhouette: **Note 4** — verjüngter, unregelmäßig gestufter Umriss statt
  Rechteck-„Kasten"; optional 1–2 organische Stufen mehr (kein Blocker).
- ③ Kap-Ellipse: **Note 4** — klar abgelesene Ellipse mit getreppter Kante und
  schmalem Glow-Band; Kap + Stummel bleiben, kein Gauß-Smear-Rückfall.
- Flacker-GIF: Dash-Kette bleibt in allen Frames als Kette lesbar, kein Stroboskop/
  Pop-Effekt, keine Lückenbildung — **Watch-Item w2 erledigt**.
- muss neu: nichts.

**Offene Punkte (an Folge-Karten, optional):**
1. ② Schilf-Spiegel-Silhouette vertrüge 1–2 organische Stufen mehr (art-director,
   kein Blocker) — nur mit eigenem Mess-Skript/Shot-Beleg angehen.
2. ① Oberste Dashes sind immernoch haarfein weicher als die hellste Dash-Reihe
   (dashPeakContrast 0.1423→0.1435; Schärfe kommt über Kanten-Härte, nicht Kontrast).
3. Flacker-Beleg misst 12 fps GIF; 60-fps-Spiel-Flicker nicht gemessen — bei der
   nächsten Bewegungs-Abnahme ggf. mit höherer Framerate wiederholen.
4. Probe-`pass:false` bleibt (w2-internes 0.154-Gate, strukturell — siehe oben).

## Verifikation (Abschluss, 30.11.)
tsc rc=0 · Full-Suite 4406/4406 rc=0 · `npm run build` rc=0 · iGPU
`Mesa Intel(R) Graphics (RPL-S)`, kein SwiftShader · Determinismus 2× bitgleich
(vorher- UND nachher-Probe) · water.ts-Edits gesamt: 3 (je Karte 1, Supervisor-
Limit 2 weitere nach Steer eingehalten: 0 genutzt).

## Offene Punkte
- (in K5 gelistet — siehe dort)
