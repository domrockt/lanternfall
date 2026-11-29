# Lane m11-assets-boss-bridge — Austausch moor_queen + bell_golem (Schmiede-Atlas + bridge.json)

Stand: 2026-11-29. Auftrag: Von den 6 Bossen sind 3 als v1-Silhouetten-Übergang eingebaut
(moor_queen B1, bell_golem B3, coven B2). Diese Lane liefert den dokumentierten Austauschweg für
moor_queen + bell_golem: Schmiede-Atlas (8 Richtungen × 8 Frames, px 96, Muster bone_lord/
pale_shepherd/hollow_king) + bridge.json — **KEIN Code-Edit an bosses.ts/src/**\*\***, exakt der
in `src/render3d/bosses.ts` dokumentierte Austauschweg; die Lane prüft nur, dass der Loader die
Brücke frisst.

Board: #17663 (K1), #17664 (K2), #17665 (K3), #17666 (K4), #17667 (K5).
Belege: `~/games/.evidence/m11-assets-boss-bridge/`. Temp: `~/tmp/m11-assets-boss-bridge/`.

## K1 — Rezepte aus den v1-Silhouetten + Muss-Merkmale

Quellen (nur gelesen): `src/gfx/gen-bosses.ts` (v1-Silhouetten, je 3 Frames), `src/data/bosses.ts`
(Mechaniken), Rezept-Basis aus gemergter Lane m11-assets-bosses (Commit a4787aae) + deren
Rig-Befunde B1/B3 (docs/lanes/m11-assets-bosses.md K4/K5).

| Boss (id) | v1-Größe | Mechanik | Muss-Merkmale (Silhouetten-Identität) | Befund-Hebel diesmal |
|---|---|---|---|---|
| moor_queen | 56×56 | Sprünge, Landungs-Schockwelle, Gift-Pfützen | ① plumper, breiter Moor-Kröten-Körper mit Warzen ② goldene Krone, am Kopf verschnmolzen ③ weites Grinser-Maul mit Zähnen, Stummelbeine | Vierbeiner bleibt Rig-Risiko (B1) — Rezept bewusst chibi/plump mit fused crown; `surface_maps: false` (Moor-Grün bleibt nach Palette-Snap grün statt braun), `cleanup: rebuild` |
| bell_golem | 80×80 | Stampfer, Steinregen | ① riesige goldene Glocke als fester Torso ② kleiner dunkler Stein-Kopf mit glühenden Augen, tief zwischen massiven Schultern ③ massive Steinarme mit übergroßen Fäusten, dicke kurze Steinbeine, Moos-Akzente | Cloth-Sim-Befund B3 (3 FAILs) — neuer Forge-Knob `cleanup: "rebuild"` („sealed surface, thin parts (bell shells) do not tear") + `arms_away: 15` (bulkige Körper) + `surface_maps: false` (Gold bleibt gold) |

Rezept-Änderungen ggü. a4787aae (Claim-Anfrage für assets/recipes/bosses/{moor_queen,bell_golem}.json
laut requests.md 06:1xZ):

- beide: `"advanced": {"cleanup": "rebuild", "surface_maps": false}` (+ bell_golem `arms_away: 15`) —
  die Knobs existierten am 28.11. noch nicht (Wissen/Asset-Schmiede.md), sie zielen exakt auf die
  dokumentierten Befunde B1 (Vierbeiner-Fläche/Verfärbung) und B3 (Glocke kollabiert zu Cloth).
- moor_queen: `_lane-note` aktualisiert (Produktion jetzt beauftragt).
- Silhouetten-Beschreibungen unverändert aus a4787aae übernommen (bereits v1-identisch: crown fused,
  no separate or dangling objects, three distinct shading tones, no speckles).

## K2 — Schmiede-Submit moor_queen (abgeschlossen als Befund: B1 empirisch bestätigt)

Zwei Datenpunkte, danach Stopp (Briefing-Regel „kein zweiter Submit bei Run-Error — Befund
melden“; Stop-Regel 3×):

| Versuch | Job | Ergebnis |
|---|---|---|
| R1: a4787aae-Rezept + `cleanup:rebuild`, `surface_maps:false` | `20261129-053303-boss-moor-queen-887c`, done 260 s | **art-director FAIL 2/5**: Reihen 0–1/6–7 gut (Krone, Zähneband, Stummelbeine, 64/64 gleicher Charakter), aber Rück-Reihen 2–5 als Kegel-/Geist-Silhouette ohne Hüftpartie/Schenkel — das Rig hat die Kröte biped-artig hochgestellt |
| R2: Rezept v2 (Hüften breiter als Schultern, sitzende Haltung, „no cone from rear“, Kronen-Zacken als Ring) | `20261129-054910-boss-moor-queen-4765`, **Run-Error NOT_ANIMATED** | Worker-Meldung: „Preset moves are for humanoids only — four-legged creatures can be rigged, **not animated**“ → korrekte Kröten-Geometrie ist mit dem Auto-Rig **nicht animierbar**, kein 8-Frame-Sheet möglich |

**Befund (schärft B1 aus m11-assets-bosses):** Die Schmiede kann moor_queen nicht mit Note ≥ 4
produzieren — die beiden Versuche spannen die Grenze auf: animierbar ⇒ Biped-Geometrie ⇒ Heck-
Silhouette zerstört; echte Kröten-Vierbeiner-Geometrie ⇒ kein Walk-Preset ⇒ kein Sheet. Der
R1-Atlas (887c) wird **nicht ausgeliefert** (Austausch nur bei art-director-PASS);
public/v2/bosses/moor_queen/ ist auf den v1-Silhouetten-Übergang zurückgesetzt (Stand c93dea8f).
Belege: `~/games/.evidence/m11-assets-boss-bridge/` (contact-src, atlas-moor-768.png, v1-Ref,
result-JSONs). Optionen an Dom: a) Blender-Hand-Animation des gerigten Modells (4765-Rigging-Pfad),
b) Tier-Rig/Preset in AssetFurnace, c) v1-Sprite bleibt Billboard (Status quo, loader-seitig
ohne Aufwand spielbar).

## K3 — Schmiede-Submit bell_golem (abgeschlossen als Befund: B3 final bestätigt)

| Versuch | Job | Ergebnis |
|---|---|---|
| R1 (heute): a4787aae-Rezept + **neue Knobs** `cleanup:"rebuild"`, `arms_away:15`, `surface_maps:false` | `20261129-053928-boss-bell-golem-5597`, done 350 s | **art-director FAIL 2/5** — exakt das B3-Muster: Torso als ausgefransten Stoff-Latz statt fester Glocke (0/64 Frames mit Glockenkurve/-lippe), goldene Planken/Splitter/Stäbe in ~2/3 aller Frames (separate Geometrie); ② Kopf/PASS 4, ③ Arme/Beine/Moos PASS 4 |
| R2 (heute): **`image:`-Input** mit dem korrekten Concept von 5597 (letzter ungetesteter Hebel, Wissen/Asset-Schmiede.md „Ungetestete Ansätze") | `20261129-055851-boss-bell-golem-1ad7`, done | **art-director FAIL 2/5 formal** — Gold nun als dünne, diagonal gekippte **Planke/Scheibe als separate Geometrie** vor dem Körper (Kantenansicht beweist: kein Volumen); ② 4/5, ③ 4/5; art-director-Urteil: „B3 als final bestätigt, hebelunabhängig — systematisches Limit des Generators bei hohler/glockiger Ummantelung; keine 6. Forge-Runde" |

**Befund (B3 final):** Das Versagensmuster sitzt in der 3D-Modell-Stufe der Schmiede („harte
Torso-Ummantelung“ wird als simulierte Stoff-/Flachgeometrie gebaut, Lippe/Krone lösen sich in
separate goldene Geometrie) und ist weder per Prompt-Härtung, noch per `cleanup:"rebuild"`/
`arms_away`/`surface_maps`, noch per Concept-Bild-Input erreichbar. 5 Gesamtdatenpunkte
(405f, 242a, cd43, 5597, 1ad7). bell_golem bleibt v1-Silhouetten-Übergang. Optionen an Dom:
a) Glocke als separates starres Mesh in der Pipeline binden (art-director-Empfehlung aus 28.11.),
b) Bell-Form als Post-Step über model.glb reparieren, c) vereinfachtes Merkmal (Steingolem mit
goldener Brustplatte, Abweichung von v1), d) Status quo v1-Sprite, e) art-director-Empfehlung
(Finalurteil 1ad7): Glocke via pixel-artist-Pixelroute statt 6. Forge-Runde. Belege:
`~/games/.evidence/m11-assets-boss-bridge/` (contact-src ×2, v1-Ref, result-JSONs, concept ×2).

## K4 — bridge.json + Atlas nach bosses.ts-Vertrag (Mechanismus gebaut und nachgewiesen)

Der dokumentierte Austauschweg wurde **vollständig gebaut und am lebenden Loader nachgewiesen**,
aber wegen der art-director-FAILs **nicht ausgeliefert** (Auslieferung nur bei PASS):

- `scripts/m11-boss-bridge-probe.mjs build`: liest Schmiede-Albedo (Zellgröße aus Layout-JSON,
  px drift pro Job), box-downsampelt auf 96², Palette-Snap, deterministische Debt-Pixel-Stufe
  (despeckle wie bone_lord — bewusst KEIN removeGreen: Moor-Grün ist Identität), schreibt
  Atlas 768² + boss.json + bridge.json nach dem Schema-Vertrag (source v1-sprite, cols/rows/
  cellPx auf den Forge-Atlas zeigend, hasNormal:false → flache Front-Normale, worldHeightM der
  v1-Brücke bleibt → Silhouetten-Identität + 32-Texel/m-Konsistenz). AmoR: moor_queen-R1-Atlas
  gebaut (768², despeckle 5452 px), nach FAIL 2/5 zurückgenommen (Stand c93dea8f wiederhergestellt).
- Probe: `node scripts/m11-boss-bridge-probe.mjs probe` — bootBossesProbe (src unverändert) im
  Chrome, iGPU-Pflicht (Mesa Intel RPL-S, kein SwiftShader), 6/6 geladen, failed: []. Der Probe
  hat den getauschten moor_queen-Atlas (887c) **gefressen und gerendert** — Beleg, dass der
  Loader die Brücke über die reine Manifest-Mathematik frisst (Commit 1ff012d9, Screenshot
  probe-moor_queen-640x360.png in der Evidenz). Endzustand (beide Brücken): Probe erneut grün.
- `tests/boss-bridge.test.ts` (6/6 grün): Brücke auf Disk (3×1-Grid, bridge.json-Schema B1/B3),
  Austausch-Mechanismus als Logik-Vertrag (Austausch-Manifest 8×8×96 validiert unter
  validateManifest), Loader-Zellmathematik, Texturbudget 9 747 456 ≤ 10 MB (Gate der Vorher-Lane
  unberührt — mein Budget-Grant-Antrag in requests.md zurückgezogen), Austausch-Kosten
  dokumentiert (+2 208 768 Byte je Boss; zwei Austausche hätten das 10-MB-Gate gesprengt —
  zweiter Grund für „Austausch erst bei PASS + Budget-Grant“).

## K5 — Probe-Render + Test + Abnahme

- Probe-Render: 640×360 je Boss (probe-moor_queen-*, probe-bell_golem-*, probe-overview-*) in
  `~/games/.evidence/m11-assets-boss-bridge/`, Renderer-String in probe-summary.json
  (Mesa Intel RPL-S — kein SwiftShader), keine JS-Fehler.
- Tests: tests/boss-bridge.test.ts 6/6 grün (s. K4).
- **Abnahme-Ziel „2/2 Bosse als Schmiede-Atlas + bridge.json, art-director ≥ 4/5“ NICHT erreicht:**
  0/2 ausgeliefert — beide Bosse an den dokumentierten Pipeline-Grenzen B1 (Vierbeiner-Rig:
  animierbar ⇒ falsche Heck-Silhouette, echte Kröte ⇒ NOT_ANIMATED) und B3 (Cloth-Kollaps +
  separate Geometrie, 5 Datenpunkte) gescheitert. Der Austausch-MECHANISMUS (K4) ist gebaut,
  verifiziert und dokumentiert — ein späterer Austausch braucht nur einen PASS-Atlas aus der
  Schmiede und `build` + Commit, kein Code-Edit. Beide Rezepte liegen gehärtet im Repo
  (a4787aae-Fassung + advanced-Knobs + Befund-_lane-note).
- Lane-Grenzen: assets/recipes/bosses/{moor_queen,bell_golem}.json sind fremde Dateien — minimale
  Änderung begründet (K1), Anfrage in requests.md (06:1xZ, heute zurückgezogen/erledigt).
  GAME.md, src/**, tests/bosses-v2-integrate.test.ts: unberührt.
