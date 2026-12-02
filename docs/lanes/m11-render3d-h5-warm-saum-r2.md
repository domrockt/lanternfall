# m11-render3d-h5-warm-saum-r2

Worktree `/home/ai/games/lf-lanes/m11-render3d-h5-warm-saum-r2`, Branch gleichlautend.
Recovery-Lane zur blocked-Vorlane `m11-render3d-h5-warm-saum-treant` (Branch-Tip
`e6195e21f`, AD **3,5/5 FAIL**, Reviewer **FAIL**). Ziel: den gültigen Kern (K1
Klassen-Gain, positionale Richtungsmaske) behalten, die belegten Fehler
(**Kappensaum bleibt stahlblau**, **Mond-Term übergated**, **Saum auf der
Fußunterseite**, **reine Maskenfunktion ≠ GLSL**) beheben und das AD-Tor
**≥ 4,0/5** ehrlich erreichen. Kein Shader-Strukturumbau, kein `post.ts`/`lights.ts`.

Board-Karten (reservierter Block #36233–#36252): #36233 K0, #36234 K1,
#36235 K2, #36236 K3, #36237 K4.

## Abnahme (VOR der Messung fixiert)

1. **Treant-Saum liest als warmes Laternenlicht** auf der Lichtseite:
   isolierte Messung (`A` vs. `A0`, `uRimClassGain[block]=0`) **ΔLuma ≥ +30 %**
   gegen diese Baseline, `r−b ≥ +18` (median über 8 Facings), 1280x720 **und**
   640x360.
2. **Schattenseiten-Saum ≤ 10 %** der isolierten Saum-Pixel (treant, beide
   Auflösungen). Die Roh-Probe (`Randpixel ≥ Körper-Median + 3/255`) wird
   weiter berichtet, ist aber als **Werkzeug-Grenze** dokumentiert (Textur
   dominiert bei 45–57-px-Figuren), siehe K3.
3. **Kontrollklassen** `crow`, `bogzombie`: Klassen-Gain bleibt exakt 1,0
   (`x*1.0 === x`, Test), Lichtseiten-ΔLuma |Δ| ≤ 1 gegen Baseline.
4. **Kein Saum auf abwärts gerichteten Normalen** (`n.y < −0,2`, Fußunterseite);
   Mond-Key nicht mehr an der Laternen-Maske (Reviewer-Punkt 1).
5. 2-Frame-Diff ≤ Baseline, Draw-Calls +0, 0 JS-Fehler, Renderer Intel-Mesa
   (kein SwiftShader).
6. `npx tsc --noEmit`, `npm run build`, `npx vitest run` grün; **AD ≥ 4,0/5**
   auf 8 Facings + 6x-Zoom gegen ZIELBILD.

## K0 — Branch-Recovery + saubere Baseline (#36233)

Recovery: `git reset --hard e6195e21f`, `git rebase main` (Konflikt nur
`.opencode/board.json` → **main-Stand** genommen, `-X ours`; Produktdateien des
Branches unverändert). Ergebnis: 9 Treant-Commits linear auf `main` (`c438c1a8a`),
`e6195e21f`-Inhalt vollständig. Build/tsc + die vier Vertragsdateien grün
(`npx vitest run tests/m11-h5-warm-saum.test.ts tests/render3d-billboard-licht.test.ts
tests/render3d-helligkeit-h5-rim.test.ts tests/render3d-nachtsilhouette.test.ts`
→ 50/50). **Kein Produktcode-Edit vor dieser Messung.**

### Messaufbau (unverändert zur Vorlane, zwei Werkzeuge)

- **Roh-Probe** `scripts/m11-h5-warm-saum-probe.mjs --tag r2-vorher`:
  `dist/`, `?sim=bind`, Kamera `game`, Frame eingefroren (`dt = 0`), **eine**
  Instanz je Facing am Anker (Laterne + 1,9 m), 8 Facings, Klassen
  `treant`+`crow`+`bogzombie`, 640x360 (`setResolution`) und 1280x720
  (`?res=host`). Saum = Randpixel mit `Luma ≥ Körper-Median + 3/255`.
- **Isolierte Messung** `~/games/.evidence/m11-render3d-h5-warm-saum-r2/iso/iso-probe.mjs`
  (Werkzeug, kein Deliverable): Shot `A` (Live-`uRimClassGain`) vs. `A0`
  (`uRimClassGain[block]=0`), Differenz ≥ 2/255 = genau der Körper-Saum
  (im Laternenkreis ist `rimF = 0`, alle anderen Rim-Terme sind dort 0).
  Lichtseite = Iso-Pixel auf der Seite der projizierten Laterne relativ zum
  Iso-Schwerpunkt.

### Baseline (Treant-Stand `e6195e21f`, rebased)

| Klasse | Auflösung | Roh ΔLuma Licht | Roh Schatten-Anteil | **Iso ΔLuma Licht** | **Iso Schatten-Anteil** | Iso L/S px | r−b | Höhe | 2-Frame-Diff |
|---|---|---|---|---|---|---|---|---|---|
| **treant** | 1280x720 | 30,28 | 30,2 % | **35,19** | **57,9 %** | 1545 / 2124 | +21,9 | 113 px | 0 |
| **treant** | 640x360 | 16,25 | 39,2 % | **35,02** | **57,7 %** | 394 / 538 | +32,8 | 56,6 px | 0 |
| crow | 1280x720 | 11,42 | 45,0 % | 17,28 | 49,2 % | 267 / 259 | −28,4 | 43 px | 0 |
| crow | 640x360 | 19,84 | 54,4 % | 17,26 | 49,0 % | 74 / 71 | −32,1 | 22 px | 0 |
| bogzombie | 1280x720 | 11,99 | 31,9 % | 22,98 | 47,2 % | 254 / 227 | +21,2 | 56 px | 0 |
| bogzombie | 640x360 | 9,31 | 28,8 % | 23,95 | 44,4 % | 75 / 60 | +21,0 | 28 px | 0 |

| Erhalt | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` → gültig |
| 0 JS-Fehler | ja, beide Auflösungen |
| Draw-Calls | 33 (640x360) / 34 (1280x720) |
| 2-Frame-Diff | 0,000 (Shader ohne Zeitterm; Regress würde > 0 zeigen) |

### Befund K0 (neu, präziser als die Vorlane)

- **Die Richtungsmaske greift bei treant praktisch nicht:** isoliert liegt der
  Schattenanteil bei **57,9 % / 57,7 %** (Vorlane behauptete 5,1 % / 5,9 %; der
  Unterschied ist die Messdefinition – dort wurden nur „helle" Randpixel
  gezählt, hier das komplette Gain-Footprint). 2124 von 3669 Saum-Pixeln bei
  1280 sitzen auf der Schattenseite; auch die Roh-Probe sieht 30 % (1280) /
  39 % (640).
- **Ursache im Shader (Datei:Zeile):** `src/render3d/billboards.ts:1316`
  `lfRimCap = 1.0 - smoothstep(LO, HI, abs(n.y))` ist **invertiert** – bei
  Seitenkanten (`|n.y| ≈ 0`) ist `lfRimCap = 1`, dort entscheidet also die
  positionale `vUv.x`-Regel (Z. 1317) statt der Bevel-Normale; deren Umschlag
  liegt bei `vUv.x = 0,5` (Zellmitte) und lässt ~40 % der Schattenkante stehen.
- **Richtung per Pixel statt per Instanz:** `d = uLantern − vWorld` (Z. 1218)
  läuft über das ganze Billboard-Quadrat; dadurch kippt `lfLightX` von der
  linken zur rechten Kante, die Normalseite wird unscharf.
- Kappenfarbe: `lfWarmW` hängt nur an `lfSide` (Z. 1345), Kappen mit
  `n.xy ≈ 0` landen bei 0,04 → Stahl-Saum (AD-Punkt b/c).
- Mond-Key (Z. 1333) ist zusätzlich mit `lfRimMask` (Laterne) gated
  (Reviewer-Punkt 1, KRITISCH).

Belege: `shots/abnahme/m11-h5-warm-saum-r2-before.json` (Roh-Probe),
`shots/abnahme/m11-h5-warm-saum-r2-iso-before.json` (isoliert),
Bogen `shots/abnahme/m11-h5-warm-saum-r2-vorher-bogen.png`; Roh-PNGs/Crops unter
`~/games/.evidence/m11-render3d-h5-warm-saum-r2/{r2-vorher,iso/r2-vorher}/`.
