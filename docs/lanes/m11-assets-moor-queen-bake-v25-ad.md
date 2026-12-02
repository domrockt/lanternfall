# Lane m11-assets-moor-queen-bake-v25-ad — Re-Urteil des Nach-Budget-Bakes (v20/v21/v25)

Stand: 2026-12-02. Branch `m11-assets-moor-queen-bake-v25-ad`, Worktree
`/home/ai/games/lf-lanes/m11-assets-moor-queen-bake-v25-ad`. Karten #37064–#37068.
Vorgeschichte (Bake, Vertrag, Merge): `docs/lanes/m11-assets-moor-queen-bruecke.md`.
Belege: `~/games/.evidence/m11-assets-moor-queen-bake-v25-ad/`.

**Auftrag:** den bereits gebauten Nach-Budget-Stand **sichten, rebasen und AD-urteilen** —
nicht neu erfinden. Kein Re-Bake ohne konkreten AD-Defekt mit Datei:Zeile.

## K0 — Ist-Stand auf main (Karte #37064)

- main enthält den Nach-Budget-Stand **schon**: Rest-Merge `d1aee86f4` (10:33Z) hat die
  Rebase-Kette `c9eefa2c9 → a1da5370f → 200cf89fb → 402104aed` gemergt.
  Die im Briefing genannten Lane-SHAs (`3f7bc6ec3`, `caab4ae01`, `b831d0342`, `47e883780`)
  sind die **Vor-Rebase**-SHAs und daher keine main-Vorfahren; ihre Rebase-Pendants sind es
  (`git merge-base --is-ancestor 402104aed main` → **rc=0**, ebenso c9eefa2c9/a1da5370f/200cf89fb).
- Ausgelieferter Atlas: `public/v2/bosses/moor_queen/atlas.png`, **sha256
  `d209dffe64c797c4…9c4e41fc`** (81 442 B, 1024²), md5 `66ecd6bcb95c8d0ab5b6c927c78747c5`
  — identisch mit dem Test-Pin `tests/m11-boss-gesichter.test.ts:129` (+ Zelle
  `bosses.ts`-Manifest `source: forge`, cellPx 128, 8×8, framesPerDir 8).
- `src/render3d/bosses.ts` führt **beides**: die `FORGE_JOBS`-Zeile `moor_queen`
  (Close-Merge) **und** `LINEAR_ALBEDO_BOSSES = {"moor_queen"}` (`bosses.ts:55`,
  `atlas.colorSpace = THREE.NoColorSpace` in `bosses.ts:933`) → der Shader dekodiert selbst,
  keine doppelte Gamma-Dekodierung.
- **Live-Shots** (Pfad/Flags: Default-3D `?r=three&sim=bind&probe=1`, Boss-Slot 0 per
  `__lf3d.bosses.spawn(0)`, 2,5 s Wartezeit, Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler):
  - `ingame-moor-queen-960x540.png` md5 `cd7edefd3f063a8bcde73e4f84cc4c11`
  - `ingame-moor-queen-1280x720.png` md5 `c9ef6d492ae775285e0df1d0532caf43`
  - 4×-nearest-Crops: `ingame-moor-queen-960-crop4x.png` (`37ad0306…`),
    `ingame-moor-queen-1280-crop4x.png` (`31f51324…`)
  - isolierter Boss-Layer (bootBossesProbe, gleicher Shader/Licht): `visual-v25-crop3x.png`
    (`e007e89b…`; Quelle `~/games/.evidence/m11-assets-moor-queen-bruecke/v25-main-visual-moor_queen-1280x720.png`)
- **Render-Pfad-Hinweis (wichtig für jedes AD-Urteil):** im **Default**-Pfad rendert
  moor_queen als Billboard aus diesem Atlas. Der GLB-Prop-Pfad (`MoorQueenPropLayer`) ist
  nur über `?propProbe=moor-queen` (`src/render3d/main.ts:2585`) erreichbar und hat keine
  Spiel-Aufrufstelle. Belegt über `performance.getEntriesByType("resource")` im Lauf:
  geladen werden `…/v2/bosses/moor_queen/boss.json`, **`…/atlas.png`**, `…/atlas_normal.png`
  — kein `bridge.json`, kein `moor-queen/model.glb`. Das gezeigte Live-Bild ist also der
  ausgelieferte v25-Atlas; die blau-graue Anmutung im Spiel kommt aus dem Mondlicht der
  Szene (grüne Moos-Albedo unter blauem Nachtlicht), nicht aus einem anderen Asset.

*Karte #37064 abgeschlossen: Ist-Stand + Live-Shots + Render-Pfad-Beleg (`atlas.png`/
`atlas_normal.png` geladen, kein bridge/GLB) stehen oben; main-SHAs per
`merge-base --is-ancestor` geprüft.*

## K1 — Rebase/Vertrag (Karte #37065)

Der Rebase ist durch den Rest-Merge erledigt; auf dem Lane-Branch war nichts nachzuziehen
(`git diff main m11-assets-moor-queen-bake-v25-ad` leer außer Board). Stattdessen verifiziert:

- `npx tsc --noEmit` rc=0; `npm run build` rc=0 (982 ms, 17 Prop-GLBs nach `dist/v2/props`).
- Volle Suite: **605 Dateien / 6 556 Tests grün, 1 skipped, 0 fail** (54,3 s).
- **Keine Testabschwächung:** einziger geänderter Test-Wert ist der Atlas-sha256-Pin
  (`tests/m11-boss-gesichter.test.ts:129`, Pflege nach Atlas-Tausch); Assertions/Schwellen
  unverändert.

## K2 — Probe (Karte #37066)

Ein Lauf mit hartem Timeout (Log `~/tmp/m11-assets-moor-queen-bake-v25-ad/probe-v25-main.log`):

`timeout 400 node scripts/m11-moor-queen-bruecke-probe.mjs --label v25-main --out ~/games/.evidence/m11-assets-moor-queen-bake-v25-ad/v25-main.json`

| Viewport | Pfad/Flags | quadHpx | Faktor/Zelle(128) | Soll | Δ |
|---|---|---|---|---|---|
| 1280×720 | `?sim=bind&res=host&probe=1` | 114,3 | **0,893×** | 0,893 | 0,000 |
| 2560×1600 | `?sim=bind&res=native&probe=1` | 253,8 | **1,983×** | 1,982 | 0,001 |

`pass=true`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(SwiftShader-frei), **0 JS-Fehler** (Game- und Visual-Pass).

Geometrie/Frames, unabhängig aus dem gelieferten Atlas nachgemessen
(`~/tmp/…/atlas-metrics.mjs`, Werkzeug nicht committet):

- **64/64 distinkte Zellen** (sha256 je 128er-Zelle), Inhalt median 99 px hoch.
- **Kopffreiheit 14 px** (min. Top-Gap über alle 8 Richtungen); Bake-Gate-Spread **3 px**
  (Körperband). Strenge Voll-Zell-BBox: Spread 5–8 px, weil der Hop den Inhalt um **8 px**
  hebt (`hopLuftFrame4` = 8 px Bodenluft, Gate ≥ 4) — Translation, kein Scale.
- **Speckle** (opak mit 4 transparenten 4-Nachbarn): 27 gesamt, max 3 pro Zelle
  (v8 hatte 5,8–7,5 % Einzelpixel-Inseln).

*Karte #37065 abgeschlossen: Rebase war durch den Rest-Merge erledigt (No-op), Vertrag
verifiziert — tsc/build rc=0, 605 Dateien / 6 556 Tests grün, keine Assertion gelockert.*

*Karte #37066 abgeschlossen: genau ein Probe-Lauf, `pass=true`, 0,893×/1,983×,
0 JS-Fehler; Geometrie/Frames unabhängig am Atlas nachgemessen (64/64 distinkt,
Kopffreiheit 14 px, Spread 3 px, Hop-Luft 8 px).*

## Bake-Stände v21 / v25 (Doku-Nachtrag, weil v25 in der Lane fehlte)

### v21 (`caab4ae01`) — Sockelschnitt 3 % über `BASE_BAND`

Nach v20 blieb beim Hop ein **grüner Saum** unter der Figur (Schnitt genau auf `BASE_BAND`,
die mitwandernde Clipping-Ebene legte eine 1-px-Mooszeile frei). v21 schneidet **3 % über
`BASE_BAND`** in den Körper (`scripts/m11-moor-queen-bruecke-bake.mjs`, Sockel-/Fit-Block).

- Atlas 85 165 → **81 536 B**, Emissive 7 413 → 7 625 B, Normal 152 050 → 140 216 B.
- Geometrie-Gate: **Spread 3 px / Kopffreiheit 14 px**; Probe **0,893× / 1,982×**, 0 JS-Fehler.
- Beleg d0-Zeile: `row-d0-v21`, in `~/games/.evidence/m11-assets-moor-queen-bruecke/`.
- Test-Pin nur nachgezogen (Hash), keine Assertion-Änderung.

### v25 (`b831d0342`) — AD-Hebel 1: Zonen-Recolor + Rauschfilter

1. **Robe nur Moos 29/30/31 im Verhältnis 20:50:30** (statt drei Quantil-Stufen aus dem
   Modell-Shading) — ein Material, drei Werte, kein Knochen-/Mondlicht-Ton im Rumpf.
2. **Mondlicht 10/11 nur im Gesicht**, dazu **2 Augen** (1×2 px Ink) + **1 px Lichtkante**
   darüber (AD: „Gesicht ohne Augen = kein Fokus"). Krone Gold 18–20 nur in der Kronen-Zone.
3. **Speckfilter** gegen 1-px-Komponenten (2 Durchläufe, < 2 opake 8-Nachbarn) +
   Sockelschnitt 3 % über `BASE_BAND` (aus v21).

- Atlas **81 442 B** (Emissive 7 481 B, Normal 140 216 B), Inhaltshöhe Median 99 px,
  Frame-Gate min. Nachbar-Diff **741 px** (≥ 400), Probe **0,893× / 1,982×**, 0 JS-Fehler.
- Pin: `tests/m11-boss-gesichter.test.ts:129` = `d209dffe…4c4e41fc`.
- **In der Lane ohne AD-Urteil** — genau dafür existiert dieser Job.

### `47e883780` / `402104aed` — Vertrag

`FORGE_JOBS`-Zeile `moor_queen` **plus** `LINEAR_ALBEDO_BOSSES` (nur moor_queen); Test-Hash
auf den gelieferten Atlas, 49/49 Vertragstests grün. Der Atlas ist palettentreu; der
Boss-Shader dekodiert selbst (kein sRGB-Doppel-Decode).

## K3 — AD-Abnahme (Karte #37067)

### Beleg-Fehler zuerst (wichtig für jede Folge-Lane)

Die ersten Live-Crops dieser Lane zeigten **den Spieler, nicht den Boss**
(blau-graue Kapuzenfigur mit Laternenkugel bei ~(630,340) @1280). Ursache:
`__lf3d.kamera.figures()` liefert für den Boss eine NDC-Projektion **außerhalb**
des Bilds (`ndcX −1,11`, d. h. x = −67 px), obwohl der Boss sichtbar im Frame stand —
die daraus gebauten Crops trafen also irgendeine andere Stelle. Verlässlich ist die
Position aus dem **Boss-Layer-Mesh**: `__lf3d.bosses.layer().entries.find(e=>e.boss==="moor_queen").mesh`
→ `matrixWorld` → `__lf3d.projectToScreen(x, z, y)`. Damit lag der Boss bei
(455, 261–360) @1280 und die Crops treffen ihn exakt.
Zusatz: `__lf3d.bosses.layer()` ist erst nach `await __lf3d.bosses.ready()` gesetzt;
ein `spawn()` davor erzeugt keinen Billboard (nur Sim-Boss, HP-Leiste).
**Lehre:** Boss-Live-Belege nie über `figures()` croppen — Layer-Mesh + `projectToScreen`,
und ein Crop ohne sichtbaren Boss ist kein Beleg.

### Erstes AD-Urteil (v25, art-director) — **FAIL 2,5/5**

Urteil auf den (teilweise falschen) Crops + Sheet; Gate-Befund G1 **FAIL** (Krone/Gesicht
ohne Trennkante) war **korrekt und am Atlas nachgemessen**: in d0f0 lag `#ef9130` (Gold)
direkt neben `#d9ddcd` (Gesicht), 16 direkt benachbarte Paare ohne Ink, über alle 64 Zellen
22–36 Paare/Zelle; die 1-px-Kontur existierte nur an der Silhouetten-Außenkante.
Zweiter Befund: die Augenreihe `0,165·bh` traf den 3-px-Hals (Kappenbreite 16 px) →
Gesicht ohne sichtbare Augen. Beides mit Datei:Zeile benannt
(`scripts/m11-moor-queen-bruecke-bake.mjs`, Zonen-Block + Augenreihe) → **eine** erlaubte
Bake-Iteration.

Zweite unabhängige Sicht (vfx-check, gleiche falsche Crops): **FAIL 3,2/5**
(stärkste Punkte: echte Animationsschleife, sauberes Sheet; Schwächen: Live-Lesbarkeit).

### Bake v31 — genau EIN Hebel (Trennink + Augenlage)

`scripts/m11-moor-queen-bruecke-bake.mjs` (kein Test-/Schwellen-Eingriff):

1. **1-px-Trennink Krone/Gesicht:** erste Gesichtszeile (`rel = 0,105·bh`) unter einer
   Kronenzeile (Gold 18/19/20) wird Ink (Index 1). Nachher d0f0: y=36-37 `#ef9130`,
   **y=38 `#0a0e16`**, y=39+ `#d9ddcd` — die Kante sitzt.
2. **Augenreihe 0,165·bh → 0,135·bh** (Mitte der Kappenfläche statt Hals); X weiter aus
   der echten Gesichtsbreite der Zeile.

Bake-Lauf (deterministisch, `~/tmp/m11-assets-moor-queen-bake-v25-ad/bake-v31.log`):
Geometrie-Gate **Spread 3 px / Kopffreiheit 14 px** OK, Frame-Gate **min 739 px** (≥ 400) OK,
Inhalt medH 99 px. Atlas **sha256 `33e18a93…fa8aaf`** (md5 `05ca203d…`), Emissive 7 481 B,
Normal 140 216 B unverändert.
Nachgemessen am neuen Atlas: **64/64 distinkte Zellen**, Speckle 27 gesamt / max 3 pro Zelle,
Top-Gap 14 px, Frame-4-Bodenluft 8 px.

Probe (`v31-probe.json`, ein Lauf mit Timeout, Log `probe-v31.log`):
**0,892× @720p / 1,984× @1600p** (Δ 0,001 / 0,002 gegen Soll), `pass=true`,
Renderer Intel RPL-S, **0 JS-Fehler**.
Vertragstests: `m11-boss-gesichter` + `bosses-v2-integrate` + `boss-bridge` +
`render3d-boss-atlas-cell` **49/49 grün** (nur der Atlas-sha256-Pin nachgezogen).

Neue Live-Belege (Pfad `?r=three&sim=bind&probe=1`, Boss-Slot 0, 2,3 s nach Spawn,
Boss über Layer-Mesh lokalisiert, Crop 5× nearest):
- `live-v31-1280x720-t2300.png` md5 `1be627b4754d1ecef7d531e46aed2eda`
- `live-v31-1280x720-t2300-crop5x.png` md5 `84c92f0cf61fc303e1ef1de6eedb799b`
- `live-v31-960x540-t2300.png` md5 `043809eb49474e40b8057cf10a07955c`
- `live-v31-960x540-t2300-crop5x.png` md5 `a075ca47c8fb4a067f220d81a790e302`
- Sheet/Zeile/Kopf: `v31-atlas-sheet-2x.png` (`4c71df7e…`), `v31-atlas-d0-3x.png`
  (`668ff49b…`), `v31-head-8x.png` (`1b2413a5…`)

### Prozess-Fehler dieses Laufs (ehrlich)

1. Die ersten drei Messläufe/Shots wurden im **main-Worktree** statt im Lane-Worktree
   ausgeführt (Shell-`cd` auf `/home/ai/games/lanternfall`). Folge: zwei Doku-/Board-Commits
   (`d2cdb43e5`, `003f820d8`) landeten auf **main** statt auf dem Lane-Branch. Inhalt ist
   additiv (Doku + Karten #37064–#37066), aber es ist ein Regelbruch; ab hier läuft alles
   ausschließlich in `/home/ai/games/lf-lanes/m11-assets-moor-queen-bake-v25-ad`.
2. Der Claim für die Atlas-/Bake-/Test-Dateien läuft unter Owner `main` (Job-ID
   `m11-assets-moor-queen-bake-v25-ad`), obwohl der Job im Lane-Worktree läuft. Deshalb
   blockt `claimcheck.py` Commits im Lane-Worktree für `docs/lanes/m11-assets-moor-queen-bruecke.md`
   (K4-Nachtrag dort) — Ergebnis-Doku liegt in dieser Datei; Bedarf steht in
   `/home/ai/games/.dispatch/requests.md`.

### Re-Urteil auf v31 (korrigierte Belege) — **AD 4,0/5 PASS**, zweite Sicht **4,1/5 PASS**

Beide Kontrolleure bekamen dieselben md5-Belege (Live 960/1280, 5×-Crops, Sheet, d0-Zeile,
Kopf 8×) und urteilten **unabhängig**. Pfad/Flags für beide: Default-3D
`?r=three&sim=bind&probe=1`, Boss-Slot 0, 2,3 s nach Spawn (Spawn-Intro beendet),
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler.

| Gate | AD (art-director) | zweite Sicht (vfx-check) |
|---|---|---|
| G1 1-px-Trennink Krone/Gesicht | **PASS** — y=38 durchgehend `#0a0e16` (x55–71), 0 direkte Krone↔Gesicht-Nachbarschaften in 64 Zellen | **PASS (live)** — im Atlas bestritten, im Live-Bild volle dunkle Zeile bei y=323 |
| G2 Rumpf-Kontrast live | **PASS** — Robe `#658b3e` (Y'≈119) vs. Boden `#4a3c29` (62) = 1,7–1,9× | **PASS (4,0)** — klar getrennt von Boden/Gras/Spieler; Abzug nur bei Buschrücken |
| G3 kein 1-px-Rauschen | **PASS** — 27 Speckles, max 3/Zelle | **PASS (5,0)** — 0 innere Einzelpixel, 6 isolierte auf 1024² |
| G4 64 distinkte Frames | **PASS** — 64/64, min Diff 739 px, Hop 8 px | **PASS (4,5)** — 14 px Bob, 4,7 px Sway, Loop f7→f0 2 px |
| **Note** | **4,0 / 5 PASS** (knapp) | **4,1 / 5 PASS** |

**Auflösung des Widerspruchs bei G1 (dritte Quelle, Pixel-Dump):** die zweite Sicht behauptet
„0/64 Zellen mit Ink-Trennzeile". Der Dump des gelieferten Atlas (d0f0, Spalten x=60/64/68)
zeigt `y=36-37 #ef9130` → **`y=38 #0a0e16`** → `y=39+ #d9ddcd`, also genau die Ink-Zeile; der
AD hat dasselbe gemessen. Die zweite Sicht hat vermutlich eine andere Zeile/Datei betrachtet
(ihre Zahlen zu den Augen — 2 px `#FFF8E6` + 1 px `#101724` — passen zum v31-Augenstempel).
Für die Abnahme zählt der gemessene Dump; das Urteil selbst ist davon nicht abhängig
(beide ≥ 4,0).

**Nicht blockierende Restpunkte** (im Board als Folge, kein Bake mehr):
1. Gesicht/Kragen ist die flachste Zone (ein Gesichtston, Kragen fast schwarz als Balken);
   in der 3/4-Pose kollabieren die Augen auf 1 px.
2. Detaildichte: 10 Palettenfarben/Zelle gegen 17–26 bei bone_lord/pale_shepherd/hollow_king;
   keine Arme/Hände, reine Kegel-Robe („bekrönter Umhang").
3. Live-Größe 74 px @960 / 99 px @1280 = **13,7 % Bildhöhe** (Band 15 % wird knapp
   unterschritten — das ist der Skalierungs-Korridor 0,893×, nicht der Bake).
4. Robe im 4×-Crop speckelig (1-px-Braunpunkte + Renderer-Dither), Gras derselben
   Grün-Familie kann die Silhouette brechen.

**Abnahme-Entscheidung: PASS.** AD-Tor ≥ 4,0 erreicht (4,0 / 4,1), keine Testabschwächung,
Probe `pass=true`, 0 JS-Fehler, Suite grün. Merge-Empfehlung: Lane-Branch
`m11-assets-moor-queen-bake-v25-ad` (Tip `60d15bace`) — main hat noch v25
(Atlas md5 `66ecd6bc`), der Branch bringt v31 (md5 `05ca203d`, sha256 `33e18a93…`).

## K4 — Doku + Abschluss (Karte #37068)

- **Bake-Stände vollständig dokumentiert:** v20 (`3f7bc6ec3`), v21 (`caab4ae01`), v25
  (`b831d0342`), Vertrag `47e883780`/`402104aed` — plus **v31** (dieser Job) mit Hebel,
  Gates und Belegen. Der Nachtrag im Brücke-Doku-File
  (`docs/lanes/m11-assets-moor-queen-bruecke.md`) war durch den Claim (Owner `main`)
  blockiert; Inhalt steht hier und muss beim Merge übernommen werden.
- **Board:** #37064 (K0 Ist-Stand), #37065 (K1 Rebase/Vertrag), #37066 (K2 Probe),
  #37067 (K3 AD-Abnahme), #37068 (K4 Doku/Abschluss).
- **Folgekarten-Empfehlung (kein Bake):** Gesicht/Kragen-Zone (zweiter Ton, Kragen
  auflockern), Detaildichte/Arme gegen die Geschwister-Bosse, Live-Größe 13,7 %
  (Skalierung/Band, nicht Bake), Robe-Speckle im Renderer-Dither.
- **Offen/fremd:** main hat noch v25; der Merge dieses Branches bringt v31.

## Ergebnis

Der Nach-Budget-Stand war **nicht** verloren: v20/v21/v25 + `LINEAR_ALBEDO_BOSSES` standen
nach dem Rest-Merge `d1aee86f4` bereits auf main (Rebase-Pendants `c9eefa2c9`, `a1da5370f`,
`200cf89fb`, `402104aed`). Ein Rebase war nicht nötig; gebraucht wurde das fehlende
AD-Urteil. Auf dem Weg fiel ein echter Bake-Defekt auf (Krone/Gesicht ohne Trennink,
Augen auf dem Hals) — mit genau einer Iteration behoben (v31), danach **AD 4,0/5 PASS**.
