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

## Versuch 2 (19:54–19:58Z): K1 erneut **BLOCKED** auf (b) — jetzt mit direktem APK-Beleg (Beleg `~/games/.evidence/m10-fps-pacing-after-measure/k1-blocked-v2.json`)

Fortsetzungs-Run. Statt nur Telemetrie-Inferenz (Versuch 1) diesmal das APK geprüft, das
`/install` ohne lane-Parameter tatsächlich aufspielt — `lanternfall-latest.apk`
(`http://10.10.50.185:5170/lanternfall-apk/`, gezogen 19:57Z, 2 601 447 bytes) heruntergeladen
und das Bundle ausgewertet:

| Bedingung | Beleg | Urteil |
|---|---|---|
| (a) Fix in main | `git merge-base --is-ancestor m10-fps-pacing-fix main` → **rc=0** | ERFÜLLT |
| (b) installierbares APK ≥ 329b58d6 | Bundle-Stamp **`142f5827 2026-11-28T19:44:13.411Z`**; Commit 142f5827 = 18:54:39Z, `git merge-base --is-ancestor 142f5827 329b58d6` → rc=0 (Vorgänger des Merge); Positivkontrolle `grep -l maxSimStepsForFrame` im Bundle → **0 Treffer**. Telemetrie (rx 19:54:35Z, live): am Gerät läuft weiter `11f929c7 17:14:45Z` | **FAIL** |
| (c) `.lf-perf.lock` frei? | `flock -n /home/ai/games/.lf-perf.lock true` → **rc=1** (19:54:36Z) | belegt → blocked-Vermerk |
| (d) Spieler-Sperre 409 | entfällt — (b) bereits FAIL; Bridge /status: dom_playing=false, aber ohne Fix-APK wäre jede Messung strukturinvalid | entfällt |

**Ursache gefunden:** Der Main-APK-Buildworktree `.apkbuild` steht auf detached HEAD `142f5827`
(18:54:39Z, ops-Commit); der Build von 19:44:13Z lief damit ~2 min **vor** dem Erreichen des
Merges 329b58d6 auf main — der Stunden-Build hat den Fix verpasst. published bleibt 142f5827,
am Gerät 11f929c7. Ein `/install` wurde bewusst NICHT selbst ausgeführt (Lead-/Vera-Territorium,
Vermerk in `scripts/m10-loading-screen-device.mjs` Z. 7).

**Urteil Versuch 2: identisches BLOCKED wie Versuch 1, Bedingung (b).** K2/K3 weiterhin nicht
angehangen, kein Warten/Polling, kein eigener Publish. Ein weiterer Versuch nur nach geänderter
Ausgangslage: published-APK-Stamp oder Telemetrie-Build ≥ 329b58d6 (≠ 142f5827/11f929c7) —
sofort prüfbar ohne Gerät: Stamp im Bundle von `lanternfall-latest.apk` greppen (Methode dieser
Versuche, eine Zeile).

## Versuch 3 (20:00–20:02Z): K1 weiterhin **BLOCKED** auf (b) — Ausgangslage unverändert (Beleg `~/games/.evidence/m10-fps-pacing-after-measure/k1-blocked-v3.json`)

Fortsetzungs-Run (Versuch 3, vom Disponenten angestoßen). Sofort-Prüfung nach der in Versuch 2
dokumentierten Methode — Stamp im Bundle des published APK greppen, keine Gerät-Abhängigkeit:

| Bedingung | Beleg | Urteil |
|---|---|---|
| (a) Fix in main | `git merge-base --is-ancestor m10-fps-pacing-fix main` → **rc=0** | ERFÜLLT |
| (b) installierbares APK ≥ 329b58d6 | `lanternfall-latest.apk` (gezogen 20:00Z, 2 601 447 bytes) → Bundle-Stamp **`142f5827 2026-11-28T19:44:13.411Z`** (einziger Treffer: `assets/www/assets/debug-eGo-ClJF.js`); Positivkontrolle `maxSimStepsForFrame` im Bundle → **0 Treffer**; Commit 142f5827 (18:54:39Z) = Vorgänger von Merge 329b58d6 (ancestry rc=0). Telemetrie live (rx 20:01:35Z): am Gerät weiter `11f929c7 17:14:45Z` | **FAIL** |
| (c) `.lf-perf.lock` frei? | `flock -n /home/ai/games/.lf-perf.lock true` → **rc=1** (belegt) | belegt → blocked-Vermerk |
| (d) Spieler-Sperre 409 | entfällt — (b) bereits FAIL; Telemetrie zeigt run-Szene (enemies>0) | entfällt |

**Urteil Versuch 3: identisches BLOCKED wie Versuch 1/2, Bedingung (b).** Der vom Disponenten
gewünschte Neuanstoß hat keine geänderte Ausgangslage: published-APK-Stamp **142f5827** und
Geräte-Build **11f929c7** sind exakt die ausgeschlossenen Kennzeichen aus der Versuch-2-Bedarfszeile
(„kein weiterer Versuch ohne geändertes Build-Kennzeichen ≠ 142f5827/11f929c7“). Eine Messung
jetzt würde erneut strukturell den Stand **OHNE Fix** messen. K2/K3 nicht angehangen, kein
Polling/Warten, kein eigener Publish (Lead-/Vera-Territorium). Bedarf erneut in
`.dispatch/requests.md` vermerkt; **kein vierter Versuch ohne geändertes Kennzeichen.**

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
(19:42:05Z, enthält FPS-Pacing-Fix) verfügbar machen; aktueller published Stand **142f5827**
(Build 19:44:13Z, Versuch 2 — der Stunden-Build 19:44 lief 2 min vor Erreichen des Merges auf
main und hat den Fix verpasst), am Gerät 11f929c7 (17:14:45Z). Danach Job
`m10-fps-pacing-after-measure` EINMAL erneut anstoßen — K2/K3 sind voll vorbereitet (Skript
liegt unverändert in main, Ziel-/Vergleichspfade stehen in dieser Doku). Sofort-Prüfung ohne
Gerät: Stamp im Bundle von `lanternfall-latest.apk` (erste JS-Asset-Zeile, Muster
`[0-9a-f]{8} 2026-…Z`) — muss ≥ 329b58d6 sein.

## Belege

- K1 Versuch 1: `~/games/.evidence/m10-fps-pacing-after-measure/k1-blocked.json`
- K1 Versuch 2: `~/games/.evidence/m10-fps-pacing-after-measure/k1-blocked-v2.json` (direkter APK-Bundle-Befund)
- Vorher-Werte: `~/games/.evidence/m10-janky-remeasure/k2-cap60-device.json` (fpsAvg 50,1 / p95 33,4 ms)
- Nachher (offen): `~/games/.evidence/m10-fps-pacing-fix/after-cap60-device.json`

## Karten

- #14214 K1 Preflight → blocked (dieses Commit)
- #14215 K2 Messung → blocked (Bedingung b)
- #14216 K3 Auswertung → blocked (Bedingung b)
- #14217 K4 .lane-done → offen, erst nach K1-Neuanstoß

## Versuch 4 (20:08–20:09Z, Fortsetzungs-Job Versuch 1): K1 weiterhin **BLOCKED** auf (b) — Ausgangslage unverändert, .apkbuild enthält den Fix inzwischen (Beleg `~/games/.evidence/m10-fps-pacing-after-measure/k1-blocked-v4.json`)

Sofort-Prüfung nach der bewährten Methode (Stamp im Bundle des published APK greppen), kein Polling:

| Bedingung | Beleg | Urteil |
|---|---|---|
| (a) Fix in main | `git merge-base --is-ancestor m10-fps-pacing-fix main` → **rc=0** | ERFÜLLT |
| (b) installierbares APK ≥ 329b58d6 | `lanternfall-latest.apk` (gezogen 20:08:19Z, 2 601 447 bytes): Bundle-Stamp weiter **`142f5827 2026-11-28T19:44:13.411Z`**, `maxSimStepsForFrame` im Bundle **0 Treffer**. Telemetrie (rx 20:08:05Z, live): Gerät weiter `11f929c7 17:14:45Z`, scene=run (Adreno 710) | **FAIL** |
| (c) `.lf-perf.lock` | `flock -n` → rc=1 (belegt) | blocked-Vermerk |
| (d) Spieler-Sperre 409 | entfällt — (b) bereits FAIL | entfällt |

**Neuer Nebenbefund (hilfreich für den Publish):** Der Buildworktree `/home/ai/games/.apkbuild`
steht nicht mehr auf `142f5827`, sondern auf detached HEAD **`b7155a27`** (19:53:36Z) und enthält
den Fix (`git merge-base --is-ancestor 329b58d6 HEAD` → rc=0). Es fehlt also **nur noch der
Build+Publish** aus diesem Stand — beim nächsten Build würde `maxSimStepsForFrame` im Bundle
landen und Bedingung (b) erfüllt sein.

**Urteil Versuch 4: identisches BLOCKED wie Versuch 1–3.** 4. Mess attempt bewusst unterlassen
(Regel: kein weiterer Versuch ohne geändertes Build-Kennzeichen ≠ 142f5827/11f929c7).
K2–K4 nicht angehangen. Bedarfszeile (4.) in `.dispatch/requests.md` mit dem .apkbuild-Befund.

## Versuch 5 (2026-11-28T20:11Z, Fortsetzungs-Job Versuch 2)

- **K1 Bedingung b FAIL, 5. identischer Befund** (Beleg `~/games/.evidence/m10-fps-pacing-after-measure/k1-blocked-v5.json`):
  published `lanternfall-latest.apk` (gezogen 20:10Z, 2 601 447 B) trägt weiter Bundle-Stamp `142f5827 2026-11-28T19:44:13.411Z`
  (Vorgänger von Merge `329b58d6`, `maxSimStepsForFrame` 0 Treffer im Bundle). Gerät weiter `11f929c7` (Telemetrie rx 20:10Z).
- Nebenbefunde: `flock -n games/.lf-perf.lock` rc=1 (belegt, kein Warten); Ancestor-Prüfung (a) unverändert rc=0.
- Positiv unverändert: `.apkbuild` steht auf `b7155a27` (19:53:36Z) und enthält den Fix (ancestry rc=0) — es fehlt nur Build+Publish.
- Bedarf (5. Zeile in `requests.md`, seit 18:56Z): **APK-Publish nachholen** — next published Stand muss Stamp >= `329b58d6`
  tragen; Positivkontrolle ohne /install: `maxSimStepsForFrame` > 0 im Bundle. Danach Job EINMAL erneut anstoßen.
- Kein weiterer Versuch ohne geändertes Build-Kennzeichen (≠ `142f5827`/`11f929c7`). K2/K3/K4 bleiben blocked.
