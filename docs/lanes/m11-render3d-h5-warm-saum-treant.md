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
