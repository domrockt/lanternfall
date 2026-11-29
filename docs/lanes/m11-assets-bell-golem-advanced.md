# Lane m11-assets-bell-golem-advanced — bell_golem auf Schmiede-Pipeline (Grafik-Todo 2.7)

Ziel: Boss `bell_golem` vom v1-Sprite-Übergang auf eine echte Schmiede-Fassung bringen — neuer Versuch mit
`advanced`-Flags (rebuild, arms_away, surface_maps off), px 512, Welthöhe 2,4–3,0 m, Vorder+Rück-Modus (seit
Worker-Update 11:26Z automatisch), `pin_colors` Familienfarben. Bindung in den Renderer folgt als **eigene
Folgekarte** (src/render3d/bosses.ts war fremd geclaimed) — hier NICHT gebunden.

## Verlauf

| Versuch | Job | Ergebnis | Hebel |
|---|---|---|---|
| B3 (Vorgänger) | forge-5597 | Glocke kollabierte zur Cloth-Sim: Gold-Rods/Shards + Stoff-Panels | advanced-Flags (rebuild, arms_away 15, surface_maps false) |
| R1 | forge-0ba0 (done, 341 s) | Konzept gut, Sheet verlor Mundsaum — Gold las sich als Tanktop; pin_share 74,6 %, profile_eye_ok false (Automatik) | Rezept geschärft: Glockenprofil + flared Mundsaum als upside-down bell, Anti-Stoff-Klausel („no vest, no tunic, no fabric, no cloth hem“), mattes Gold ohne weisse Glanzstreifen |
| R2 | forge-7c01 (done, 374 s) | Konzept = echte Glocke; Sheet besser, aber zerrupfter Goldsaum + weisse Glanzstreifen; pin_share 68,5 % | art-director FAIL Note 2 → neuer Hebel |
| **R3** | **forge-53f7 (done, 301 s)** | 3D-Build direkt aus R2-Konzeptbild (image-Modus): Goldkörper glatter/glockiger, aber Glanzstreifen stärker, Kopf/Augen schwächer; pin_share 68,7 % | Urteil: s. K3 |

## Rezept (assets/recipes/bosses/bell_golem.json)

- `px: 512` (Schmiede-Pipeline), `dirs: 8`, `frames: 8`, `move: walk`
- `advanced: { cleanup: rebuild, arms_away: 15, surface_maps: false, height_m: 2.8 }` (Boss-Welthöhen-Band 2,4–3,0 m, Entscheid boss-hoheiten 12:15Z)
- `pin_colors`: Lantern-Gold `#ffd77a`, Goldschatten `#ef9130`, Amber-Auge `#ffb84d`, Stein `#8fa0a6`
- Identitätsfarben mit Hex an den Rezept-Anfang (Lehre ghoul-d0a6: Pin kann keine Farbe erzeugen, die die Textur nicht hat)

## K2 — Schmiede-Lauf R2 (forge-7c01)

- QA: `pin_share_pct` 68,54 (4 Pins gehalten), `profile_eye_px` dir2 min 48 / dir6 min 81 (Amber-Augen im Profil
  vorhanden, Sichtprüfung s. `boss-bell-golem_profile_heads.png`); Automatik-Urteil `profile_eye_ok` ist null
  (unzuverlässig, laut Forge).
- Konzept (`concept.png`): echte Glocke als Torso mit flared Mundsaum, Stein-Arme, kleiner Kopf mit Amber-Augen —
  Zielbild getroffen.
- **Befunde (nicht blockierend, dokumentiert):**
  1. Zerrupfter/rissiger Saum am unteren Glockenrand — wirkt wie Stoffzacken, obwohl Rezept „no cloth hem“ fordert.
     Konzept ist sauber („concept good, sheet bad“) → Ursache im 3D-/Render-Schritt, nicht in der Rezept-Wortlage.
  2. Weisse Glanzstreifen auf dem Gold (Front/Profil/Rück), trotz `surface_maps: false` + „no white streaks“.
- Belege: `~/games/.evidence/m11-assets-bell-golem-advanced/r2-7c01/` (contact, concept, result.json,
  profile_heads, preview.gif); R1: `~/games/.evidence/m11-assets-bell-golem-advanced/r1-0ba0/`;
  Vorher: `~/games/.evidence/m11-assets-bell-golem-advanced/vorher-*`.

## K3 — Kontaktbogen + Abnahme

- Bögen: `shots/abnahme/m11-bell-golem-kontaktbogen.png` (R2) und `shots/abnahme/m11-bell-golem-kontaktbogen-r3.png`
  (R3) — je 4 Ansichten (Front/3-4/Profil/Rück, Frame 0, Band-Erkennung statt festem 864er-Raster, nearest skaliert)
  gegen v1-Atlas (96 px) und R1.
- art-director Runde 1 (R2): **FAIL, Note 2** — Kern-FAIL „Kein Stoff/Letz“ Note 1 (Torso liest sich als Tanktop mit
  zerrupftem Saum), Silhouette Note 2 (kein klarer flared Mundsaum), Palette Note 3 (Weiss-Smudge + braune
  Mischzonen). Empfohlener Hebel: Rezept-Wortlage.
- Iteration R3 (forge-results-review §1b, „concept good, sheet bad“ → Hebel Build-Eingabe): 3D-Build direkt aus dem
  sauberen R2-Konzeptbild statt Beschreibung. Ergebnis: Glockenprofil besser, aber Weiss-Specular stärker und
  Kopf-/Augen-Lesbarkeit schwächer.
- **art-director Runde 2 (R2 vs. R3): beide FAIL, je Note 2** — gleiche Fehlerklasse (Gelb fällt wie Stoff, weisse
  Specular-Smudges, Kopf/Auge in Profil/Rück weg, Mixel/AA-Kanten statt Pixelraster). **Kein Kandidat für die
  Renderer-Bindung** (Binding würde „Golem im Tanktop“ festschreiben). Wenn gezwungen: R2 minimal besser.
  **Kein 4. Rezept-Versuch** (Begründung: `concept.png` 53f7 ist exzellent — Glocke mit Flared-Saum, Amber-Augen,
  Stein-Arme; Konzept gut + Sheet schlecht = Wortlaut/Build-Schritt nicht die Ursache; unveränderter Re-Wurf =
  Mira-Lehre). → **Werkzeug-Defekt gemeldet** in `~/games/.assetforge/requests.md` (bell_golem, Jobs 7c01/53f7):
  (a) dünne Schale deformiert stoffartig trotz rebuild/arms_away, (b) Specular-Smudges trotz `surface_maps: false`
  in BEIDEN Jobs (belegt in result.json job.advanced) + „no white streaks“, (c) Kopf/Auge in Profil/Rück verloren
  (glow_median 0). Billiger Korrekturweg nach Werkzeug-Fix: Re-Post der 53f7-Frames mit pin_colors statt Neu-Forge.
- Belege R3: `~/games/.evidence/m11-assets-bell-golem-advanced/r3-53f7/` (contact, concept, result.json,
  profile_heads, preview.gif).

## Offene Punkte

1. **Bindung in den Renderer (eigene Folgekarte, NICHT in dieser Lane):** `src/render3d/bosses.ts` war während der
   Lane fremd geclaimed (laufender Merge). **Aktuell ist KEIN Sheet freigegeben** (R2/R3 je FAIL Note 2) — die
   Folgekarte ist an den Werkzeug-Fix (requests.md, Punkte a–c) bzw. einen Re-Post gebunden. Als Konzept-/Referenz-
   Quelle bleibt `~/games/.assetforge/done/20261129-160348-boss-bell-golem-53f7/concept.png` (exzellente Glocke mit
   Flared-Saum + Amber-Augen) erhalten; GLBs/Sheets gehören NICHT ins Repo.
2. **Werkzeug-Defekt (blockiert Bindung):** gemeldet in `~/games/.assetforge/requests.md` — dünne Glocken-Schale
   deformiert stoffartig (a), sheet_post-Specular weiss trotz `surface_maps: false` (b), Profil-/Rückansicht ohne
   Kopf/Auge (c).
3. Klöppel (Grafik-Todo 2.7) ist weder im v1-Atlas noch im Konzept/Sheet vorhanden — für die Lesbarkeit im Spiel
   (On-Screen-Grösse Boss) nachrangig, im Bindungs-Job mitdenken.

## Abnahme

- [x] K1: Rezept JSON-valide, px 512, height_m 2.8 im Band, pin_colors gesetzt, Vorher-Belege — commit-gate PASS (Commit 2755950a)
- [x] K2: Job done, qa-Werte geloggt, Forge-Ergebnis ausgewählt, Belege kopiert (Commit b88d7bf5)
- [x] K3: Kontaktbögen R2+R3 committed; art-director je **FAIL Note 2** — dokumentierte Rezept-Iteration (R3, neuer
  Hebel) durchgeführt, 4. Versuch abgelehnt, Werkzeug-Defekt gemeldet (Abnahme-Pfad „FAIL + begründete Iteration
  dokumentiert“ gem. Briefing)
- [ ] K4: Lane-Doku + Bindungs-Hinweis + `.lane-done`

**Lane-Ergebnis (ehrlich):** Schmiede-Fassung bell_golem nach 3 Versuchen (R1 Rezept, R2 geschärftes Rezept, R3
image-basierter Build) NICHT abnahmereif — Konzept-Ebene getroffen, Sheet-Ebene schlägt fehl (Stoff-Deformation,
Specular, Profil-Auge). Bindung zurückgestellt bis Werkzeug-Fix; v1-Atlas (96 px) bleibt bis dahin im Spiel.
