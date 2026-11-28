# v1-Referenz — eingefrorene Messwerte für den M11-Overhaul

Zweck (Dom 20:40Z/20:50Z): Referenz-Messwerte des v1.0-Stands, gegen die der M11-HD-2D-Overhaul
(„quasi 3D", Three.js) verglichen wird. Jede Zeile nennt ihren Belegpfad. Diese Datei ist eine
Momentaufnahme: sie wird mit dem v1.0-Tag eingefroren und danach nicht mehr fortgeschrieben
(Änderungen am Vergleichsstand gehören in die M11-Lanes, nicht hierher).

## Quell-Commit / Tag

- **Quell-Stand:** main-HEAD `37bb6dd0` (2026-11-28T20:51:46Z) zum Zeitpunkt der Referenz-Messungen
  (Release-Check-Lauf 20:56Z, `docs/qa/v10-release-prep-2026-11-28.md`).
- **Tag:** `v1.0` = `37bb6dd0c0f44770da54edcdc13cf99b4465de8c` (gesetzt + gepusht 2026-11-28T21:40Z,
  Karten #14878, Lane m11-0). Branch `release/v1` zeigt auf denselben Commit (beides per
  `git ls-remote origin v1.0 release/v1` rc=0 belegt). Bewusst **nicht** der damalige main-HEAD
  `3bc0cf70`: der enthielt bereits M11-Änderungen (src/worldgen-Prototyp, fxrestore-Cleanup in
  Run.ts) nach der Gate-Freigabe — eingefroren wird der verifizierte Stand (Release-Check 20:56Z,
  gate-confirm PASS ×2 auf `37bb6dd0`). Kein GitHub-Release (latest-build existiert stündlich).
- Hinweis: APK-Build `b7155a2` (20:16Z) enthält bereits den Chunk-Doppel-Add-Fix (b5cb3c6b); die
  Endabnahme-Tore JS-Fehler/Heap sind gegen diesen Build nachzumessen.

## Gerät (Referenzplattform Tablet)

- Redmi Pad Pro, Android 16, SM7435, GPU `Adreno (TM) 710`, WebView-CSS 1280x720, Spiel logisch
  640x360 — Beleg: `docs/qa/v10-device-acceptance-2026-11-28.md` (Abschnitt „Gerät und Build").

## Tablet-FPS / Janky (Referenz-Ist-Werte)

| Messwert | Wert | Beleg |
|---|---|---|
| Evo-Fenster K1 (6 Evos einzeln + Stapel) | ≈120 FPS (VSync-Cap, Ziel 90) | `docs/qa/v10-device-acceptance-2026-11-28.md` K1; Roh-JSON `~/games/.evidence/m10-v10-device-acceptance/rc-device.json` |
| Minute-25-Fenster K2 | 109,4 FPS | `docs/qa/v10-device-acceptance-2026-11-28.md` K2 |
| Minute-25 natural, 60-Hz-Lock (30 Fenster) | FPS avg 50,1 / min 42,3; rAF p95 33,4 ms; **gfxinfo janky 0 %** (0/29 058) | `~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json` (Lauf 2, 16:49–17:01Z); Auswertung `docs/lanes/m10-janky-remeasure.md` |
| A/B Panel-Hz 17:45Z, 60 Hz | 60,0 FPS / 16,8 ms / 0 % janky | `docs/lanes/m10-panel-hz-k2-remeasure.md` (Zeile 39) — Doms manueller Test, **kein Evidence-JSON** (Beleglücke von Argus 17:58Z notiert) |
| A/B Panel-Hz 17:45Z, 120 Hz | 118,5 FPS / 8,4 ms / 11,8 % janky | wie oben |
| 10-min-Dauerlauf K4 | −1,5 % FPS-Einbruch, Thermal Status 0 | `docs/qa/v10-device-acceptance-2026-11-28.md` K4 |
| Panels/Sichtbarkeit K5 | lesbar bei RENDER_SCALE == 1 | `docs/qa/v10-device-acceptance-2026-11-28.md` K5 |

Pfad-Korrektur zum Lane-Briefing: die cap60-Messung liegt unter
`~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json` (nicht `m10-fps-pacing-fix/…`;
das Verzeichnis `m10-fps-pacing-fix` enthält keine JSON-Belege).

## 30-Minuten-Lauf (Endabnahme, Gerät Lauf 2, Build `11f929c7`)

| Messwert | Wert | Beleg |
|---|---|---|
| Bosstiming 6/6 | 300/600/900/1200/1500/1800 s, ±0 s | `docs/qa/v10-final-2026-11-28.md` K4-Tabelle; Roh-JSON `~/games/.evidence/m10-v10-final-run/v10-final-device-run2.json` |
| Bosse besiegt / Truhen | 6/6 / 6/6 | wie oben |
| Sieg | `dawn` (Results-Szene, ZEIT 30:12, Mira Ashwick, 3435 Kills, Lv 34) | wie oben + Screen `shots/abnahme/m10-v10-final-run2-result.png` (bridge-/screenshot) |
| JS-Fehler | 770× `chunk_*` Doppel-Add (reines Build-Stand-Problem; Fix b5cb3c6b, Build b7155a2+ enthält ihn) | `docs/qa/v10-final-2026-11-28.md` K3/K4 |
| FPS avg / min | 58,9 / 52,1 (rAF p95 33,4 ms); gfxinfo janky 0 % (0/168 186) | wie oben |
| Heap retained über Teardown | +50,5 % (10,7 → 16,1 MB); Host-Gegenprobe +45,7 % | wie oben |
| Host-Gegenprobe (main `5731ab22`, Mesa Intel RPL-S) | guard: passed=true, 0 JS-Fehler; m25-Fenster: FPS avg 60,0, p95 16,8 ms | `~/games/.evidence/m10-v10-final-run/host-fullrun-guard.json` + `host-m25.json` |
| Historischer M3-Referenzlauf | `shots/m3-fullrun.json` (M3-Abnahme, Commit `a241761d`; heute nicht mehr im Baum — über Git-Historie abrufbar) | `docs/lanes/m10-game-md-sync.md` (B3/B4-Belege) |

## Golden-Frame (Grafik-Referenz)

| Gegenstand | Wert/Stand | Beleg |
|---|---|---|
| Golden-Frame-Baseline | `baselineAt: 761f274a` (unverändert seit Rebaseline) | `shots/m10-golden-frame-baseline.json` |
| Golden-Frame-Verdicts | Guard-Urteile je Merge-Welle | `shots/m10-golden-frame-verdict.json`, `shots/m10-golden-frame-r3-verdict.json` |
| Guard-Schranke | Sim-Hash unverändert über Merge-Wellen; 4/4 golden-frame-Tests grün | `docs/lanes/m10-golden-frame-rebaseline-r3.md` |

## Gates-Tabelle (Release-Check 2026-11-28T20:56Z, HEAD `37bb6dd0`)

Auszug aus `docs/qa/v10-release-prep-2026-11-28.md` (Prüfwerkzeug `scripts/m10-v10-release-check.mjs`,
Roh-JSON `~/games/.evidence/m10-v10-release-prep/release-check-2026-11-28.json`; Renderer `Adreno (TM) 710`, gültig):

| Prüfteil | Urteil | Kern |
|---|---|---|
| a — Gerätetore K1–K5 | **FAIL** (nur K3) | K1/K2/K4/K5 PASS; K3: FPS avg 50,1 < 57, rAF-p95 33,4 ms > 16 ms, janky 0 % |
| b — Endabnahme | PASS (Urteilszeile) | final-run-Lane-Empfehlung: „v1.0-Markierung NOCH NICHT" (5/8 Tore grün) |
| c — APK vs. HEAD | **FAIL** | latest-build `b7155a2` (20:16Z), 36 min hinter HEAD |
| d — Commits seit APK | **FAIL** | 79 Commits seit `b7155a2` |
