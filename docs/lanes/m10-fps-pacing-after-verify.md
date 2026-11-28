# Lane m10-fps-pacing-after-verify — Einmal-Neuanstoß K5-Geräte-Nachmessung des Pacing-Fix

Einmal-Job (Nachfolger von `m10-fps-pacing-after-measure`, deren Bedarf „Danach Job EINMAL erneut
anstoßen"): Nachmessung des Pacing-Fix (Hebel 1: Late-Frame-Toleranz `maxSimStepsForFrame` in
`src/logic/fps-cap.ts` + Substep-Cap in `src/scenes/Run.ts`, Merge **329b58d6** in main) am Gerät
(Redmi Pad Pro, Adreno 710). Nichts neu gebaut, keine fremden Areas angefasst
(`scripts/m10-janky-remeasure.mjs` unverändert).

## K1: Preflight — **BLOCKED** auf (c)+(d) (Beleg `~/games/.evidence/m10-fps-pacing-after-verify/k1-blocked.json`)

Entscheidung je Bedingung (20:33–20:47Z):

| Bedingung | Beleg | Urteil |
|---|---|---|
| (a) Fix in HEAD | `git merge-base --is-ancestor 329b58d6 HEAD` → **rc=0** | ERFÜLLT |
| (b) published APK enthält Fix | `lanternfall-latest.apk` (gezogen 20:36Z, 2 601 447 bytes): Bundle-Stamp **`b7155a27 2026-11-28T20:16:48.699Z`** (erwartet b7155a2 ✓); Commit b7155a27 (19:53:36Z) enthält 329b58d6 als Ancestor (**rc=0**); Positivkontrolle: der Name `maxSimStepsForFrame` ist im Bundle minifiziert (0 Treffer überall) — stattdessen **minifizierte Signatur** `function Ue(e,t=1){return t===1&&e>17?1:1/0}` in `assets/www/assets/gfx-9V83gdsN.js` (= exakt der Fix-Code) UND Chunk-Hash: APK `Run-DTpZcreB.js` md5 `71e715d2…` = `.apkbuild/dist/assets/Run-DTpZcreB.js` (Fix-Build) | ERFÜLLT |
| (c) Spieler-Sperre | 20:36Z: `dom_playing=false` → Install freigegeben. Nach Install 20:45:32Z: `dom_playing=true`, `pid=""`; `/launch` → **HTTP 409 DOM_SPIELT** („letzte Tablet-Eingabe vor 247 s < 10 min. Nicht stoppen/installieren/neu starten") | **FAIL** (seit 20:45Z) |
| (d) Geräte-Build ≥ 329b58d6 | Telemetrie 20:33Z: `11f929c7` (17:14, alt) → **GENAU EIN `/install`** (ohne lane-Parameter) ausgeführt: HTTP 200 `Success` (in 1414 ms). Duplikat: durch Agent-Server-Neustart lief der Install **2×** (beide HTTP 200 Success, identisches published APK, kein 3. Versuch). Danach 3 Telemetrie-Prüfungen (20:39–20:41Z): weiter **`11f929c7`**, `_rx` eingefroren 20:38:05 → der Incremental-Install **beendet den WebView-Prozess** (pid leer); der neue Build wird erst beim nächsten App-Start geladen — und der `/launch` wird von der Spieler-Sperre 409 verweigert | **FAIL** |
| (e) `.lf-perf.lock` | `flock -n /home/ai/games/.lf-perf.lock true` → **rc=0** (20:36Z) | frei → K2 wäre planmäßig gelaufen |

**Urteil K1: BLOCKED** — die Gabelung: (b) und der Install selbst sind ERFOLGREICH (das Fix-APK
**ist installiert**), aber (d) ist ohne App-Neustart nicht erfüllbar und der Neustart ist durch
die aktive Spieler-Sperre (c, 409) verboten. Gemäß Briefing: blocked + Bedarfszeile +
`.lane-done`, **kein Warten/Polling, kein weiterer Install-Versuch**.

**Ehrlichkeitsvermerk:** Der `/install` lief 2× (Duplikat nach Agent-Server-Neustart); beide
Versuche installierten dasselbe published APK (b7155a27) ohne lane-Parameter. Konsequenz am
Gerät: App-Prozess beendet, neuer APK-Stand aktiv beim nächsten Launch.

## Bedarf (an Vera/Disponent, `.dispatch/requests.md`, Zeile 20:46Z)

1. **Tablet-Eingabe-Ruhe abwarten** (Spieler-Sperre: letzte Eingabe 247 s vor 20:46Z).
2. **App-Neustart am Gerät** — das Fix-APK b7155a27 ist bereits installiert; `/launch` über
   device-bridge (ohne lane-Parameter) genügt, **kein erneutes `/install`** nötig.
3. Telemetrie auf `b7155a27 …` prüfen, dann Job `m10-fps-pacing-after-verify` **EINMAL** neu anstoßen.

K2/K3 sind voll vorbereitet: Skript unverändert in main, Ziel-JSON
`~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json`, Vorher-Werte
`~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json` (fpsAvg 50,1 / p95 33,4 ms / janky 0 %).

## K2/K3: Messung + Auswertung — nicht ausgeführt (K1-Fehlschlag)

K2 (10-min-Lauf BILDRATE=60, `flock -w 1800 /home/ai/games/.lf-perf.lock`, Renderer-String
Adreno 710, kein SwiftShader) und K3 (Tor: gfxinfo janky < 10 % ∧ fpsAvg(natural) ≥ 60 ∧
rAF p95 ≤ 16 ms; Delta gegen Vorher) bleiben offen. Bei künftigem FAIL des Tors: Hebel 2
(FX-/ADD-Flächen-Cap medium-Tier) über `m10-fx-medium-cap` melden, nicht selbst fixen.

## Karten

- #14367 K1 Preflight → blocked (dieses Commit)
- #14368 K2 Messung → blocked (K1-Fehlschlag (c)+(d))
- #14369 K3 Auswertung → blocked (K1-Fehlschlag (c)+(d))
- #14370 K4 .lane-done → erledigt (Lane endet blockiert mit Marker, Lehre 20:01Z)
