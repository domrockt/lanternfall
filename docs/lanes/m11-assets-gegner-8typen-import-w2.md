# Lane m11-assets-gegner-8typen-import-w2 — 8 Rezept-Typen als Forge-Figuren

**Ziel (Briefing):** Im v2-Renderer die 8 Gegnertypen ohne Typ-Dir — `bomber`,
`centipede`, `horror`, `mudling`, `slime`, `toad`, `treant`, `wolf` — als echte
Forge-Figuren (`public/v2/enemies/<typ>/atlas.png` + `sheet.json`) vorliegen lassen,
damit Doms Ziel „alle 30 Typen als Forge-Figuren" erreichbar wird.
**Nicht Bereich:** die 14 zellframing-frisierten Typen, `billboards.ts`,
`propsGltf.ts`, `main.ts`, `worldfield.ts`, `post.ts`, `daynight.ts`, `chest.ts`.

Werkzeug dieser Lane: `scripts/m11-gegner-8typen-import.mjs`
(`--inventory` / `--probe` / `--import [--write]` / `--contacts`, kein flock —
reine Pixel-Messung).
Belege: `~/games/.evidence/m11-assets-gegner-8typen-import-w2/`.

## K1 Bestandsaufnahme (#30174) — Befund: 1/8 Bake vorhanden, 0 AD-PASS

`node scripts/m11-gegner-8typen-import.mjs --inventory` →
`~/games/.evidence/m11-assets-gegner-8typen-import-w2/inventory.json`
(rc=0; `--probe` rc=2 = Soll „Bake vorhanden" verletzt). Geprüft je Typ: Rezept, `.assetforge/done`-Job, Albedo (Pfad + Maße),
Fehl-Jobs, art-director-Urteil aus `docs/lanes/m11-assets-enemies-forge-rest.md`,
Stand von `public/v2/enemies/<typ>/`.

| Typ | Rezept | Forge-Bake (done-Dir) | Albedo | AD-Urteil | Typ-Dir |
|---|---|---|---|---|---|
| bomber | ja | — | — | — | fehlt |
| centipede | ja | — | — | — | fehlt |
| horror | ja | — | — | — | fehlt |
| mudling | ja | — (Konzept `20261130-084422-mudling-konzept-392b`) | — | 2× `NOT_ANIMATED` (caf7, 4d47) | fehlt |
| slime | ja | `20261130-085548-slime-ed76` (+ Alt-Bake `20261129-071006-slime-4459`) | 2976² = 8×8 à 372 px | **2/5 FAIL** (ed76) / 3/5 FAIL (4459) | fehlt |
| toad | ja | — | — | — | fehlt |
| treant | ja | — | — | — | fehlt |
| wolf | ja | — | — | `20261129-070641-wolf-9323` fehlgeschlagen | fehlt |

Summe: **8/8 Rezepte**, **1/8 Bake**, **0/8 Bake mit AD-PASS**, **0/8 Typ-Dirs**.

**Korrektur der Briefing-Annahme „für alle 8 existieren Forge-Ausgaben":**
Es existieren die **Rezepte** für alle 8 und **Proc-Atlas-Bakes zur Laufzeit**;
als Schmiede-Figuren (8-Richtungs-Bake auf Doms PC) existiert nur slime — und der
ist vom art-director zweimal abgelehnt worden.
Damit ist auch die K2-Bedingung des Briefings („nur die vorhandenen importieren")
erfüllt mit dem Ergebnis: **nichts darf veröffentlicht werden** (siehe K2).

**Korrektur der Briefing-Annahme „v1-Sprite-Fallback":** übernommen aus
`docs/lanes/m11-assets-gegner-8typen-import.md` (K1-Probe): 30/30 Typen rendern
im v2-Pfad (16 Forge-Sheets + 14 Runtime-Proc-Bakes), `fallback=[]`, kein
v1-Sprite im Spiel. Die 8 Typen sind **Proc-Klassen** (`RECIPE_CLASS_IDS` in
`src/render3d/billboards.ts`), nicht Fallback. Die Lane ändert daran nichts —
sie bereitet den Schmiede-Import vor.

## K2 Import-Pipeline + Dry-Run (#30175) — validiert, nichts veröffentlicht

`node scripts/m11-gegner-8typen-import.mjs --probe` → `probe-quelle.json`:
slime-Quelle = `20261130-085548-slime-ed76/slime_albedo.png`, 2976² (8×8 à 372 px),
2/16 genutzte Quell-Zellen berühren die Quell-Zellkante, Union-Bbox
**372×258 px** (x0 0 / y0 57 / x1 372 / y1 315) → Fenster 406 px @ (−17,−17).

`node scripts/m11-gegner-8typen-import.mjs --import --types slime --margin 4`
(Dry-Run, kein Repo-Schreibzug) → `import-dry.json` + Atlas-Kopie
`dryrun/slime/atlas.png`:

| Typ | Atlas | sha256_16 | TOP/16 | BOT/16 | SEITE/16 | opake Pixel |
|---|---|---|---|---|---|---|
| slime | 384×384 | `3dbf7ee1282bff42` | 0 | 0 | 0 | 35 534 |

Die Kette (Union-Bbox + 4 px Rand, LANCZOS 1:1 auf 96 px, Reihe 3 = Spiegel,
4×4-Layout wie alle Bestands-Dirs) ist damit **belegt importfähig**: 0 Zellkontakt,
384²-Atlas, `sheet.json` im Schema der Bestands-Dirs (Feldwerte per Test gegen
`buildSheet` gepinnt, 23 vorhandene Dirs als Referenz gelesen).

**Veröffentlicht wurde nichts — bewusst:** der eingelesene Bake zeigt exakt die
art-director-Mängel des Urteils 2/5 (`dryrun/slime/atlas-2x.png`, 2× nearest):
breite Flanken-Schalen („Flanken-Klingen") links/rechts, Körperfarbe weiß statt
fogBlue, Glow-Augen nur als verwaschene Punkte. Ein Dir würde den Proc-Bake im
Spiel ersetzen — das wäre eine Verschlechterung, nicht Doms Wunsch.
Mudling (2× `NOT_ANIMATED`) und wolf (1× fehlgeschlagen) haben keinen Bake;
bomber/centipede/horror/toad/treant wurden nie geforjt.

**Bedarf** (steht in `~/games/.assetforge/requests.md`, Claude betreut Doms PC):
8 Schmiede-Bakes mit den unten dokumentierten Hebeln.

### Hebel je Typ (aus den Fehl-Jobs, nicht geraten)

| Typ | Status heute | Hebel für den Bake |
|---|---|---|
| wolf | `20261129-070641-wolf-9323` FAIL `NOT_ANIMATED` („Preset moves are for humanoids only") | Vierbeiner-Walk-Preset (analog zum wisp-hover-Fix vom 30.11.) |
| centipede | nie geforjt | Kriecher-/Vierbeiner-Walk, lang + flach (heightM 0,34) |
| toad | nie geforjt | Vierbeiner-Walk im Hock-Muster (heightM 0,74) |
| horror | nie geforjt | `move: hover` — fußloser Schweber, Pfad ist seit dem Worker-Fix vom 30.11. belegt (wisp-hovertest 8×8) |
| mudling | caf7 + 4d47 FAIL `NOT_ANIMATED` (2 verschiedene Hebel) | Blob ohne Beine → `move: hover`/Squash ohne Rig; Konzept liegt in `20261130-084422-mudling-konzept-392b` |
| slime | ed76 2/5, 4459 3/5 — beide FAIL | Flanken-Schalen im Bake entfernen oder massiv machen; Farbpin auf Materialfarbe fogBlue (nicht Weiß); Glow-Augen als runde Amber-Scheibe ≥ 8 px |
| bomber | nie geforjt | Stubby-Walk (kurze Beine, heightM 0,72) |
| treant | nie geforjt | langsamer Sway-Stand-Walk (heightM 2,1) |

Wichtig für den Import nach dem Bake: die Kette braucht `px 512 / dirs 8 / frames 8`
(8×8-Bogen). Sobald ein Bake in `.assetforge/done/` liegt, ist es **ein
`TYPES`-Eintrag (doneDir + albedo) plus ein Befehl**:
`--import --types <typ> --write`. Den Rest (Union-Bbox, Rand, 384²-Atlas,
`sheet.json`) macht das Skript; `--inventory` meldet vorher, welcher Typ Bake +
Dir hat.

**Schreib-Gates (Review-Fix):** `--write` bricht ab, wenn `--types` fehlt (kein
Sammel-Schreibzug), wenn der Dir schon ein `sheet.json` hat oder wenn das
art-director-Urteil ein FAIL ist — beides nur mit `--force` (dann in der Lane-Doku
begründen). Exit-Codes wie im Kopf: `0` ok, `2` Soll verletzt (Typ ohne Bake oder
Zellkontakt > 0), `1` Bedienfehler. CLI-Import (Test) setzt keinen Exit-Code
(Main-Guard).

## K4 Sicht-Beleg im echten Frame (#30177) — 30/30 Typen liefern Pixel

`node scripts/m11-gegner-8typen-import.mjs --ingame` (headless Chromium,
`--use-angle=gles-egl`, `?sim=bind&res=host&noastc=1`, 1280×720) →
`~/games/.evidence/m11-assets-gegner-8typen-import-w2/ingame.json`
+ 30 Block-PNGs + 8 Override-Shots + `ingame-uebersicht.png`.

- Renderer: **`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`**
  (`rendererValid=true`, kein SwiftShader/llvmpipe).
- Atlas: `sheetsReady=true`, `baked=true`, `blocks=6`, `fallback=[]`, `real=30`.
- **30/30 Typen** mit Alpha-Pixeln im Live-Atlas (aus den GPU-Bytes gelesen,
  RGBA8-Pfad), **0 magenta** (255,0,255), **0 JS-Fehler**, kein Typ mit ≤ 2 Farben.
- Messwerte der 8: bomber 34 742 px/15 Farben · centipede 6 264/7 ·
  horror 91 368/11 · mudling 55 272/9 · slime 55 246/7 · toad 69 200/9 ·
  treant 21 466/12 · wolf 21 156/10.

**Abnahme-Bilder (git):** `shots/abnahme/m11-gegner-8typen-uebersicht.png`
(alle 30 Typen, Front-Frame, 3× nearest, aus den Live-Atlas-Bytes) und
`shots/abnahme/m11-gegner-8typen-ist-im-frame.png` (die 8 Briefing-Typen mit
Reihe S + W = 8 Frames, 1,5× nearest).

Das Übersichtsbild zeigt den Abstand direkt: die 16 Schmiede-Figuren
(bogzombie, skeleton, witchling, ghoul, banshee, golem, cultist, knight, harpy,
lich, wraith, imp, gargoyle, abom, voidcaller, scarecrow) haben Gesicht,
Silhouette und Lichtkante; die 14 Proc-Klassen (bog_rat, wisp, mudling, crow,
toad, bat, slime, wolf, spider, bomber, treant, horror, centipede, reaper_bat)
sind Kisten/Stufen-Formen ohne Detail. Genau diese 8 (bzw. 14) will Dom als
Forge-Figuren — der Hebel ist der Schmiede-Bake, nicht der Renderer.

## K5 Doku + Abnahme + offene Punkte (#30178)

### Nutzen-Zahl

| Kennzahl | vorher | nachher |
|---|---|---|
| Typen im v2-Pfad sichtbar | 30/30 | 30/30 (unverändert — nie v1-Fallback) |
| Typen mit Forge-Sheet (Schmiede-Dir) | 16/30 (+ 6 ungebundene Dirs) | 16/30 (kein neuer Bake vorhanden) |
| Typen der 8 mit Typ-Dir | 0/8 | **0/8** — Bake fehlt (K2 blocked, Bedarf in `requests.md`) |
| Import-Kette für neue Bakes | improvisiert je Lane | **ein Befehl** (`--import --write`), getestet |

Damit ist der **Renderer-Teil** der Lücke erledigt und belegt; der offene Teil ist
**Asset-Produktion auf Doms PC** (8 Schmiede-Bakes, Hebel-Tabelle oben) — plus
ein Bindungs-Diff in `billboards.ts` (fremd, Claim-Bitte in
`~/games/.dispatch/requests.md`).

### Abnahme-Kriterien

- [x] **≥ so viele der 8 wie in K1 als vorhanden belegt importiert:** K1 belegt
      1 Bake / 0 AD-PASS → 0 importiert, 0 veröffentlicht (Begründung + Dry-Run-Beleg
      in K2). Kein Blind-Bake, kein Blind-Import eines 2/5-Assets.
- [x] **sprites.ts-Test:** `tests/render3d-gegner-8typen-import.test.ts` (9 Tests) —
      30/30 gebunden, kein `null`-Fallback für einen Sim-Typ, kein Typ doppelt;
      Fallback-Pfad im Atlas-Bau bleibt (Mock nur für fehlende Klassen).
      `npx tsc --noEmit` rc=0, Suite **5226 Tests grün**, `npm run build` rc=0.
- [x] **`atlas-combined.json` valide:** unverändert (kein neuer Atlas-Block, also
      kein Re-Bake nötig); Test pinnt `blocks=6`, `edge=2304`, ASTC-Format,
      `levelCount`/`compressedBytes`/`checksum` > 0 gegen `planAtlasBlocks(30)`.
      Byte-Identität: Datei in diesem Branch nicht angefasst (`git diff --stat`).
- [x] **0 JS-Fehler:** `--ingame` (K4) `jsErrors=[]`, Renderer Mesa RPL-S, 30/30 Pixel,
      0 magenta.
- [x] **0 Fremddateien:** `git diff --name-only main...HEAD` =
      `.opencode/board.json`, `docs/lanes/m11-assets-gegner-8typen-import-w2.md`,
      `scripts/m11-gegner-8typen-import.mjs`,
      `shots/abnahme/m11-gegner-8typen-ist-im-frame.png`,
      `shots/abnahme/m11-gegner-8typen-uebersicht.png`,
      `tests/render3d-gegner-8typen-import.test.ts` (+ K5: `.lane-done`).
      Kein `billboards.ts`, `propsGltf.ts`, `main.ts`, `worldfield.ts`, `post.ts`,
      `daynight.ts`, `chest.ts`, `GAME.md`, kein zellframing-Dir.

### Review (Reviewer-Subagent, FAIL → behoben)

Erster Durchgang FAIL, Punkte vor dem K5-Commit behoben: (1) zwei Doku-Zahlen
widersprachen den Belegdateien (Union-Bbox 372×258 statt 268×268; opake Pixel
35 534 statt 33 625) — korrigiert aus `probe-quelle.json`/`import-dry.json`;
(2) der Test pinnte die Lücke als Gesamtheit (erster legitimer Import hätte rot
gemacht) — jetzt „fehlt der Dir, ist der Grund dokumentiert, sonst greift der
Schema-Pin"; (3) Import des CLI-Skripts setzte `process.exitCode` (Main-Guard
ergänzt); (4) PNG-Encode/Decode-Roundtrip + `buildSheet`-Schema getestet
(der Pfad, der ins Repo schreibt); (5) `--write` hat jetzt Gates (nur `--types`,
kein Überschreiben, kein AD-FAIL ohne `--force`); (6) Exit-Code-Vertrag
implementiert (2 bei fehlendem Bake/Zellkontakt, 1 bei Bedienfehler).
PASS-Seite des Reviews: Scope/keine Fremddatei, Secrets 0, Commit-Hygiene ok,
Kernaussage der Doku ehrlich.

### Offene Punkte (für die Folge-Lane / Dom)

1. **8 Schmiede-Bakes** fehlen (`~/games/.assetforge/requests.md`, 2026-12-01):
   slime hat einen Bake, aber AD 2/5 → nicht verwendbar. wolf/mudling scheitern am
   Nicht-Humanoid-Move-Preset, 5 Typen wurden nie geforjt.
2. **Bindung:** `SHEET_CLASSES`/`RECIPE_CLASS_IDS` liegen in `src/render3d/billboards.ts`
   (fremd/Claim). Ein importierter Dir wird erst gerendert, wenn die Klasse dort von
   `RECIPE_CLASS_IDS` nach `SHEET_CLASSES` wandert (+ `worldHeightM` aus `HEIGHT_M`).
3. **Befund:** 6 Forge-Dirs von Proc-Typen liegen ungenutzt im Repo (`bat`, `bog_rat`,
   `crow`, `reaper_bat`, `spider`, `wisp`) — gleiche Ursache wie 2. Ob Proc-Animation
   oder Forge-Sheet besser ist, entscheidet der art-director, nicht diese Lane.
4. **Zell-Framing:** die Import-Kette setzt 4 px Rand (0/16 Kontakt, K2), die
   Bestands-Dirs sind teils noch nicht randfrei (Lanes zellframing-rest-a/b/top6).
5. **Größe:** Figuren, die im 96er-Raster kleiner stehen, wirken im Spiel kleiner
   (Folgebedarf aus zellframing-rest-a/b: `worldHeightM`/Bild-Bbox zentral lösen).
