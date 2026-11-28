# Lane m10-fps-pacing-after-verify — K5-Geräte-Nachmessung des Pacing-Fix (Einmal-Neuanstoß)

Nachfolger von m10-fps-pacing-after-measure (Bedarf: „Danach Job EINMAL erneut anstoßen“):
NUR den 10-min-Gerätemesslauf des Pacing-Fix ausführen (Hebel 1: Late-Frame-Toleranz
`maxSimStepsForFrame` in `src/logic/fps-cap.ts` + Substep-Cap in `src/scenes/Run.ts`,
Merge **329b58d6** in main). Nichts neu gebaut, keine fremden Areas angefasst
(`scripts/m10-janky-remeasure.mjs` unverändert).

## K1: Preflight — **BLOCKED** auf (c) Spieler-Sperre + (d) Geräte-Build (Beleg: `~/games/.evidence/m10-fps-pacing-after-verify/k1-blocked.json`)

| Bedingung | Beleg (Befehl/Quelle → Ausgabe) | Urteil |
|---|---|---|
| (a) Fix in HEAD | `git merge-base --is-ancestor 329b58d6 HEAD` → **rc=0** | ERFÜLLT |
| (b) published APK enthält Fix | `lanternfall-latest.apk` (20:36Z gezogen, 2 601 447 bytes): Bundle-Stamp **`b7155a27 2026-11-28T20:16:48.699Z`** (einziger Treffer in `assets/www/assets/debug-Bmbf8Xx1.js`, Muster `[0-9a-f]{8} 2026-…Z`) = erwartet b7155a2 (Build 20:16). `git merge-base --is-ancestor 329b58d6 b7155a27` → rc=0. Positivkontrolle: Literal `maxSimStepsForFrame` im Bundle 0 Treffer — **Name ist minifiziert**; äquivalente Signaturprüfung: minifiziertes `function Ue(e,t=1){return t===1&&e>17?1:1/0}` in `gfx-9V83gdsN.js` = exakt die Fix-Logik (timeScale===1 ∧ realDtMs>17 → max 1 Substep, sonst ∞); zusätzlich Chunk-Hash-Beleg: `Run-DTpZcreB.js` md5 `71e715d29250980b8243caa97d4f41cb` im APK == `/home/ai/games/.apkbuild/dist/assets/Run-DTpZcreB.js` (Fix-Build). **Erstmals seit 5 blockierten Versuchen ERFÜLLT** | ERFÜLLT |
| (c) Spieler-Sperre | `/status` 20:36Z: `dom_playing=false` (Install erlaubt); 20:45:32Z: **`dom_playing=true`**, `pid=""`; `/launch` → **HTTP 409 DOM_SPIELT** „letzte Tablet-Eingabe vor 247 s (< 10 min). Nicht stoppen/installieren/neu starten“ | **FAIL** |
| (d) Geräte-Build ≥ 329b58d6 | Ist 20:33Z: `11f929c7 2026-11-28T17:14:45Z` (alt) → GENAU EIN `/install` (POST `http://172.17.0.1:5181/install`, ohne lane-Parameter) → **HTTP 200 Success** („Install command complete in 1414 ms“). Vermerk: Aufruf lief dupliziert (2× Success, identisches APK — Agent-Server-Neustart während der Lane; kein dritter Versuch). Danach max. 3 Telemetrie-Prüfungen über ~3 min (20:39–20:41Z): weiter **`11f929c7`**, `_rx` 20:38:05Z in allen Checks — der Incremental-Install beendet den WebView-Prozess (`pid=""`), der neue Build lädt erst nach App-Neustart; `/launch` als Reststart-Versuch → 409 (c). Final rx 20:42:10Z, build weiter 11f929c7 | **FAIL** |
| (e) Messsperre | `flock -n /home/ai/games/.lf-perf.lock true` → **rc=0** (frei) — K2 hätte planmäßig mit `flock -w 1800` gelaufen | ERFÜLLT (Vermerk) |

**Urteil K1: BLOCKED auf (c) + (d), sofort beendet — kein Polling/Warten, kein weiterer
Install-/Launch-Versuch.** Das Fix-APK ist am Gerät **installiert** (2× Success), aber
(1) der WebView-Prozess wurde vom Install beendet und lädt das neue APK erst nach App-Neustart,
(2) das Gerät ist seit ~20:41Z durch echte Eingaben belegt (Spieler-Sperre). Der strukturelle
Blocker der Vorgänger-Lane (published APK ohne Fix) ist behoben: Bedingung (b) erstmals ERFÜLLT.

## K2/K3: Messung + Auswertung — nicht ausgeführt (K1-Fehlschlag, Briefing: bei Fehlschlag sofort blocked)

- K2 wäre: `flock -w 1800 /home/ai/games/.lf-perf.lock node scripts/m10-janky-remeasure.mjs --out ~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json --fps 60 --minutes 10`
- K3-Tor: gfxinfo janky < 10 % ∧ fpsAvg(natural) ≥ 60 ∧ rAF p95 ≤ 16 ms; Delta gegen Vorher
  `~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json` (fpsAvg 50,1 / p95 33,4 ms / janky 0 %).
- Bei FAIL des Tors nach späterer Messung: NICHT selbst fixen — Hebel 2 (FX-/ADD-Flächen-Cap
  medium-Tier) über die Lane `m10-fx-medium-cap` melden (dort ist der Hebel zu Hause).

## Bedarf (an Vera/Disponent, `.dispatch/requests.md` 20:46Z)

1. Spieler-Sperre abwarten (letzte Tablet-Eingabe 20:41Z).
2. **App-Neustart am Gerät** — das Fix-APK b7155a27 ist bereits installiert, **kein erneutes
   `/install` nötig**: nach Ablauf der Sperre genügt `/launch` (device-bridge 172.17.0.1:5181);
   danach Telemetrie-Prüfung auf Stamp `b7155a27`.
3. Danach Job `m10-fps-pacing-after-verify` **EINMAL** erneut anstoßen — K2/K3 sind vorbereitet
   (Skript unverändert in main, Ziel-/Vergleichspfade in dieser Doku).

## Belege

- K1: `~/games/.evidence/m10-fps-pacing-after-verify/k1-blocked.json`
- Vorher-Werte: `~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json` (fpsAvg 50,1 / p95 33,4 ms / janky 0 %)
- Nachher (offen): `~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json`
- APK-Entpack/Analyse: `~/tmp/m10-fps-pacing-after-verify/apk-extract/` (Worktree-fremd)

## Karten

- #14367 K1 Preflight → blocked (dieses Commit)
- #14368 K2 Messung → blocked (K1)
- #14369 K3 Auswertung → blocked (K1)
- #14370 K4 .lane-done → erledigt (geordneter Lane-Abschluss mit Marker, Lehre 20:01Z)
