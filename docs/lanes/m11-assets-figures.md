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

**2. Abnahme (Jobs 20261128-221152-kael-262c / 20261128-221152-mira-7abe): kael 4/5 PASS, mira 3/5 FAIL.**
- **Kael 4/5 PASS** (Beleg `~/games/.evidence/m11-assets-figures/kael-v2-contact.png`, 56-px-Spielfenster-Simulation lesbar):
  einheitliche Dichte, 3+ Schattierungsstufen, Weiß-Wäsche behoben, Identität (Kutte/Bart/Kettenhemd/Laternen-Schnalle)
  trifft v1. Nicht blockierend: Gesichtssprenkel + Kettenhemd-Schachbrett-Dither (Albedo-Retouch/Post möglich, kein Re-Render).
- **Mira 3/5 FAIL** (Beleg `~/games/.evidence/m11-assets-figures/mira-v2-contact.png`): Kapuzen-Kegel nimmt in der
  Frontansicht ~55–60 % der Körperhöhe ein und ragt in der Seitenansicht ~1 Körperbreite heraus — trotz expliziter
  Verbots-Klausel im Rezept; Sprenkel-Gesicht unverändert (kollabiert im 56-px-Test zu Rauschfläche). Positiv: Dichte
  mit Kael einheitlich (280/276), Palette trifft v1, Licht/Walk-Frames konsistent.
- **Root-Cause-Befund des art-directors:** das Wort „witch" im Prompt triggert den Hexenhut-Prior des Generators und
  überschreibt die Verbots-Klausel. Korrektur (für eine spätere Lane, kein 3. Render in dieser Lane — der erlaubte
  zweite Versuch ist verbraucht):
  1. „witch" streichen → „A chibi-like village girl with a large head, short sturdy body …".
  2. Kapuze geometrisch statt adjektivisch, an den Anfang: „a close-fitting rounded red cowl hugging the skull, fabric
     ends at the neck; the tip is a short stub ≤ 10 % of body height lying flat against the back of the head; nothing
     of the hood extends more than 20 % of head width away from the skull; absolutely no cone, no pointed tip, no hat".
  3. Gesicht negativ: „clean flat warm skin, even tone, no freckles, no dots, no red patches, no blush on cheeks or forehead".
- Follow-up-Karte im Backlog angelegt (#14673, m11-assets-figures Folge: Mira Re-Render nach Korrektur + Bedarf in
  `~/games/.dispatch/requests.md` notiert).

## Ergebnis je Figur (Vorschau, NICHT integriert)
| Figur | finaler Job | Sheet-px | art-director | Beleg |
|---|---|---|---|---|
| Kael | 20261128-221152-kael-262c | 280 | **4/5 PASS** | `~/games/.evidence/m11-assets-figures/kael-v2-contact.png` |
| Mira | 20261128-221152-mira-7abe | 276 | **3/5 FAIL** (Korrektur dokumentiert) | `~/games/.evidence/m11-assets-figures/mira-v2-contact.png` |

Jobs gesamt: 6 Submits (kael 2× done, mira 2× failed + 2× done), Schmiede-Kosten je Job ~225–280 s
(picture ~6 s, model 74–122 s, finished ~43 s, rigged 66–86 s, animated ~6–7 s).

## K4 — Offene Punkte
- **Mira-Re-Render** (Folge-Karte #14673 im Backlog): Rezept-Korrektur oben, dann 1 Submit + art-director-Abnahme.
- **Kael-Polish** ohne Re-Render möglich: Gesichtssprenkel im Albedo glätten, Kettenhemd-Schachbrett auf 2 Stufen +
  Kantenbereiche (Albedo-Retouch oder `sheet_post.py`).
- Schmiede-px variieren pro Job (38 vs 278 bei identischem Request px:64; 2. Runde: 280/276) — die Schmiede skaliert
  modellabhängig; für Integration muss die Texeldichte (32 Texel/m) beim Zuschnitt erzwungen werden — Hebel vermutlich
  `sheet_post.py`/`blender_pixel_sheet.py` (Lead). Downscale ~0,23x überlebt beide v2-Sets laut art-director.
- Schmiede-Farben: explizite Farbwörter + "three distinct shading tones, no speckles" im Rezept wirken (Kael-Beweis);
  „hell beschreiben" allein steuert die Palette nicht — Licht-/Paletten-Rampe in `blender_pixel_sheet.py`/`sheet_post.py` bleibt Lead-Hebel.
- Kein Commit der Sheets ins Repo (Vorschau, Dom-Freigabe ausstehend). Beleg-Kopien: `~/games/.evidence/m11-assets-figures/`.
