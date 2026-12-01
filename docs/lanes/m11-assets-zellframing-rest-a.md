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
