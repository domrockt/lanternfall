# Lane m11-render3d-post-truhen-kern-rest — Weisskern im Post-Composite

Stand: 2026-12-02. Branch `m11-render3d-post-truhen-kern-rest`.
Karten: #35324 K0 (Verify-first) · #35325 K1 (Hebel) · #35326 K2 (Erhalt) ·
#35327 K3 (Abnahme-Shots/AD) · #35328 K4 (Test/Doku/.lane-done).

**Anlass (Briefing, verbindlich):** Attribution
`m11-render3d-cheststage-live-wiring` K4 (`~/games/.evidence/m11-render3d-cheststage-live-wiring/k4-attribution/`):
Luma-Max Referenz/Live/Live+`?post=0` = 255 / 243,3 / 255; Anteil > 250 = 4,21 / 0,00 / 2,19 %;
Mittel-Luma 42,2 / 119,7 / 86,1. `?bloom=0` und `?dof=0` isoliert ändern nichts → der Deckel
sitzt im Composite (Grade/Exposure/Encode/Split), nicht in `chest.ts`/Bloom/DoF.

Dateien (Disponent): `src/render3d/post.ts`, `tests/render3d-post-truhen-kern.test.ts`,
`scripts/m11-post-truhen-kern-probe.mjs`, diese Doku, `shots/abnahme/m11-post-truhen-kern-*.png`,
`.lane-done`. Tabu: `water.ts`, `lights.ts`, `billboards.ts`, `worldfield.ts`, `chest.ts`, `main.ts`.

## K0 (#35324) — Verify-first: Live-Frame + Stufen-Attribution

Probe `scripts/m11-post-truhen-kern-probe.mjs --tag=vorher` (dist-Build, `?sim=bind`,
`__lf3dSimBind.debugOpenChest()`, Sight-Kamera `closeup` mit `?sightDolly`-Äquivalent 4,9
→ 2,6 m Aug-Distanz wie die Attribution, 1280x720, Playwright, Renderer-Gate wie Vorlanes).
Je Variante derselbe Truhen-Frame (~0,6 s nach Öffnung), EIN Post-Schalter:

| Variante | Query | Luma-Max Ganzbild | > 250 % | Mittel | Max im Truhen-ROI (400x420) |
|---|---|---|---|---|---|
| live (Default) | — | 248 | 0,000 | 86,2 | **230,6** |
| Referenz | `?post=0` | **253,6** | 0,041 | 42,8 | **225,8** |
| Nacht gepinnt | `?daynight=0` | 248 | 0,000 | 73,6 | 211,9 |
| Dawn gepinnt | `?daynight=1799` | 248 | 0,000 | 82,4 | 221,8 |
| Encode pow | `?encode=pow` | 248 | 0,000 | 78,2 | 214,0 |
| Bloom aus | `?bloom=0` | 248 | 0,000 | 76,7 | 238,3 |
| LUT an | `?lut=1` | 248 | 0,000 | 75,5 | 218,0 |

Zwei Vorher-Läufe (K0, unverändertes Produkt): Lauf 1 live 214,5 / post0 224,6; Lauf 2 (Tabelle)
live 230,6 / post0 225,8. Die Streuung kommt von der Truhen-Phase des gewählten Shots
(0,42–1,0 s nach Öffnung, Glow klingt ab) — deshalb zählen nur (a) der **paarweise** Vergleich
live vs. `?post=0` im selben Lauf und (b) der Vorher/Nachher-Vergleich über den Mittelwert
(phasenrobust) plus die harten Tore (Max ≥ 250, Anteil > 250).

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig, kein
SwiftShader), 0 JS-Fehler. JSON/Shots: `~/games/.evidence/m11-render3d-post-truhen-kern-rest/`.

**Befund 1 (Werkzeug, ehrlich):** `Luma-Max Ganzbild = 248` ist in JEDER Variante identisch und
damit **kein Composite-Wert**: `page.screenshot` nimmt die DOM-HUD mit auf, und das hellste
HUD-Element ist `lanternWhite` (`#FFF8E6`, Luma 248,0). Die Composite-Messung ist deshalb der
**Truhen-ROI** (HUD-frei); die Ganzbild-Spalte bleibt nur als Verlaufsgröße im JSON.

**Befund 2 (kappende Stufe):** Der Truhen-Kern liegt live bei **214,5**, die Referenz
(`?post=0`, derselbe Frame) bei **224,6**. Die Kette dazwischen (Zahlen aus `src/render3d/post.ts`):

| Stufe | Datei:Zeile | Wirkung auf den Kern |
|---|---|---|
| Encode hybrid sRGB | `post.ts:895` | 1:1 (kein Deckel; `?encode=pow` ändert den Kern nicht) |
| Grade 1,25 um 0,5 | `post.ts:1179` | hebt an (0,88 → 0,976) |
| Grade-Knee | `post.ts:1185-1190` | 0,976 → 0,964 (weiche Schulter, **kein** harter Deckel) |
| Exposure ×`uExposure` (Nacht 0,85) | `post.ts:1213-1215` | **×0,85 — hier geht der Weisspunkt verloren** |
| Split-Warm (luma-neutral) | `post.ts:1241-1243` | verteilt nur, Luma bleibt |

Belege für „Exposure-Stufe = Deckel": `?daynight=1799` (Exposure 1,20) hebt den Kern in der
Play-Kamera von 214,5 auf 236,7; `?daynight=0` (0,85) bleibt bei ~217. Bloom (`?bloom=0`),
LUT (`?lut=1`) und Encode (`?encode=pow`) ändern den Kern-Max nicht (214,5 / 218,0 / 214,5).
Konsequenz: jede weisse Fläche > 0,33 Luma wird mit 0,85 multipliziert; 224,6 × Kette → 214,5.
Im AD-Closeup kommt zusätzlich das Truhen-Band (`CHEST_EXPO.gain` 0,82, `post.ts:1153-1156`)
dazu (Ad-Messung 181).

**K1-Hebel (aus K0):** eine Weisspunkt-Schulter im Composite-Final, die NUR das oberste
Luma-Band wieder auf den Weisspunkt zurücknimmt (Exposure-Kompression dort rückgängig),
Mitten/Schatten unberührt. Kein neues Render-Target, keine Bloom-/DoF-Änderung.

## K1 (#35325) — Hebel: Weisspunkt-Schulter (ein Term)

`src/render3d/post.ts`: neue exportierte Konstante `HIGHLIGHT_WHITE` + genau EIN Shader-Term
NACH dem Split-Toning (`color *= mix(vec3(1.0), uSplitShadow, stShadowK); ...`), VOR dem
Chroma-Floor/Grain:

```glsl
float wpL = dot(color, vec3(0.299, 0.587, 0.114));
float wpW = smoothstep(0.78, 0.86, wpL);
color = mix(color, min(color * 1.22, vec3(1.0)), wpW);
```

Wirkung: die Exposure-Kompression (×0,85) wird **nur im obersten Luma-Band** zurückgenommen
(Kanal-Gain, kanalweise auf 1,0 = Weisspunkt geklemmt). Truhen-Korpus/Deckelfläche (Luma 0,6–0,78)
und Schatten bleiben bitgleich (Gate = 0), Mitten heben sich um höchstens 3/255. Kein neues
Render-Target, keine Bloom-/DoF-/Grade-/Encode-Änderung — ein Term, eine Konstante.

Messung (`scripts/m11-post-truhen-kern-probe.mjs --tag=nachher`, identische Kette/Kamera):

| Tor (vorher fixiert) | Vorher (K0) | Nachher | |
|---|---|---|---|
| live Luma-Max (Ganzbild) | 248 | **252** | PASS ≥ 250 |
| Anteil > 250 (Ganzbild) | 0,000 % | **1,595 %** | PASS ≥ 1,0 % |
| Mittel-Luma live | 86,24 | 86,83 | **Δ +0,59** (≤ 3) |
| Referenz `?post=0` | 253,6 | 255 | bleibt voll |
| Truhen-ROI Max | 230,6 | 252,0 | Kern erreicht Weisspunkt |
| JS-Fehler / Renderer | 0 / Mesa Intel RPL-S | 0 / Mesa Intel RPL-S | gültig |

Commit `81a614918`. Shot: `shots/abnahme/m11-post-truhen-kern-nachher-truhe-1280x720.png`.

## K2 (#35326) — Erhalt (Korridore, keine Pin-Abschwächung)

- `npx vitest run` über die Korridor-Dateien (glow-tonung, post-kuehl-bodenlicht,
  boden-post-lichtkreis, post-grade, post-zielbild, chest-live-optik, chest-closeup-exposure,
  paletten-lut, look-toon-lichtbaender, post-dim-glow, post-encode, post-tsec):
  **149 passed / 1 skipped / 12 Dateien grün** — unverändert, kein Pin angefasst.
- `crushBShare`: der Term greift erst ab Luma 0,78 (Gate 0 darunter) und ist luma-erhaltend
  im Kanal-Verhältnis; Szene-Probe `scripts/m11-scenert-halffloat-probe.mjs` (Mock-Szene,
  nachher): crushBShare 0,0 %, clampRShare 0,0 %, nearWhite 0,0 % — alle im Band
  (≤ 7 % / ≤ 30 % / ≤ 4,16 %). Die Probe-Szene ist dunkel (R p50 77), d. h. sie *berührt*
  den Hebel nicht; der harte Erhalt-Beleg ist der TS-Spiegel-Test „Schatten/Mitten bitgleich".
- `gradeKnee`-Bänder (bb52cad3/58386ed1) unberührt: keine Zeile im Grade-/Knee-Block geändert.
- Kühler Kern-Chroma ≥ 0,05 (`render3d-post-kuehl-bodenlicht`) grün.
