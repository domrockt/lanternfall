# Lane m11-assets-kael-tunika

Ziel: Kael-Rezept nach Dom-Sichtung (21:45Z, Wünsche Punkt 5 / Grafik-Todo 2.1) neu schmieden —
Hose + kurze Tunika statt Rock, kräftigere Farben, px 512; kein Skinning-Zack-Artefakt in Laufrahmen.

## K1 — Rezept (#20835, done, Commit 3e54adfb)
- `assets/recipes/kael.json`: Kettenhemd-Robe entfernt → fitted deep umber brown trousers + kurze
  knee-length Tunika (rich deep forest green) + breiter Ledergürtel (Amber-Leuchtschnalle);
  Negationen gegen Rock/Robe/lose Stoffe; px 512 / dirs 8 / frames 8 unverändert.
- Beschreibung 1499 Zeichen (Forge-Limit ~1700; erster Submit f2cb scheiterte an >2000).
- Vorher-Bilder: `~/games/.evidence/m11-assets-kael-tunika/kael-vorher-contact.png` (+ GIF).
- Reviewer-PASS (Commit 40dffa02): keine Rock-Beschreibung mehr, Farben konkret, JSON valid, Hygiene ok.

## K2 — Schmiede-Lauf + Reinigung (#20836, doing)
| Job | advanced | Ergebnis |
|---|---|---|
| 20261129-140539-kael-f2cb | – | FAILED: prompt > 2000 Zeichen (Studio-Limit) |
| 20261129-144404-kael-70fc | – | done (301 s): Struktur ok (Hose+Tunika, Beine sichtbar, kein Rock), Farben satt (green/umber auf Albedo) — ABER dünne Tunika-Schale reißt in Spitzen an Hüfte/Rücken (Skinning-Zack, 4×-Beleg `~/games/.evidence/m11-assets-kael-tunika/kael-70fc-zack-verdacht-4x.png`) |
| 20261129-152114-kael-81eb | `cleanup: rebuild` | done (~5 min): **kein Zack-Artefakt mehr** — Tunika versiegelt, Hüfte/Rücken sauber (4×-Beleg `~/games/.evidence/m11-assets-kael-tunika/kael-81eb-zack-check-4x.png`); Struktur + Farben ok; Profil dir6 Augen dunkel lesbar, dir2 ohne dunkles Auge (Spielgröße ~56 px: unkritisch, Beobachtungspunkt) |

K2 geprüft: Kontaktbogen 2× nearest + ehem. Verdachtsrahmen 4× nearest; kein Rock, Beine sichtbar.

Hinweis px: Worker rendert Zellhöhe nach Modellgröße (70fc: 282 px/Zelle, bisherige Kael-Jobs: 280) —
Rezept-px 512 bleibt als Vorgabe im Rezept; Auflösung war laut Dom nicht der Mangel.

## K3 — Kontaktbogen + art-director (#20837, in Arbeit)
- Runde 1 (Job 81eb): **FAIL 2.7/5** — Zack-Keil am Tunikasaum (Side-Frames 2-4, 4×-Streifen
  `~/games/.evidence/m11-assets-kael-tunika/kael-81eb-side-row-alle8-4x.png`); Farben 4, Identität 4.
- Korrektur-Hebel (Rezept, kein identischer Re-Submit): Tunika knee-length → **hip-length**, Saum
  "even and straight like a stiff garment", "stiff solid garment shape" statt "thick fabric folds";
  `cleanup: rebuild` beibehalten. Re-Forge 20261129-154441-kael-e173 (1611 Z).
- Runde 2 (Job e173): eigener 4×-Check aller 8 Side-Frames sauber (`…/kael-e173-side-row-alle8-4x.png`);
  Kontaktbogen neu gebaut. art-director-Urteil ausstehend.
- Skript: `scripts/m11-kael-tunika-kontaktbogen.py` (4 Ansichten + 2 Laufstreifen, 2× nearest).
- Ziel: `shots/abnahme/m11-kael-tunika-kontaktbogen.png`, art-director ≥ 4/5.

## K4 — Doku + .lane-done (#20838, todo)
- offene Punkte: hier ergänzen.
