# Lane m11-props-import-pipeline — Schmiede-Props generell importieren (Grafik-Todo P0 0.1)

Anlass: Dom 13:30Z — `public/v2/props/` leer, APK lädt keine Schmiede-GLBs, Probes biegen auf Fallback-Klötze um
(Stichprobe 13:05Z: 7× 404 Ruinen-GLBs, 75 Fallback-Instanzen). Die Lane m11-render3d-props-dist-404 liefert nur die
6 **gebundenen** Rezepte per Build-Kopie aus der Schmiede; diese Lane verallgemeinert den Import auf **alle PASS-Props**
→ `public/v2/props/<name>.glb` im Repo (publicDir → `dist/v2/props/`, passt zur absoluten `PROP_BASE_URL="/v2/props"`).

## K0 Bestandsaufnahme (Karte #20655)

- Scan: 57 Prop-Jobs (`kind=prop`) in `~/games/.assetforge/done/*/result.json` (+ 1 PASS-Fassung als Textur-Edit
  außerhalb der done-Dirs). Urteile je Job aus den Lane-Dokus belegt (Feld `verdictSource` im JSON).
- Ergebnis: **docs/lanes/m11-props-import-pipeline-bestand.json** (committed), generiert von
  `~/tmp/m11-props-import-pipeline/k0-scan.mjs` (Werkzeug, nicht Deliverable).

### Import (14 PASS-Typen, 27,1 MB gesamt, kein File > 8 MB)

| Typ | Quelle (Job) | Note | Größe |
|---|---|---|---|
| moor-laternenpfahl | done/20261128-223354-…-55c9 | 4/5 PASS | 1,6 MB |
| moor-baum-totholz | done/20261128-225442-…-1779 (v2) | PASS | 2,5 MB |
| moor-torfhuegel | done/20261128-235430-…-e481 | 4/5 PASS | 1,3 MB |
| moor-wurzel | done/20261128-235430-…-982d | 4/5 PASS | 1,5 MB |
| moor-mooskissen | done/20261128-235430-…-da44 | 4/5 PASS | 1,2 MB |
| moor-totholzast | done/20261129-010115-…-4fb5 (R2) | 4/5 PASS | 1,0 MB |
| moor-findling | `~/games/.evidence/m11-props-redo/moor-findling-a228-nomoss-v2.glb` (Textur-Edit v2) | 4/5 PASS | 2,4 MB |
| ruinen-grab | done/20261128-223354-…-2982 | 4/5 PASS | 2,2 MB |
| ruinen-torbogen | done/20261128-231731-…-dd1a (v2) | 4/5 PASS | 1,7 MB |
| ruinen-mauer-fragment | done/20261129-022225-…-c7e7 (R2) | 4/5 PASS | 2,5 MB |
| ruinen-saeule-geborsten | done/20261129-073449-…-5ba0 | 4,5/5 PASS | 1,6 MB |
| ruinen-kapellenwand | done/20261129-073449-…-dfe7 | 4/5 PASS | 2,5 MB |
| ruinen-statue | done/20261129-073449-…-2311 | 4/5 PASS | 2,7 MB |
| ruinen-treppe | done/20261129-073449-…-b898 | 4/5 PASS | 2,4 MB |

### NICHT importiert (Briefing: nur PASS-Fassungen)

- **FAIL, Versuche erschöpft:** moor-mooskiesel (2/5 R3), moor-schilf (3/5 R3), moor-knochen (2/5 R3),
  moor-leuchtpilz (2/5 R3 — trotz GLB-Bindung in `PROP_GLB_BINDINGS`; wird weiterhin per vite-Kopie serviert),
  moor-steinhaufen (3/5 R3), ruinen-obelisk (2/5, Export-Fix bei Vera/Infra), ruinen-brunnen (2/5),
  ruinen-bogen-gestuerzt (2/5), moor-set-deko (Job FAILED).
- **Budget/Set:** ruinen-set-steine v2 (optisch 4/5, aber 967 294 Tris gesamt → kein Einzel-Prop).
- **Offen (noch nicht beurteilt):** ruinen-grab-bogen (ddb0), ruinen-grab-kreuz (b808) — Jobs 13:31Z done,
  Abnahme steht aus; **ruinen-kapelle** (ed78) läuft noch → GLB fehlt.
- Fehlende GLBs: keine (alle 14 Import-Quellen existieren). Bittzeile in `~/games/.assetforge/requests.md`
  nur für die Beurteilung der 3 offenen Objekte nötig → siehe Abschnitt Offene Punkte.

Abgleich Repo/Build: `public/v2/props/` war leer (nur `public/v2/{bosses,enemies,figures}`); im Build standen die
6 gebundenen Rezepte nur über die vite-Kopierliste (`planPropsGlbCopy`, Lane m11-render3d-props-dist-404).

## K1 Import-Skript (Karte #20656)

`scripts/import-props.mjs`: kopiert die 14 PASS-GLBs (Tabelle im Skript = K0-Importplan) → `public/v2/props/<name>.glb`.
Eigenschaften: idempotent (SHA-256-Vergleich, Ziel unverändert → kein Schreiben), `--dry-run`, Größencheck je Datei +
Summe, Warnung je > 8 MB (alle 14 unter der Grenze), fehlende GLBs → Exit 1 + Liste (aktuell: keine).
Lauf: dry-run rc=0 → Import 14/14 kopiert (27,1 MB) → Wiederholung 14/14 idempotent unverändert, rc=0.

## K2 Build-Pfad (Karte #20657)

Beleg per Probe (nicht angenommen): `npm run build` rc=0 (Log: `~/tmp/m11-props-import-pipeline/k2-build.log`,
„15 Prop-GLBs nach dist/v2/props kopiert“ = Kopierliste der 404-Lane für die gebundenen Rezepte).

- **14/14 importierte GLBs bytegleich (cmp -s) in `dist/v2/props/`** — Pfad publicDir der Phaser-Entry
  (`public/v2/props/**` → `dist/v2/props/**`, Server-Root = `PROP_BASE_URL="/v2/props"`). Keine Änderung an
  `vite.config.ts` nötig.
- `dist/v2/props/` enthält zusätzlich 5 GLBs, die NICHT aus meiner Importliste stammen (moor-leuchtpilz,
  moor-mooskiesel, ruinen-bogen-gestuerzt, ruinen-brunnen, ruinen-obelisk): das sind die gebundenen Rezepte der
  404-Lane (Prop-Glb-Kopierliste im zweiten Build-Pass, Quelle = jeweils neueste Schmiede-Ausgabe). Das bleibt
  deren Design (gebundene Rezepte müssen etwas servieren, auch FAIL-Fassungen); bei den 4 Überschneidungen
  (mooskissen, grab, baum-totholz, laternenpfahl) sind beide Quellen bytegleich, es gibt keinen ÜberSchreib-Konflikt.


