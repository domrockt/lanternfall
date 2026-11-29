# Lane m11-render3d-tuerkis-irrlichter

Türkis-Leuchtakzente (Irrlichter) als dritte Akzentfarbe — größte messbare Zielbild-Farblücke (Wissen/Zielbild-Umsetzung.md F6/F10, Messung F2: türkis Spiel 0 % vs. ZIELBILD 8,39 %, Korridor 3–12 %). Umsetzung als additive Emissive-Punkte in der Detail-Ebene (`src/render3d/details.ts`), Muster makeFireflies/fireflyDrift/fireflyGlow.

## Karten

| Karte | Commit | Inhalt |
|---|---|---|
| K1 Befund + Pin | `ebe3f9b1` | Probe `scripts/m11-tuerkis-akzente-probe.mjs` + Vorher-Messung 0 % + Farbpin (Hue 165–200°, sat ≥ 0.25, val ≥ 50; ZIELBILD 8,39 %) |
| K2 Irrlichter | `a79116a8` | `makeWisps()` im Firefly-Muster: 60 additive türkis Punkte, Wasser-/Senken-Cluster, Nacht-Tor, Tests (7 Pins) |
| K3 Toon/Größe | `a7a075c5` | Toon-3-Stufen, sRGB-Intensität, weicher Halo, flache Türkis-Farbe, Frame-nahe Picks (9 Pins) |
| K4 Nachmessen + Doku | (dieser Commit) | Nachher-Gate + Abnahme-Shots + diese Datei + `.lane-done` |

## Gepinnte türkis-Definition (K1, an ZIELBILD verifiziert)

- türkis-Pixel = HSV-Hue **165–200°**, Sättigung ≥ 0.25, Value ≥ 50; Anteil der Bildfläche in %.
- Am ZIELBILD: **8,39 %** (Peak-Analyse: Hue 190–210° = kalte Mondluft, türkis-Akzent 165–200°).
- Irrlicht-Farbe (`wispTint`): Hue **171–173°** — mitten in der Familie (K3: flache Farbe, siehe Befunde).

## Ist → Ziel → Nachher

Belege: `~/games/.evidence/m11-render3d-tuerkis-irrlichter/tuerkis-{before,k2,k3,after}.json` (+ PNGs), Probe:
`node scripts/m11-tuerkis-akzente-probe.mjs --label before|after --gate [--shots shots/abnahme]` (ohne flock — keine FPS-Messung).
**Mess-Frame:** welt-feste ground-Referenz-Kamera (ZIELBILD-Frame der boden-licht-Lane, `CAM_SETUP.ground`) — deterministisch. Der „game“-Shot folgt der bind-Sim (Spieler startet (64,64), wandert) und ist NICHT als Mess-Frame geeignet (K2-Befund).

| Metrik | Vorher (K1) | Nachher (K4-Gate) | Zielband |
|---|---|---|---|
| türkis-Anteil Bildfläche | **0 %** (4 px) | **0,71 %** (6557 px) | Korridor 3–12 % (ZIELBILD 8,39 %) |
| Türkis-Mean | `#37454c` (vorher-Rest) | `#31544f` (teal) | Hue 165–200° |
| Irrlichter im DetailLayer | 0 | 60 (`countsByKind["wisp"]`) | 30–60 |
| Nacht-Tor | — | 1 = Nacht, 0 = Dawn (`wispNightK`, SSOT daynight.ts) | nur im Dunkeln sichtbar |
| JS-Fehler / Renderer | 0 / Mesa Intel RPL-S | 0 / Mesa Intel RPL-S | Pflicht erfült |

Gate: `clearly-above-zero` PASS (0,71 % > 0,5 %, Vorher ~0 %) · `corridor-3-12` **FAIL** (0,71 % < 3 %) — ehrlich dokumentiert, siehe „Offen“.

## Umsetzung (K2/K3-Hebel)

1. **Platzierung (`makeWisps`, deterministisch):** ~50 % auf Wasserzellen (Teich-Cluster), Rest in Senken (`heightNearest` < 0.22); 50 % der Punkte frame-nah am ZIELBILD-Referenz-Frame (`WISP_VIEW_CENTER` = (52.8, 57.6), gierig nach Distanz, Mindest-Abstand 1.5 m gegen Klumpen), Rest hash-streut über die Welt. Auswahl hash-sortiert (kein Scan-Bias).
2. **Bewegung:** langsame Lissajous-Drift ≤ ~0.7 m (`wispDrift`), Puls mit Boden 0.45 (`wispGlow`/`WISP_FLOOR`), Toon-3-Stufen (`wispToonK` — aufflammend, nicht weich).
3. **Farbe (K3-Befund):** FLACHE türkis-Farbe (`wispTint`, Hue 171–173°) statt Produkt mit dem warm-gelblichen Glow-Sprite-RGB (das verschob den Hue auf 156–166 = GRÜN). Sprite liefert nur Form/Alpha (sqrt-Kurve → weicher Halo), Intensität im sRGB-Raum (`toLinear(teal * vGlow * vNight)` — sonst war der Puls-Boden perceptuell 0,3^2,2 ≈ 0,07).
4. **Nacht-Tor:** `vNight = 1 − smoothstep(1740, 1800, uTime)` (SSOT `daynight.ts`, Spiegel `wispNightK`) — zur Dämmerung blendet die dritte Akzentfarbe aus.
5. **Kern/Halo:** Kante 0.8·scale (Kern ~0.14 m = Punktanmutung, weicher Halo liest sich als Leuchten — art-director-Kriterium erfüllt, Sichtprüfung ground-Shot).

## Kontrolleure

- **vfx-check K2: PASS** (Auflage an K3: Sichtbarkeit — adressiert über Frame-nahe Picks/Helligkeit; Beleg im Board #19748).
- **reviewer K4: PASS** (Lane-Grenzen ✔, Rein/Determinismus/Allokationsfrei ✔, Shader-Spiegel ✔, 9/9 Tests + tsc rc=0 ✔; „sollte“-Fund `round()` = kein GLSL-ES-1.00-Builtin → `floor(k*2+0.5)/2` gefixt, Android-Ziel; nits: Hash-Konsistenz/Kommentar präzisiert, `gameShot`-Benennung offengelassen).
- 350 Test-Files / 3735 Tests grün, `tsc --noEmit` rc=0, `npm run build` rc=0 (je Karte).

## Offen (Folge-Karten, hier bewusst NICHT umgesetzt — Lane-Grenzen)

1. **Türkis-Anteil Richtung Korridor 3–12 %:** Der Rest des ZIELBILD-Anteils kommt aus dem **Leuchtpilz-Glow** (große weiche türkis Fläche) — `props.ts`/`propsGltf.ts` waren in dieser Lane gesperrt (Disponent). Folge-Karte: türkis Emissive-Tönung der Leuchtpilz-GLBs (props-Lane) + ggf. türkis Teich-Glow (water.ts).
2. **Kleine türkis Punktlichter** (`lights.ts` gesperrt, laufender Merge-Job): Irrlichter als echte Lichtquellen im Nahbereich — Muster `selectFireflyLights`.
3. **Spielersicht (bind-Sim):** die Sim startet (64,64) und wandert; die welt-fixen Cluster garantieren keine Sicht aus jeder Spielerposition. Die dynamischen Punktlichter (Punkt 2) lösen das spielerseitig.
4. **Mess-Frame-Konvention:** türkis-Korridor künftig auf dem welt-festen ground-Frame messen (deterministisch); „game“-Shot nur als Zusatz-Blick.
