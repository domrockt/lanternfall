# Lane m11-assets-enemies-forge-rest — Gegner: alle 30 Typen als Forge-Figuren

Stand: 2026-11-30. Auftrag (Dom 07:50Z „Gegner dürfen nicht nach Platzhalter aussehen"): alle 30 Gegner-
typen als Forge-Figuren (512 px, 8 Richtungen), keine v1-Sprites als Dauerlösung. Bestätigte Stilrichtung
(Dom 16:30Z): niedlich-schaurige Moor-Chibis, exakt die bisherigen Forge-Gegner. Render px 512 verbindlich
(Dom 21:45Z); 4 Richtungen gespiegelt NUR wenn die Speicher-Messung es nahelegt — sonst 8 Richtungen.
**Bindung NICHT Teil dieses Jobs** (billboards.ts/hero.ts fremdgeclaimed; Bindungs-Job schneidet die
Disponentin nach Merge).

Board: #24281 (K1 doing) · #24282 (K2) · #24283 (K3) · #24284 (K4 art-director) · #24285 (K5).
Belege: `~/games/.evidence/m11-assets-enemies-forge-rest/`.

## K1 — Inventar 30 Typen vs Forge-Figuren im Bind-Pfad (Karte #24281)

Bind-Code der Billboard-Pipeline (ermittelt, `src/render3d/billboards.ts`):
- **Humanoid-Gegner:** `loadSheetCanvas()` → `fetch /v2/enemies/<classId>/atlas.png` (384²-Atlas,
  4 Richtungen gespiegelt, aus Forge-Kontaktbögen abgeleitet, `sheet.json` trägt `quelle.doneDir`).
- **Held:** `FIGURE_SHEET_SOURCES.mira` → `/v2/figures/mira/mira_albedo.png` + `mira.json` (278-px-Sheet,
  8 dirs × 8 frames) — das einzige Forge-Figuren-Deliverable im wörtlichen Bind-Pfad `public/v2/figures/`.
- **Nicht-Humanoide:** `REAL_CLASSES` backen zur Laufzeit aus Proc-Rezepten
  (`assets/recipes/enemies/<typ>-prop.json`) — kein Forge-Sheet im Bind-Pfad.
- Inventar-Skript: `/home/ai/tmp/m11-assets-enemies-forge-rest/k1-inventar.py`, Maschinenbeleg
  `~/games/.evidence/m11-assets-enemies-forge-rest/k1-inventar.json` (30/30 geprüft).

| Typ | Status im Bind-Pfad | Atlas | Forge-Quelle (done-Job) | Jobs | Urteil (Quelle) |
|---|---|---|---|---|---|
| bog_rat | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| wisp | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| mudling | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| crow | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 1 | - |
| bogzombie | FORGE-FIGUR gebunden | 384x384 | 20261129-033716-bogzombie-553f | 2 | PASS |
| toad | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| skeleton | FORGE-FIGUR gebunden | 384x384 | 20261129-051105-skeleton-b60e | 2 | PASS |
| bat | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| ghoul | FORGE-FIGUR gebunden | 384x384 | 20261129-051534-ghoul-d0a6 | 4 | OPEN FAIL 3/5 |
| witchling | FORGE-FIGUR gebunden | 384x384 | 20261129-054319-witchling-4ca8 | 4 | OPEN FAIL 2/5 |
| slime | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 1 | - |
| scarecrow | FORGE-FIGUR gebunden | 384x384 | 20261129-061235-scarecrow-29e7 | 2 | PASS |
| wolf | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| banshee | FORGE-FIGUR gebunden | 384x384 | 20261129-053532-banshee-dad2 | 4 | OPEN FAIL 1/5 |
| golem | FORGE-FIGUR gebunden | 384x384 | 20261129-061757-golem-32af | 2 | PASS |
| spider | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| cultist | FORGE-FIGUR gebunden | 384x384 | 20261129-045757-cultist-f8f1 | 5 | OPEN FAIL 2/5 |
| bomber | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| knight | FORGE-FIGUR gebunden | 384x384 | 20261129-035021-knight-9711 | 2 | PASS |
| harpy | FORGE-FIGUR gebunden | 384x384 | 20261129-062910-harpy-7d8c | 3 | PASS |
| lich | FORGE-FIGUR gebunden | 384x384 | 20261129-055353-lich-3ca8 | 5 | OPEN FAIL 3/5 |
| wraith | FORGE-FIGUR gebunden | 384x384 | 20261129-052000-wraith-b845 | 5 | OPEN FAIL 2/5 |
| treant | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| imp | FORGE-FIGUR gebunden | 384x384 | 20261129-050237-imp-2897 | 2 | PASS |
| horror | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| centipede | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| gargoyle | FORGE-FIGUR gebunden | 384x384 | 20261129-062350-gargoyle-2994 | 2 | PASS |
| reaper_bat | PROC-PROP (kein Forge-Sheet im Bind-Pfad) | - | - | 0 | - |
| abom | FORGE-FIGUR gebunden | 384x384 | 20261129-063810-abom-71e4 | 2 | PASS |
| voidcaller | gebunden, Forge-Quelle im sheet.json NICHT dokumentiert | 384x384 | - | 5 | OPEN FAIL 2/5 |

Urteils-Quellen: 9× PASS = `docs/lanes/m11-enemies-humanoid-16-repost-urteil.md` (9/16);
7× OPEN = `docs/lanes/m11-enemies-humanoid16-nachlauf.md` K4 (Runde-2-Urteile, 2026-11-29, strenge
Kalibrierung) — die 7 gebundenen Atlanten stammen aus den ALTEN Jobs vor dem Nachlauf.

### Liste der Fehlenden (kein Forge-Sheet im Bind-Pfad, 14)
`bog_rat, wisp, mudling, crow, toad, bat, slime, wolf, spider, bomber, treant, horror, centipede, reaper_bat`
— alle als Proc-Props (Rezept-Bake zur Laufzeit) im Spiel, plus **Moorkönigin** (Boss, v1-Bridge-Platzhalter).
Schmiede-Datenpunkte: slime + crow wurden mit `move: walk` erfolgreich animiert (done-Jobs 4459/b030);
echte Vierbeiner sind rig-, aber NICHT animierbar (NOT_ANIMATED, wolf-Pilot) → Runtime-Bake bleibt dort
der Render-Weg, bis ein Vierbeiner-Preset existiert.

### Liste der offenen Humanoiden (7, Dom-Priorität)
`cultist, ghoul, wraith, banshee, witchling, lich, voidcaller` — je 2 Einreichungen in
m11-enemies-humanoid16-nachlauf verbraucht, benannte Hebel dort (Kapuzenöffnung beidseitig, Gesichtsfenster
90°, Rezeptwort Robe/Schädel, Sigil als emissives Material). Neu seit 00:00 (Claude, requests.md 16:05Z/16:20Z):
**sheet_post-Despeckle aktiv** (3×3-Median + Modus-Filter) — alle 7 Runde-2-Jobs wurden ohne Re-Forge neu
nachbearbeitet (`repost` in result.json, `*_v1pal_*`-Varianten) und liefern jetzt `<typ>_profile_heads.png`
für das Vision-Urteil des art-directors. → K2-Reihenfolge: ZUERST Neuurteil auf den nachbearbeiteten
Kontaktbögen (kein Re-Forge nötig, wenn ≥ 4/5), Re-Forge NUR mit neuem Hebel (forge-results-review-Regel)
für das, was danach noch FAIL ist.

### Moorkönigin (Boss B1, Priorität Dom 07:50Z)
v1-Bridge-Platzhalter (336×112-Atlas, `src/render3d/bosses.ts` B1). 2 Forge-Versuche FAIL
(docs/lanes/m11-assets-boss-bridge.md): 887c art-director 2/5 (Heck-Richtungen als Kegel, Biped-Rig
stellte Kröte hoch), 4765 NOT_ANIMATED. B1-Limitierung belegt: animierbar ⇒ Biped ⇒ Heck-Silhouette
zerstört; echte Vierbeiner-Geometrie ⇒ kein Walk-Preset ⇒ kein Sheet. Neuer Hebel für K2: Konzept-zuerst
(image-Modus, wie Ruinen-Kapelle) mit Variantenwahl.

## K2 — Rezepte + Bake (Karte #24282) — in Arbeit
## K3 — Weitere Typen (Karte #24283) — in Arbeit
## K4 — art-director-Abnahme (Karte #24284) — in Arbeit

### Neuurteil despeckle-Reposts, Teil 1 (2026-11-30, art-director-Subagent)

**Teil 1: witchling, lich, voidcaller — FAIL (2/5, 3/5, 2/5).** Belege:
`~/games/.evidence/m11-assets-enemies-forge-rest/ad-k4/` (witch_heads_grid.png, lich_heads_grid.png,
void_row2_4x_s.png, void_heads_zoom.png u. a.).

| Typ | Note | Befund |
|---|---|---|
| witchling | 2/5 FAIL | Seitenreihen (R2/R6) weiterhin ohne Auge — nur ~4-6 px Cream-Schlitz; Farbe (Violett+Cream) und Chibi-Proportionen ok; Runde-2-Urteil bestätigt, despeckle adressiert das Augen-Problem nicht |
| lich | 3/5 FAIL | Profil-Schädel unlesbar (nur Elfenbein-Keil unter dem Kronenschirm, keine Augenhöhlen); Krone + Front/3-4-Schädel ok; Stipple messbar behoben (0,019 % Einzelpixel) |
| voidcaller | 2/5 FAIL — **Regression** | Profil-Auge JETZT weg (Runde 2 war „top" 680/535); Sigil-Orange vollständig gefressen (0 orange Pixel statt 0,44 % Pin — Brust-Sigil blass-grau). Despeckle-/Repost-Hebel hat die Runde-2-Stärken zerstört |

Positiv über alle drei: Stipple-Entfernung greift (0,004–0,026 %), Front-Gesichter lesbar,
Walk-Zyklus konsistent.

**Bewertung für K2:** Rezept-Wortlaut ist seit m11-enemies-humanoid16-nachlauf ausgereizt (2 Runden
belegt), der despeckle-/repost-Hebel behebt Geometrie nicht und hat beim voidcaller sogar verschlechtert.
Ein dritter Submit mit demselben Hebel-Klasse wäre ein dokumentierter Loop (Argus-Regel 4: gleicher
Fehlversuch 3× = Stopp) → **kein Re-Forge dieser drei in dieser Lane.** Benannte Werkzeug-Hebel (AD):
1. Seiten-Render mit Yaw-Offset ~15–20° zur Kamera ODER Gesichts-Fenster in die Kapuzen-UV-Front —
   smithy-seitig (sheet_post/Render), Bittzeile folgt in `~/games/.assetforge/requests.md`.
2. voidcaller: Sigil-Farbe mit Mindest-Anteil (≥ 1 % Ember/Orange im Albedo) pinnen — Pin-Größen-Gate,
   Bittzeile folgt.

## K5 — Coverage-Pin + Doku (Karte #24285) — offen
