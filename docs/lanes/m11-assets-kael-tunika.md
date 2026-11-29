# Lane m11-assets-kael-tunika

Ziel: Kael-Rezept nach Dom-Sichtung (21:45Z, Wünsche Punkt 5 / Grafik-Todo 2.1) neu schmieden —
Hose + kurze Tunika statt Rock, kräftigere Farben, px 512; kein Skinning-Zack-Artefakt in Laufrahmen.

**Lane-Endstand: K1/K2 done, K3 nach 3 art-director-FAIL-Runden begründet ins backlog (Bestnote 3.4/5, Ziel ≥4), K4 (diese Doku) done.**
Nicht in den Game-Entry übernommen (war nicht Teil des Jobs, siehe Briefing).

## K1 — Rezept (#20835, done, Commit 3e54adfb)
- `assets/recipes/kael.json`: Kettenhemd-Robe entfernt → Hose + kurze Tunika + breiter Ledergürtel
  (Amber-Schnalle); Negationen gegen Rock/Robe/lose Stoffe; px 512 / dirs 8 / frames 8 unverändert.
- Beschreibung 1499 Z (Forge-Limit ~1700; Submit f2cb scheiterte an >2000).
- Vorher: `~/games/.evidence/m11-assets-kael-tunika/kael-vorher-contact.png` (+ GIF).
- Reviewer-PASS (40dffa02).

## K2 — Schmiede-Lauf + Reinigung (#20836, done, Commit 5be93089)
| Job | Hebel | Ergebnis |
|---|---|---|
| 140539-kael-f2cb | – | FAILED: prompt > 2000 Z |
| 144404-kael-70fc | – | done: Struktur/Farben ok, ABER Zack-Keile an Hüfte/Rücken (4×-Beleg) |
| 152114-kael-81eb | `cleanup: rebuild` | done: **Zack weg**, Struktur/Farben ok — art-director Runde 1: FAIL (Tunika knielang, Beine verschmolzen) |

Zellhöhe 280–287 px (Worker rendert nach Modellhöhe, wie bisherige Kael-Jobs); Rezept-px 512 bleibt Vorgabe.

## K3 — Kontaktbogen + art-director (#20837, backlog nach 3 FAIL-Runden)
Bogen je Runde: `shots/abnahme/m11-kael-tunika-kontaktbogen.png` (2× nearest, 4 Ansichten + Laufstreifen).
4×-Nahsichten aller 8 Side-Frames je Job in `~/games/.evidence/m11-assets-kael-tunika/`.

| Runde | Job | Hebel | Urteil | Behoben | Rest |
|---|---|---|---|---|---|
| 1 | 81eb | cleanup:rebuild | FAIL 2.7/5 | – | Zack-Keil Side 2-4; Tunika knielang |
| 2 | 154441-e173 | Rezept hip-length + steifer Saum | FAIL 2.8/5 | Zack (Note 4) | Tunika IMMER noch knielang — Ursache im Konzept (FLUX ignoriert Länge im Langprompt) |
| 3 | 163105-3b84 | **Konzept-zuerst** (4 Varianten, kurzer Prompt; v1 gewählt) + `arms_away:15` | FAIL 3.4/5 | Tunika hüftkurz, Beine/Hose sichtbar (Note 4), Arm-Trennung, Zack bleibt weg | grüner Dreiecks-Keil über Bein (Side 4/7/8), dunkelgrauer Fremd-Keil am Gürtel (alle Front-Frames), Grün zu hell statt deep forest |

- Konzept-Job: 161552-kael-konzept-8600 (alle 4 Varianten zeigten kurze Tunika + Beine — Hebel bestätigt).
- Identität durchgehend 4-5 (Kapuze, Bart, Amber-Schnalle, Chibi-Proportionen).
- **Stop-Grund (Regel 3 FAIL-Runden / gleicher Fehlversuch 3×):** jede Runde behob ihren Zielpunkt, aber der
  stochastische 3D/Texture-Schritt erzeugt neue Fehler (Fremd-Keil, Saum-Dreieck), und der Grünton liegt
  unter Ziel. Ein 4. Blind-Re-Forge ist keine konvergierende Schleife.
- **Empfohlene nächste Hebel (für Neu-Anlauf):** `pin_colors` deep forest green (Helligkeits-Rampe), Rezept
  explizit "no strap, no sash, no band across the torso", Mesh-Bind des Saum-Dreiecks; Farbe ggf. als
  Re-Post ohne Re-Forge. Bedarf in `~/games/.assetforge/requests.md` eingetragen (2026-11-29, Job-IDs oben).
- Board-Karte #20837 → backlog mit derselben Begründung.

## K4 — Doku + .lane-done (#20838, done)
- Vorher/Nachher + Urteile + offene Punkte: dieses Dokument; Belege in `~/games/.evidence/m11-assets-kael-tunika/`
  (zack-verdacht-4x, side-row-alle8-4x je Job, kael-vorher-*).
- Abnahme-Bild in git: `shots/abnahme/m11-kael-tunika-kontaktbogen.png` (Stand 3b84, Runde 3).
- Offene Punkte: K3-Rest-Mängel (siehe oben); Game-Entry-Bindung des neuen Sheets (0.2, hero-figures-Lane).
