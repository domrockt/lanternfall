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
NACH dem Split-Toning, VOR Chroma-Floor/Grain:

```glsl
float wpL = dot(color, vec3(0.299, 0.587, 0.114));
float wpW = smoothstep(0.78, 0.84, wpL);
color = mix(color, min(color * 1.25, vec3(1.0)), wpW);
```

Wirkung: die Exposure-Kompression (×0,85) wird **nur im obersten Luma-Band** zurückgenommen
(Kanal-Gain, kanalweise auf 1,0 = Weisspunkt geklemmt). Truhen-Korpus/Deckelfläche (Luma 0,6–0,78)
und Schatten sind bitgleich (Gate = 0); Mitten steigen um höchstens 3/255. Kein neues
Render-Target, keine Bloom-/DoF-/Grade-/Encode-Änderung — ein Term, eine Konstante.
Werte hergeleitet aus den K0-Zahlen (Kern 0,841–0,904 Luma), eine Korrektur-Runde:
0,78/0,86/×1,22 → 0,78/0,84/×1,25 (warme Kerne haben Luma < Kanal-Max und erreichten mit 0,86
nur 244; Begründung im Konstanten-Kommentar). Danach verbindlich.

Messung final (`scripts/m11-post-truhen-kern-probe.mjs --tag=nachher`, identische Kette/Kamera,
Build mit 0,78/0,84/×1,25):

| Tor (vorher fixiert) | Vorher (K0) | Nachher (final) | Urteil |
|---|---|---|---|
| live Luma-Max Ganzbild | 248 (DOM-HUD) | **254,2** | PASS ≥ 250 |
| live Max Truhen-ROI | 230,6 | **251,7–254,2** | Kern am Weisspunkt |
| Anteil > 250 Ganzbild | 0,000 % | **0,52 %** (Serie 0,26–0,52 %) | Ziel 1,0 % NICHT erreicht — s. u. |
| Anteil > 250 Truhen-ROI | 0,000 % | **1,05–1,17 %** | Weisskern sichtbar |
| Referenz `?post=0` gleicher Lauf | 253,6 | 255,0 (Ganzbild > 250: 0,305 %) | Referenz voll |
| Mittel-Luma live | 86,24 | 86,83 im Zwischen-Build (Δ **+0,59**), finaler Lauf 83,03 (Δ −3,21) | s. Messgrenze unten |
| JS-Fehler / Renderer | 0 / Mesa Intel RPL-S | 0 / Mesa Intel RPL-S | gültig |

**Messgrenze (wichtig, ehrlich):** Vorher- und Nachher-Lauf sind NICHT derselbe Frame — die
`?sim=bind`-Welt streut zwischen Läufen (Live-Mittel 67–91 je Variante, Slot/Phase/Pflanzen
anders). Deshalb ist das Probe-JSON des finalen Laufs selbst **`pass = false`**:
`fracGt250` 0,519 % < Gate 1,0 % (Ganzbild) und `meanStable` false (Δ −3,21 = Welt-/Phasen-
Streuung, nicht der Hebel). Der +0,59 stammt vom Zwischen-Build (×1,22) mit einem näheren
Truhen-Frame. Der *deterministische* Beleg gegen globales Aufhellen ist der TS-Spiegel-Test
(Mittel-Delta ≤ 2/255 auf der gemessenen Verteilung) plus Gate = 0 unterhalb 0,78 Luma; der
*visuelle* Beleg ist der AD (eigene Messung am Nachher-Bild: Weissfläche 3.013 px / 135x42 px,
Kern-Max 251,7 gegen 230,6 vorher, kein Kanal bei 255 im ROI, Deckelband 207/162/137 vs.
209/173/144 = unverändert). Eine Vorher/Nachher-Aufnahme im SELBEN Lauf/Slot/Phase verlangt
einen Laufzeit-Schalter im eingefrorenen Probe-Skript und ist mit dem aktuellen Werkzeug nicht
erzeugbar — als offener Punkt notiert.

**Ehrliche Abweichung vom 1,0-%-Ganzbild-Tor:** Der Live-Frame lässt jetzt *mindestens so viel*
Weiss durch wie die Referenz im selben Lauf (0,52 % vs. 0,305 %), und der Truhen-ROI liegt bei
1,05–1,17 %. Das absolute Ganzbild-Tor 1,0 % ist auf dem reproduzierbaren Frame aber auch von der
**Referenz** nicht erreichbar: die Attribution hatte 4,21 % Referenz-Weissfläche (breitere Truhe/
hellere Szene), dieser Frame hat 0,305 % — Faktor 13 weniger weisse Fläche. Ein Zwischen-Build mit
×1,22/0,86 erreichte 1,595 % Ganzbild (weil der gewählte Truhen-Frame näher/grösser war), der
finale Build liegt bei 0,52 %. Kein Gate wurde abgeschwächt: der Wert steht so im Probe-JSON.

Commits `81a614918` (Hebel, ×1,22-Zwischenstand) und `0f542b810` (final 0,78/0,84/×1,25).
Shots: `shots/abnahme/m11-post-truhen-kern-{vorher,nachher}-truhe-1280x720.png`,
`shots/abnahme/m11-post-truhen-kern-kontaktbogen.png`.

## K4 (#35328) — Test, Doku, Abschluss

`tests/render3d-post-truhen-kern.test.ts` (7/7) pinnt den Vertrag:
- `HIGHLIGHT_WHITE = { lo: 0.78, hi: 0.84, gain: 1.25 }` und `gain > 1/0,85`;
- Shader: genau ein Term (`float wpL …`, `smoothstep(0.78, 0.84, wpL)`,
  `min(color * 1.25, vec3(1.0))`), keine neue Uniform/kein neues Target;
- Reihenfolge Split-Toning → Weisspunkt → Chroma-Floor → Grain (Grade/Exposure davor);
- Schatten/Mitten (Luma ≤ 0,78) **bitgleich**, Kern (Luma 0,841/0,904 wie gemessen)
  erreicht ≥ 250/255, nie dunkler, Kanal-Klemme 1,0, Hue-Verhältnis ohne Klemme erhalten;
- Mittel-Luma-Delta auf der gemessenen Frame-Verteilung ≤ 2/255.

Verifikation: `npx tsc --noEmit` rc=0 · `npm run build` rc=0 ·
`npm test` **6345 passed / 1 skipped (585 Dateien)** rc=0 · Probe-Läufe 0 JS-Fehler,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

**Offen / Einschränkung (ehrlich):** die Probe rendert nur 1280x720; ein nativer 2560-Shot war
mit der eingefrorenen Probe (Schreibschutz nach 5 Bearbeitungen, Supervisor 04:0xZ) nicht
erzeugbar. Der Kontaktbogen liefert dafür 2x-Nearest-Crops (effektiv 2560-Detail) — kein
hochskaliertes Full-Frame als „2560-Beleg".

## K3 (#35327) — Sicht-Abnahme (art-director) → PASS 4/5

Beurteilt: `shots/abnahme/m11-post-truhen-kern-kontaktbogen.png` (row 1 volle Frames
Referenz/Vorher/Nachher, row 2 ausgerichtete 2x-Crops), `…-nachher-truhe-1280x720.png`,
`…-vorher-truhe-1280x720.png`.

**Urteil: PASS, Note 4/5** (Schwelle 4/5; kein Hebel nötig). Beobachtungen des AD:
1. Weisskern sichtbar: grösste zusammenhängende >250-Fläche 135x42 px (3.013 px), Kern-Max
   251,7 (Ganzbild 254,2) gegen 230,6 vorher. Im Truhen-ROI kein Kanal bei 255 — der einzige
   255-Cluster im Frame ist der hellblaue Gegner-Umriss (nicht die Truhe).
2. Deckel/Korpus-Struktur erhalten: Deckelband 207/162/137 vs. 209/173/144 vorher,
   Plankenfugen/Eisenband/Schloss lesbar; die Verstärkung trifft die helle Frontfläche.
3. Kein flächiges Clipping: Hotspot läuft weich aus (Rand std 3,3, Max 251, kein 255-Plateau),
   Kante/Fugen gegen den Boden ablesbar.
4. Kein Farbstich: Hotspot warmweiss (251/250/220), kanalgleich verstärkt; Deckel-Hue identisch.
5. Note 4 statt 4,5: die große, detailarme Weissfläche bleibt (vorbestehend, nicht vom Hebel).
   Empfehlung für 4,5+: emissiv-maskierter Durchlass statt globalem Luma-Band — eigene Karte.

Offen (AD-Hinweis, übernommen): Vorher/Nachher stammen aus verschiedenen Läufen
(Slot/Phase/Welt streuen); ein Same-Run-A/B braucht einen Laufzeit-Schalter in der Probe.
Native 2560-Shots fehlen (Probe eingefroren) — 2x-Crops statt Hochskalierung.
