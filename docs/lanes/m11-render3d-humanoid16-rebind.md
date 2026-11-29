# Lane m11-render3d-humanoid16-rebind

Anlass: Urteils-Lane `m11-enemies-humanoid-16-repost-urteil` (Commit `3b87a18d`) hat in K4 belegt,
dass ALLE 16 `public/v2/enemies/<t>/atlas.png|sheet.json` die VOR-Repost-Version tragen
(Atlas-Bakes 07:32–08:55Z, Repost-Überschreibung der done-Dir-Albedos erst 09:37–09:44Z;
Beleg `~/games/.evidence/m11-enemies-humanoid-16-repost/k4-sync.json`). Die nachbearbeiteten
Sheets (adaptive Palette, Urteil 9/16 PASS) sind im Spiel nicht sichtbar.

Diese Lane leitet die 15 humanoiden Atlas-Dateien (OHNE voidcaller — fremd-claimed von
`m11-render3d-voidcaller-atlas-fix`) aus den repost-done-Dirs neu ab und bindet sie.

## K1 Mapping + Vorher-Beleg

Scan: `~/tmp/m11-humanoid16-rebind/k1-scan.py` → Beleg
`~/games/.evidence/m11-render3d-humanoid16-rebind/k1-mapping.json`.
Kriterium wie Urteils-Lane: `result.json` enthält `repost`-Objekt, neuester Timestamp-Prefix
des done-Dir-Namens gewinnt. Ergebnis: 119 done-Dirs, **45 repost-Jobs** (45/45, wie im
Briefing), **15/15 Typen gemappt** (voidcaller ausgeklammert), Mappings identisch zur
K1-Tabelle der Urteils-Lane (`git show 3b87a18d:docs/lanes/m11-enemies-humanoid-16-repost-urteil.md`).

| Typ | done-Dir (neuestes repost) | repost-Dirs gesamt | Albedo-MTime (UTC) |
|---|---|---|---|
| knight | 20261129-035021-knight-9711 | 2 | 09:37:41Z |
| cultist | 20261129-045757-cultist-f8f1 | 3 | 09:38:42Z |
| imp | 20261129-050237-imp-2897 | 2 | 09:39:15Z |
| skeleton | 20261129-051105-skeleton-b60e | 2 | 09:39:31Z |
| ghoul | 20261129-051534-ghoul-d0a6 | 2 | 09:39:47Z |
| wraith | 20261129-052000-wraith-b845 | 3 | 09:40:04Z |
| banshee | 20261129-053532-banshee-dad2 | 2 | 09:40:39Z |
| witchling | 20261129-054319-witchling-4ca8 | 2 | 09:41:24Z |
| lich | 20261129-055353-lich-3ca8 | 2 | 09:41:42Z |
| scarecrow | 20261129-061235-scarecrow-29e7 | 2 | 09:42:45Z |
| golem | 20261129-061757-golem-32af | 2 | 09:43:03Z |
| gargoyle | 20261129-062350-gargoyle-2994 | 2 | 09:43:20Z |
| harpy | 20261129-062910-harpy-7d8c | 2 | 09:43:36Z |
| abom | 20261129-063810-abom-71e4 | 2 | 09:43:55Z |
| bogzombie | 20261129-033716-bogzombie-553f | 2 | 09:37:07Z |

Alle Quell-Albedos (`<t>_albedo.png`) liegen im Repost-Fenster 09:37:07–09:44:04Z — damit
carrieren sie die adaptive Palette; Hashes (sha256, 16 Hex) je Datei im Beleg-JSON. Vorher-Stand
der 15 Atlas-/sheet.json-Dateien im Repo (Hash/MTime) ebenfalls im Beleg-JSON; die Inhalts-Stale-
Belege (Atlas ≠ repost-Albedo) stammen aus der Urteils-Lane (`k4-sync.json`), Repo-MTimes sind
nach dem Worktree-Checkout nicht aussagekräftig.

### Ableitungskonvention (verifiziert, vor dem Bake)

Gegenprobe am knight: die bisherige Ableitung (Kontakt 852px-Zellen, 48px-Inset, 128px-
Zwischenableitung, 512²→384²) reproduziert das aktuelle `atlas.png` mit RGB-RMSE ≈ 5/255
(Rest = Repost-Inhaltsdelta + Filter) — Konvention bestätigt. Alpha-RMSE über Inset-Sweep
(12/16/20/24/32/40/48 px) ist bei 12–16px minimal → Inset im 284px-Albedoraum = **16px**
(≙ 48px auf dem 3×-Kontakt). Richtungen in Zeilen (`[0,2,4]` + `mirror(2)`), Frames in
Spalten (`[0,2,4,6]`), identisch zu `sheet.json` dirsSource/framesSource.
Hinweis: Pillow 13 kennt keinen Mitchell-Resampler; der Smooth-Downscale nutzt LANCZOS
(gegenprobe gegen das bestehende Bake liegt im RMSE-Rauschen, s. o.).

## K2 Bake (Commit 6c13556b)

Bake-Skript `~/tmp/m11-humanoid16-rebind/bake.py` (Werkzeug, kein Deliverable): je Typ aus
`<t>_albedo.png` des repost-done-Dirs die 12 Atlas-Zellen abgeleitet (Quellzeilen [0,2,4] →
Reihen S/W/N; Reihe 3 = gespiegelte W-Zeile — am Alt-Bake verifiziert: row3 == mirror(row1),
RMSE 0,2/255), 128px-Zwischenableitung, 512²→384². sheet.json: `herleitung` um REBIND-Hinweis
ergänzt, neues Feld `quelle` {doneDir, albedo, sha256_16, mtime, repost}.
Ergebnis: 15/15 atlas.png + sheet.json neu (MTime 12:44Z > 09:44Z), voidcaller unberührt.
Beleg: `~/games/.evidence/m11-render3d-humanoid16-rebind/k2-bake.json` (Hash/MTime je Datei).
`npm run build` rc=0, `npm test` 3741/3741 grün.

Beobachtung (inhaltlich, nicht bewertungsrelevant fürs Rebind): die adaptive Palette reduziert
Akzente ggü. dem Alt-Bake (knight: blauer Kaltradius + blaßgesicht → grau; imp: gesättigtes
Orange → weicher; gargoyle: blaugrau → beige-grau). Das ist genau der von der Urteils-Lane
abgenommene repost-Stand (knight 4, imp 5, gargoyle 4) — der Rebind trägt nur den Stand über.

## K3 Probe + Sichtbeleg

`scripts/m11-humanoid16-rebind-probe.mjs` (Playwright-Chromium, `--use-angle=gles-egl`):
- **Renderer-String:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein
  SwiftShader/llvmpipe (Beleg `~/games/.evidence/m11-render3d-humanoid16-rebind/probe.json`).
- **15/15 Typen gebunden**, je Typ 16/16 Zellen nicht-leer (Kriterium ≥ 1 Zelle mit ≥ 2/24
  Alpha-Samples > 0,5), kombiniertes Atlas 2304², 6 Blöcke à 384², 0 JS-Fehler, **rc=0**.
- Sichtbelege: `shots/abnahme/m11-humanoid16-rebind-kontakt-alt-neu.png` (Vergleichsbogen
  knight/imp/gargoyle alt/neu, 2× nearest) + `shots/abnahme/m11-humanoid16-rebind-szene-{knight,imp,gargoyle}.png`
  (alle Instanzen auf den Klassen-Block gezwungen — humanoides Billboard in der Szene sichtbar).
- Raw-Belege (Atlas-CPU-Dump 2304², Szene-Shots): `~/games/.evidence/m11-render3d-humanoid16-rebind/`.

art-director-Kurzurteil Stichprobe (3 PASS-Typen, Session ses_dd8a4b79): **PASS — knight 4,
imp 4, gargoyle 4** (alle ≥ 4). Befund: alle 16 Zellen je Typ gefüllt, keine leeren/verschobenen
Zellen, Richtungskonvention intakt (Reihe 0 = Front, Reihe 2 = Rückansicht, Reihe 1/3 = Seite/
gespiegelt, zellkonsistent mit ALT); In-Game knight/imp/gargoyle als Billboards lesbar, keine
Kachel-Fehler. Nachbesserungswunsch (Folgekarte, kein Blocker): knight Kontrast/Schild-Zelle
könnte +1 Stufe bekommen. „Rebind-Abnahme damit bestanden."

## Bilanz

- 15/15 humanoiden Atlas-Dateien aus den repost-done-Dirs neu abgeleitet und gebunden
  (Abnahme: sheet.json `quelle.doneDir` je Typ, MTime > 2026-11-29T09:44Z, Probe rc=0).
- Probe rc=0, 0 JS-Fehler, Renderer Mesa Intel iGPU (RPL-S), build + 3741 Tests grün.
- voidcaller ausdrücklich NICHT angefasst (fremd-claimed: m11-render3d-voidcaller-atlas-fix).

### Offene Punkte

1. **Rebind-Nachlauf nach Schmiede-Fixes:** 7 Typen bleiben urteilsmäßig FAIL
   ((a)×6: cultist, wraith, banshee, witchling, lich; (c)×2: ghoul, voidcaller — Schmiede-
   Requests 11:13Z laufen parallel). Sobald deren repost-done-Dirs neu entstehen, müssen die
   Atlas-Dateien mit DEMSELBEN Bake-Skript nachgezogen werden (kleiner Nachlauf, ~10 min).
2. Der erste Scan-Anlauf der Urteils-Lane (`status=="repost"`) trifft hier nicht zu: das
   Job-`status`-Feld bleibt `"done"`, das `repost`-Unterobjekt ist das Kriterium.


