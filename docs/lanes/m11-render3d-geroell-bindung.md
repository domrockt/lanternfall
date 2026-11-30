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

**Design-Entscheid (dokumentiert, Teamkanal-Frage an tech-lead 70da0c 03:46Z,
bislang ohne Antwort — klein revertierbar):** Das Worldgen kennt KEINE
Geröll-TypeIds (moor-set: stone/mushroom/bush; ruins-set: ruin_*; rock-set =
nur Textur-Datenbasis) und Weltgen-Dateien sind fremd geclaimed. Deshalb:

1. **`PROP_GLB_BINDINGS` (Vertrag für fels-wiring):** neue TypeIds
   `moor_geroell_steine` → geroell-steine (966 Tris) und
   `moor_geroell_platte` → geroell-platte (994 Tris). Bis zum fels-wiring-Job
   instanzlos im Worldgen-Pfad (keine Kandidaten → kein Budget-/Fairness-
   Effekt; Fairness-Pins „Typ MIT Kandidaten ≥ 1“ bleiben in der Semantik
   unverändert).
2. **Übergangs-Sichtbarkeit über `EXTRAS`** (eigener Claim, Muster
   obelisk/torbogen): geroell-steine 6× (h=0,9 m, Schatten) + geroell-platte
   4× (h=0,4 m), deterministischer Ring r 6–40 m, Seeds 905/906 — bewusst
   OHNE Wandfuß-Bias (Platzierungsbias bleibt ausdrücklich beim fels-wiring-
   Nachfolger, der die Extras dann ersetzt).

**Pin-Hebungen (alle 1:1, Semantik gepinnt; alle Dateien laut
`.dispatch/claims.json` nicht fremd geclaimed):**

| Datei | Pin | Re-Pin |
|---|---|---|
| tests/render3d-props-bind.test.ts (eigene) | Bindings-Map + expectedTris | + 2 geroell-Einträge (966/994, GLB-Accessor) |
| tests/render3d-props-bind.test.ts | 404-Test failed.length 15 | **17** (11 gelieferte Bindings + 6 Extras; geroell-Bindungen instanzlos → keine Ladeversuche) |
| tests/render3d-pilz-tris-budget.test.ts | „alle 11 gebundenen Typen ≥ 1 gewählte Instanz“ | „alle gebundenen Typen MIT Worldgen-Kandidaten ≥ 1“ — Fairness-Semantik unverändert, instanzlose Typen sind im Kandidatensatz abwesend |
| tests/render3d-ruinen-bind.test.ts | derselbe Fairness-Pin | dieselbe Anpassung (gleiche Begründung) |
| tests/ladezeit-v2.test.ts | Preload-URLs 15 | **17** (13 Bindings + 6 Extras, Dedup: 2 geroell-Rezepte sind Binding UND Übergangs-Extra) |
| tests/render3d-glb-parallel-load.test.ts | 15 Fetches/404s | **17** (Dedup/Inflight/Overlap/Fehlerzähl-Semantik unverändert) |

Erhalt: `PROP_GLB_BINDINGS.moor_mushroom.tris 600` + Pilz-Override-Map
unangetastet; Budget-Konstante 5000/Chunk + Prioritäts-Kontingente unangetastet;
`npx tsc --noEmit` rc=0; Suite 4433/4434 grün (1 fremder Timeout in
tests/render3d-groundtex-chunkvariant.test.ts — lastbedingt flaky, einzeln
10/10 grün, kein Zusammenhang: Lane touched nur propsGltf + Tests);
`npm run build` rc=0.

## K4 — Nachher-Messung + Sicht (#23524)

> Review: reviewer-Subagent PASS K1–K3 + M1/S1/N1 vor diesem Commit behoben
> (Details unter „Offene Punkte“ Z. 4).

Probe `--label nachher --dist dist` (JSON
`~/games/.evidence/m11-render3d-geroell-bindung/geroell-bind-nachher.json`, pass=true, 0 JS-Fehler, Renderer RPL-S):

| Beleg | Vorher | Nachher |
|---|---|---|
| geroell-steine feldweit | **0** | **6** (loaded `geroell-steine(6×, h=0.66→0.9m)`) |
| geroell-platte feldweit | **0** | **4** (loaded `geroell-platte(4×, h=0.58→0.4m)`) |
| Import-HTTP | 404/404 | **200/200** |
| glbInstances | 81 | 91 (+6+4; budgetSkipped 847 unverändert — Extras laufen außerhalb des Chunk-Budgets) |
| Pilz-Override | 8a41f3da ✓ | 8a41f3da ✓, dist `bytegleichOverride: true` |
| dist md5 | — | geroell-steine 69ab15cb…, geroell-platte 3dc544bd… (bytegleich zur Schmiede) |

**Sichtbelege** (`shots/abnahme/`, Kopien im Evidence-Verzeichnis):
- `m11-geroell-bind-nachher-nah-steine.png` — geroell-steine IN-GAME (Instanz
  nahe der O-Wand, 4×-nearest-Crop im Evidence-Verzeichnis
  `steine-zoom2.png`): dunkler Facettenfels MIT kühler Silhouettenkante
  (moonRimSil) unten links neben dem Held — Form/Facetten belegt, FARBE aber
  durch das warme Helden-/Laternenlicht dunkel-orange überstrahlt, NICHT als
  „kühler Stein" lesbar. Einstufung: **Sicht teilweise belegt** — der AD-Gate
  für Farb-/Lesbarkeitsabnahme gehört zum fels-wiring-Nachfolger (dort steht
  auch die echte Wandfuß-Platzierung).
- `extract-diag-geroell-{steine,platte}.png` (Evidence) — Extraktions-Pfad-
  Diagnose: GLB durch denselben Pfad wie propsGltf (clone → merge → Normierung
  0,9 m → MeshToonMaterial) gerendert, beide formklar (steine: kantiger
  Zweier-Boulder; platte: liegende Platte mit Spalt).
- Kontaktbogen: `m11-geroell-bind-{vorher,nachher}-{game,fern}.png`.

**Ehrlicher Befund (offener Punkt, NICHT verschwiegen):** geroell-platte ist
in-game in den sight-Kameras bislang nicht identifizierbar — 4 Instanzen liegen
alle im Laternen-Ring des Feldzentrums (Übergangs-Ringplatzierung), die flach
liegende 0,4-m-Platte geht im Laternenlicht unter. Steine sind formlich belegt
(s. o.); Meshes/Matrizen/Material beider Typen sind identisch verdrahtet
(Diagnose: Instanz-Matrizen an Status-Positionen, Geometry 1377/1456 Verts,
BB 0,6×0,4 m bzw. 1,2×0,9 m, Material opak + Textur). **Wichtig für
fels-wiring:** die Übergangs-EXTRAS (6× steine / 4× platte, Ring 6–40 m,
Seeds 905/906) sind bewusst OHNE Wandfuß-Bias und werden durch die echte
Wandfuß-Platzierung ersetzt; dort gehört auch der Sicht-/AD-Gate für beide
Typen (bes. Platte UND Farbe unter Nachtszene) hin. Die Bindungs-Einträge
`moor_geroell_steine/-platte` stehen bereit.

**Bekannte Ko-Sache:** beim Übergangs-Extras-Pfad nutzen Binding und Extra
dieselbe GLB-URL (Dedup im Preload/Lade-Pfad, Pins in ladezeit-v2 +
glb-parallel-load auf 17 gehoben).

## Ergebnis / Übergabe

- Import: beide geroell-Rezepte über `PROP_GLB_RECIPES` im dist (17 GLBs),
  md5-bytegleich zur Schmiede; Pilz-600-Override bytegleich erhalten.
- Bindung: `PROP_GLB_BINDINGS.moor_geroell_steine/-platte` (966/994 Tris) als
  Vertrag für fels-wiring; bis dahin instanzlos (kein Budget-/Fairness-Effekt).
- Sichtbar: geroell-steine feldweit 6× (in-game belegt), geroell-platte 4×
  (numerisch belegt, in-game-Sicht offener Punkt → fels-wiring).
- Pins: 6 Dateien 1:1 gehoben (Semantik gepinnt, Begründungen oben), Suite
  4433/4434 (1 fremder lastbedingter Timeout, einzeln grün), tsc rc=0,
  build rc=0, 0 JS-Fehler in allen Probe-Läufen.

## Offene Punkte / Schnitt nach außen

1. **fels-wiring:** echte Wandfuß-Platzierung (Weltgen-Kandidaten für
   `moor_geroell_steine/-platte` oder worldfield-eigene Instanzen) + Ersetzen
   der Übergangs-EXTRAS in propsGltf.ts + AO-Band + Sicht-/AD-Gate für beide
   Typen (bes. geroell-platte, s. K4-Befund).
2. **Farb-Frage (Beobachtung, kein FAIL):** die GLB-Albedo (MID COOL GREY) liest
   sich unter dem Nacht-Tint 0x7e8899 deutlich dunkler als in den Forge-Nah-
   Shots — falls das ZIELBILD am Wandfuß einen helleren Lesbarkeitswert will,
   wäre `propZielTyp`-Eintrag („stein“ → PROP_ZIEL_STEIN 0x8a948e) der Hebel;
   gehört NICHT in diese Lane (props.ts fremd geclaimed), Bedarf hiermit
   dokumentiert.
3. Teamkanal-Frage an tech-lead (70da0c, 03:46Z) zum Design (neue TypeIds +
   Übergangs-EXTRAS) blieb ohne Antwort — Decision selbst getroffen und
   dokumentiert (klein revertierbar).
4. Review (reviewer-Subagent, 05:0xZ): **PASS K1–K3**, Muss-Punkt M1 (Sicht-
   Behauptung steine) vor K4 behoben — Doku auf „formlich belegt, Farbe unter
   Warmlicht nicht lesbar → AD-Gate bei fels-wiring" präzisiert; S1
   (label-abhängiges pass-Kriterium im Probe: vorher pinnt die Lücke, nachher
   pinnt > 0 je Typ + 200) umgesetzt und mit Nachher-Lauf validiert (rc=0);
   N1 stale Kommentare (propsGltf EXTRAS-Doku, dist-assets 13/6) gefixt;
   S2/N2/N3 als Doku-Punkte hiermit abgedeckt (S2: Übergangs-Hinweis am
   PROP_GLB_EXTRAS-Export, N3 optional für fels-wiring).
