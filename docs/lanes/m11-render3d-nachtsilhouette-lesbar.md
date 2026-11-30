# Lane m11-render3d-nachtsilhouette-lesbar

Anlass: AD-Recheck m11-render3d-wisp-nah-ruinen-recheck K3 (docs/lanes/
m11-render3d-wisp-nah-ruinen-recheck.md, Punkt 2): Feind-Nachtsilhouetten sind
fast rein schwarz (Fund am Brunnenrand; Reklassifizierung: Sim-Gegner auf der
Billboard-/Atlas-Schicht, kein Wisp-Defekt). Diese Lane macht die Silhouetten
bei Nacht lesbar — ohne Neon-Effekt, ohne Anfassen der Vorgänger-Bands
(sprites-shadow, billboard-licht, billboard-tint).

Karten: #24768 K1 Vorher · #24769 K2 Fix · #24770 K3 Tests · #24771 K4 Nachher.
Dateien (Disponent): src/render3d/billboards.ts, tests/render3d-nachtsilhouette.test.ts,
docs/lanes/…, shots/abnahme/m11-nachtsilhouette-*.png.

## Methode (Probe, beide Messungen identisch)

`scripts/m11-nachtsilhouette-probe.mjs` (neu, Muster m11-billboard-tint-probe):
Mock-Entry `?res=host&mock=1` (Seed fix 1357), Spiel-Kamera `game` am Stand
(`sight.setPose`), A/B im selben Lauf: Shot A normal, Shot B mit
`__lf3dBillboards.mesh/shadows.visible = false` → Differenzmaske = exakt
Feind-Silhouette (+Kontaktschatten). Je mondlit-Gegner (Distanz zum Stand
≥ 3,5 m — im Laternenband 2,45 m gilt das Band der Licht-Lane) aus der Maske:

- Luma = (0.2126 R + 0.7152 G + 0.0722 B)/255, Chroma = (max−min)/255 (sRGB)
- dLuma = |meanLuma(Sil) − meanLuma(Ring 31..45 px)| (Körper-Differenz)
- dLumaEdge = |P90-Luma(Sil) − meanLuma(Ring)| (Kontur-Differenz; ein Nacht-Rim
  hebt Kanten-Pixel → P90 statt Mean)
- dChroma = |meanChroma(Sil) − meanChroma(Ring)|
- **dSep = max(dLuma, dChroma, dLumaEdge) — ZIELMETRIK** (Abhebung in Luma ODER
  Chroma ODER Kontur)

Stände (3, gepinnt, aus dem deterministischen `ruinAnchors`-Hook):
brunnenrand (ruin_well — AD-Fundort), statue (ruin_statue), treppe (ruin_stairs).
Keine FPS-/Zeit-Messung → ohne flock. Renderer: Mesa Intel(R) Graphics (RPL-S),
kein SwiftShader.

Hinweis Messvariation: Gegner driften in Echtzeit, deshalb variiert die Anzahl
gemessener Gegner je Lauf leicht (K1 Lauf A: 7/7/6, Lauf B/freeze: 3/7/6);
die Stand-Aggregate (mean/min über die gemessenen Gegner) sind stabil.

## K1 — Vorher-Messung (#24768, Commit: probe + dieser Stand)

Belege: `~/games/.evidence/m11-render3d-nachtsilhouette-lesbar/vorher.json`
(+ je Stand `nachtsilhouette-vorher-<stand>-on/off.png`).

Freeze-Lauf (verbindlich):

| Stand | n | dLuma mean/min | dLumaEdge mean/min | dSep mean/min | silLuma mean/min/max |
|---|---|---|---|---|---|
| brunnenrand | 1 | 0,080 / 0,080 | 0,140 / 0,140 | 0,140 / 0,140 | 0,033 / 0,033 / 0,033 |
| statue | 7 | 0,106 / 0,024 | 0,059 / 0,015 | 0,111 / 0,064 | 0,078 / 0,053 / 0,170 |
| treppe | 6 | 0,108 / 0,083 | 0,066 / 0,026 | 0,112 / 0,083 | 0,065 / 0,052 / 0,089 |

(Frühere Fenster-Metrik-Läufe — Silhouetten-Fenster statt Komponente — zeigten
dasselbe Bild: sil 0,02–0,09 gegen BG 0,15–0,28. Die Komponenten-Metrik ist
seit diesem Freeze SSOT; Gegner driften in Echtzeit, n variiert leicht je Lauf.)

Befund (Quantifizierung des AD-Funds):

1. **„Fast rein schwarz" bestätigt:** Silhouetten-Luma der Körper liegt bei
   0,033–0,078 (mean je Stand) — der Hintergrund (Ring) liegt bei
   0,15–0,28. Die Feinde lesen als schwarze Löcher, nicht als Figuren.
2. Die Abhebung (dSep 0,11–0,14 mean) kommt fast nur aus dem Luma-Unterschied
   „dunkler als BG" — ein schwarzer Fleck auf hellem Grund. Das AD-Manko ist
   nicht die Abhebung, sondern die absolute Körperhelligkeit.
3. dLumaEdge (Kontur-P90) 0,06–0,14: der existierende Rim (BILLBOARD_RIM_STRENGTH
   0,12, nur außerhalb des Laternenkreises) trägt die Kontur nur ansatzweise.

## Zielband (K4, VOR dem Fix festgelegt, aus K1 begründet)

1. **Mindest-Körperhelligkeit (Kern-Defekt):** silLuma **mean je Stand ≥ 0,12**
   und **min je Stand ≥ 0,08** (K1: 0,033–0,078 mean, min 0,033 — klarer Sprung).
2. **Abhebung halten:** dSep **mean je Stand ≥ 0,10** (K1-Ist 0,140/0,111/0,112 —
   der Fix darf die Silhouetten nicht in den Hintergrund hineinwaschen; gegen
   BG 0,15–0,28 MUSS die Kontur (dLumaEdge) einen Teil der Abhebung tragen —
   der Nacht-Kontur-Rim ist also Pflichtteil des Fixes).
3. **Kein Neon-Effekt:** silLuma **max je Stand ≤ 0,55** (K1 max 0,170; ein
   moonlit-lifteter Körper mit Kontur-Rim liegt darunter, Neon nicht) + Sicht-
   prüfung Kontaktbogen.

## K2 — Fix (in Arbeit)

Hebel (src/render3d/billboards.ts, nur dort): Mindest-Luma-Floor der Albedo bei
Nacht + dezenter Nacht-Kontur-Rim, beide an `rimF` gekoppelt (nur außerhalb des
Lanternkreises → im Laternenband bytegleich, Erhalt-Pflicht Licht-Lane).
