# Lane m11-render3d-sprites-shadow-fix

Bedarf (requests.md, Lane m11-render3d-billboard-licht-zielbild K2, Beleg
`~/games/.evidence/m11-render3d-billboard-licht-zielbild/billboard-licht-after.json`):
`makeShadowTexture` (src/render3d/sprites.ts:953) hat im Zentrum Alpha 0,55 —
auf near-schwarzem Moorgrund sind Kontaktschatten unter dunklen Gegnern unlesbar.

## Merge-Abhängigkeit

`merge-m11-render3d-atlas-compress` war bei Start bereits in main
(`0aa0f03e Merge branch 'm11-render3d-atlas-compress'`, `sprites.ts` enthält den
Atlas-Code). Kein Blockier-Wait nötig.

## K1 — Befund + Vorher-Messung (#20487)

Messung (EINE Vorher-Messung, Probe-Skript wird erst in K4 fertiggestellt/gecommittet;
Muster m11-billboard-licht-probe.mjs, nur gelesen): Szene: 5 dunkle Gegner-Kandidaten
(mudling, ghoul, wolf, spider, golem) in einer Reihe bei z=4.5, x=-4.4…+4.4 — alle
≥ 4,5 m zur Laterne, also außerhalb des Boden-Lichtkreises (R=2,45), nur Mondlicht
auf Moor (seed 1234, `dominantBiome = moor` an allen 5 Positionen, in der Probe
verifiziert). Renderer: Mesa Intel RPL-S (iGPU, kein SwiftShader).

Belege: `~/games/.evidence/m11-render3d-sprites-shadow-fix/sprites-shadow-before.{json,png}`
(game, nah, crop-4x).

Vorher-Messung (game-Distanz, Schattenband unter den Füssen, with/without-Differenz):

| Typ | Körper-Luma | Boden-Luma | Schatten-Luma | Δ (abs) | rel. Kontrast |
|---|---|---|---|---|---|
| ghoul | 75,7 | 16,4 | 7,5 | 8,9 | 54,1 % |
| golem | 61,5 | 21,6 | 12,1 | 9,5 | 44,1 % |
| mudling | — | 18,0 | 10,5 | 7,5 | 41,8 % |
| **wolf** | **0,2** | — | — | **kein Schattenband messbar** | — |
| **spider** | 51,7 | — | — | **kein Schattenband messbar** | — |

Interpretation:
- Dort, wo die Kontakt-Ellipse sichtbar ist, beträgt das absolute Luma-Delta
  nur **7,5–9,5 / 255** auf Boden-Luma 16–25 (near-schwarz). Das ist der im
  Bedarf genannte Effekt: technisch vorhanden, visuell kaum lesbar — besonders
  unter dunklen Figuresilhouetten.
- **Wolf (dunkelster Typ, Körper-Luma 0,2 — „Schattenwolf") und Spinne haben
  GAR KEINEN sichtbaren Kontaktschatten** (Luma-Profil mit/ohne Schatten
  identisch, ±48 px unter den Füssen). Ausgeschlossen wurden Terrain-Lift
  (Lift 0,03–0,08 m, golem sichtbar bei lift 0,03) und Biom. Ursache liegt in
  src/render3d/billboards.ts (Schatten-Instanz/Ellipse je Klasse) — **fremde
  Datei**, Fix-Bedarf in `~/games/.dispatch/requests.md` gemeldet (zusammen
  mit dem doppelten `uniform float uBlocks;` in BILLBOARD_FRAG, s. u.).

### Nebenfunde (nicht diese Lane, gemeldet)

1. **BILLBOARD_FRAG kompiliert nicht auf main:** doppeltes
   `uniform float uBlocks;` (billboards.ts, eingefügt in 82ff74a2 der Lane
   m11-render3d-billboard-licht-zielbild) → `uBlocks : redefinition`,
   Billboards unsichtbar. Die Probe dedupliziert die Zeile zur Laufzeit
   (dokumentierter Workaround, `shaderWorkaround: true` im JSON). Fix-Bedarf
   in `~/games/.dispatch/requests.md`.
2. Wolf/Spinne ohne Kontaktschatten (s. o.), gleiche Request-Zeile.

## Zielkorridor (VOR dem Fix festgelegt)

Sichtbares Schattenband auf Moorgrund, Mondlicht:
- **abs Luma-Delta ≥ 12 / 255** (vorher 7,5–9,5) UND rel. Kontrast ≥ 30 %,
- weiche Falloff-Kurve erhalten (monoton, Rand == 0 — kein Neon-Ring),
- gepinnt in tests/render3d-sprites-shadow.test.ts (K3).

## K2 — Fix Zentral-Alpha (#20488)

`makeShadowTexture` (nur src/render3d/sprites.ts geändert): Alpha-Kurve als reine
Funktion `shadowAlphaCurve(t)` extrahiert (testbar, node-env hat kein Canvas) und
zweistufig angehoben:

| Stufe | Zentrum | Mid (t=0,6) | Ergebnis (Post-Pipeline, Moor/Mondlicht) |
|---|---|---|---|
| vorher | 0,55 | 0,3 | abs 7,5–9,5 / rel 42–54 % |
| 1 (0,75/0,4) | 0,75 | 0,4 | abs 9,3–10,9 / rel 51–60 % |
| 2 (0,9/0,5, verbindlich) | 0,9 | 0,5 | abs 10–12,6 / rel 56–72 % |

Begründung Stufe 2: der Post-Pipeline komprimiert Dunkelwerte — die 1,35×-Alpha-
Anhebung der Stufe 1 kam post-pipeline nur als ~1,1× an. Stufe 2 skaliert das
effektive Band-Alpha ×1,3 (letzte erlaubte Wiederholung laut Lane-Regel, danach
verbindlich ausgewertet — kein weiteres Drehen).

Verbindliche Auswertung gegen den in K1 festgelegten Korridor:
- **rel. Kontrast ≥ 30 %: erreicht** — mudling 56,5 %, ghoul 71,7 %, golem 65,8 %.
- **abs Δ ≥ 12/255: golem 12,6 erreicht**; ghoul 11,1 und mudling 10,0 knapp
  verfehlt (−1 bis −2/255). Beide liegen bei Boden-Luma ≤ 17,7 — mit Alpha ≤ 1
  ist dort das Max-Delta begrenzt; weitere Alpha-Anhebung würde den weichen
  Falloff/Bildlook gefährden (Neon-Ring-Risiko). Abnahme-Urteil → K4 art-director.
- Falloff weich erhalten: Kurve monoton fallend, Rand == 0 (gepinnt in K3).

Belege: `~/games/.evidence/m11-render3d-sprites-shadow-fix/sprites-shadow-after.{json,png}`.

## K3 — Test (#20489)

`tests/render3d-sprites-shadow.test.ts` (node-env, kein Canvas nötig) pinnt die
reine Funktion `shadowAlphaCurve(t)` aus `src/render3d/sprites.ts` — dieselbe
Funktion, die `makeShadowTexture` verwendet (keine driftende Kopie):

- Zentrum (t=0) Alpha 0.9, Mid (t=0.6) Alpha 0.5 (über Vorher 0.55/0.3),
- monoton fallender Falloff für t in [0,1],
- Rand (t=1) == 0,
- lineare Interpolation wie der Canvas-Gradient, Klemme außerhalb [0,1].

Ergebnis: 6/6 Tests grün (`npx vitest run tests/render3d-sprites-shadow.test.ts`),
`tsc --noEmit` rc=0. Commit e6150bfa.

## K4 — Vorher/Nachher + Abnahme (#20490)

Probe `scripts/m11-sprites-shadow-probe.mjs` (Muster m11-billboard-licht-probe.mjs):
5 dunkle Gegner (mudling/ghoul/wolf/spider/golem) bei z=4.5, x=-4.4…+4.4 auf Moor
(seed 1234), außerhalb des Boden-Lichtkreises (R=2,45), nur Mondlicht; Vorher- und
Nachher-Frame je game-Distanz + nah; Luma-Messung mit/ohne Schattenband unter den
Füßen. Belege: `~/games/.evidence/m11-render3d-sprites-shadow-fix/
sprites-shadow-{before,after}.{json,png}` (Renderer: Mesa Intel RPL-S, iGPU,
kein SwiftShader).

Nachher (verbindliche Auswertung, Stufe 2 Alpha 0.9/0.5):

| Typ | Boden-Luma | Schatten-Luma | Δ (abs) | rel. Kontrast | vorher Δ |
|---|---|---|---|---|---|
| mudling | 17,7 | 7,7 | 10,0 | 56,5 % | 7,5 |
| ghoul | 15,5 | 4,4 | 11,1 | 71,7 % | 8,9 |
| golem | 19,2 | 6,6 | **12,6** | 65,8 % | 9,5 |

Korridor: rel ≥ 30 % überall erreicht; abs Δ ≥ 12/255 bei golem (12,6) erreicht,
ghoul (11,1) und mudling (10,0) knapp darunter — auf Boden-Luma ≤ 17,7 durch
Alpha ≤ 1 begrenzt; weiteres Alpha-Drehen würde den weichen Falloff gefährden
(Neon-Ring-Risiko). Das war der letzte erlaubte Tune-Schritt (2 Edit-Iterationen),
verbindlich ausgewertet.

### Bekannter Rest (fremde Datei, nicht diese Lane)

**Wolf und Spinne haben weiterhin kein Schattenband** (shadow.pixels = 0,
mit/ohne identisches Luma-Profil): ihre Schatten-Ellipse wird in
`src/render3d/billboards.ts` nicht instanziert — fremde Datei (Disponent-Claim
einer anderen Lane), Fix-Bedarf steht in `~/games/.dispatch/requests.md` (zusammen
mit dem doppelten `uniform float uBlocks;` in BILLBOARD_FRAG, das die Probe zur
Laufzeit dedupliziert, `shaderWorkaround: true`).

### Weitere Nebenfünde (nicht diese Lane, Beobachtung des art-directors)

- Auf Boden-Luma ≤ 9 (Golem-/Wolf-Umgebung im Vollbild) ist ein Kontaktschatten
  durch Abdunkeln allein nicht lesbar — dort müsste entweder der Boden im Nahfeld
  leicht aufhellen (Mondlicht-Variation) oder der Schatten einen kühlen Randton
  bekommen. Beides außerhalb des Lane-Scopes (nur `src/render3d/sprites.ts`).
- `after-nah` zeigt in der unteren Bildhälfte eine große strukturlose graue
  Nebenvordergrund-Fläche ohne Requisiten — bei der nächsten Szenen-Abnahme gegen
  ZIELBILD prüfen.

### Abnahme-Shots (in git)

`shots/abnahme/m11-sprites-shadow-{before,after}-crop-4x.png` (4× nearest, **um den
Ghoul** geschnitten — Füße [853,415] identisch in before/after, messbares
Schattenband), `m11-sprites-shadow-{after-game,after-nah}.png` (Vollbild, 5 Gegner),
dazu `m11-sprites-shadow-{before-game,before-nah}.png`.

Erste Crop-Version war ein fehlerhafter Beleg: das Probe-Crop zielt auf `darkest`
= Wolf (bodyLuma 0,2), der in beiden Läufen KEIN Schattenband hat (s. Rest unten)
→ Crops praktisch identisch (max Diff 3/255), art-director-Urteil 1 FAIL (2/5).
Korrigiert: Crops aus denselben Full-Shots um den Ghoul neu geschnitten
(Skript `/home/ai/tmp/m11-render3d-sprites-shadow-fix/recrop-ghoul.py`, kein
Probe-Edit). Differenz der Crop-PNGs: max 15/255, 192 px > 12 = Schattenband.

### art-director-Urteil

1. Prüfung: FAIL (2/5) — fehlerhafter Vorher/Nachher-Beleg (Wolf-Crop ohne
   Schattenband in beiden Läufen) + Zielkorridor auf near-schwarzem Boden teils
   unerreichbar. Beides behoben/dokumentiert.
2. Prüfung der korrigierten Ghoul-Crops: **PASS, 4/5** (Kriterium ≥ 4/5 erfüllt).
   Befund: Vorher „schwebt" der Ghoul, Nachher steht er auf einem weichen
   elliptischen Schattenband; Diff ausschließlich im Band (max 15–18/255,
   ~200–700 px > 12), weiches Profil (0→1→6→16→20 über ~12 px), kein Neon-Ring,
   kein Hardcut, Form natürlich. Eigene Nachmessung des Kontrolleurs bestätigt
   Trend und Größenordnung (before abs 8,7/rel 63,1 % → after 10,4/78,5 %).
   Nicht 5/5 wegen: (a) Zielkorridor abs ≥ 12/255 am Ghoul verfehlt (11,1) —
   aus Boden-Luma-Begrenzung, sauber dokumentiert; (b) Lesbarkeit auf
   near-schwarzem Boden grenzwertig. Beides fremd-scoped (billboards.ts/Welt),
   laut Kontrolleur wäre die Note ohne diese Reste 4,5; die 4 sind die
   Beleg-Note. Nachbesserungs-Requests stehen (Wolf/Spinne-Schattenband,
   Moor-Boden-Luma bei Mondlicht).
