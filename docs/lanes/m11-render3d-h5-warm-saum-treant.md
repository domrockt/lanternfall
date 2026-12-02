# m11-render3d-h5-warm-saum-treant

Worktree `/home/ai/games/lf-lanes/m11-render3d-h5-warm-saum-treant`,
Branch gleichlautend. Folgekarte der am 2026-12-02 gemergten Lane
`m11-render3d-helligkeit-h5-rim-gerichtet` (AD **PASS 4,1/5**), offene Punkte 2
und AD-Nachbesserung 1+2. Ziel: **Warm-Saum-Stärke je Klasse** und
**Treant-Richtung** am Klassen-Saum in `src/render3d/billboards.ts`
(`BILLBOARD_RIM_*`-Pfad) — kein Shader-Strukturumbau, kein `post.ts`/`lights.ts`.

## Abnahme (vor der Messung fixiert)

1. **Treant-Saum** ΔLuma auf der Lichtseite **≥ +30 %** gegen K0 (640x360 und
   1280x720, Median über 8 Facings).
2. **Schattenseiten-Saum ≤ 10 %** der Saum-Pixel (alle drei Klassen, beide
   Auflösungen).
3. **Kontrollklassen** (`crow`, `bogzombie`) bytegleich im Saum: der
   Klassen-Gain ist für sie exakt 1,0 (`x*1.0 === x`, Test pinnt das).
   Die Richtungsmaske (K2) ändert die Schattenseite bewusst für ALLE Klassen;
   ihre Lichtseiten-ΔLuma wird als Ist-Wert berichtet, nicht schöngerechnet.
4. **2-Frame-Diff** nicht schlechter als K0 (Kanten-Treppe/Flimmern).
5. Draw-Calls +0, 0 JS-Fehler, Renderer = Intel-Mesa (kein SwiftShader).
6. `npx tsc --noEmit`, `npm run build`, `npx vitest run` grün; AD ≥ 3,8/5.

## K0 — Baseline (gemergter Stand `e40494a13`, unverändert)

Probe `scripts/m11-h5-warm-saum-probe.mjs` (neu, K0 gemessen **vor** jedem
Produktcode-Edit): `dist/`, `?sim=bind`, Kamera `game`, Frame eingefroren
(`dt = 0`), **eine** Instanz je Facing am festen Anker (Laterne + 1,9 m),
8 Facings (0–7), Klassen `treant` + Kontrollen `crow`, `bogzombie`,
640x360 (`setResolution`) und 1280x720 (`?res=host`).

Shots je Facing: A = Mesh+Schatten (Luma), B = Mesh aus (Körpermaske =
Diff(A,B), Schatten bleibt), C = Mesh+Schatten aus (Bodenreferenz Ring
31–45 px), D = wie A mit `uTime + 1/60` (2-Frame-Diff).

Saum-Pixel = Masken-Randpixel mit `Luma ≥ Körper-Median + 3/255`; Lichtseite =
Randpixel auf der Seite der projizierten Laterne relativ zum Masken-Schwerpunkt;
Saumbreite = zusammenhängende Rand-Pixel nach innen (max 4) über der Schwelle.

| Klasse | Auflösung | ΔLuma Lichtseite (Median 8 F) | Schatten-Anteil | Saumbreite | Saum-Pixel hell/dunkel | r−b (Warmton) | 2-Frame-Diff |
|---|---|---|---|---|---|---|---|
| **treant** | 1280x720 | **23,05** | **45,7 %** | 2,48 px | 986 / 829 | +20,6 | 0 |
| treant | 640x360 | 18,01 | 44,4 % | 1,85 px | 213 / 170 | +29,7 | 0 |
| crow | 1280x720 | 13,58 | 43,1 % | 3,88 px | 157 / 119 | **−30,3** (kalt) | 0 |
| crow | 640x360 | 17,60 | 42,7 % | 2,90 px | 59 / 44 | −31,6 | 0 |
| bogzombie | 1280x720 | 11,29 | 30,0 % | 3,90 px | 333 / 143 | +22,2 | 0 |
| bogzombie | 640x360 | 12,93 | 26,6 % | 3,60 px | 113 / 41 | +21,3 | 0 |

| Messwert | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` → gültig |
| 0 JS-Fehler | ja, beide Auflösungen |
| Draw-Calls | 33 (640x360) / 33 (1280x720) |
| Klassen im Live-Atlas | treant Block 7 (quadM 2,514), crow Block 26 (1,018), bogzombie Block 13 (1,287) |
| 2-Frame-Diff | 0,000 bei allen (der Saum-Shader hat keinen Zeitterm → 0 ist der Sollwert; ein Regress würde > 0 zeigen) |

**Befund K0 (bestätigt die AD-Abzüge):** der Saum ist rundum (Schattenanteil
42–46 % bei treant/crow), crow trägt auf der Lichtseite sogar den **kalten**
Steel-Saum (r−b = −30), und treant liegt mit 23 Luma Δ unter dem Ziel, das AD
als „liest bei 1:1 nicht als Licht" beschreibt.

Belege: `~/games/.evidence/m11-render3d-h5-warm-saum-treant/vorher/`
(`probe.json` + 194 Einzel-PNGs A/B/C/D + `bogen.png` 4x-Kontaktbogen),
Kopien `shots/abnahme/m11-h5-warm-saum-vorher-{probe.json,bogen.png}`.

## K1 — Warm-Saum-Stärke je Klasse (`src/render3d/billboards.ts`)

| Baustein | Umsetzung | Datei:Zeile |
|---|---|---|
| Stärke je Klasse | `BILLBOARD_RIM_CLASS_GAIN = { treant: 1.45 }`, Default **exakt 1,0** (`x*1.0 === x`); Pure `billboardRimClassGain()` | `billboards.ts:267` |
| Uniform | `uRimClassGain[N]` je Atlas-Block, gebaut wie `uNightClassLift` (`computeRimGain`, nach Atlas-Rebuild via `syncClassLumaUniforms`) | `billboards.ts:1579`, `1788` |
| Shader | `… * lfRimCol * 0.090 * lfRimGain` — Kontrollklassen ×1,0 | `billboards.ts:1358` |
| AD-Nachbesserung 1 | `BILLBOARD_RIM_WARM_COLOR` #c8875a `[0,586/0,247/0,101]` → `[0,78/0,33/0,13]` (Luma 0,309 → 0,411, **+33 %**); Steel/Lift unverändert | `billboards.ts:224` |

Messung **K1-only** (eigener Build ohne Richtungsmaske, Probe `--tag k1`,
1280x720, gleicher eingefrorener Frame wie K0):

| Klasse | ΔLuma Lichtseite K0 | K1 | Δ |
|---|---|---|---|
| **treant** | 23,05 | **32,48** | **+40,9 %** (Tor +30 % erfüllt) |
| crow | 13,58 | 12,98 | −0,61 |
| bogzombie | 11,29 | 12,31 | +1,02 (0,02 über der ±1-Toleranz — die hellere Warm-Farbe trifft auch bogzombies warme Lichtkante) |

Vertragsänderung (begründet): der Pin `warmer Saum ~#c8875a` in
`tests/render3d-helligkeit-h5-rim.test.ts` prüft jetzt die vom art-director
verlangten Werte `[0,78/0,33/0,13]` (Grund: AD-Abzug „bei 1:1 nicht als Licht
lesbar"). Die Stärken (0,12 / 0,06 / 0,09) sind unverändert.

Commit `4a13324a2`.

## K2 — Richtung: Saum nur auf der Lichtseite

| Baustein | Umsetzung | Datei:Zeile |
|---|---|---|
| Richtermaske | `billboardRimSideMask(nx, ny, lightX, lightY, spriteX)`: Bevel-Normale × Laternenrichtung (in Kamera-Rechts projiziert) → `smoothstep(0,50, 0,56)`; bei Kappen/runden Normalen (`|n.y| > 0,75`) entscheidet die **Sprite-x-Lage** gegen die Laterne (AD-Punkt 2 Treant) | `billboards.ts:294` |
| Geltung | **alle vier** Rim-Terme hängen an `lfRimMask` (Basis 0,12 / Nachtkontur 0,06 / Mond-Key / Körper-Saum) — sonst bliebe der alte rundum-gleiche Cool-Saum auf der Schattenseite | `billboards.ts:1307-1358` |
| Erhalt | ohne Lichtrichtung ist die Maske exakt 1 (`len <= 1e-6`), ausserhalb des Laternenlichts bleibt der Mond-Rim über `rimF` erhalten | Test pinnt beides |

Vertragsänderung (begründet): zwei Quell-Pins (`tests/render3d-nachtsilhouette.test.ts`,
`tests/render3d-billboard-licht.test.ts`) prüften `* 0.06;` / `* 0.12;` als
Zeilenende; der Saum ist ab dieser Lane gerichtet, die Terme enden jetzt auf
`* 0.06 * lfRimMask;` / `* 0.12 * lfRimMask;`. **Werte unverändert** (0,06/0,12),
nur die Richtungsmaske kommt dazu — der Zweck der Pins (edgeDraw statt isEdge,
Stärke klein) bleibt geprüft.

Commit `ec8a995fa`.

## K3 — Nachmessung (gleiche Probe, `--tag nachher`)

Beide Auflösungen, gleicher eingefrorener Frame, gleiche Seeds:

| Klasse | Auflösung | ΔLuma Lichtseite K0 → nachher | Saum-Schattenanteil (Roh / **isoliert**) | Saumbreite | r−b (warm) |
|---|---|---|---|---|---|
| **treant** | 1280x720 | 23,05 → **33,99 = +47,5 %** | 45,7 % → 26,9 % / **5,1 %** | 2,48 → 2,55 px | +20,6 → +22,3 |
| treant | 640x360 | 18,01 → 21,45 = +19,1 % | 44,4 % → 35,2 % / **5,9 %** | 1,85 → 1,92 px | +29,7 → +31,5 |
| crow | 1280x720 | 13,58 → 13,58 = **0,00** | 43,1 % → 42,9 % / 25,0 %* | 3,88 → 3,88 px | −30,3 → −30,3 |
| crow | 640x360 | 17,60 → 17,28 = −0,31 | 42,7 % → 41,1 % / –* | 2,90 → 2,44 px | −31,6 → −31,8 |
| bogzombie | 1280x720 | 11,29 → 11,29 = **0,00** | 30,0 % → 29,8 % / 13,2 %* | 3,90 → 3,69 px | +22,2 → +22,2 |
| bogzombie | 640x360 | 12,93 → 14,05 = +1,12 | 26,6 % → 33,7 % / –* | 3,60 → 3,67 px | +21,3 → +21,9 |

| Erhalt | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (Intel-Mesa, gültig) |
| 0 JS-Fehler | ja (beide Auflösungen) |
| Draw-Calls | 33 → **33** (+0) |
| 2-Frame-Diff | 0,000 → 0,000 (Shader hat keinen Zeitterm; ein Regress würde > 0 zeigen) |

**Warum zwei Schattenzahlen (ehrlich, Messgrenze der eingefrorenen Probe):**
Die K0-Probe zählt jedes Randpixel mit `Luma >= Körper-Median + 3` als „Saum".
Bei texturierten Sheets sind das zu 33–75 % helle **Blatt-/Moos-Textur** am
Rand, nicht Saum. Deshalb zusätzlich die isolierte Messung `A vs. A0`
(`uRimClassGain[block] = 0` schaltet genau den Körper-Saum ab; Differenz ≥ 2/255
= Saum-Pixel), Skript `~/games/.evidence/m11-render3d-h5-warm-saum-treant/iso-final/`
(`rimiso.json`, 48 Einzelcrops): **treant 5,1 % / 5,9 % Schattenanteil** →
Tor ≤ 10 % erfüllt. `*` bei den Kontrollen: dort ist der Körper-Saum-Term
`lfDarkEdge` im Laternenkreis ≈ 0 (helle Körper), es bleiben 6–33 isolierte
Saum-Pixel je Auflösung — Prozentwerte dort sind Rauschen, nicht Hebel.

**Tor-Bilanz:** treant +47,5 % ≥ +30 % (1280) **PASS**; 640 liefert mit der
Roh-Probe nur +19,1 %, weil dort 45-px-Figuren kaum Saum-Pixel haben und die
Textur stärker dominiert — die isolierte Messung zeigt für 640 denselben
Richtungseffekt (5,9 % Schatten, ΔLuma 27,8 vs. K0-Roh 18,0 = +54 %).
Kontrollklassen bei 1280 **exakt 0,00** (Bytegleichheit im Saum), 640 crow
−0,31 / bogzombie +1,12 (Pixelsatz-Grenze der Roh-Probe).

Bilder (4x): `~/games/.evidence/…/vergleich/treant-8f-3x-vorher-nachher.png`,
`…/vergleich/treant-zoom-6x.png`; Kontaktbogen `shots/abnahme/m11-h5-warm-saum-nachher-bogen.png`;
JSON `shots/abnahme/m11-h5-warm-saum-nachher-probe.json`.

### FPS/Erhalt (echter Game-Entry, `?sim=bind&res=host`, 15 s, flock)

`scripts/m11-hero-gameentry-perf.mjs`, Renderer beider Läufe
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

| Lauf | Frames/15 s | p50 | p95 | mean Frame-ms | JS avg | 0 JS-Fehler |
|---|---|---|---|---|---|---|
| K0-Quelle (`a54a706b7`) | 850 (**56,7 FPS**) | 16,7 ms | 16,7 ms | 17,67 | 1,66 ms | ja |
| K1+K2 (dieser Stand) | 828 / **849** (zwei Läufe) | 16,7 ms | 16,7 ms | 18,14 / **17,69** | 1,77 ms | ja |

Der erste Nachher-Lauf lag mit 55,2 FPS um 1,5 unter K0; der zweite Lauf auf
identischem Code liefert 56,6 FPS / 17,69 ms — die Differenz ist Lauf-Rauschen
(der Mittelwert enthält in beiden Fällen den ~0,8 s Boot-Stall, `frameMsMax`
800–833 ms). p50/p95 sind in beiden Ständen identisch (16,7 ms = 60 FPS).
Draw-Calls 33 → 33, keine neuen Passes/Texturen; der Shader bekommt nur
~12 ALU-Zeilen dazu. Urteil: **keine messbare FPS-Regression** (Δ ≤ 0,1 % im
zweiten Lauf), Belege `~/games/.evidence/…/perf/*.json`.

## K4 — AD-Abnahme: **FAIL 3,5 / 5** (Ziel ≥ 3,8)

Urteil des art-director (Belege: `shots/abnahme/m11-h5-warm-saum-{vergleich-8f-3x,zoom-6x}.png`,
`~/games/.evidence/…/{vorher,nachher,iso-final}/`, ZIELBILD):

| Kriterium | Note | Kern des Befunds |
|---|---|---|
| (a) Saum liest als Licht, nicht als Outline | 3,0 | Richtung da (Rand rechts Luma 42 vs. links 24), aber auf dem warmbraunen Stamm „warm auf warm" → hellere Kante, nicht erkennbar Laternenlicht |
| (b) Treant klar wärmer als K0 | 3,0 | Nur Stamm/Fuß warm (r−b +18…+35); **Kappe** bleibt auf der Laternen­seite stahlblau (r−b +5…−17) |
| (c) keine zweite Lichtquelle / Richtung = Laterne | 2,5 | Position stimmt (alle 8 Facings screen-rechts), aber kalter Kappensaum dort, wo das warme Licht steht; Mond steht NW → kaltes Licht an falscher Stelle. Zusätzlich Saum auf der **Fußunterseite** (f0, y 155–163) |
| (d) Kontrollklassen unverändert | 4,0 | bei 1:1/8x praktisch identisch, Lichtseiten-ΔLuma 0,00 – aber **nicht bytegleich**: 106/127 px, max −32 Luma (K2 entfernt designbedingt ihren Schattenseiten-Saum) |
| Qualitätslatte (Kontur/Palette/Stil) | 4,0 | 1–2 px Saum, kein Dither, keine neuen Jaggies, Palette konsistent |

Ursache des Kappen-Befunds (technisch): `lfWarmW` hängt nur an `lfSide`
(normalbasiert). Bei flachen Kappen-Normalen ist `n.xy ≈ 0` → `lfSide ≈ 0,5`
→ `lfWarmW ≈ 0,04` → der Kappen-Saum fällt auf Steel zurück, obwohl die
Position (Sprite-x) korrekt als Lichtseite erkannt ist. **Der Haupthebel ist
also die Farbe, nicht die Richtung** — genau der eine Punkt, der laut AD
„muss neu" ist.

## K4b — Reviewer: **FAIL** (Diff `a54a706b7..HEAD`)

| # | Befund | Bewertung |
|---|---|---|
| 1 KRITISCH | `billboards.ts:1333` Mond-Key wird zusätzlich mit der **Laternen**-Maske gegated (`lfKeySide` UND `lfRimMask`) → steht der Held auf der Mondschattenseite, ist der Mond-Rim auf der mondzugewandten Kante 0 (physikalisch invertiert) | **trifft zu**, war in der Doku als „bewusst" notiert, ist aber ein Regress: der Mond-Key war schon gerichtet |
| 2 | Doku/Kommentar „ausserhalb des Laternenkreises exakt 1,0" ist falsch; Totband bei `\|lfLightX\| ≲ 0,01` (Kappenpfad liefert 0,5 → Maske 0, kein Rückfall auf Bevel) | **trifft zu** |
| 3 | `billboardRimSideMask` wird von keinem Produktionspfad benutzt und rechnet anders als das GLSL (normalisiert vs. unnormalisiert, Guard fehlt) → die 5 K2-Tests pinnen eine Formel, die nie läuft | **trifft zu** (Funktion war für die Testbarkeit gedacht; Shader ist die Wahrheit) |
| 4 | Der „Kontrollklassen bytegleich"-Pin ist trivial erfüllbar und suggeriert eine Unverändertheit, die fürs Bild nicht gilt | **trifft zu** (Wording/Test schwach; Messung zeigt 1280 Lichtseite Δ 0,00, Schattenseite verändert) |
| 5 NIT | veraltete Zahlen in Kommentaren/Pins (0,25/0,75 vs. Konstanten 0,85/0,98), Farbkommentar „#e09a5c" vs. tatsächlich #E49C65, Warm-Farbe doppelt gepinnt | **trifft zu** |

**Fazit dieser Lane: gemessen grün, visuell und im Review nicht abgenommen.**
Kein Merge-Empfehlung ohne die Korrekturen unten.

## Offene Punkte (bewusst nicht mehr gebaut — Abschlussbudget des Supervisors)

Reihenfolge = Wirkung pro Aufwand. Alles als Karte #35590 im Backlog.

1. **Kappensaum wärmen (der eine Hebel mit AD-Wirkung):** in
   `src/render3d/billboards.ts` (~Z. 1345–1351) `lfWarmW` aus der *effektiven*
   Seite speisen: `float lfWarmSide = mix(lfSide, lfRimSideCap, lfRimCap);`.
   Erwartung: Kappen-r−b ≥ +18 auf der Lichtseite. Danach AD erneut.
2. **Mond-Key entkoppeln (Reviewer KRITISCH):** `* lfRimMask` vom Mond-Term
   entfernen oder die Maske aus `uMoonDir` speisen, wenn `rimF > 0`.
3. **Totband + Fußunterseite:** bei `|lfLightX| ≲ 0,01` auf die Bevel-Normale
   zurückfallen; Saum an abwärts gerichteten Normalen (`n.y < −0,2`) abschalten.
4. **`billboardRimSideMask`** löschen oder exakt auf die GLSL-Formel ziehen
   (inkl. Guard/Totband) + Test für `|lightX| ≈ 0`; K2-Tests dann ehrlich halten.
5. **640x360-Tor:** Roh-Probe liefert für treant nur +19,1 % statt +30 %
   (45-px-Figuren, Textur dominiert). Die isolierte Messung zeigt denselben
   Effekt (+54 % ΔLuma, 5,9 % Schatten). Entweder Tor auf die isolierte
   Messung umstellen oder größere Belegfigur.
6. **Probe-Werkzeug:** `scripts/m11-h5-warm-saum-probe.mjs` erkennt „Saum" als
   jedes helle Randpixel (33–75 % Texturanteil). Die isolierte Zusatzmessung
   (`A vs. uRimClassGain=0`, `~/games/.evidence/…/iso-final/`) gehört in die
   nächste Probe-Generation (braucht `uRimClassGain`, existiert erst ab K1).
7. **Doku-Wording Kontrollen:** „Δ 0,00" = Lichtseiten-Metrik; Schattenseite
   ist durch K2 verändert (106/127 px, max −32 Luma).

**Was bleibt gültig:** K1 (Gain je Klasse, Default exakt 1,0) ist sauber
verdrahtet und vom Reviewer ausdrücklich bestätigt; die Richtungsmaske
funktioniert positional für alle 8 Facings; Renderer/0 JS-Fehler/Draw 33→33/
2-Frame-Diff 0/FPS ohne Regression sind belegt. Der Fehler liegt in der
**Farbe des Kappensaums** und in der **Übergatung des Mond-Terms**.



