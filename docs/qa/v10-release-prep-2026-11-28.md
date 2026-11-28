# v1.0-Release-Vorbereitung — Freigabe-Unterlage (2026-11-28)

Erzeugt durch das Prüfwerkzeug `scripts/m10-v10-release-check.mjs` (Lane `m10-release-check-tool`,
gemergt), Lauf **2026-11-28T20:56:07Z** im Worktree `m10-v10-release-prep` gegen HEAD
**`37bb6dd0`** (2026-11-28T20:51:46Z). Roh-JSON (79 Commit-Liste, volle Struktur):
`~/games/.evidence/m10-v10-release-prep/release-check-2026-11-28.json`.

**Rolle dieser Unterlage:** Das Tool berichtet Urteile, es entscheidet nicht. **Kein push, kein
Tag, kein Release-Publish** — die v1.0-Markierung bleibt Dom vorbehalten (Wünsche von Dom 10:00Z,
Punkt 3: Tore auf dem Gerät grün → Endabnahme-Lauf → v1.0 markieren).

**Gesamturteil des Tools: FAIL** (Teile a, c, d FAIL; b PASS; keine OFFEN-Teile).

## Teil (a) — Gerätetore K1–K5 (Gerät: Redmi Pad Pro, Adreno 710)

Quelle: `docs/qa/v10-device-acceptance-2026-11-28.md`; K3 zusätzlich gegen
`docs/lanes/m10-janky-remeasure.md` mit Tor-Metrik nach gate-torprio (FPS avg ≥ 57, rAF-p95 ≤ 16 ms,
gfxinfo-janky nur Beobachtung). **Renderer-String: `Adreno (TM) 710` — gültig** (kein
SwiftShader/llvmpipe, rendererValid=true).

| Tor | Inhalt | Urteil | Begründung |
|---|---|---|---|
| K1 | 6 Evo-Fenster ≥ 60 FPS (Ziel 90) | **PASS** | alle ~120 FPS |
| K2 | Minute-25 ≥ 60 FPS | **PASS** | 109,4 FPS |
| K3 | gfxinfo janky < 10 % | **FAIL** | Tor-Metrik: FPS avg **50,1 < 57** (Tor 1 rot), rAF-p95 **33,4 ms > 16 ms** (Tor 2 rot); gfxinfo-janky 0 % nur Beobachtung |
| K4 | 10 min ohne Thermik-Einbruch | **PASS** | −1,5 %, Thermal Status 0 |
| K5 | Panels lesbar, RENDER_SCALE == 1 | **PASS** | Sichtprüfung der Lane m10-v10-device-acceptance |

**K3-Ursache (Beleg `~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json`, Lauf 2
16:49–17:01Z):** Janky-Anteil sauber **0 %** (0/29 058 Frames), aber das Frame-Pacing rutscht auf
ein **2-Vsync-Raster (p95 33,4 ms)**; FPS-Avg 50,1 verfehlt 60. Verschlechterung über die Laufzeit
(Segment 0 ~55–59,5 → Segment 2+ ~44–48 FPS) bei Thermal 0 — Muster ist **Present/Pacing, nicht
Renderlast**. Die A/B-Zahlen 17:45Z (60 Hz: 60,0 FPS / 16,8 ms / 0 % janky) stammen aus Doms
manueller Messung ohne Evidence-JSON (Beleglücke von Argus 17:58Z notiert, Nachholbeleg war bei
m10-v10-final-run K2 vorgesehen).

## Teil (b) — Endabnahme (`docs/qa/v10-final-2026-11-28.md`, Lane m10-v10-final-run)

Datei vorhanden, urteilszeilen-parsebar (Tool: PASS). **Ehrliches Gesamtbild der final-run-Lane:
Endabnahme-Lauf gelaufen, Spielinhalt vollständig am Gerät bestanden, Empfehlung aber
„v1.0-Markierung: NOCH NICHT"** — 5/8 Tore PASS, 3 FAIL:

| Tor | Gerät (Lauf 2, Build 11f929c7) | Host-Gegenprobe (main 5731ab22) | Urteil |
|---|---|---|---|
| Bosse 6/6 ±2 s | PASS (±0 s) | PASS (guard) | **PASS** |
| Bosse besiegt ≥ 6 | PASS (6/6) | PASS | **PASS** |
| Truhen 6/6 | PASS (6/6) | PASS | **PASS** |
| Sieg dawn | PASS (Results-Szene, 30:12) | PASS | **PASS** |
| JS-Fehler 0 | **FAIL** (770× `chunk_*` Doppel-Add) | PASS (guard 0; m25: 22× skipTo-Rest) | **FAIL am Gerät — reines Build-Stand-Problem** (Fix b5cb3c6b gemergt, Nachher 166→0; nicht im Geräte-Build 11f929c7) |
| FPS ≥ 60 | **FAIL** (58,9 avg, rAF-p95 33,4 ms) | PASS (60,0, p95 16,8 ms) | **FAIL knapp** — Ursachenklasse Pacing (Fix-Klasse m10-fps-pacing-*) |
| gfxinfo janky < 10 % | PASS (0 %, 0/168 186) | nicht bewertbar (Host) | **PASS** |
| Heap retained über Teardown ≤ +15 % | **FAIL** (+50,5 %) | FAIL (+45,7 %) | **FAIL — plattformübergreifend echter Befund** |

**Beleg-Nachholpunkt 17:58Z (Argus):** Die A/B-Panel-Hz-Zahlen von Dom (17:45Z) haben kein
Evidence-JSON; vorgesehener Nachholbeleg war m10-v10-final-run K2. Lauf 2 (20:14Z) liefert die
Geräte-Tor-Zahlen (Tabelle oben, Roh-JSON `~/games/.evidence/m10-v10-final-run/v10-final-device-run2.json`,
Ergebnis-Screen `shots/abnahme/m10-v10-final-run2-result.png` via bridge-/screenshot), **aber die
Panel-Hz-spezifische Lesung (Menü-Pfad hebt 60-Hz-Lock auf) bleibt unbelegt** — die Lane
m10-panel-hz-k2-remeasure konnte K2 nicht anhangen (published-APK trägt die lfhz-Lesung nicht).

## Teil (c) — latest-build-APK vs. HEAD — **FAIL**

Neuestes Release-Asset `lanternfall.apk`, Release „Lanternfall – neuester Build
(20261128-2016-b7155a2)", Build **2026-11-28T20:16:00Z, SHA `b7155a2`** — steht hinter HEAD
`37bb6dd0`, **36 min alt** (Zeitpunkt der Messung). PASS wäre nur bei exaktem HEAD-Build.

## Teil (d) — Commits seit der APK — **FAIL**

**79 Commits** seit Build `b7155a2` (vollständige Liste im Roh-JSON). Grobe Zerlegung:
Merge-Lanes m10-fx-medium-cap (inkl. Kontroll-Screenshots), m10-v10-final-run, m10-panel-hz-remeasure,
m10-heap-budget-renderer-valid, m10-board-hygiene-wip-reset, m10-fps-pacing-after-measure,
dazu Lane-WIP/Board-Commits. **Positiv:** der aktuelle Build enthält damit u. a. den chunk-Fix
(#13283), der den JS-Fehler-FAIL der Endabnahme als Build-Stand-Problem erklärt.

## FAIL/OFFEN-Punkte: Ursache + wer heilt

| Punkt | Urteil | Ursache | Wer heilt |
|---|---|---|---|
| a/K3 FPS-Pacing | FAIL | 2-Vsync-Pacing (50,1 FPS, p95 33,4 ms), Present/Pacing statt Renderlast; Janky 0 % | **Lead/Engine-Lane:** Pacing-Fix-Klasse (m10-fps-pacing-*) zu Ende bringen; **Vera:** APK-Publish + Gerätelauf zur Nachmessung; **Dom:** Freigabe-Kriterium bestätigen |
| b JS-Fehler (Endabnahme) | FAIL am Gerät | reines Build-Stand-Problem: Geräte-Build 11f929c7 ohne Fix b5cb3c6b; Build b7155a2 (20:16Z) enthält den Fix | **Vera:** Build b7155a2+ auf dem Gerät installieren; **final-run-Nachlauf/Lane:** Tor JS-Fehler + Heap-2-Lauf-Nachweis gegen den Fix-Build wiederholen |
| b FPS knapp + Heap +50,5 % | FAIL | echte, plattformübergreifende Befunde | **Lead:** Fix-Karten aus den Hebel-Pointern schneiden (Pool.trim() ohne Aufrufstelle #2438, CombatSystem.clear() ohne damageNumbers.clear() #2439, chunk_*-Texturen überleben Teardown) |
| b Panel-Hz-Beleg | OFFEN (Beleglücke) | A/B 17:45Z ohne Evidence-JSON; lfhz-Lesung fehlt im published-APK | **Vera:** APK mit lfhz-Lesung bauen + installieren; **Nachmess-Lane:** m10-panel-hz-device-check einmal ausführen |
| c APK hinter HEAD | FAIL | Build-Pipeline läuft stündlich; Lane-Merges laufen weiter | **Vera:** nächsten Stunden-Build publishen; Tool danach erneut ausführen |
| d 79 Commits seit APK | FAIL | folgt aus c | wie c — kein Handlungsbedarf am Inhalt, Liste ist der Nutzen |

## Freigabe-Empfehlung (Tool-Nutzer der Lane, nicht bindend)

1. **Hebel 1 (billig):** Fix-Build b7155a2+ auf dem Gerät laufen lassen — klärt JS-Fehler-Tor und
   den 2-Lauf-Heap-Nachweis.
2. **Hebel 2:** Pacing-/Heap-Fix-Karten mergen, dann K3-Tor und FPS-Tor am Gerät nachmessen.
3. Wenn danach Gerätetore K1–K5 grün und Endabnahme-Tore grün sind: Tool erneut laufen lassen und
   Freigabe-Unterlage aktualisieren — dann steht der Tag-Entscheid bei Dom (K3-Vorschlag in
   `docs/lanes/m10-v10-release-prep.md`).
