# Lane m10-fps-pacing-after-verify-r2 — EINMAL-Neuanstoß K5-Geräte-Nachmessung Pacing-Fix (Hebel 1)

Ziel: Nachmessung des Pacing-Fix (Late-Frame-Toleranz `maxSimStepsForFrame` in `src/logic/fps-cap.ts`
+ Substep-Cap in `src/scenes/Run.ts`, Merge `329b58d6` in main) auf dem installierten Geräte-Stand.
NICHTS neu gebaut, `scripts/m10-janky-remeasure.mjs` unverändert.

Vorher-Baseline (m10-janky-remeasure K2, altes Build `11f929c7`):
`~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json` — fpsAvg(natural) **50,1** / rAF p95 **33,4 ms** / gfxinfo janky **0 %**.

## K1 Preflight (#14589) — PASS

| Prüfung | Beleg | Ergebnis |
|---|---|---|
| (a) Telemetrie frisch | `/latest` `"_rx": "2026-11-28T21:07:37+00:00"` (App lief bis 20:39 mit altem Stand, war nach Paket-Update beendet) | App war tot → GENAU EIN `/launch` über device-bridge: HTTP 200, `pid 32582`, cdp `http://172.17.0.1:9333` |
| (a) Build-Kennzeichen NEU | 1. Prüfung 21:07:40: `"build": "37bb6dd0 2026-11-28T21:00:03.278Z"` — **NEU** (≠ `11f929c7 2026-11-28T17:14:45.028Z`) | PASS (1. von max. 3 Prüfungen, kein weiterer Versuch nötig) |
| (a') Abweichung vom erwarteten Stamp | Erwartet war `b7155a27` (20:16); Gerät hat `37bb6dd0` (21:00, aktueller main-Stand, gebaut von m10-fx-medium-cap-Merge). Git-Beleg: `git merge-base --is-ancestor 329b58d6 37bb6dd0` → rc=0 — der Pacing-Fix-Merge ist Vorfahre, Fix im Geräte-Build enthalten; `37bb6dd0` ist außerdem Nachfahre von `b7155a27`. | Messung auf `37bb6dd0` zulässig (Obermenge des erwarteten Stands) |
| (b) Spieler-Sperre | `/launch` HTTP 200 mit pid (kein HTTP 409 DOM_SPIELT) | Gerät frei, PASS |
| (d) Messsperre-Vermerk | 21:07:25 `flock -n /home/ai/games/.lf-perf.lock true` → rc=1 (Sperre belegt, andere Lane misst) | Vermerk; K2 wartet mit `flock -w 1800` |
| common.md | `~/lf-runs/lanes/common.md` existiert nicht (ls: No such file or directory) | Lane-Regeln wurden aus dem Briefing übernommen |

Renderer am Gerät: `Adreno (TM) 710` (Qualcomm) — kein SwiftShader, Beleg gültig.

## K2 Messung (#14590) — BLOCKED (Gerät belegt, DOM_SPIELT)

Der Fortsetzungs-Run (Versuch 2) fand den vom Vorgänger-Run bereits gestarteten Messlauf vor
(`flock -w 1800 games/.lf-perf.lock node scripts/m10-janky-remeasure.mjs --out ~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json --fps 60 --minutes 10`, Start 21:08Z, PID 38126) und startete KEINEN zweiten. Der Lauf endete 21:10Z mit sauberem Abbruch **vor Messbeginn**:

- Abbruch-Grund: `DOM_SPIELT (status.dom_playing) vor Messbeginn — Start verschoben, nicht gemessen`
- Beleg: `~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json` — `"aborted": { reason: "DOM_SPIELT …", at: 2026-11-28T21:10:12Z }`, `statusStart.dom_playing = true`, pid 32582, thermal 0, Akku 32,0 °C
- Log: `~/tmp/m10-fps-pacing-after-verify-r2-k2.log`
- Nachkontrolle 21:11Z: `/status` weiter `dom_playing: true`, `user_idle_s 236` — letzte Eingabe ~21:07Z fällt mit dem K1-`/launch` (21:07:25Z) zusammen; möglich ist ein Auto-Resume in einen Run nach App-Start statt aktiver Dom-Sitzung. Das Skript-Regelwerk (Ergänzung 2026-11-28T15:15Z Punkt 2) unterscheidet das nicht: Abbruch, kein Retry.
- Skript unverändert (git status: keine Änderung an `scripts/m10-janky-remeasure.mjs`), Messwerte: keine.

## K3 Auswertung (#14591) — entfällt (keine Messdaten)

Das Tor (gfxinfo janky < 10 % ∧ fpsAvg(natural) ≥ 60 ∧ rAF p95 ≤ 16 ms) ist ohne Messlauf nicht bewertbar. Kein Delta gegen Vorher (fpsAvg 50,1 / p95 33,4 ms / janky 0 %) möglich, keine Hebel-2-Empfehlung — es liegen keine FAIL-Daten vor, nur ein Geräte-Blocker.

**Bedarf** (auch in `~/games/.dispatch/requests.md`, 21:1xZ): Freies Geräte-Fenster (`dom_playing=false`, Spieler-Sperre abgelaufen) — DANN Job `m10-fps-pacing-after-verify-r2` EINMAL erneut anstoßen (K2 direkt: Skript unverändert bereit, `flock -w 1800 games/.lf-perf.lock`, Ziel-JSON `~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json`). Nebenbedarf: klären, ob `/launch` nach Paket-Update automatisch in einen Run zurücksetzt (Auto-Resume) — dann erzeugt der Preflight-Launch selbst den DOM_SPIELT-Blocker und der nächste Versuch sollte `/status` VOR dem Launch prüfen.
