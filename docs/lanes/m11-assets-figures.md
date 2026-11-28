# Lane m11-assets-figures — M11-assets Startkarte (Kael + Mira über die Asset-Schmiede)

Stand: 2026-11-28. Auftrag: Rezepte für die 2 Spielfiguren als HD-2D-Billboards über die Asset-Schmiede
(Start v2.md Punkt 4, Leitfaden §4 M11-assets, §12). Ergebnisse bleiben **Vorschau** — keine Integration
in die App ohne Dom-Freigabe. Sheets werden NICHT ins Repo kopiert (public/v2/ kommt später).

Board: #14669 (K1 Rezepte), #14670 (K2 Submit), #14671 (K3 art-director), #14672 (K4 Doku).

## K1 — Rezepte (Commit 383f888f)
`assets/recipes/kael.json`, `assets/recipes/mira.json` — Lehren aus `Wissen/Asset-Schmiede.md` abgeprüft:
- chibi-artige Proportionen mit großem Kopf ("chibi-like proportions, large head") ✔
- Gesicht unbeschattet, Kapuze zurück ("pushed back clear of the face") ✔
- solid/chunky statt dünner abstehender Teile ✔ (Mira: 1. Fassung hatte ein hängendes Laternen-Objekt → korrigiert, s. K2)
- klare Silhouette ("clear bold silhouette"), A-Pose, offene Hände, einheitlicher hellgrauer Hintergrund ✔
- bewusst hell/gesättigt ("bright well-lit vibrant colors"), da Schmiede-Farben zu dunkel ✔
- 32 Texel/m: Charakter 1,5–2 m → Billboard ~48–64 px; `px: 64` angefordert, 8 Richtungen × 8 Lauf-Rahmen, move `walk`, elev 35

## K2 — Submit + Ergebnisse
| Figur | Job-ID | Status | Dauer | Output |
|---|---|---|---|---|
| Kael | 20261128-211222-kael-7e96 | done | 272 s | `~/games/.assetforge/done/20261128-211222-kael-7e96/` |
| Mira (1) | 20261128-211223-mira-9ea8 | **failed** | — | forge_worker.py `KeyError: 'animated'` |
| Mira (2) | 20261128-212230-mira-8e7d | **failed** | — | identischer Worker-Fehler |
| Mira (3, Rezept-Korrektur) | 20261128-220156-mira-0a52 | done | 271 s | `~/games/.assetforge/done/20261128-220156-mira-0a52/` |

Befunde:
- Zwei Jobs crashten im Worker (`D:\pixel-ai\forge_worker.py:95`, `KeyError: 'animated'`): AssetFurnace lieferte
  keinen `animated`-Step. failed-Ordner bleiben leer (kein result.json). Die Schmiede war belegt funktionsfähig
  (kael done direkt daneben), keiner der Blocked-Fälle (PC aus/PAUSE/Queue voll) — deshalb dokumentierter
  Resubmit statt sofort blocked.
- **Root-Cause-These für den Mira-Fail:** die „lantern-shaped pendant ... hanging from her belt" erzeugt ein
  abgetrenntes/hängendes Objekt → Rig/Animation bricht. Korrektur: Laterne als fester Teil des Kleids
  („chunky solid lantern-shaped belt buckle glowing warm amber as part of her dress fabric, no separate or
  dangling objects"). 3. Versuch lief durch → These bestätigt, aber nicht bewiesen (Worker-Code liegt auf Doms PC).
- Für künftige Rezepte: **keine abgetrennten/hängenden Objekte** (Laternen, Talismane, Säbel an der Hüfte) —
  als festes Prop geht es nicht, als Körperteil/Kleid-Detail schon.
- Sheet-Layout weicht vom Request ab: Kael-Figur rendert mit ~38 px Höhe, Mira mit ~278 px (`<name>.json` px-Feld),
  obwohl `px: 64` angefordert war. Die Schmiede skaliert offen modellabhängig. Für Integration muss die
  Texeldichte (32 Texel/m) beim Zuschnitt erzwungen werden — Hebel vermutlich `sheet_post.py`/`blender_pixel_sheet.py` (Lead).

Belege (Kopien): `~/games/.evidence/m11-assets-figures/` (contact/albedo/normal/preview.gif/result.json je Figur).

## K3 — art-director-Abnahme
Kontrolleur: art-director, Note 1–5, PASS ab 4, gegen v1-Referenz (`~/games/.evidence/dom-sight/charselect-kael-1280x720.png`,
`charselect-mira-1280x720.png`), Kriterien Leitfaden §6.4 Nr. 1–3 + Schmiede-Lehren.

**1. Abnahme (Jobs 7e96/0a52): FAIL — Kael 2/5, Mira 3/5.**
- Kael: Weiß-Wäsche (flächig creme, keine Rampe), Einzelpixel-Rauschen statt Material, Identität (Kutte/Bart/Kettengewand)
  nicht erkennbar. Korrektur: dunkles eisernes Kettengewand mit Mittelgrau-Bändern, grauer Bart, Amber-Gürtel-Schließe
  als fester Teil, "clean flat fabric colors, three distinct shading tones, no speckles, NOT white".
- Mira: Kapuzen-Kegel sticht ~1 Körperbreite seitlich/hinten heraus (Lehren-Verstoß), Gesicht blass mit Sprenkel-Rauschen,
  auburn Haar kaum sichtbar. Korrektur: kurze runde Kapuze mit Stummelspitze, warme Haut, wenige Sommersprossen, Haar sichtbar.
- Nacharbeitung als Commits: `383f888f` (v1), Rezept-Korrektur v2 im K3a-Commit; EIN zweiter Versuch (Lane-Regel) beidseitig.

**2. Abnahme (Jobs 20261128-221152-kael-262c / 20261128-221152-mira-7abe): Urteil folgt.**
Vorab-Befund Lane: Kael v2 klar verbessert (eisern-dunkel, Bart, Kettenglieder, Amber-Akzent, klare Silhouette);
Pixeldichte jetzt einheitlich (beide Sheets px 280/276, vorher 38 vs 278). Mira v2: Gesicht wärmer, Haar sichtbar,
aber der spitze Kapuzen-Kegel bleibt in Seitenansichten; Sprenkel auf Rock noch vorhanden.

## K4 — Offene Punkte
- Schmiede-Farben: Kael kommt (Stand vor art-director-Urteil) sehr weiß/washed-out aus der Pipeline — „hell
  beschreiben" allein steuert die Palette nicht präzise; Licht-/Paletten-Rampe in `blender_pixel_sheet.py`/`sheet_post.py` (Lead) bleibt der bessere Hebel.
- Sheet-px variieren pro Job (38 vs 278 bei identischem Request) — normalisieren vor Integration.
- Kein Commit der Sheets ins Repo (Vorschau, Dom-Freigabe ausstehend).
