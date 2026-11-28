# Lane m10-fps-pacing-after-measure — K5-Geräte-Nachmessung des Pacing-Fix

Nachfolger der Lane m10-fps-pacing-fix (Doku `docs/lanes/m10-fps-pacing-fix.md`): Diese Lane
sollte NUR den K5-Nachmesslauf ausführen (Hebel 1 = Late-Frame-Toleranz `maxSimStepsForFrame`
in `src/logic/fps-cap.ts` + Substep-Cap in `src/scenes/Run.ts`, Merge **329b58d6** in main).
Nichts neu gebaut, keine fremden Areas angefasst.

## K1: Preflight — **BLOCKED** (Beleg `~/games/.evidence/m10-fps-pacing-after-measure/k1-blocked.json`)

Entscheidung je Bedingung (alle Befehle 19:47–19:53Z im Lane-Worktree ausgeführt):

| Bedingung | Beleg (Befehl / Quelle → Ausgabe) | Urteil |
|---|---|---|
| (a) Fix in main | `git merge-base --is-ancestor m10-fps-pacing-fix main` → **rc=0**; `git log -1 329b58d6` → `329b58d6 2026-11-28T19:42:05+00:00 Merge branch 'm10-fps-pacing-fix'` | ERFÜLLT |
| (b) installierbarer Main-APK ≥ 329b58d6 | Telemetrie `http://10.10.50.185:5180/latest` @ **19:52:55Z**: `build: "11f929c7 2026-11-28T17:14:45.028Z"`; `git log -1 11f929c7` → Commit 16:59:28Z | **FAIL** |
| (c) `.lf-perf.lock` frei? | `flock -n /home/ai/games/.lf-perf.lock true` → **rc=1** (belegt), nicht-blockierender Test, kein Warten | belegt → blocked-Vermerk |
| (d) Spieler-Sperre 409 DOM_SPIELT | bewusst nicht geprüft — (b) ist bereits FAIL; Telemetrie zeigt zudem laufende run-Szene am Gerät (10.10.40.27, enemies>0, rx 19:52:55Z) | entfällt |

**Urteil K1: BLOCKED auf Bedingung (b)** — der APK-Stand, den `/install` (ohne lane-Parameter)
aufspielt, ist **11f929c7 (Build 17:14:45Z)** und preädatiert den Merge **329b58d6 (19:42:05Z)**
um ~2,5 h. Eine Messung jetzt (am Gerät oder per Proxy) würde strukturell den Stand **OHNE
den Fix** messen — derselbe Blocker wie in der Vorgänger-Lane (Bedarf „APK-Publish nachholen“,
seit 18:56 offen) und wie in m10-panel-hz-remeasure Versuch 1–3 belegt. Gemäß Briefing:
sofort blocked + Bedarfszeile in `~/lf-runs/.dispatch/requests.md`, **kein Polling/Warten**,
K2 nicht angehangen.

Nebenbefund: `flock -n` rc=1 — die Messsperre ist momentan durch eine andere Lane belegt
(zweiter, unabhängiger Blocker; nach APK-Publish erneut zu prüfen).

## K2/K3: Messung + Auswertung — nicht ausgeführt (K1-Fehlschlag)

K2 (10-min-Lauf BILDRATE=60, `scripts/m10-janky-remeasure.mjs` unverändert,
`flock /home/ai/games/.lf-perf.lock`, rendererValid-Pflicht, Ziel
`~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json`) und K3 (Tor wie Vorgänger-K1:
gfxinfo janky < 10 % ∧ fpsAvg(natural) ≥ 60 ∧ rAF p95 ≤ 16 ms, Delta gegen
`~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json`: fpsAvg 50,1 / p95 33,4 ms /
janky 0 %) bleiben ausste­hend, bis der APK-Publish nachgeholt ist. Falls das Tor dann
trotz Hebel 1 FAILt: Hebel 2 (FX-/ADD-Flächen-Cap medium-Tier) über Area
`m10-fx-medium-cap` beantragen, nicht selbst anfassen.

## Bedarf (an Vera/Disponent, `.dispatch/requests.md`)

**APK-Publish nachholen:** `/install` ohne lane-Parameter muss einen Main-Stand ≥ **329b58d6**
(19:42:05Z, enthält FPS-Pacing-Fix) verfügbar machen; aktueller published Stand 11f929c7
(17:14:45Z). Danach Job `m10-fps-pacing-after-measure` EINMAL erneut anstoßen — K2/K3 sind
voll vorbereitet (Skript liegt unverändert in main, Ziel-/Vergleichspfade stehen in dieser Doku).

## Belege

- K1: `~/games/.evidence/m10-fps-pacing-after-measure/k1-blocked.json`
- Vorher-Werte: `~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json` (fpsAvg 50,1 / p95 33,4 ms)
- Nachher (offen): `~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json`

## Karten

- #14214 K1 Preflight → blocked (dieses Commit)
- #14215 K2 Messung → blocked (Bedingung b)
- #14216 K3 Auswertung → blocked (Bedingung b)
- #14217 K4 .lane-done → offen, erst nach K1-Neuanstoß
