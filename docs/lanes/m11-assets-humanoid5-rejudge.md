# Lane m11-assets-humanoid5-rejudge — AD-Re-Urteil der 5 Humanoid-Gegner (2026-11-30)

Anlass: Lane m11-assets-enemies-forge-rest endete mit 5 ehrlichen FAILs (cultist, banshee, witchling, lich,
voidcaller). Claude hat 10:00Z die 3 smithy-Hebel gebaut und die 5 Figuren OHNE Re-Forge neu gerendert
(Rezept-Option `face_bias: 18` bei allen 5; Despeckle friert Pin-Pixel aus; repost-QA mit `repost_diff.json`).
Diese Lane ist NUR Urteil + Doku + Shots: keine Edits an assets/, public/, src/, scripts/, keine neuen Forge-Jobs.

Geprüfte Jobs (done-Ordner `~/games/.assetforge/done/`):
`20261129-144003-voidcaller-4e14`, `20261129-144003-lich-341a`, `20261129-144003-witchling-034c`,
`20261129-144432-banshee-aa81`, `20261129-144432-cultist-6489`.

## K1 — Vision-Sichtung (Kontaktbogen + profile_heads je Figur)

Methode: neuer Kontaktbogen (`<name>_contact.png`, 8 dirs × 8 frames) und
`<name>_profile_heads.png` aus dem jeweiligen done-Ordner; dir2/dir6-Köpfe zusätzlich 3× nearest gezoomt
(Arbeitskopien in `~/tmp/m11-assets-humanoid5-rejudge/`). voidcaller: Albedo (`voidcaller_albedo.png`)
und face_bias-Vergleich `~/games/.evidence/m11-assets-enemies-forge-rest/face-bias-vergleich-voidcaller.png`
eingesessen; `repost_diff.json` als Hilfe, nicht als Urteil.

### voidcaller-4e14
- (a) Profil: dir6 Gesicht + orangefarbenes Auge klar unter der Kapuze sichtbar; dir2 helles Gesicht-Segment
  als Saum sichtbar, Auge nicht einzeln ablesbar (akzeptabel, s. Tabelle).
- (b) Sigil: Ember-Orange auf dem Albedo klar ablesbar (leuchtende Raute auf der Brust in dir0/dir1/dir7;
  in dir2/dir7 als Kante sichtbar; Rücken-Ansichten korrekt ohne Sigil). QA `pin_share_pct` 0,85 %
  (Runde 2: 0,44 %; kaputter Repost: 0 %) — **visuell genügt das, `pin_radius: 36` ist NICHT nötig.**
- (c) Keine Regression: Runde 2 zeigte im Profil den nackten grauen Kopf ohne Kapuze
  (`prev_voidcaller_profile_heads.png`); neu umschließt die near-black Kapuze den Kopf korrekt und lässt
  das blasse Gesicht als Saum/Fensterfläche stehen. Silhouette, Robe-Töne und Sigil unverändert stark.

### banshee-aa81
- (a) Dunkle Augen in Front und Profil klar sichtbar (dir5/dir6 deutlicher Auge-Punkt unter der weißen Kapuze).
- (c) Keine Regression: Geister-Identität (weiße Kapuze, mint Robe) bleibt; dunkle Saum-Marken der Robe
  lesen sich als beabsichtigte Zerfetzung, konsistent über alle Frames.

### witchling-034c
- (a) Große dunkle Augen in Front; Profil dir5/dir6 mit deutlichem dunklem Auge. dir2 Gesichtsfenster sichtbar.
- (c) Keine Regression: hell-violett mit cream trim bleibt deutlich getrennt vom lich (dunkelviolett + Krone)
  und vom voidcaller (near-black). QA-Automatik sagte „unzuverlässig" (glow_median statt dark) — Vision
  bestätigt Sichtbarkeit, das Urteil stützt sich auf profile_heads.

### lich-341a
- (a) Schädelgesicht mit gelb leuchtenden Augen in Front; Profil mit blassem Schädel + Glow-Auge sichtbar
  (dir1–dir4 als Kante, dir5–dir7 deutliche Fläche).
- (c) Keine Regression: Krone, dunkelviolette Robe mit Goldsaum, Schädel-Identität alles erhalten.

### cultist-6489
- (a) dir6: blasgesichtige Maske als helle Fensterfläche unter der Kapuze klar sichtbar, Auge als dunkle
  Linie ablesbar; dir2 nur schmaler heller Saum mit angedeutetem Punkt (schwächstes Signal der 5).
- (c) Keine Regression: lila Robe mit Gold-/Amber-Trim unverändert; Abgrenzung zu witchling gewahrt
  (satteres Violett + orange Zierelemente vs. hell-Lavendel + weiße Streifen + große dunkle Augen).

## K2 — Urteilstabelle (AD-Maßstab „kommerziell auslieferbar", Note 1–5)

| Figur | Job | Note | Beleg |
|---|---|---|---|
| voidcaller | voidcaller-4e14 | 4/5 | `shots/abnahme/m11-humanoid5-rejudge-voidcaller.png`; done-Ordner 20261129-144003-voidcaller-4e14 (`voidcaller_contact.png`, `voidcaller_profile_heads.png`, `voidcaller_albedo.png`); Vergleich `~/games/.evidence/m11-assets-enemies-forge-rest/face-bias-vergleich-voidcaller.png` |
| banshee | banshee-aa81 | 4/5 | `shots/abnahme/m11-humanoid5-rejudge-banshee.png`; done-Ordner 20261129-144432-banshee-aa81 |
| witchling | witchling-034c | 4/5 | `shots/abnahme/m11-humanoid5-rejudge-witchling.png`; done-Ordner 20261129-144003-witchling-034c |
| lich | lich-341a | 4/5 | `shots/abnahme/m11-humanoid5-rejudge-lich.png`; done-Ordner 20261129-144003-lich-341a |
| cultist | cultist-6489 | 4/5 | `shots/abnahme/m11-humanoid5-rejudge-cultist.png`; done-Ordner 20261129-144432-cultist-6489 |

Kontaktabzug je Figur = Crop aus dem jeweiligen Kontaktbogen (dir0-Front, dir2, dir6, 1× Auflösung).

## K3 — PASS-Urteil und bindender Rezept-Standard

**PASS: 5 von 5 Figuren mit Note ≥ 4/5 (Kriterium war ≥ 4 von 5).** Keine Regression gegen die
Runde-2-Stärken festgestellt; der Runde-2-Mangel (Profil-Gesicht) ist bei allen 5 behoben.

Bindender Rezept-Standard für Humanoid-Figuren mit Kapuze/Maske (documented-only — Rezept-Dateien wurden
in dieser Lane NICHT angefasst; Umsetzung durch Forge-Owner Theo/Nora):
- `face_bias: 18` — verbindlich; behebt die Profil-Gesicht-Sichtbarkeit (dir2/dir6) ohne Regression
  der Silhouetten (bestätigt an allen 5 Figuren).
- `pin_radius: 36` — **nicht nötig**: Pin-Anteil 0,85 % ist visuell ausreichend, das voidcaller-Sigil ist
  auf Kontaktbogen und Albedo klar ablesbar.
- Despeckle mit eingefrorenen Pin-Pixeln + Repost-QA (`repost_figure.py` nutzt Job-Pins, schreibt
  `repost_diff.json`, hält Upload bei Pin-Verlust > 20 % zurück) — bestätigt als Standard, funktioniert.

Forge-Owner (Theo/Nora) wurden per teamchat informiert.

## K4 — FAILs / smithy-Hebel

Kein FAIL, daher kein benannter smithy-Hebel und kein Re-Forge (K2-Bremse der Vorgänger-Lane eingehalten).
Beobachtung ohne Handlungsbedarf: cultist dir2 zeigt nur einen schmalen Gesichts-Saum; falls das künftig
stört, wäre der Hebel `face_bias` für cultist leicht zu erhöhen (z. B. 20–22°) — Entscheidung liegt beim Lead.

## K5 — Erhalt

Keine Edits an assets/, public/, src/, scripts/ der Forge; keine neuen Forge-Jobs; nur diese Doku,
5 Kontaktabzüge in `shots/abnahme/` und `.lane-done`. Die 5 Figuren liegen (Stand dieser Lane) nicht in
`public/v2/figures` — Bindung in main passiert separat im Grafik-Todo, nicht Teil dieser Lane.
