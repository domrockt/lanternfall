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
