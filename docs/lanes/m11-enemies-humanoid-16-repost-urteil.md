# Lane m11-enemies-humanoid-16-repost-urteil (Urteils-Lane, Versuch 2)

Diese Lane schmiedet nicht, ändert keine Sheets/Rezepte und startet keine Re-Re-Render.
Sie urteilt nur über die 45/45 repost-Jobs (Bearbeitung nach adaptive-Paletten-Fix in sheet_post.py).

## K1 Bezugsstand — Mapping Typ → neuestes repost-done-Dir

Scan: `~/tmp/m11-enemies-humanoid-16-repost-urteil/k1-scan.mjs` → Beleg JSON
`~/games/.evidence/m11-enemies-humanoid-16-repost/k1-scan.json`.
Kriterium: `result.json` enthält `repost`-Objekt, Dir-Name `YYYYMMDD-HHMMSS-<jobname>-<hex>`,
neuester Timestamp gewinnt. Scan-Ergebnis: 118 done-Dirs geprüft, **45 repost-Jobs** (passt zur
Briefing-Aussage 45/45), **16/16 Typen gemappt**, keine fehlenden Typen.

| Typ | done-Dir (neuestes repost) |
|---|---|
| knight | 20261129-035021-knight-9711 |
| cultist | 20261129-045757-cultist-f8f1 |
| imp | 20261129-050237-imp-2897 |
| skeleton | 20261129-051105-skeleton-b60e |
| ghoul | 20261129-051534-ghoul-d0a6 |
| wraith | 20261129-052000-wraith-b845 |
| banshee | 20261129-053532-banshee-dad2 |
| witchling | 20261129-054319-witchling-4ca8 |
| lich | 20261129-055353-lich-3ca8 |
| voidcaller | 20261129-081012-voidcaller-8c6b |
| scarecrow | 20261129-061235-scarecrow-29e7 |
| golem | 20261129-061757-golem-32af |
| gargoyle | 20261129-062350-gargoyle-2994 |
| harpy | 20261129-062910-harpy-7d8c |
| abom | 20261129-063810-abom-71e4 |
| bogzombie | 20261129-033716-bogzombie-553f |

Hinweis: `repost` ist ein **Unterobjekt** in result.json (`{"at","snap","old"}`), das Job-`status`
Feld bleibt `"done"` — erster Scan-Anlauf mit `status=="repost"` lief 0/45 leer und wurde korrigiert.
Je done-Dir liegen neues `<name>_albedo.png` + altes `<name>_v1pal_albedo.png` nebeneinander.

## K2 Urteil je Typ (art-director)

Siehe `~/games/.evidence/m11-enemies-humanoid-16-repost/urteile.json` (Struktur wie r2).

## K3 Fix-Empfehlungen

## K4 Repo-Sync-Status

**Ergebnis: 16/16 ALT** — alle `public/v2/enemies/<t>/atlas.png|sheet.json` enthalten die
vor-repost-Version. Ein Folge-Bind-Job muss alle 16 Typen neu binden.

Beleg (Datei-Zeiten, gegenläufig):
- Atlas-Bake-Commits: 15× letzte Änderung an `public/v2/enemies/<t>/` am **2026-11-29T07:32**
  (Commit-Zugriff je Typ via `git log -1`), voidcaller am **08:55** (36b06309, "voidcaller Sheet neu").
- Repost-Neuschreibung `<t>_albedo.png` im done-Dir: **09:37–09:44Z** (mtime je Typ,
  knight/bogzombie 09:37 … voidcaller 09:44) — nach allen Bakes.
- sheet.json-Herleitung verweist teils auf die Forge-Job-IDs, aber die Repost-Bearbeitung
  (adaptive Palette, snap "adaptive (40 colours per figure, ink outline)") überschrieb
  `<t>_albedo.png` in-place; die v1pal-Variante blieb als `<t>_v1pal_albedo.png` liegen.

Methodik-Hinweis: Ein direkter Zell-Pixel-Vergleich (Atlas-128px-Zellen vs. Sheet-Zellen
downgescaled, 12 Zellen je Typ, RMSE) war **nicht diskriminativ** (RMSE 0.16–0.38 beide
Varianten, Verhältnis < 3) — die Bake-Ableitung (Inset, Skalierung, night-Paletten-Retouch)
dominiert den Unterschied alt/neu. Beleg:
`~/games/.evidence/m11-enemies-humanoid-16-repost/k4-sync.json`, Skript
`~/tmp/m11-enemies-humanoid-16-repost-urteil/k4-sync.sh`. Das Zeit-Kriterium (Bake vor Repost-mtime)
ist eindeutig und trägt das Ergebnis.

