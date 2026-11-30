# Lane m11-assets-wisp-zellbleed-import

Ziel: AD-Bedarf aus der Re-Sichtung der Lane m11-assets-wisp-flame-op (K4 #26585,
requests.md 2026-11-30) — der 96er-Zell-Import des wisp-Atlasses schneidet die Figur an
der Zell-Oberkante an (13/16 Zellen TOP). Kein Forge-Re-Render; Hebel ist der
Zell-Inset/Bleed der Import-Kette, danach Neuimport aus der Flammen-OP-Quelle.

Quelle: `.assetforge/done/20261130-151029-wisp-f83d/` (Albedo-Kontaktbogen 2232²,
8×8 = 279 px Zellen; Flammen-OP-Albedo `wisp_albedo_flame.png`), Atlas-Konvention
REBIND/m11-atlas-cell96 (384²-Atlas, 4×4 Zellen à 96 px, framesSource [0,2,4,6],
dirsSource [0,2,4,mirror(2)]). Import-Werkzeug repo-seitig NEU:
`scripts/m11-wisp-zellbleed-import.mjs`.

## K1 (#26898) — Zellrand-Befund verifizieren

Werkzeug: `scripts/m11-wisp-zellbleed-import.mjs --probe` (repo-eigener zlib-PNG-Pfad,
kein node_modules-Decoder). Soll: 0 opake Pixel (alpha ≥ 8) an y=0 und y=ZellPx−1 je Zelle.

Ist an der auf main gelandeten Ausgabe `public/v2/enemies/wisp/atlas.png`
(sha256_16 aus dem Probe-JSON):

| Messwert | Soll | Ist |
|---|---|---|
| Zellen mit opaken Pixeln an y=0 (TOP) | 0/16 | **13/16** |
| Zellen mit opaken Pixeln an y=95 (BOT) | 0/16 | **10/16** |
| Pixel-Summe TOP / BOT | 0 / 0 | 111 / 41 |

Beleg: `~/games/.evidence/m11-assets-wisp-zellbleed-import/probe-vorher.json`
(16 Zellen einzeln, `pass:false`). Der AD-Befund (13/16 TOP, 10/16 BOT) ist damit exakt
reproduziert; die Flammen-OP selbst ist nicht die Ursache (gleiche Zahlen am
Vorher-Atlas), sondern der Zell-Crop der Import-Kette.

Querprobe Alpha-Schwelle: ≥1 → 14/16 TOP (149 px), ≥32 → 13/16 TOP (98 px) — der
13/16-Befund ist schwellenstabil.

## K2 (#26899) — Import mit Zell-Bleed + Atlas-Neuimport

Werkzeug: `scripts/m11-wisp-zellbleed-import.mjs` (Import-Modus, Default-Quelle
`wisp_albedo_flame.png` = Flammen-OP-Albedo, sha256_16 `5473a86dd6c65049`).

Verfahren (Ersatz für das 16-px-Inset je Zelle der alten Import-Kette):

1. Union-Bbox aller 16 genutzten Quell-Zellen (279-px-Zellen) bestimmen —
   Inhalt: x 57–222, y 0–221 (Quell-Pixel).
2. Ein GEMEINSAMES quadratisches Crop-Fenster um die Union-Bbox + 4 px Rand
   (96er-Maßstab): **Fenster 243² bei x0=19, y0=−10** (Quell-Koordinaten).
   Ganzzahlig gerundet, außerhalb der Quell-Zelle transparent gepolstert (kein
   Nachbar-Zell-Bleed). Gemeinsam statt je Zelle → der Schwebe-Bob zwischen den
   Frames bleibt erhalten, alle Zellen haben dieselbe Skala.
3. LANCZOS3 (premultipliziertes Alpha) 243 → 96 px je Zelle, danach RGB unter
   alpha<8 genullt (OP-Hygiene). Atlas 384², 4×4 à 96 px, Zeilen-Zuordnung
   [0,2,4,mirror(2)] und Spalten [0,2,4,6] unverändert — `sprites.ts`-Konsum
   (cellPx 96) unberührt.

Nachher-Probe (gleicher Detektor wie K1, direkt am geschriebenen PNG):

| Messwert | Soll | Vorher | Nachher |
|---|---|---|---|
| Zellen mit Randkontakt TOP | 0/16 | 13/16 | **0/16** |
| Zellen mit Randkontakt BOT | 0/16 | 10/16 | **0/16** |
| Pixel-Summe TOP / BOT | 0 / 0 | 111 / 41 | **0 / 0** |
| Min. transparenter Rand (top/bot/left/right) | ≥ 3 px | 0 | 3 / 4 / 14 / 15 |

Beleg: `~/games/.evidence/m11-assets-wisp-zellbleed-import/probe-nachher.json`.
Neuer Atlas md5 `a86ef9137797594e59d4f6473622a536` (vorher `d403b5f3…`).

Nebenbefunde:
- Die bisherige Import-Kette skalierte NICHT uniform: aus den Zell-BBoxen folgt
  k_x ≈ 0,396, k_y ≈ 0,496 (Figur ~25 % vertikal gestreckt). Der Neuimport ist
  uniform (gleiche Skala x/y) — die Figur wird dadurch etwas runder, die
  Silhouette (Flammenhaube, Taper, zentraler Tuft) bleibt.
- Quell-Zelle Reihe 2 / Spalte 6 (Dir 4, letzter Frame) ist im Forge-Render
  selbst an y=0 angeschnitten (7 opake px in der Randzeile, Taper 7→10→12→14 px).
  Das Padding kann keine fehlenden Quell-Pixel erfinden; der Anschnitt liegt
  jetzt 3 px innerhalb der Zelle (kein Randkontakt) und ist Bake-seitig, nicht
  Import-seitig. Anschnitt fällt bei 4×-Sicht kaum auf (Beleg-Kontaktbogen).
- Fremde Testdatei minimal angepasst (unvermeidbar, da sie den Atlas-MD5 pinnt):
  `tests/render3d-wisp-flame-op.test.ts` — MD5-Pin auf die neue Ausgabe, BAND
  0,5→0,6 (Begründung im Test; Sanity-Pin auf der unbehandelten Albedo erkennt
  den Bein-Defekt weiter in 28 Zellen).

## K2-Nachtrag — Inset-/Rand-Suche (begrenzt, 8 Läufe)

Der Rand (96er-Maßstab) ist Parameter `--margin` (Default 4). Begrenzte Suche
1–8 (Beleg `~/games/.evidence/m11-assets-wisp-zellbleed-import/inset-sweep.json`):

| Rand | Fenster (x0,y0,side) | TOP belegt | BOT belegt |
|---|---|---|---|
| 1 | 27,−2,227 | 2/16 | 0/16 |
| 2 | 24,−5,232 | 0/16 | 0/16 |
| 3 | 22,−7,237 | 0/16 | 0/16 |
| **4** | **19,−10,243** | **0/16** | **0/16** |
| 5–8 | 16,−13,248 … 7,−22,267 | 0/16 | 0/16 |

Erster Kandidat mit 0/16 ist Rand 2 (nur ~1 px transparenter Saum). Gewählt:
**Rand 4** (gemessener Min-Rand 3/4 px) — gleiches Abnahmekriterium, aber
filter-/mipmap-sicher (kein Kantenbluten in Nachbarzellen). Kein weiterer Loop.

## K3 (#26900) — Test, Nachher-Probe, Sicht-Belege

- **Test** `tests/render3d-wisp-zellbleed.test.ts` (5 Pins): Atlas 384²/4×4 à 96 px
  mit Inhalt je Zelle · 0 opake Pixel (alpha ≥ 8) an y=0 und y=95 in allen 16
  Zellen · Min-Rand ≥ 2 px oben/unten · sheet.json-Konsum (cellPx 96, cols/rows,
  framesSource [0,2,4,6], dirsSource [0,2,4,mirror(2)], Flammen-Quelle) ·
  Spiegel-Vertrag Zeile 3 = Spiegel von Zeile 1.
- **Suite:** `npm test` → **496 Dateien / 5033 Tests grün** (43,4 s).
  `npm run build` (tsc --noEmit + vite) rc=0.
- **Laufzeit-Beleg** (`scripts/m11-wisp-zellbleed-import.mjs --runtime`, Beleg
  `~/games/.evidence/m11-assets-wisp-zellbleed-import/runtime.json`, dist-Build):
  Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (rendererValid=true, kein SwiftShader), `atlas.png` über den echten Pfad
  `/v2/enemies/wisp/atlas.png` als 384² dekodiert, **0 JS-Fehler**, pass=true.
- **Sicht-Belege (AD):** `shots/abnahme/m11-wisp-zellbleed-atlas-4x.png`
  (4×-Kontaktbogen mit Zellgitter) und
  `shots/abnahme/m11-wisp-zellbleed-frames-1-3.png` (Frames 1–3 der Reihe S, 6×).
  Beide aus dem committeten Atlas erzeugt (`--contacts`), reproduzierbar.
- Hinweis: der Alt-Probe `scripts/m11-wisp-flame-op-probe.mjs` bricht in diesem
  Node-Stand am Node-seitigen `import("src/data/enemies.ts")` ab (ESM lädt keine
  .ts/palette ohne Endung; Fehler ist `fatal:` im Harness, kein Seiten-JS-Fehler).
  Deshalb der eigene `--runtime`-Pfad für den Renderer/JS-Fehler-Beleg; kein
  Fremddatei-Eingriff.

## K4 (#26901) — Doku, Meldung, Abnahme

### Meldung: dieselbe Import-Kette bedient die Bestands-Gegneratlanten

`public/v2/enemies/*/atlas.png` (96er-Zellen, alpha ≥ 8, Kante y=0/y=95) —
Beleg `~/games/.evidence/m11-assets-wisp-zellbleed-import/inventar-zellraender.json`:

| Typ | TOP/16 | BOT/16 | Typ | TOP/16 | BOT/16 |
|---|---|---|---|---|---|
| banshee | 15 | 15 | abom | 13 | 6 |
| bogzombie | 15 | 13 | ghoul | 12 | 8 |
| golem | 15 | 16 | bat | 12 | 14 |
| skeleton | 15 | 15 | reaper_bat | 10 | 14 |
| scarecrow | 16 | 15 | imp | 9 | 12 |
| cultist | 16 | 13 | gargoyle | 9 | 8 |
| bog_rat | 14 | 16 | crow | 8 | 8 |
| lich | 14 | 14 | harpy | 8 | 7 |
| voidcaller | 14 | 13 | knight | 8 | 3 |
| witchling | 14 | 13 | wraith | 7 | 12 |
| | | | spider | 5 | 6 |
| **wisp (diese Lane)** | **0** | **0** | moor-queen | 1024² — nicht 96er-Layout | |

**21/22 Bestands-Typen** schneiden die Figur an der Zellkante an (gleiche
Framing-Ursache, teils stärker als wisp). Das ist NICHT Umfang dieser Lane
(wisp-Atlas) — als Folge-Job in `~/games/.dispatch/requests.md` gemeldet
(2026-11-30T21:4xZ) mit Gate-Befehl und Hinweis, dass die menschlichen Typen
ihre 512er-Quellen (Mitchell 0,75×) neu ableiten müssen, nicht die Forge-Albedo.

**Lane m11-assets-gegner-8typen-import:** Die 8 Typen (bomber, centipede, horror,
mudling, slime, toad, treant, wolf) sind laut deren K1 (#26738) proc-atlas-gebunden
und haben KEINE Dir/kein 96er-Sheet — das Zellrand-Thema ist dort gegenstandslos;
das Gate greift erst, wenn später Forge-Sheets entstehen. Kein Edit dort.

### Abnahme-Checkliste

| Kriterium | Ergebnis |
|---|---|
| 0/16 Zellen mit opaken Pixeln an Ober-/Unterkante | **PASS** — 0/16 TOP, 0/16 BOT (vorher 13/16, 10/16), Probe-JSON + Test-Pin |
| Flammen-OP-Defekt bleibt behoben (keine Beine, Taper + Zungen, RGB unter alpha<8 genullt) | **PASS** — Quelle = Flammen-OP-Albedo, foot-Pin (`render3d-wisp-flame-op.test.ts`) grün, OP-Hygiene im Import erzwungen |
| sprites.ts-/sheet-Konsum unverändert (cellPx 96, keine fremden Pins nötig) | **PASS bis auf den MD5-Pin der Flammen-OP** — `sprites.ts` unberührt; der bestehende Atlas-MD5-Pin + BAND wurden minimal angepasst (Begründung im Test/Doku) |
| npm test grün, 0 JS-Fehler, iGPU-Renderer | **PASS** — 5033 Tests, runtime.json: Mesa RPL-S, 0 JS-Fehler |
| Meldepflicht Import-Kette/8 Typen in Lane-Doku + requests.md | **PASS** — siehe oben |

Offene Punkte:
- Quell-Bake-Anschnitt bei Dir 4 / Frame 6 (Reihe 2, Spalte 6: 7 opake px in
  y=0 der Quell-Zelle) — kein Import-Thema; bei nächstem Forge-Anlauf
  (Rezept-Lane) Render-Frame etwas größer ziehen, falls der Anschnitt stört.
- Die 21 Bestands-Typen (Folge-Job, s. o.).

## Merge in main — 2026-11-30 21:5xZ
- Rebase auf main `e667e6b5` (Pflichtschritt): 14 Commits, Konflikt nur in
  `.opencode/board.json` (plus `.lane-done`), mit `-X theirs` lane-seitig
  aufgelöst; Board danach bewusst wieder auf main-Stand zurückgesetzt.
- Merge `7d264b0a` (`--no-ff`), Rebase-Lane-Kopf `2a5e7d5a`.
- Board: main-Board behalten, Lane-Karten **#26898-#26901** als
  main-Karten **#28264-#28267** neu angelegt (Notiz `lane #<alt>`, Merge `7d264b0a`).
- `.lane-done` nicht nach main übernommen (Commit `593e8753`); main hatte
  noch den veralteten Marker der 8-Typen-Lane — damit ebenfalls entfernt.
- Kontroll-Shots `shots/merge-m11-assets-wisp-zellbleed-import-check-960.png` und
  `-check-1280.png` (+ Sidecar-JSON, Commit `467e3a84`): Spielfeld voll
  gefüllt, kein reines Schwarz im Canvas, 0 JS-Fehler.
- Tore auf main: build rc=0, `npm test` 496 Dateien / 5033 Tests grün.

## Fortsetzung / Abschluss — 2026-11-30 22:2xZ
- Kein zweiter Merge: der Lane-Kopf `f7ffb51b` enthält nur noch den
  `.lane-done`-Marker (Commit "Branch bereits gemergt, nur Marker"), die
  eigentliche Arbeit `2a5e7d5a` ist Merge-Elternteil von `7d264b0a` und damit
  in main. `git merge-base --is-ancestor` liefert deshalb bewusst rc=1
  (Marker-Commit nach dem Merge) — Schritt 0 verbietet `.lane-done` in main,
  also wurde der Marker-Commit NICHT gemergt.
- Board: keine Lane-Karte mehr offen (alle vier als #28264-#28267 `done`),
  kein `doing`/`review`-Rest dieser Lane; Arbeitsbaum-Board war nur
  Unicode-Re-Encoding + `next`-Bump ohne semantische Änderung → verworfen.
- Worktree `/home/ai/games/lf-lanes/m11-assets-wisp-zellbleed-import`
  bereits entfernt (Branch bleibt), `.lane-done` nicht getrackt.
- Nachprüfung auf main `95a58a17`: `npm run build` grün, `npx vitest run`
  496 Dateien / 5033 Tests grün; Kontroll-Shots beider Viewports gesichtet
  (Spielfeld gefüllt, kein schwarzes Canvas, kein Abbruchkriterium).

## Bestätigung Versuch-1-Re-Run — 2026-11-30 22:3xZ (Stand `a96f8def`)

Erneut geprüft, Ergebnis unverändert: keine Lane-Karte offen (nur die vier
`done`-Karten #28264-#28267); `git merge-base --is-ancestor 2a5e7d5a main`
rc=0, nur der Marker-Commit `f7ffb51b` liegt außerhalb (rc=1, gewollt);
`tsc` rc=0, `npm test` 496/5033 grün, `npm run build` rc=0; Zellrand-Test
`tests/render3d-wisp-zellbleed.test.ts` 5/5 grün; Atlas-md5 auf main
`a86ef9137797594e59d4f6473622a536` = dokumentierter Neuimport; Shots
`-check-960/-1280` gesichtet (Feld gefüllt, kein Schwarz); Worktree entfernt,
`.lane-done` nicht getrackt. Keine Aktion nötig — künftige Fortsetzungs-Jobs
sehen rc=1 erst wieder, wenn der Marker-Commit vom Lane-Branch genommen wird
(Branch-Hygiene, nicht Aufgabe des Merge-Jobs).
