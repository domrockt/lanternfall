# Lane m10-panel-hz-remeasure — Nachmessung Geräte-Kette "BILDRATE: max" (BLOCKED auf K1)

Ziel: Nachmessung der Geräte-Kette, die m10-panel-hz-device-check (in main, Merge 18039f33) ehrlich
offen gelassen hat — Dom-Folgepunkt 17:45Z: „BILDRATE: max" muss am Gerät den 60-Hz-Panel-Lock der APK
tatsächlich aufheben. Messskript liegt in main: `scripts/m10-panel-hz-device-check.mjs` (NUR aufrufen,
nicht ändern). Karten dieser Lane: **#14150–#14154** (Disponent-Reserveblock, Board-Neubuchung lane
#<keine Alt-IDs>).

## Ergebnis: K1 Preflight — BLOCKED (Bedingung b fehlt), K2a/K2b/K2c nicht gemessen

Belege: `~/games/.evidence/m10-panel-hz-remeasure/k1-blocked.json` (Versuch 1),
`k1-blocked-v2.json` (Versuch 2, Erneutlauf 19:47Z) und `k1-blocked-v3.json` (Versuch 3, 19:48Z)
(Belegregel 28.11Z, nicht im Repo).
Abnahme-Variante „erlaubtes Ergebnis": blocked-Doku + Bedarfszeile in `games/.dispatch/requests.md`,
**kein `.lane-done`**, Job endet ohne Lane-Platz zu blockieren.

| Bedingung | Ergebnis | Beleg |
|---|---|---|
| a) Vera-Merker „MainActivity liest lfhz_panel beim Start" | **erfüllt** | `coding-brain/Team/Infrastruktur.md:111` (Vault-Update d6b1640, 18:59Z): lf-apk `72f5cb0`+`d0a50e9`, Lesung nach Seitenladen, fester Port 18517, Matching-Build `~/lf-apk/out/lanternfall.apk`; Geräte-E2E laut Merker ausdrücklich offen |
| b) installiertes/latest-build-APK ≥ Lesungsstand | **FEHLT → blocked** | Telemetrie-Build `11f929c7 2026-11-28T17:14:45Z` (Adreno 710, rx 19:43:11Z) + Bridge-pid `13491` unverändert seit Vorgänger-Restart 19:2xZ — kein Install/Neustart seitdem. Build prädatiert pref-Merge `79e01c5d` (17:55Z) und die Lesungs-Commits (≥18:56Z). |
| c) Bridge frei (`dom_playing=false`) | **erfüllt** | `/status` 19:5xZ: dom_playing=false, user_idle_s 1271, Thermal 0 |

### Warum b) und damit die Messung blockiert

- Der Matching-Build mit der lfhz-Lesung (`~/lf-apk/out/lanternfall.apk`, Vera-Merker 18:56Z) ist
  **gebaut, aber nicht am Gerät installiert**: der App-Prozess (pid 13491) läuft ununterbrochen seit dem
  Vorgänger-Restart 19:2xZ, und der Telemetrie-Build-String ist unverändert der Main-Hourly `11f929c7`
  (17:14:45Z) — der dist-Stand im laufenden APK ist sogar älter als der JS-pref-Merge.
- Positivkontrolle der Schwester-Lane m10-panel-hz-k2-remeasure (requests.md 19:4xZ): `lfhz`/`lfhz_panel`/
  `setPanelHzPref` 0 Treffer im APK-Bundle von 11f929c7 (BILDRATE gefunden) — deckungsgleich.
- Auf diesem Build wäre K2b (Menü-Pfad) **strukturell nicht belegbar** — eine Messung würde nur den
  bekannten 60-Hz-Lock zeigen, nicht den Folgepunkt. K2a wäre zwar messbar, aber ohne K2b wertlos
  (Erwartung 60 Hz ist bereits die Behauptung aus dem APK-Lock); K2c setzt laut Briefing K2a voraus.
- Kein `/install` selbst ausgeführt: APK-Seite ist Vera-Territorium (`~/lf-apk/**`), und Bridge-`/install`
  kann laufende Lanes überbieten (Infrastruktur.md:108). Spieler-Sperre nicht herausgefordert
  (dom_playing=false, aber kein Messwert auf einem prädatierten Build).

### Versuch 2 — Erneutlauf K1 (19:47Z): unverändert blocked auf b)

- Auslöser: Job m10-panel-hz-remeasure Versuch 2 (Scheduler-Erneustart nach der blocked-Doku 19:5xZ).
- Bedingung a) Vera-Merker: weiterhin erfüllt (Infrastruktur.md:111 frisch gelesen, unverändert).
- Bedingung b) **weiterhin FAIL**: Telemetrie-Build-String `11f929c7 2026-11-28T17:14:45Z` unverändert
  bei **live** Telemetrie (letztes rx 19:46:00Z, 60 s vor Prüfung; fps 60), Bridge-pid `13491`
  unverändert seit dem Vorgänger-Restart 19:2xZ → kein Install/Neustart zwischen den Versuchen.
  (`~/lf-apk` existiert auf der Sandbox-Maschine nicht — Beurteilung wie Versuch 1 über Build + pid.)
- Bedingung c) dom_playing=false, user_idle_s 1466, Thermal 0 → technisch frei. **Nebenbefund:**
  Telemetrie zeigt parallel scene=run mit fortlaufendem t (53.4→98.4 zwischen 19:45:15Z und 19:46:00Z)
  — vermutlich AutoPlay-Lauf einer anderen Lane-Messung. Nicht herausgefordert, kein Messversuch
  (b FAIL); künftige Messung soll vor Start frisch dom_playing prüfen.
- Konsequenz: kein zweiter Messversuch (kein Retry/Polling, kein `/install` — Vera-Territorium,
  Infrastruktur.md:108). Bedarfszeile in requests.md erneuert (Verweis auf diese Job-ID), Karten
  #14150–#14154 bleiben blocked, kein `.lane-done`.

### Versuch 3 — Erneutlauf K1 (19:48Z): dritter identischer Befund → STOPP

- Bedingung a) weiterhin erfüllt; Bedingung c) frei (dom_playing=false, user_idle_s 1535, Thermal 0).
- Bedingung b) **weiterhin FAIL**: Telemetrie-Build `11f929c7 2026-11-28T17:14:45.028Z` unverändert bei
  LIVE-Telemetrie (rx 19:47:40Z, 3 s vor Prüfung), Bridge-pid `13491` unverändert seit 19:2xZ — kein
  Install/Neustart. Nebenbefund: Telemetrie zeigt erneut parallel scene=run (t 198.5) — AutoPlay einer
  anderen Lane-Messung, nicht herausgefordert.
- **Regel „gleicher Fehlversuch 3× = Stopp" greift:** drei Versuche (19:4xZ, 19:47Z, 19:48Z) fanden
  denselben Stand. Ursache liegt ausschließlich außerhalb der Lane — das APK mit der lfhz-Lesung ist
  gebaut (`~/lf-apk/out/lanternfall.apk`, Vera-Merker 18:56Z), aber nie am Gerät installiert worden.
  Die Lane kann das nicht selbst lösen (`~/lf-apk/**` und Bridge-`/install` sind Vera-Territorium,
  Infrastruktur.md:108). Ein vierter identischer Versuch ohne geänderte Ausgangslage (neuer
  Telemetrie-Build ≠ 11f929c7 ODER neuer Bridge-pid) ist sinnlos und bleibt aus.
- Konsequenz: Bedarfszeile in requests.md erneut gesetzt (Verweis auf diese Job-ID), Karten
  #14150–#14154 bleiben blocked, kein `.lane-done`, Job endet ohne Lane-Platz zu blockieren.

## K2a/K2b/K2c — nicht gemessen (Hinweistabelle für die Nachmessung)

| Pfad | Erwartung | Status |
|---|---|---|
| K2a Standardstart (`/launch?q=debug=1`) | Panel 60 Hz (APK-Lock) | nicht gemessen — blocked K1 |
| K2b Menü-Pfad `lfhz_panel="max"` (exakt Menü-Vertrag, tests/panel-hz-device-check.test.ts) | Panel-Lock aufgehoben (120 Hz bzw. rAF p95 < 60-Hz-Deadline) | nicht messbar auf Build 11f929c7 |
| K2c Brücken-Override `/launch?...&hz=max` (NICHT Menü-Pfad, A/B 17:45Z) | Fähigkeits-Beleg 120 Hz | nicht gemessen — nach K2a |

Nachmessung sobald Bedarf 1 unten erfüllt ist: `node scripts/m10-panel-hz-device-check.mjs --out <json> --secs 120`
(misst a+b+c in einem Lauf, Pflichtfelder aktive Panel-Hz/Renderer/Build im JSON).

## Bedarf (EINE Zeile in games/.dispatch/requests.md, 19:5xZ, Verweis auf diese Job-ID)

1. **APK mit lfhz-Lesung am Gerät installieren** (Vera): `~/lf-apk/out/lanternfall.apk` (Matching-Build
   zum Merker 18:56Z) oder neuerer Hourly mit `72f5cb0`+`d0a50e9` — danach diese Lane erneut anstoßen
   (Job-ID m10-panel-hz-remeasure, Karten #14150–#14154, Skript bereit).
2. **(unverändert aus Vorgänger-Lane)** CDP-Leere nach `/stop`+`/launch` klären — ohne CDP-Page keine
   rAF-Probe; device-bridge/Infrastruktur, kein Lane-Job.

## Offene Punkte

- Beobachtung (kein Blocker dieser Lane): Beide K1-Prüfläufe (Schwester-Lane 19:4xZ, diese Lane 19:5xZ)
  fanden denselben Stand — der Engpass ist ausschließlich das fehlende Install, nicht die Messwerkzeuge.
- Spieler-Sperre-Verhalten: korrekt, wurde nicht herausgefordert (Referenz K2a-Abbruch 19:2xZ,
  docs/lanes/m10-panel-hz-device-check.md).

## Fortsetzungs-Run (Versuch 4, 2026-11-28T19:51Z) — weiterhin BLOCKED auf K1-Bedingung b

- Frische EINMAL-Prüfung (kein Polling): Telemetrie live (rx 19:51:30Z), Build-Kennzeichen
  **unverändert** `11f929c7 2026-11-28T17:14:45.028Z` — das gebaute APK mit der lfhz-Lesung
  (`~/lf-apk/out/lanternfall.apk`, Vera-Merker 18:56Z) wurde weiterhin NICHT am Gerät installiert.
  Beleg: `~/games/.evidence/m10-panel-hz-remeasure/k1-blocked-v4.json`.
- Bedingung a) erfüllt, b) FAIL (wie Versuche 1–3), c) nicht geprüft (b entscheidend).
  Nebeneffekt: Telemetrie zeigt erneut fremdes AutoPlay (scene=run, t≈427 s) — Bedingung c wäre
  ohnehin aktuell unklar.
- Regel „gleicher Fehlversuch = Stopp“ bleibt greifen: 4. identischer Befund, kein Messversuch.
  Bedarf 1 in requests.md (19:48Z, APK-Install durch Vera) unverändert; K2a/K2b/K2c bewusst nicht
  angehangen. Kein `.lane-done`, Job endet ohne Lane-Platz zu blockieren — Nachmessung erst nach
  geändertem Build-Kennzeichen (≠ 11f929c7) oder neuer Bridge-pid erneut anstoßen.

## Fortsetzungs-Run (Versuch 5, 2026-11-28T19:5xZ) — weiterhin BLOCKED auf K1-Bedingung b

- Frische EINMAL-Prüfung (kein Polling): Telemetrie live (rx 19:50:30Z), Build-Kennzeichen
  **unverändert** `11f929c7 2026-11-28T17:14:45.028Z` — das gebaute APK mit der lfhz-Lesung
  (`~/lf-apk/out/lanternfall.apk`, Vera-Merker 18:56Z) wurde weiterhin NICHT am Gerät installiert.
  Beleg: `~/games/.evidence/m10-panel-hz-remeasure/k1-blocked-v5.json`.
- Bedingung a) erfüllt, b) FAIL (wie Versuche 1–4), c) nicht geprüft (b entscheidend).
- 5. identischer Befund → Stopp-Regel, kein Messversuch (K2a/K2b/K2c nicht angehangen).
  Bedarf 1 in requests.md (19:5xZ, APK-Install durch Vera) erneuert; kein `.lane-done`, Job endet
  ohne Lane-Platz zu blockieren — Nachmessung erst nach geändertem Build-Kennzeichen (≠ 11f929c7)
  erneut anstoßen.

## Fortsetzungs-Run (Versuch 6, 2026-11-28T19:57Z) — weiterhin BLOCKED auf K1-Bedingung b

- Frische EINMAL-Prüfung (kein Polling): Telemetrie live (rx 19:56:30Z), Build-Kennzeichen
  **unverändert** `11f929c7 2026-11-28T17:14:45.028Z` — das gebaute APK mit der lfhz-Lesung
  (`~/lf-apk/out/lanternfall.apk`, Vera-Merker 18:56Z) wurde weiterhin NICHT am Gerät installiert.
  Beleg: `~/games/.evidence/m10-panel-hz-remeasure/k1-blocked-v6.json`.
- Bedingung a) erfüllt, b) FAIL (wie Versuche 1–5), c) nicht geprüft (b entscheidend).
  Telemetrie zeigt erneut fremdes AutoPlay (scene=run, t≈476–724 s) — Bedingung c wäre ohnehin
  aktuell unklar.
- 6. identischer Befund → Stopp-Regel, kein Messversuch. Bedarf 1 in requests.md (19:5xZ,
  APK-Install durch Vera) unverändert aktuell; kein `.lane-done`, Job endet ohne Lane-Platz zu
  blockieren — Nachmessung erst nach geändertem Build-Kennzeichen (≠ 11f929c7) erneut anstoßen.
  **An den Scheduler:** weitere Starts ohne neuen APK-Install erzeugen nur wieder diesen Befund;
  Bedarf 1 in requests.md ist die ausstehende Aktion (Vera, `~/lf-apk/**`).

## Fortsetzungs-Run (Versuch 7, 2026-11-28T19:59Z) — weiterhin BLOCKED auf K1-Bedingung b, abschließender Befund

- Frische EINMAL-Prüfung (kein Polling, kein neues Beleg-JSON — Befund identisch zu Versuch 6):
  Telemetrie live (rx 19:59:05Z), Build-Kennzeichen **unverändert** `11f929c7 2026-11-28T17:14:45.028Z`;
  Bridge `/status`: pid 13491 unverändert seit 19:2xZ, dom_playing=false, Thermal 0 → kein
  Install/Neustart seit Versuch 6. Das gebaute APK mit der lfhz-Lesung (`~/lf-apk/out/lanternfall.apk`,
  Vera-Merker 18:56Z) ist weiterhin NICHT am Gerät.
- Bedingung a) erfüllt, b) FAIL (wie Versuche 1–6), c) erfüllt (dom_playing=false, user_idle_s 2235).
- **7. identischer Befund → endgültige STOPP-Erklärung:** diese Lane wird ohne geändertes
  Build-Kennzeichen (≠ `11f929c7`) oder neue pid nicht mehr geprüft; jeder weitere Scheduler-Start
  wird denselben Befund liefern. Bedarf 1 in requests.md (19:5xZ + Zeilen 19:47–19:57Z, APK-Install
  durch Vera) bleibt die ausstehende Aktion. Karten #14150–#14154 bleiben `blocked`, kein
  `.lane-done`, Job endet ohne Lane-Platz zu blockieren. Nach dem Install von Vera: Job
  `m10-panel-hz-remeasure` erneut anstoßen, `scripts/m10-panel-hz-device-check.mjs` misst
  K2a/K2b/K2c in einem Lauf; Bedarf 2 (CDP-Leere nach /stop+/launch) weiterhin offen.

## Fortsetzungs-Run (Versuch 8 = Versuch 3 des zweiten Fortsetzungs-Jobs, 2026-11-28T20:02Z) — weiterhin BLOCKED, keine neue Prüftiefe

- Frische EINMAL-Prüfung (kein Polling, kein neues Beleg-JSON — Befund unverändert zu Versuch 7):
  Telemetrie live (rx 20:01:00Z), Build-Kennzeichen **unverändert** `11f929c7 2026-11-28T17:14:45.028Z`;
  Bridge `/status`: pid 13491 unverändert, dom_playing=false, Thermal 0 → kein Install/Neustart
  seit Versuch 7. Beide Neustart-Bedingungen der STOPP-Erklärung (neuer Build ≠ 11f929c7 ODER
  neue pid) nicht erfüllt → **kein Messversuch, STOPP bleibt endgültig.**
- Bedarf 1 (Vera: APK `~/lf-apk/out/lanternfall.apk` am Gerät installieren) in requests.md
  20:02Z knapp erneuert. Karten #14150–#14154 bleiben `blocked`, kein `.lane-done`, Job endet
  ohne Lane-Platz zu blockieren. **An den Scheduler: Starts ohne geänderte Ausgangslage
  (neuer Build oder neue pid) liefern denselben Befund — erst nach Vera-Install neu anstoßen.**

## Fortsetzungs-Run (Versuch 9 = Versuch 1 des dritten Fortsetzungs-Jobs, 2026-11-28T20:09Z) — BLOCKED, doppelt belegt, Lane abgeschlossen

- Frische EINMAL-Prüfung, diesmal OHNE CDP-Kontakt doppelt belegt:
  1. Telemetrie live (rx 20:04:00Z): Build-Kennzeichen **unverändert** `11f929c7 2026-11-28T17:14:45.028Z`.
  2. Published `lanternfall-latest.apk` (gezogen 20:05Z): Bundle-Stamp **`142f5827 2026-11-28T19:44:13.411Z`**
     (`assets/www/assets/debug-eGo-ClJF.js`) — ebenfalls VORGÄNGER des erwarteten Stands. Auch der
     Publish-Pipeline-Stand enthält die lfhz-Lesung nicht (erwartet ≥ `72f5cb0+d0a50e9`, Vera-Merker 18:56Z).
- Beleg: `~/games/.evidence/m10-panel-hz-remeasure/k1-blocked-v9.json`. Bedingung a) erfüllt,
  b) FAIL (9. identischer Befund), c) unbeachtlich. **Kein Messversuch** (K2a/K2b/K2c nicht angehangen),
  STOPP von Versuch 7 bleibt endgültig.
- Bedarf 1 (unverändert, Vera): APK `~/lf-apk/out/lanternfall.apk` (72f5cb0+d0a50e9) am Gerät
  installieren — und den Publish-Stand (`lanternfall-latest.apk`) auf einen Stamp ≥ 72f5cb0+d0a50e9
  bringen; DANN Job `m10-panel-hz-remeasure` EINMAL neu anstoßen. Bedarf 2 (CDP-Leere nach
  /stop+/launch) unverändert.
- **Abweichung vom Briefing, begründet:** dieses Mal WIRD `.lane-done` gesetzt. Lehren-Eintrag
  20:01Z [m10-panel-hz-remeasure]: eine absichtlich blockierte Lane beendet sich MIT `.lane-done` +
  Blocker-Doku in der Lane-Datei (Muster k2-remeasure, fps-pacing-K5) — ohne Marker requeuet der
  Runner als Resume und verbrennt Lane-Platz ohne neue Information. Genau das hat bisher zwei
  Fortsetzungs-Jobs erzeugt (Versuche 1–9, alle identisch blockiert). Nach dem Vera-Install den Job
  mit frischer Lane neu anstoßen, nicht als Resume dieses Worktrees.
