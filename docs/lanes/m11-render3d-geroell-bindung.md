# Lane m11-render3d-geroell-bindung

**Ziel:** Die 2 Geröll-Rezepte der abgeschlossenen Lane m11-assets-geroell-fuss
(`geroell-steine` 966 Tris, `geroell-platte` 994 Tris — GLB-Accessor, Job
20261130-020224-…-6fcb bzw. 20261130-022233-…-6325) im Spiel sichtbar machen:
Import-Freischaltung + Bindung. Ohne Bindung liegen die GLBs ungenutzt im Repo.

**Board-Karten:** #23521 (K1 Vorher-Messung) · #23522 (K2 Import) ·
#23523 (K3 Bindung) · #23524 (K4 Nachher + Sicht + Doku).

**Eigene Dateien (Disponent):** src/render3d/propsGltf.ts, vite.config.ts,
tests/render3d-props-bind.test.ts, scripts/m11-geroell-bind-probe.mjs, diese
Doku, shots/abnahme/m11-geroell-bind-*.png.
**Belege:** `~/games/.evidence/m11-render3d-geroell-bindung/`.

## Erhalt-Pflichten (Disjunktheit)

- moor-leuchtpilz-Bindung (`PROP_GLB_BINDINGS.moor_mushroom.tris 600`) und die
  vite-Override-Map (`PROP_GLB_OVERRIDES`, md5 8a41f3da) werden NICHT
  angetasst — md5-Vergleich ist Pflicht in jedem Probe-JSON.
- Keine Änderungen an worldfield.ts, billboards.ts, fx.ts, post.ts, details.ts,
  rocktex.ts (fremd geclaimed). `scripts/import-props.mjs` (PASS_IMPORTS) ist
 ebenfalls fremd — die Freischaltung läuft ausschließlich über
  `PROP_GLB_RECIPES` in vite.config.ts (die Lane-Doku m11-assets-geroell-fuss
  nennt beide Pfade mit „bzw.“; der glbJobDir-Mechanismus in
  `planPropsGlbCopy` ist der operative Import-Pfad, PASS_IMPORTS versorgt
  `public/v2/props/`, das wegen `publicDir: false` nicht serviert wird).

## K1 — Vorher-Messung (#23521)

Probe `scripts/m11-geroell-bind-probe.mjs` (Muster m11-render3d-props-probe.mjs,
Route-Plan spiegelt planPropsGlbCopy 1:1 — Override gewinnt, sonst neuester
Schmiede-Job, NUR für in PROP_GLB_RECIPES freigeschaltete Rezepte; Entry-URL
`?res=host&sim=bind`).

Ergebnis Vorher (JSON `~/games/.evidence/m11-render3d-geroell-bindung/geroell-bind-vorher.json`, pass=true):

| Beleg | Wert |
|---|---|
| geroell feldweit | geroell-steine **0**, geroell-platte **0** (instances-Keys abwesend, nicht geladen) |
| Import-HTTP | `/v2/props/geroell-steine.glb` → **404**, `geroell-platte.glb` → **404** (Entsprechung des dist-Laufs: Rezepte fehlen in PROP_GLB_RECIPES) |
| static.importEnabled / bindingPresent | false / false (Quelltext-Prüfung vite.config.ts + propsGltf.ts) |
| Forge | geroell-steine: Job 20261130-020224-geroell-steine-6fcb, **966 Tris**, 1 993 020 B, md5 69ab15cb… · geroell-platte: Job 20261130-022233-geroell-platte-6325, **994 Tris**, 1 702 164 B, md5 3dc544bd… |
| Pilz-Override (Erhalt) | md5 **8a41f3da**96300501c9421cbb6c1b9202 = Vorgabe m11-build-glb-copy-override |
| Renderer | `Mesa Intel(R) Graphics (RPL-S)` (gültig, kein SwiftShader) |
| JS-Fehler | 0 · propsStatus: 81 glbInstances, 847 budgetSkipped (unverändert Ist) |
| Shots | shots/abnahme/m11-geroell-bind-vorher-{game,fern}.png |

## K2 — Import-Freischaltung (#23522)

`vite.config.ts`: `geroell-steine` + `geroell-platte` in `PROP_GLB_RECIPES`
(kommentiert, Erhalt-Hinweis zum Pilz-Override). `import-props.mjs`
(PASS_IMPORTS) bewusst NICHT angefasst — fremder Claim und funktional ohne
Wirkung (`publicDir: false`, der operative Import-Pfad ist `planPropsGlbCopy`).

Ergebnis (Build-Log `/home/ai/tmp/m11-render3d-geroell-bindung-k2-build.log`,
Probe-JSON `~/games/.evidence/m11-render3d-geroell-bindung/geroell-bind-import.json`, pass=true):

| Beleg | Wert |
|---|---|
| `npm run build` | rc=0, „**17** Prop-GLBs nach dist/v2/props kopiert (override: moor-leuchtpilz)“ |
| dist/v2/props/geroell-steine.glb | 1 993 020 B, md5 **69ab15cb**4f577bd13461ac3adc4454b6 (bytegleich zur Schmiede) |
| dist/v2/props/geroell-platte.glb | 1 702 164 B, md5 **3dc544bd**056c66d335864ad28a6c42e8 (bytegleich zur Schmiede) |
| dist/v2/props/moor-leuchtpilz.glb | md5 **8a41f3da**96300501c9421cbb6c1b9202, `bytegleichOverride: true` (Erhalt-Pflicht erfüllt) |
| Probe-HTTP | geroell-GLBs jetzt **200/200** (vorher 404/404), 0 JS-Fehler, Renderer RPL-S |
| Tests | tests/build-glb-copy + render3d-dist-assets + ruinen-bind + props-bind + geroell-props: 32/32 grün; `tsc --noEmit` rc=0 |

**Pin-Hebung (begründet, 1:1):** `tests/render3d-dist-assets.test.ts` pinnt die
Kopierliste exakt gegen Bindungen+Extras — die Datei ist laut
`.dispatch/claims.json` NICHT fremd geclaimed und der Pin gehört zum
Kopierlisten-Vertrag (K2-Deliverable); die erwartete Liste wurde um die 2
geroell-Rezepte ergänzt (Semantik gepinnt, nicht gelockert).

## K3 — Bindung (#23523)

— folgt —

## K4 — Nachher-Messung + Sicht (#23524)

— folgt —
