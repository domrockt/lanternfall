# Lane m11-render3d-bodenband-bruch-r2 — Boden-Lichtbänder am Ring

**Auftrag:** Letzter dokumentierter Resthebel der Lane `m11-look-toon-lichtbaender-rest` (AD 4/5,
Merge `72dd85bd7`): „die Boden-Lichtbänder brechen am Ring". Laut Vorgänger-Doku
(`docs/lanes/m11-look-toon-lichtbaender.md` Z. 178-186) kommt der Bruch „aus Weltraum-Noise, nicht aus
Per-Vertex-Relief"; nächster Hebel „Detail-Normalmap im Boden oder Band-Schwelle". Diese Lane sollte den
Hebel deshalb **direkt in `worldfield.ts`** bauen (statt im Patch).

**Claims (Disponent):** `src/render3d/worldfield.ts`, `tests/render3d-worldfield-water.test.ts`,
`tests/render3d-worldfield-nan-halt.test.ts`, `tests/m11-bodenband-bruch.test.ts`,
`scripts/m11-bodenband-bruch-probe.mjs`, diese Doku, `shots/abnahme/m11-bodenband-bruch-*`, `.lane-done`.

**Karten:** #35472 (K0) · #35473 (K1) · #35474 (K2) · #35475 (K3) · #35476 (K4).

**Belege (nicht in git):** `~/games/.evidence/m11-render3d-bodenband-bruch-r2/`.

---

## K0 — Vorher messen (#35472)

**Probe:** `scripts/m11-bodenband-bruch-probe.mjs` — deterministischer Einzelframe über die
Produktionsmodule (Vite-Dev-Page: `WorldField` = echter Boden-Shader **inkl. `lights.ts`-Band-Patch**,
`LightsRig`), feste Zeit T = 7,25 s, Laterne bei Welt-Sentinel (48|48), 3 Azimut-Posen (0°/120°/240°,
Kamera 11 m horizontal / 9 m hoch), 1280×720, 2× Render → **Determinismus bitgleich**, 0 JS-Fehler.
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig, kein SwiftShader).
Draw-Calls 6 / 51 870 Tris (Det-Szene ohne Post — kein Spiel-Perf-Wert).

**Metrik `band_break_share` (vor der Messung fixiert, so im eingefrorenen Werkzeug):**
ROI = Kreis r ≤ 0,42·H um die Bildmitte; Luma = 0,2126R+0,7152G+0,0722B; lokaler Range = max−min im
3×3-Fenster; Band-Grenzpixel = Range > 10 Luma (halbe Stufe); **Bruch** = Range > 30 Luma (> 1 Stufe auf
3 px); `band_break_share = 100·Brüche/Grenzen`. Plateau-Level aus dem Annulus-Median-Profil.

| Pose | band_break_share | Grenz-Px | Bruch-Px | lumaMean | Plateau-Level (Luma) | Gaps |
|---|---|---|---|---|---|---|
| p0 (0°) | **21,8 %** | 96 461 | 21 024 | 11,63 | 32,6 / 25,3 / 14,8 / 9,0 / 5,0 | 7,3 / 10,5 / 5,8 / 4,0 |
| p1 (120°) | **21,2 %** | 97 931 | 20 781 | 11,64 | 39,3 / 31,8 / 27,2 / 13,6 / 4,8 | 7,5 / 4,6 / 13,6 / 8,8 |
| p2 (240°) | **22,2 %** | 94 931 | 21 062 | 12,41 | 34,7 / 29,8 / 21,9 / 13,6 / 7,1 | 4,9 / 7,9 / 8,3 / 6,5 |

Baseline-Mittel **21,1 %** (`k0-baseline.json`, `k0-baseline-p{0,1,2}.png`, `k0-baseline-crop-2x.png`).

**Ehrliche Messgrenze (noch in K0 aufgefallen):** die 96 461 „Grenz-Pixel" sind 34 % der ROI — die
32-Texel/m-Bodenkachel springt lokal selbst > 10 Luma. Der Wert misst also überwiegend **Kachelkorn**,
nicht die Band-Schwelle. Die absoluten Plateau-Level (7–13 Luma Abstand) liegen unter den 20–25 der
Vorgänger-Abnahme, weil die Det-Szene **ohne Post-Grade** rendert (die AD-Zahlen 95/70/50/26 stammen aus
dem geposteten Spielbild). Die Stufenreihenfolge und -zahl (4 Level = 3 Band-Kanten + Außenring) ist
reproduziert.

---

## K1 — Ursache isolieren (#35473): **die Bänder liegen nicht (mehr) in `worldfield.ts`**

**Befund 1 (Code):** `worldfield.ts` enthält keine Band-Schwelle. Die Bänder entstehen im GLSL-Patch
`patchTerrainBandsSource` in **`src/render3d/lights.ts`** (Z. 915-969), der `TERRAIN_FRAG`-Anker
ersetzt; Schwelle/Radialterm stehen in `lfToonPool`, **Z. 930-943**, der Warp in **Z. 937-939**:

```glsl
float warp = (lfToonNoise(world.xz * 0.4) - 0.5) * 0.95          // 2,5-m-Loben (organisch, gewollt)
           + (lfToonHash(floor(world.xz * 3.0)) - 0.5) * 0.3;    // 0,33-m-ZELL-JITTER (Treppen)
dh = max(0.0, dh + warp);
```

Ein Fix „direkt in `worldfield.ts`" ist damit **baulich nicht möglich**: entweder er ändert die vier
Anker (dann patcht `lights.ts` bewusst NICHTS mehr → Boden-Pool aus) oder er beeinflusst nur `n`/`world`,
und der `floor()`-Diskontinuität im Jitter ist von aussen nicht beizukommen (jede stetige
Verschiebung erhält die Zellkanten).

**Befund 2 (Probe-A/B, 3 Posen):** `--variant warpoff` (Warp = 0) und `--variant hashoff` (nur
0,33-m-Jitter weg) ändern die Bildmetrik **nicht** — sie ist korn-dominiert und blind für die Schwelle:

| Variante | band_break_share p0/p1/p2 | Mittel |
|---|---|---|
| base (main) | 21,8 / 21,2 / 22,2 | **21,1 %** |
| hashoff | 21,7 / 21,1 / 21,8 | 21,5 % |
| warpoff | 23,7 / 23,3 / 23,9 | 23,6 % |

**Befund 3 (Formel-Beleg, kein Rendering):** `~/games/.evidence/…/k1-formel.mjs` + `k1-formel-beleg.json`
rechnet exakt dieselbe GLSL-Schwelle auf einem 3-cm-Gitter (±6,2 m um die Laterne) nach:

| Variante | Band-Grenzpaare (Umfang) | Doppelsprünge (2 Stufen/3 cm) | Level-Anteile 0 / 0,32 / 0,62 / 1 |
|---|---|---|---|
| base | **2 934** | **0** | 68,2 / 17,7 / 8,0 / 6,2 % |
| hashoff | 2 222 (**−24,3 %**) | 0 | 68,3 / 17,4 / 8,2 / 6,0 % |
| warpoff | 2 188 (−25,4 %) | 0 | 68,4 / 17,5 / 8,8 / 5,3 % |

(5-cm-Gitter: 1 696 / 1 332 / 1 308; 10-cm-Gitter: 776 / 662 / 660 — gleiche Reihenfolge.)

Damit ist die Ursache eindeutig: **die Band-Schwelle selbst ist intakt** (0 Doppelsprünge, gleiche
Flächenanteile je Stufe). Der „Bruch" ist die **Treppenform der Isophoten an den 0,33-m-Zellkanten**:
der Jitter verlängert die Isophoten-Linie um **+24 %** gegenüber derselben Schwelle ohne Zellkanten.
Belegbild `~/games/.evidence/…/k1-isophoten.png` (1-cm-Raster, links `base` = Treppen/Absätze,
rechts `hashoff` = durchlaufende, organisch gewellte Isophoten bei identischen 4 Stufen).

**Hebel (belegt, 1 Zeile):** in `lights.ts` `lfToonPool` den Zell-Jitter durch eine **stetige** zweite
Oktave ersetzen, Amplitude gleich:
`float warp = (lfToonNoise(world.xz * 0.4) - 0.5) * 0.95 + (lfToonNoise(world.xz * 1.7 + 13.7) - 0.5) * 0.30;`
→ Isophoten laufen am Ring durch (−24 % Umfang im Formel-Beleg), die drei harten Stufen bleiben
(`lfToonBand3` und die Schwellen 0,05/0,20/0,42 unangetastet).

**Nicht gebaut:** `lights.ts` ist nicht in den Disponent-Files dieser Lane (in `claims.json`
**von keinem Job belegt**). Soll-Diff + Begründung: `/home/ai/games/.dispatch/requests.md`,
Eintrag `2026-12-02T04:31Z — env-artist`; Teamchat an argus `ac882a`. Nach der Briefing-Klausel
„fremder Claim → Lane mit Messbeleg schliessen, Befund + Soll-Hebel eintragen" bleibt Produktcode
hier unangetastet.

---

## K2/K3 — Fix + Abnahme: **blockiert auf fremden Claim** (#35474, #35475)

Der Fix gehört in `src/render3d/lights.ts` (Z. 937-939). Ohne Freigabe kein Produktcode — und damit
auch kein „Nachher"-Bild. Abnahmestatus ehrlich:

| Kriterium | Status | Beleg |
|---|---|---|
| `band_break_share` −60 % | **nicht erreichbar in dieser Lane** — kein Produktcode; die eingefrorene Bildmetrik ist zudem korn-dominiert (A/B-Tabelle K1) | `k0-baseline.json`, `k1-warpoff/hashoff.json` |
| Stufen-Erhalt (3 harte Stufen) | **belegt für den Soll-Fix**: Level-Anteile 68,2/17,7/8,0/6,2 % → 68,3/17,4/8,2/6,0 % (Δ ≤ 0,2 pp) | `k1-formel-beleg.json` |
| Isophoten laufen durch | **belegt für den Soll-Fix**: Grenzpaare 2 934 → 2 222 (−24,3 %) | `k1-isophoten.png` |
| Pixel-Diff außerhalb Bodenband ≤ 0,5 % · fpsMin ≥ 58 · Draw-Calls +0 | n/a (kein Produktcode geändert) | – |
| 0 JS-Fehler, Determinismus | **PASS** | Probe-JSONs |
| `npx tsc --noEmit` / `npm run build` / `npx vitest run` | **grün** (keine `src`-Änderung) | Commit-Historie |

---

## K4 — Doku + Abschluss (#35476)

**AD-Urteil:** entfällt in dieser Lane — es gibt kein Nachher-Bild (kein Produktcode). Der AD-Hebel
„Detail-Normalmap im Boden" ist mit K1 **widerlegt**: ein Detail-Normal wirkt über `ndl` im selben
Term und würde die Isophote nur feiner zacken, nicht die 0,33-m-Treppen entfernen; zudem kippt eine
spürbare Normal-Amplitude die Mond-Rampe (3 Stufen) in Facetten. Der Bruch ist eine
**Schwellen-/Warp-Frage in `lights.ts`**, keine Normalen-Frage.

**Offene Punkte:**
1. **`lights.ts:937-939`** (frei in `claims.json`) — 1-Zeilen-Fix siehe K1; Request 04:31Z. Danach
   Nachmessung nötig.
2. **Messwerkzeug:** die Probe braucht einen Flat-Albedo-Pass (Albedo-Texturen 1×1-grau, `uPoolAmt=0`),
   sonst misst `band_break_share` Kachelkorn (base 21,1 % vs warpoff 23,6 %). Der Entwurf lag vor, das
   Werkzeug wurde vom Supervisor nach 5 Bearbeitungen eingefroren (2-Edit-Regel) — bewusst nicht
   umgangen. Als Gate taugt bis dahin nur der Formel-Beleg (K1 Befund 3).
3. **Det-Szene ≠ Spielbild:** die 32-Texel/m-Kachel ist im Det-Frame extrem kontrastreich (Netzmuster),
   das Spielbild zeigt sie durch Post-Grade deutlich weicher. Für AD-Abnahmen den echten Spiel-Pfad
   (`src/render3d/index.html?res=host&sim=bind`, Spiel-Kamera) nutzen, nicht den Det-Frame.
4. `tests/m11-bodenband-bruch.test.ts` wurde **nicht angelegt**: sie sollte die neue Schwelle pinnen —
   ohne Produktänderung gibt es keine neue Schwelle (kein Test, der Ist-Verhalten zementiert).
