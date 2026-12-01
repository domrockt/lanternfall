# Lane m11-render3d-chest-closeup-optik — Truhen-Optik im Closeup (#31019)

**Ziel (Board #31019, offener Restbedarf der gemergten Lane
`m11-render3d-sicht-framing-boss-closeup`, Merge `abeb0088`):** Die Truhe im
Boss-Closeup war ein flacher Farbverlaufs-Quad — Deckel durchscheinend und
breiter als der Korpus, Innenlicht ein harter gelber Block, keine 1-px-Kontur,
kein Kontaktschatten. Die Truhe ist Doms Kern-Loop (alle 5 min ein Boss →
Truhe → Evolution), sie muss im Closeup als geschmiedetes Objekt lesen.
**Fix ausschließlich in `src/render3d/chest.ts`** (Geometrie/Material/Farbwerte
der Truhen-Teile). Tabu und unangetastet: `post.ts`, `main.ts`,
`simSource.ts`, `billboards.ts`, `props.ts`, `worldfield.ts`,
`public/v2/enemies/**`, `public/v2/fx/**`, `GAME.md`.

**Messwerkzeug:** `scripts/m11-chest-closeup-optik-probe.mjs` (Muster aus
`scripts/m11-sicht-framing-boss-probe.mjs` kopiert, fremde Skripte nicht
editiert). Dist-Build, echte GPU-Kette, `?r=three&sim=bind&res=host`,
Closeup-Pose `sight.setCamera("closeup")` + `debugOpenChest()` + Fokus 0,4 /
Dolly 3,2 (Metrik-Optimum der Vor-Lane), Aufnahme bei Öffnungs-Alter 0,46 s
(SSOT `slotState.ageMs`, rAF-Polling), 1280×720 und 640×360 WAHR gerendert.

Zwei Messquellen:

| Quelle | Kennzahlen |
|---|---|
| **Atlas** der Bühne (`uAtlas`, 2 Zellen à 128 px, Zelle 0 = closed, 1 = open) — autoritativ für Deckel/Korpus/Innenlicht | Deckel-Deckung (Anteil Deckel-Pixel mit Alpha ≥ 250), Deckelbreite vs. Korpusbreite (Zeilenprofil), Holz-Luma-Bänder im Korpus (8-Bit, Anteil ≥ 3 %), 1-px-Kontur je Außenkante (Kantenluma ≤ 55 % des Innenrings), Innenlicht (Anteil ≥ 200 Luma, größter SOLIDER Quadrat-Block ≥ 240 Luma) |
| **Screenshot** (gepostetes Closeup-Bild) | Abnahme-PNG, Bild-Luma; Kontaktschatten geometrisch projiziert (Kontakt-Ellipse aus `stage.contact` mit der ECHTEN Kamera via `onBeforeRender`-Hook) |

**Grenzen (VOR der K1-Messung festgeschrieben, nicht nachgezogen):**
Deckel-Deckung ≥ 99 % · |Deckelbreite − Korpusbreite − 2 px| ≤ 1 px ·
≥ 3 Holz-Luma-Bänder im Korpus · 1-px-Kontur auf allen 4 Außenkanten ·
Kontaktschatten ≥ 2 px unter dem Korpus · kein solider 3×3-Block mit
Luma ≥ 240 · echte GPU (kein SwiftShader/llvmpipe) · 0 JS-Fehler.

## K1 — Vorher (pre-fix Build, `git show 35bf4260:src/render3d/chest.ts`)

Roh-JSON: `~/games/.evidence/m11-render3d-chest-closeup-optik/vorher/m11-chest-closeup-vorher.json`
(Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` = echte
iGPU, 0 JS-Fehler). Abnahme-PNGs: `shots/abnahme/m11-chest-closeup-vorher-{640x360,1280x720}.png`.

| Kennzahl (Atlas) | vorher | Grenze | Urteil |
|---|---|---|---|
| Deckel-Deckung (open) | **100,0 %** | ≥ 99 % | PASS (schon vorher) |
| Deckelbreite − Korpusbreite | **98 − 92 = +6 px** (open und closed) | 2 ± 1 | **FAIL** |
| Holz-Luma-Bänder Korpus (open / closed) | 5 / 4 (26, 48, 69, 140, 236 / 26, 48, 69, 140) | ≥ 3 | PASS (schon vorher) |
| 1-px-Kontur alle 4 Kanten | **nein** (oben 216 vs. innen 128; links/rechts/unten = innen) | ja | **FAIL** |
| Größter solider Block Luma ≥ 240 | **3×3** | < 3×3 | **FAIL** |
| Kontaktschatten unter dem Korpus | **0 px** Kern (kein `stage.contact`; nur die weiche Bestands-Ellipse mit 4,6 px / 8,7 px unter dem Korpus) | ≥ 2 px | **FAIL** |

**Befunde (ehrlich, sie korrigieren die AD-Formulierung):**
1. **Deckel „durchscheinend" ist keine echte Transparenz.** Der Atlas hat
   Alpha 255 auf allen Deckel-Pixeln (Deckung 100 % in beiden States). Was im
   Bild als durchscheinend liest, ist der `lidLitMix` des Detail-Passes: der
   Deckel wird 60 % nach `flameBright` gemischt und dadurch fast so hell wie
   der Hintergrund-Bloom. Fix = Deckel als Material (Holzstufen + Kontur),
   nicht Alpha.
2. **Deckelbreite** kommt aus dem Rezept (Deckel 0,60 m vs. Korpus 0,56 m ⇒
   6 px in der 164-px/m-Bake).
3. **Innenlicht**: die Bake schreibt einen 3×3-solide-blocks ≥ 240 Luma (der
   `lanternWhite`-Strahl über dem `glow`-Innenblock).
4. **Kontaktschatten**: die weiche `makeShadowTexture`-Ellipse existiert, ist
   im geposteten Closeup aber nicht messbar — das Zentrumsband direkt unter
   der Truhe liegt bei **1280 und 640 auf dem Exposure-Deckel 216** (Bloom/
   Auto-Exposure der Post-Kette hebt den Schatten an). Drei Differenz-
   Verfahren (Schatten-Meshes aus; A/B ohne Truhen-Mesh; A/C auf `?post=0`)
   scheiterten am globalen Exposure-Gain (bis 37 Luma) bzw. an der
   Boden-Varianz — dokumentiert, nicht weiter gedreht (Analyse-Loop-Stopp).
   Der Befund gehört zu **#31018** (`post.ts`, Closeup-Belichtung), nicht hier.

## K2 — Fix in `src/render3d/chest.ts` (nur diese Datei)

Ein zweiter deterministischer **Finish-Pass** auf der gebackenen Zelle, der die
Truhen-Teile über eine **Masken-Bake** sauber trennt (gleiche Kamera/Geometrie,
Teile als Klassifikationsfarben: Korpus rot, Deckel grün, emissiv blau,
Beschlag gelb):

| Hebel | Umsetzung |
|---|---|
| Deckel opak + Breite = Korpus + 2 px | Deckelzeilen (über der Korpus-Oberkante) werden auf `chestLidWidthPx(Korpusbreite)` gekürzt und auf Alpha 255 gesetzt; Deckel bekommt Holzstufen statt `lidLitMix`-Wash |
| 3 Holz-Luma-Bänder | Korpus wird in 3 Stufen aus `PAL` gemalt (emberDark 45 / emberBrown 69 / emberOrange 97 Luma), Deckel in 2 Stufen; 1-px-Fugen (`emberShadow`) zwischen den Stufen |
| 1-px-Kontur | alle Silhouetten-Randpixel an allen 4 Außenkanten = `PAL[C.ink]` (Luma 7); 1 px darunter eine `PAL[C.lantern]`-Lichtkante (Licht von oben) |
| Innenlicht als Glint/Dither | jedes emissive Teil und jeder Pixel ≥ 240 Luma im 1-px-Schachbrett `lanternWhite`/`lantern` → kein solider 3×3-Block, Weißpunkt bleibt (249) |
| Kontaktschatten | neue, dunklere Kontakt-Ellipse (`stage.contact`, Alpha 0,62/0,42, 0,46 × 0,46 der Quad-Kante) 1 px über der weichen Bestands-Ellipse |

Keine Bloom-/Post-Hacks, keine Änderung an Kamera/Post/Rezept. Neue reine,
node-testbare Exporte: `CHEST_FINISH`, `CHEST_MASK`, `CHEST_MASK_COLORS`,
`chestPartClass`, `chestLidWidthPx`, `chestBandIndex`, `applyChestFinish`.

## K3 — Tests `tests/render3d-chest-closeup-optik.test.ts` (13 Tests)

Pinnt die reinen Werte/Funktionen, **kein** Screenshot-Vergleich: Deckel-
breite-Formel; Holz-/Kontur-/Glint-Farben == Paletten-Einträge (kein
Freihand-Hex); Band-Index; Rezept-Klassifikation (open: Deckel = rotierende
Teile, closed: Rollen mit „Deckel", emissive unangetastet, Metall/Gold =
Beschlag); Finish-Pass auf einer synthetischen 24×24-Zelle: Deckel auf
Korpus+2 gekürzt und voll opak (Alpha 255), Korpus 3 Holz-Luma-Bänder + Fugen,
ink-Kontur auf allen vier Außenkanten, kein solider 3×3-Block ≥ 240,
Silhouette wächst nicht.

`npx vitest run tests/render3d-chest-closeup-optik.test.ts` → **13/13 grün**.

## K4 — Nachher (gleiches Skript, Fix-Build)

Roh-JSON: `~/games/.evidence/m11-render3d-chest-closeup-optik/nachher/m11-chest-closeup-nachher.json`.
Abnahme-PNGs: `shots/abnahme/m11-chest-closeup-nachher-{640x360,1280x720}.png`.

| Kennzahl (Atlas) | vorher → nachher | Grenze | Urteil |
|---|---|---|---|
| Deckel-Deckung (open) | 100,0 → **100,0 %** | ≥ 99 % | PASS |
| Deckelbreite − Korpusbreite | +6 → **+2 px** (94 − 92, open und closed) | 2 ± 1 | **PASS** |
| Holz-Luma-Bänder Korpus (open / closed) | 5/4 → **6/5** (26, 45, 69, 97, 140, 216) | ≥ 3 | **PASS** |
| 1-px-Kontur alle 4 Kanten | nein → **ja** (Kantenluma 7,3 vs. innen 95,5 / 42,7 / 84,5 / 84,6) | ja | **PASS** |
| Größter solider Block Luma ≥ 240 | 3×3 → **1×1** | < 3×3 | **PASS** |
| Kontaktschatten unter dem Korpus | 0 → **7,1 px (1280) / 3,5 px (640)** Kern, geometrisch projiziert (weiche Ellipse 4,6 / 2,3 px) | ≥ 2 px | **PASS** |
| JS-Fehler / Renderer | 0 / iGPU → **0 / iGPU** | 0 / iGPU | **PASS** |

Hinweis zur Kontaktschatten-Zahl: sie ist die projizierte Höhe des neuen
Kontakt-Kerns (`stage.contact`) unter den Truhen-Füßen, berechnet mit der
ECHTEN Kamera (`st.mesh.onBeforeRender`-Hook). Die Closeup-Kamera ankert auf
der **Sim-Spieler-Pose**; `sight.setPose` ist ein Mock-Hook und greift unter
`?sim=bind` nicht (`main.ts:812`), der Spieler läuft also während der Aufnahme.
Dadurch schwankt die Kamera-Distanz und die Zahl skaliert mit ihr — in
Vor-Läufen mit weiter entfernter Kamera waren es 27,3 / 13,8 px, im
abgelegten Lauf 7,1 / 3,5 px. Die Aussage ist in beiden Fällen dieselbe und
unabhängig von der Distanz: es gibt jetzt einen eigenen, dunklen Kontakt-Kern
unter dem Korpus, wo vorher **0 px** waren.

### Sichtbeleg (Atlas statt Screenshot)

Der gepostete Closeup-Screenshot ist als Optik-Beleg unbrauchbar: der
Closeup-Bloom hebt Boden und Truhe bis an den Exposure-Deckel (216 Luma), die
Truhe erscheint als blasser Kasten. Belegt sind deshalb die **gebackenen
Atlas-Zellen** — genau die Textur, die auf dem Truhen-Quad liegt:

- `shots/abnahme/m11-chest-closeup-atlas-vorher-nachher.png` (Vergleich, 4× nearest)
- `~/games/.evidence/m11-render3d-chest-closeup-optik/{vorher,nachher}/atlas-*.ppm` (Rohdaten)
- `~/games/.evidence/m11-render3d-chest-closeup-optik/atlas-vorher-nachher.png`

Was dort zu sehen ist: vorher ein flacher Farbverlauf ohne Kontur, das
Innenlicht als gestufter, solider Gelbblock; nachher eine dunkle
`ink`-Silhouette um alle vier Kanten, getrennte Holzstufen auf Korpus und
Deckel mit Fugen, ein Deckel der nur 2 px übersteht und ein gedithertes
Lichtfeld statt des Blocks. Die verbloomten Screenshots bleiben als
Kontextbilder (`shots/abnahme/m11-chest-closeup-{vorher,nachher}-*.png`).

### Art-Director-Sichtprüfung
<!-- AD-URTEIL -->

## K5 — Offene Punkte / Übergaben

- **#31018 (Closeup-Belichtung, `post.ts`)** bleibt der offene Punkt für das
  *Bild*: das gepostete Closeup hebt den Kontaktschatten bis auf den
  Exposure-Deckel (216) an (K1-Befund, drei Messverfahren) und wäscht das
  Holz Richtung Creme. Nicht in dieser Lane gefixt (fremder Claim).
- Die Closeup-Kamera folgt dem laufenden Sim-Spieler; `sight.setPose` ist ein
  Mock-Hook. Für reproduzierbare Belege bräuchte die Probe einen echten
  Pause-/Pose-Hook im Bind-Pfad (Bedarf, nicht in dieser Lane).
- `sightFocusY`/`sightDolly` bleiben opt-in; die Closeup-Sequenz im Spiel ruft
  sie noch ohne Parameter auf (#31021).

## Lehren (für die nächste Mess-Lane)

- **Die Probe hat zu viele Iterationen gebraucht** (Messaufbau, nicht Optik):
  `sight.setPose` ist unter `?sim=bind` wirkungslos, die Closeup-Kamera folgt
  dem Sim-Spieler; zusätzlich despawnen Truhen nach 1,6 s und im
  Sim-Scene-Modus spawnen weitere. Beides zusammen machte jede
  Bild-Projektion nicht reproduzierbar. Gebraucht wird ein echter
  Pause-/Pose-Hook im Bind-Pfad (Bedarf, nicht in dieser Lane umgesetzt) —
  dann ist die Truhen-Probe ein Einzeiler.
- Was geholfen hat: Atlas-Messung (autoritativ, unabhängig von der Kamera) +
  geometrische Projektion der Kontakt-Ellipse; Screenshot-Luma ist im Closeup
  durch den Bloom unbrauchbar (#31018).
- Regel für nächste Male: weiche visuelle Kriterien EINMAL am Belegbild
  entscheiden; Messskript nach 2 Iterationen einfrieren und den Ist-Stand
  dokumentieren.
