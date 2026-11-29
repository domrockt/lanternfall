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

## K3 — Schmiede-Submit bell_golem

- Rezept (a4787aae-Fassung + advanced `cleanup:"rebuild"` + `arms_away:15` + `surface_maps:false`
  — die Knobs zielen exakt auf B3: „sealed surface, thin parts (bell shells) do not tear"):
  submit 05:39Z → **Job `20261129-053928-boss-bell-golem-5597`, status done in 350 s**.
- Eigene Sichtprüfung (Kontakt 4×): ② kleiner dunkler Kopf zwischen massiven Schultern ✔,
  glühende Augen ✔, ③ massive Steinarme/Fäuste, dicke kurze Steinbeine, Moos-Akzente ✔ —
  aber ① Glocke liest sich erneut als **zerrissenes goldenes Tuch/Weste** mit herausragenden
  goldenen Latten/Stäben (Fremdobjekte in vielen Richtungen) — das dokumentierte B3-Muster
  (Cloth-Kollaps + separate Geometrie) persistsiert trotz `cleanup:rebuild`. art-director-Urteil
  ausstehend. Falls FAIL: ein letzter Hebel ist ungetestet — `image:`-Input mit dem (jedes Mal
  korrekten) Concept-Bild als Build-Quelle (Wissen/Asset-Schmiede.md „Ungetestete Ansätze“).
  Danach Stopp-Regel.

## K4 — bridge.json + Atlas nach bosses.ts-Vertrag

(offen)

## K5 — Probe-Render + Test + Abnahme

(offen)
