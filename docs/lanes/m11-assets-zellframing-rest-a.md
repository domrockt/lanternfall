# Lane m11-assets-zellframing-rest-a — Zell-Framing-Rest Teil A (8 Typen)

Worktree `/home/ai/games/lf-lanes/m11-assets-zellframing-rest-a`, Branch `m11-assets-zellframing-rest-a`.
Schwester-Lane `m11-assets-zellframing-top6` macht banshee/skeleton/scarecrow/cultist/bogzombie/golem.
Diese Lane: **abom, lich, voidcaller, bat, reaper_bat, ghoul, imp, gargoyle**.

Ursache ist **Framing, nicht Bildqualitaet**: der 96er-Zell-Import croppte jede Quell-Zelle mit einem
festen Inset; die Figur war groesser als der Zell-Bleed und wurde an der Zellkante angeschnitten
(im Spiel abgeschnittene Fuesse/Koepfe). Erprobtes Werkzeug: `scripts/m11-wisp-zellbleed-import.mjs`
(wisp damit 13/16 TOP, 10/16 BOT -> 0/16).

Werkzeug dieser Lane: `scripts/m11-enemy-zellframing-rest-a.mjs` (Kopie/Erweiterung der wisp-Vorlage,
Mehrtyp-Betrieb, Modi `--probe` / `--sheets` / `--import`).

## K1 — Vermessung Vorher (Gate-Probe)

`node scripts/m11-enemy-zellframing-rest-a.mjs --probe --allow-bleed --out ~/games/.evidence/m11-assets-zellframing-rest-a/probe-vorher.json`

Zellkontakt TOP/BOT = Zellen (von 16) mit mindestens einem opaken Pixel (alpha >= 8) an y=0 bzw. y=95,
cellPx 96, Layout 4x4 (384x384). Soll laut Inventar-Messung in `~/.dispatch/requests.md`
(Eintrag m11-assets-wisp-zellbleed-import, Abschnitt "Inventar-Messung").

| Typ | TOP Ist | TOP Soll | BOT Ist | BOT Soll | TOP Pixel | BOT Pixel | Urteil |
|---|---|---|---|---|---|---|---|
| abom | 13/16 | 13 | 6/16 | 6 | 160 | 74 | reproduziert |
| lich | 14/16 | 14 | 14/16 | 14 | 237 | 226 | reproduziert |
| voidcaller | 14/16 | 14 | 13/16 | 13 | 352 | 188 | reproduziert |
| bat | 12/16 | 12 | 14/16 | 14 | 119 | 156 | reproduziert |
| reaper_bat | 10/16 | 10 | 14/16 | 14 | 105 | 122 | reproduziert |
| ghoul | 12/16 | 12 | 8/16 | 8 | 266 | 184 | reproduziert |
| imp | 9/16 | 9 | 12/16 | 12 | 118 | 116 | reproduziert |
| gargoyle | 9/16 | 9 | 8/16 | 8 | 155 | 141 | reproduziert |

**8/8 Typen exakt die requests.md-Zahlen, keine Abweichung.** Gate-Ende: Exitcode 2 bei Kontakt > 0
(mit `--allow-bleed` nur Bericht, fuer die Vorher-Messung).

Sheet-Metadaten vorher (`--sheets`, Beleg `sheets-vorher.json`): alle 8 `cellPx 96, cols 4, rows 4`,
`framesSource [0,2,4,6]`, `dirsSource [0,2,4,"mirror(2)"]`, `worldHeightM` 0,7 (bat) bis 1,5 (abom).

Belege (ausserhalb git): `~/games/.evidence/m11-assets-zellframing-rest-a/probe-vorher.json`,
`sheets-vorher.json`.

## K2 — Import (Union-Bbox + 4 px Rand je Typ)

`node scripts/m11-enemy-zellframing-rest-a.mjs --import --margin 4 --note-sheets --out …/import.json`

Quelle ist **die vorhandene Bestandsquelle je Typ** (kein Forge-Re-Render, kein neues 512er-Sheet):
`sheet.json.quelle.doneDir/<typ>_albedo.png` — der 8x8-Kontaktbogen der Schmiede
(2200–2368 px Kantenlaenge, Zellen 274–296 px). Neu ist nur das Crop-Fenster: **ein gemeinsames
quadratisches Fenster aus der Union-Bbox aller 16 Zellen + 4 px Rand** (Margin im 96er-Atlasraum,
ueber Quell-/Atlaszellverhaeltnis in Quellpixel umgerechnet) statt festem Inset je Zelle; Lanczos,
Zeile 3 = Spiegel von Zeile 1, Zeilen/Spalten-Konvention unveraendert. Fenster ausserhalb der
Quellzelle wird transparent gepolstert (kein Nachbar-Bleed).

| Typ | Quelle (Zellen px) | Fenster in Quellzelle | TOP vorher -> nachher | BOT vorher -> nachher |
|---|---|---|---|---|
| abom | 2368 (296) | x0 0, y0 -4, side 299 | 13 -> 0 | 6 -> 0 |
| lich | 2240 (280) | x0 -8, y0 -10, side 299 | 14 -> 0 | 14 -> 0 |
| voidcaller | 6600 (825, Retouch-Bogen) | x0 -29, y0 -34, side 887 | 14 -> 0 | 13 -> 0 |
| bat | 2256 (282) | x0 -13, y0 -13, side 308 | 12 -> 0 | 14 -> 0 |
| reaper_bat | 2192 (274) | x0 -8, y0 -6, side 292 | 10 -> 0 | 14 -> 0 |
| ghoul | 2216 (277) | x0 -29, y0 -12, side 299 | 12 -> 0 | 8 -> 0 |
| imp | 2224 (278) | x0 -5, y0 -9, side 291 | 9 -> 0 | 12 -> 0 |
| gargoyle | 2224 (278) | x0 -4, y0 -7, side 285 | 9 -> 0 | 8 -> 0 |

**Befund bei voidcaller (wichtig):** dessen Atlas stammte nicht vom rohen Albedo-Bogen, sondern vom
Paletten-Retouch-Bogen `voidcaller_contact_night.png` (Robe-Rampe auf die Spielpalette). Ein Import
aus dem rohen Albedo verliert den Retouch (Robe grau statt nightSlate; MAD 42,9 gegen den HEAD-Atlas,
mit Retouch-Bogen 22,2). Deshalb ist im Skript `voidcaller_contact_night.png` als Quelle eingetragen
(`SRC_OVERRIDE`, mit Begruendung im Skriptkopf). Die uebrigen 7 Typen kommen unveraendert aus ihrer
`sheet.json.quelle`.

Alle 8 Atlanten: 16/16 Zellen mit Inhalt, mindestens 3 px transparenter Rand oben und unten,
Spiegel-Vertrag (Reihe 3 = Spiegel von Reihe 1) eingehalten. `sheet.json`: **nur `herleitung`
ergaenzt** (1 Zeile je Datei, Fenster/Quelle dokumentiert); `cellPx/cols/rows/framesSource/
dirsSource/worldHeightM` unveraendert (`--sheets` vorher/nachher identisch).

## K3 — Verifikation

**Probe eingefroren** (Supervisor-Anweisung: ab jetzt keine Skript-Edits mehr), genau ein Lauf
ueber alle 8 Typen — Skript unveraendert gegenueber dem K2-Commit
(`git diff scripts/m11-enemy-zellframing-rest-a.mjs` leer, sha256 `7782b84a…`):

`node scripts/m11-enemy-zellframing-rest-a.mjs --probe --out …/probe-nachher-k3.json` -> **rc=0**

| Typ | TOP vorher | TOP nachher | BOT vorher | BOT nachher |
|---|---|---|---|---|
| abom | 13/16 | **0/16** | 6/16 | **0/16** |
| lich | 14/16 | **0/16** | 14/16 | **0/16** |
| voidcaller | 14/16 | **0/16** | 13/16 | **0/16** |
| bat | 12/16 | **0/16** | 14/16 | **0/16** |
| reaper_bat | 10/16 | **0/16** | 14/16 | **0/16** |
| ghoul | 12/16 | **0/16** | 8/16 | **0/16** |
| imp | 9/16 | **0/16** | 12/16 | **0/16** |
| gargoyle | 9/16 | **0/16** | 8/16 | **0/16** |

**8/8 Typen 0/0 Zellkontakt, 0 Randpixel** — Gate erfuellt, keine Abweichung, nichts gelockert
(Zaehlweise unveraendert wie in K1: alpha >= 8, cellPx 96, y=0/y=95).

Test `tests/render3d-zellframing-rest-a.test.ts` (41 Pins, liest **nur** diese 8 Typen):
384² / 4x4 / 96, alle 16 Zellen mit Inhalt, 0 opake Pixel an y=0/y=95, >= 2 px Rand,
`cellPx 96 / cols 4 / rows 4 / framesSource [0,2,4,6] / dirsSource [0,2,4,"mirror(2)"] /
worldHeightM` je Typ eingefroren, Herleitungs-Marker gesetzt, Spiegel-Vertrag Zeile 3 = Spiegel Zeile 1.

Suite: `npx tsc --noEmit` rc=0, `npm test` **500 Dateien / 5102 Tests gruen** (rc=0),
`npm run build` rc=0. Kein bestehender Test eines anderen Typs angefasst.

Belege: `~/games/.evidence/m11-assets-zellframing-rest-a/probe-nachher-k3.json`,
`sheets-vorher.json` / `sheets-nachher.json`, Logs `~/tmp/m11-assets-zellframing-rest-a/k3-*.log`.

## K4 — Sicht + Doku

Sicht-Belege (in git, `shots/abnahme/`):

- `m11-zellframing-rest-a-kontaktbogen.png` — 8 Typen, je Typ **vorher** (oben) und **nachher**
  (unten), 3x-Nearest, S-Richtung Frame 0-3, Zellkante jeweils am Bildrand der Zelle. Vorher
  beruehren Koepfe/Fuesse/Fluegel den Zellrand, nachher steht rundum transparenter Rand.
- `m11-zellframing-rest-a-ingame.png` — echter Renderpfad (`/render3d/index.html?sim=bind&probe=1&res=host`),
  1280x720; die 8 Typen per Debug-Inszenierung (`__lf3dSimBind.source.spawnAt`, kein Spielverhalten
  geaendert) um den Spieler gestellt.
- `m11-zellframing-rest-a-ingame-crop.png` — 1,8x-Nearest-Crop derselben Aufnahme; darin klar
  erkennbar: **abom** (rot), **voidcaller** (schwarze Robe, orange Amulett), **gargoyle** (grau);
  im Vollbild zusaetzlich **lich** (blaue Robe/Krone), **imp** (orange), ein weiterer grauer
  Humanoid (ghoul/gargoyle) und ein Flieger — alle stehend mit sichtbaren Fuessen, keine
  angeschnittenen Gliedmassen.

Renderer-Beleg (`~/games/.evidence/m11-assets-zellframing-rest-a/ingame-shot.json`):
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — **Mesa Intel RPL-S, kein
SwiftShader**, 0 JS-Fehler (pageerror + console.error) im Boot und im Shot-Zeitraum.

Abnahme-Urteil des art-director: **4/5 — Abnahme erfuellt** (Kriterium >= 4/5).

- Eigene AD-Messung aller vier Kanten (x=0, x=95, y=0, y=95): **0 opake Pixel in allen 16 Zellen
  je Typ** — nicht nur TOP/BOT.
- Vorher echte Anschnitte belegt (lich-Krone flach, imp Fluegelspitzen, bat Fluegel rechts, ghoul
  Koepfe oben, abom Faust/Unterarm, gargoyle Flosse); nachher alle Gliedmassen vollstaendig.
- Figur wurde **nicht weicher** (Inhalt 83-87 von 96 px hoch, vorher 96 = beschnitten), Palette je
  Typ intakt (voidcaller weiterhin dunkle Robe + oranges Amulett, kein Grau).
- In-Game: abom (rot) klar lesbar, Arme/Beine/Zehen vollstaendig, Silhouette + Akzentfarbe gegen den
  Torfboden eindeutig, Schatten getrennt.

**Offener Nebenbefund (kein Blocker, AD „nachbessern"):** `worldHeightM` ist unveraendert, das
Billboard haengt an der vollen 96er-Zelle. Weil die Figur jetzt ~83-87 px statt 96 px fuellt,
erscheinen die Gegner ~10-13 % kleiner (schmal: reaper_bat 93 -> 67 px Breite, voidcaller 75 -> 60).
Abom liegt im Shot bei ~7,1 % Bildhoehe, das Zielband fuer 1,5 m ist 8,2-10,9 % — also **knapp unter
Band**. Relativgroessen untereinander bleiben konsistent.
Bewusst NICHT in dieser Lane geheilt: `worldHeightM` gehoert zum Sheet-Vertrag, den K3 als
unveraendert pinnt; nur 8 von 22 Typen zu skalieren wuerde die Typen untereinander verschieben (die
Schwester-Lane top6 hat dasselbe Thema). Vorschlag als Folge-Job: `worldHeightM` je Typ mit
`96/InhaltsH` kompensieren oder das Billboard an die Inhalts-Bbox statt an die Zelle haengen —
**einmal fuer alle Typen**, nicht je Lane.

Folgebedarf als Zeile in `~/.dispatch/requests.md` eingetragen.




