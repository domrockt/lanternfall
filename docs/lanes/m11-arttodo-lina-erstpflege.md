# Lane m11-arttodo-lina-erstpflege — Lina (art-producer): Erstpflege Grafik-Todo

Datum: 2026-11-29, 13:31–13:5xZ. Rolle: art-producer (agents/art-producer.md, Commit 1afd702).
Anlass: Dom 13:30Z (Wünsche von Dom.md): „Rolle art-producer (Lina) einplanen (Pflege der Todo)“.
Lina produziert keine Assets und hat keinen Repo-Code geändert — Repo-Diff = diese Doku + `.lane-done`.
Board-Karten: #20631 (K1, doing→done), #20632 (K2), #20633 (K3).

## K1 — Grafik-Todo gepflegt

Datei: `/home/ai/games/coding-brain/Wissen/Grafik-Todo.md`

**Stand-Zeile oben: `Stand 2026-11-29 13:40Z: 4 ✅ / 30 🟡 / 4 ❌`** (per awk über alle 38 Tabellenzeilen gezählt, nicht geschätzt).

Statuswechsel (nur mit Beleg, Grundregel „geschmiedet ≠ im Spiel“):

| Zeile | Alt → Neu | Beleg |
|---|---|---|
| 1.1 Torf-/Schlamm-Boden | 🟡 → **✅** | boden-licht-zielbild auf main (Merge 33a4fe67): Torf-Gate 5/5 PASS, art-director R2 **PASS** (4/4,5/4,5/4,5), Kontroll-Shots 960/1280 „Torfboden sichtbar“ (98800c3a), Kontaktbogen `shots/abnahme/m11-boden-licht-zielbild-kontaktbogen.png` |
| 1.11 Glühwürmchen | ❌ → 🟡 | tuerkis-irrlichter auf main (Merge 6047347f, Kontroll-Shots 1fb536ca): Irrlichter sichtbar, aber türkis 0,71 % < Korridor 3 % (Gate `corridor-3-12` FAIL, ehrlich dokumentiert) — kein ✅ |

Befund-Aktualisierungen ohne Statuswechsel (alle mit Commit/Lane/Shot-Beleg in der Zeile):
- **0.2** Held: kamera-zielbild (Merge fdca27e7) misst `hero.rendered = false` im Game-Entry; rechnerisch 8,2–8,5 % @ dist 25 ✓.
- **0.3** Zielgrößen: dist 14→25 gemergt; Gegner 1,05–1,3 m ✓ rechnerisch, Klassen > 1,3 m 0,2–1,7 pp über Band, moor_queen 10,72 % ✗ (Beleg `shots/m11-kamera-zielbild-ist-baender.json`).
- **1.4** Leuchtpilze: tuerkis-irrlichter gemergt, 0 % → 0,71 %, Korridor 3 % offen.
- **1.10** Teiche: water-zielbild auf main (f23e8ac7), deep 0,093 vs ZIELBILD 0,087; art-director bester Stand 3,5/5 (< Ziel 4) → Folgelane.
- **1.13** Mond-Rim: mond-rim-modul fertig (#20089, 12/12 Tests, reviewer + test-auditor PASS) — aber **nicht auf main**, art-director-Sichtabnahme offen → bleibt 🟡.
- **1.14** Laterne des Helden: Glow 0,42 m/0,6 gemergt, art-director R2 PASS „Held lesbar im Kreis“; Game-Entry-Beleg fehlt weiter.
- **1.18** Tilt-Shift/Vignette: post-zielbild fertig 13:11Z (reviewer PASS #20322, 78ac81bc), Branch `m11-render3d-post-zielbild` **wartet auf Merge**, art-director-Abnahme offen → bleibt 🟡.

Bewusst **kein** ✅ für 1.18 (nur reviewer-PASS, nicht gemergt), 1.13 (nicht auf main), 1.10 (art-director 3,5/5 < Ziel 4) — Grundregel „Spielbild-Beleg UND art-director-PASS“.

## K2 — Lücken gemeldet

- **EINE Sammel-Eskalation** (10 P0/P1-Zeilen ohne laufende Karte, je Owner-Vorschlag + Abnahmekriterium): `~/lf-runs/ops/escalations.md`, Eintrag `2026-11-29T13:45Z`. Deckt 0.1 Props-Import, 0.2/2.1/2.2 Hero-Bindung, 0.3 Band-Folgekarte, 1.2 Matschpfad, 1.9 Kapelle, 1.4/1.11 türkis-Folge, 1.10 Wasser-Folgelane, 1.13 Mond-Rim-Merge+Abnahme, 1.16/1.17 Kleindeko, 1.3 Schilf. Board-Check 13:44Z: keine doing/todo/review-Karte zu diesen Zeilen.
- **Referenzbild-Bedarf (P3, 4 Bilder)** → `~/games/.assetforge/requests.md`, Eintrag `2026-11-29T13:45Z` (Dup-Check: keine „Referenzbild“-Einträge vorhanden — alles neu): Waffen-/Evo-Effekt bei Nacht, Moorkönigin-Auftritt + Truhe, Spätspiel-Lesbarkeit 25. Minute, Titel-/Charakterwahl-Screen.
- **Schmiede-Werkzeugbedarf:** nichts Neues — Re-Forge der 7 FAIL-Typen, Familienfarben-Pin und QA-Messwerte stehen bereits (Einträge 11:13Z/11:30Z in derselben Datei).

## K3 — Abschluss

- **Vault-Commit:** geplant per `git -C ~/games/coding-brain commit -m "Lina: Grafik-Todo Stand 13:40Z"`. Tatsächlich hat der **Auto-Vault-Job** die Änderung zuerst eingecheckt: Commit **7f7eb89** „Vault-Update (auto): Projekte, Team, Wissen“ enthält `Wissen/Grafik-Todo.md` (20 Zeilen geändert, Stand-Zeile + alle Befunde belegt per `git show`), Working Tree danach clean. Eigener Commit nicht mehr möglich/nötig — hier statt dessen belegt.
- Repo-Diff dieser Lane: nur `docs/lanes/m11-arttodo-lina-erstpflege.md` + `.lane-done`. Kein Spielcode, keine fremden Areas; `~/games/.evidence/` nicht nötig (Belege sind Commit-/Shot-/Pfad-Referenzen).

## Kontrolle

- **art-director: PASS** (2026-11-29, Kontrolleur des ✅-Wechsels). Belege: Kontaktbogen `shots/abnahme/m11-boden-licht-zielbild-kontaktbogen.png` gesichtet (Torfboden + Laternenkreis sichtbar, kein Washout); Merge 33a4fe67 + 98800c3a als main-Ancestors verifiziert (merge-base rc=0, Renderer Mesa Intel RPL-S, kein SwiftShader); Lane-Doku Z. 67/72/74 (Gate 5/5, R1 FAIL→FIX→R2 PASS). 1.11 korrekt 🟡 (Korridor-FAIL), kein weiteres fälschlich-🟡-✅ gefunden; Zähler 4/30/4 bestätigt. Vorbehalt (nicht blockierend): Held im Spielbild ~2–3 % statt 8–10 % — als Kamera-Lane-Abhängigkeit offengehalten; nach deren Merge ist 1.1 im Nah-Shot-Kontext mitzubewerten.
