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
(rc=0). Geprüft je Typ: Rezept, `.assetforge/done`-Job, Albedo (Pfad + Maße),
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
268×268 px → Fenster 406 px @ (−17,−17).

`node scripts/m11-gegner-8typen-import.mjs --import --types slime --margin 4`
(Dry-Run, kein Repo-Schreibzug) → `import-dry.json` + Atlas-Kopie
`dryrun/slime/atlas.png`:

| Typ | Atlas | sha256_16 | TOP/16 | BOT/16 | SEITE/16 | opake Pixel |
|---|---|---|---|---|---|---|
| slime | 384×384 | `3dbf7ee1282bff42` | 0 | 0 | 0 | 33 625 |

Die Kette (Union-Bbox + 4 px Rand, LANCZOS 1:1 auf 96 px, Reihe 3 = Spiegel,
4×4-Layout wie alle Bestands-Dirs) ist damit **belegt importfähig**: 0 Zellkontakt,
384²-Atlas, `sheet.json`-Schema identisch zu den 23 Bestands-Dirs.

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
(8×8-Bogen). Sobald ein Bake in `.assetforge/done/` liegt, genügt
`--import --types <typ> --write` (Eintrag in `TYPES` des Skripts), der Rest
(Union-Bbox, Rand, 384²-Atlas, `sheet.json`) ist hier fertig und getestet.
