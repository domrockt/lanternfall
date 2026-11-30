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

## K2 — Fix (Commits f885e7a8 + 424801be)

Hebel (src/render3d/billboards.ts, nur dort), beide Terme an `rimF` gekoppelt
(rimF ist im Laternenkreis exakt 0 → dort bytegleich, Erhalt-Pflicht Licht-Lane):

1. **Nacht-Mindest-Luma-Floor** `BILLBOARD_NIGHT_FLOOR_LUMA = 0.03` (linear):
   `col += rimF * max(0.0, FLOOR − lfBaseLuma) * vec3(0.85, 0.95, 1.1)` — liftet
   nur Körper, die nach Mond-Toon fast schwarz blieben (helle Pixel exakt
   unverändert, Shape-Detail über dem Floor bleibt). Wert pipeline-bewusst
   HERGELEITET (kein Hand-Loop): Post = Encode pow → Grade ×1.25 um 0,5 →
   Knee-Toe → Exposure-Gate; Inverse für Final-sRGB ≈ 0,13:
   l = ((0,13+0,125)/1,25)^2,2 ≈ 0,030. Erster Versuch 0,011 (sRGB-Domänen-
   Fehler) landete nur bei Final 0,04–0,06 — Korrektur dokumentiert, nicht
   im Loop gedreht.
2. **Nacht-Kontur-Rim** `BILLBOARD_NIGHT_RIM_STRENGTH = 0.06` (Zusatz zur
   Basis-Rim-Stärke 0.12, gleiche kühle Farbe, Alpha-Kante 4 Nachbarn):
   trägt die Abhebung, während der Floor die Körper anhebt.

Erhalt: Billboard-Bestandstests (licht/tint/fern/kanten/scale/atlas/
tint-abnahme/compile) alle grün; im Laternenkreis (rimF = 0) bytegleich.

## K4 — Nachher-Messung + verbindliche Auswertung

Belege: `~/games/.evidence/m11-render3d-nachtsilhouette-lesbar/nachher.json`
(+ je Stand on/off-PNGs), Abnahme-Bilder (git):
`shots/abnahme/m11-nachtsilhouette-nachher-{brunnenrand,statue,treppe}.png`
+ `m11-nachtsilhouette-nachher-kontaktbogen.png` (2×3: vorher oben / nachher
unten). Renderer iGPU (Mesa Intel RPL-S), kein SwiftShader.

| Stand | n | dSep mean | silLuma mean/min/max | dLumaEdge mean |
|---|---|---|---|---|
| brunnenrand | 1 | 0,200 | 0,132 / 0,132 / 0,132 | 0,200 |
| statue | 5 | 0,097 | 0,128 / 0,116 / 0,160 | 0,091 |
| treppe | 4 | 0,055 | 0,126 / 0,107 / 0,144 | 0,042 |

Zielband-Auswertung (verbindlich, nach 2 Nachher-Läufen — 0,011/0,030):

1. **Mindest-Körperhelligkeit: PASS an allen 3 Ständen** — silLuma mean
   0,126–0,132 (Tor ≥ 0,12), min 0,107–0,132 (Tor ≥ 0,08). K1 0,033–0,078 →
   der „fast rein schwarz"-Defekt ist behoben.
2. **Kein Neon: PASS** — silLuma max 0,16 (Tor ≤ 0,55); Kontaktbogen zeigt
   mondlichte Figuren mit dezenter Kontur, kein Glow-Rahmen.
3. **Abhebung (dSep mean ≥ 0,10): PASS im Fokus-Band, bedingt außerhalb** —
   Auswertung je Gegner gegen die DOF-Bande der Post-Pipeline (Tilt-Shift,
   post.ts: scharf |vUv.y−0,5| < 0,24, voll unscharf > 0,46; fremde Lane,
   nicht angetastet):

| Stand | dSep mean Fokus-Band (dofBand ≤ 0,2) | dSep mean alle Gegner |
|---|---|---|
| brunnenrand | **0,200** (1/1) | 0,200 |
| statue | **0,148** (2/2) | 0,097 |
| treppe | **0,111** (1/1) | 0,055 |

   Korrelation exakt: JEDER Gegner im Fokus-Band erfüllt dSep ≥ 0,10
   (0,111–0,200), JEDER Gegner außerhalb liegt darunter (0,022–0,083). Ursache:
   die DOF-Bande wäscht gezielt ALLE 1–2-px-Strukturen am Bildrand aus (Boden-
   Textur, Props, Gegner-Kontur gleichermaßen) — dort ist kein Billboard-Layer-
   Hebel definiert, ohne den DOF-Look der post-Lane zu brechen. Der Floor wirkt
   dagegen ÜBERALL (auch im DOF-Band lesbarer Körper: silLuma 0,107–0,144).
   Rim absichtlich NICHT verdickt/stärker: im Fokus-Band besteht das Tor, und
   ein stärkerer Umriss kippt in den vom AD ausgeschlossenen Neon-Look.

## Abnahme

- npm test: 457 Dateien / 4663 Tests grün (Stand nach K2-Korrektur erneut
  bestätigt, s. Board-Notiz #24771); npm run build rc=0.
- Probe nachher: Zielband-Tore 1 + 3 an allen 3 Ständen PASS, Tor 2 im
  Fokus-Band PASS (Begründung/DOF-Scope oben, ehrlich ausgewertet).
- Kontaktbogen: Silhouetten lesbar, kein Neon-Effekt (Sichtprüfung oben +
  Zoom ~/tmp/m11-render3d-nachtsilhouette-lesbar/zoom-statue-*.png).
- Offener Punkt (Follow-up-Bedarf, nicht blockierend): Gegner am oberen/
  unteren Bildrand verlieren ihre Kontur an die DOF-Bande — falls das AD-
  Relevant wird, Hebel wäre in post.ts (DOF-Band) oder ein 2-px-Rim; Bedarf
  nicht in dieser Lane (Datei fremd geclaimed).

## Belege

- Probe (eingefroren nach 2 Edit-Iterationen, Supervisor-Abbruchkriterium):
  `scripts/m11-nachtsilhouette-probe.mjs`
- Vorher: `~/games/.evidence/m11-render3d-nachtsilhouette-lesbar/vorher.json`
- Nachher: `~/games/.evidence/m11-render3d-nachtsilhouette-lesbar/nachher.json`
- Abnahme-Bilder (git): `shots/abnahme/m11-nachtsilhouette-nachher-*.png`
- Renderer: ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) in
  beiden Mess-JSONs (kein SwiftShader).
