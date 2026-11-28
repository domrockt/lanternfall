# Lane m10-panel-hz-remeasure-r2 — Panel-Hz-Gerätekette, Einmal-Neuanstoß

**Stand: 2026-11-28T21:04Z · Ergebnis: BLOCKED (K1-Bedingung b, Spieler-Sperre) — K2 nicht ausgeführt**

Auftrag: EINMAL-Neuanstoß der Panel-Hz-Gerätekette (Dora 20:0xZ, Vera-Lauf 20:45Z). Ausgangslage:
Main-APK b7155a27 (Build 20:16, enthält lfhz-Lesung UND fps-pacing-Fix) wurde 20:44:3xZ von
m10-fps-pacing-after-verify K1d am Gerät installiert (HTTP 200 „Success"). Nach dem Paket-Update
beendet der Install den App-Prozess; das Gerät zeigt das neue Kennzeichen erst nach App-Neustart.

## Karten

| Karte | Inhalt | Ergebnis |
|---|---|---|
| #14537 K1 Preflight | Telemetrie-Stamp, Spieler-Sperre, APK-Stamp | **a: PASS · d: PASS · b: BLOCKED** → Lane blockiert, K2 nicht angefangen |
| #14538 K2 Messung | `scripts/m10-panel-hz-device-check.mjs` EINMAL (flock) | **nicht ausgeführt** (Blocked-Pfad, kein Retry/Polling) |
| #14539 K3 Auswertung | Urteil K2a/K2b/K2c in dieser Doku | **nicht möglich** (keine Messwerte; K2b als Vera-Geräte-E2E-Beleg offen) |
| #14540 K4 | .lane-done | erledigt (Blocked-Abschluss gemäß Briefing K1b) |

## K1 Preflight — Entscheid mit Belegen

**(a) Telemetrie-Build-Kennzeichen: PASS.** Telemetrie `http://10.10.50.185:5180/latest`, Dora
(10.10.40.27, Adreno (TM) 710, Redmi Pad Pro, Android 16) meldet frisch:

```
_rx 2026-11-28T20:54:47Z  scene boot   build "b7155a27 2026-11-28T20:16:48.699Z"
_rx 2026-11-28T20:55:02Z  scene title build "b7155a27 2026-11-28T20:16:48.699Z"
```

Neues Kennzeichen ≠ 11f929c7 (Altstand) — exakt der erwartete Stamp des Install 20:44:3xZ. Die App
ist nach dem Paket-Update von selbst neu gestartet (frische Telemetrie mit Szene boot→title), ein
`/launch` über die Bridge war daher **nicht nötig** und wurde nicht ausgeführt.
Rohtelemetrie: `~/games/.evidence/m10-panel-hz-remeasure-r2/preflight-telemetry-raw.json`.

**(d) APK-Positivkontrolle: PASS — nur über Stamp/Signatur.** Der laufende WebView meldet
`b7155a27 2026-11-28T20:16:48.699Z` im Telemetrie-Build-Feld = Bundle-Stamp des Main-APK (Main
b7155a27, Build 20:16; Vera-Positivkontrolle 20:45Z: gfx-*.js enthält minifizierte Signatur
`>17?1:1/0`, lfhz_panel 1 Treffer). **Kein grep nach dem Funktionsnamen `maxSimStepsForFrame`**
— der ist im minifizierten Bundle umbenannt (false-negative-Falle, Vera 20:45Z). Der Geräte-seitige
Stamp-Beleg ist stärker als ein lokales Bundle-Grep, weil die installierte App selbst meldet.

**(b) Spieler-Sperre: BLOCKED.** Bridge `http://172.17.0.1:5181/status` (eine Prüfung):

```json
{ "serial": "10.10.40.27:5555", "model": "Redmi Pad Pro", "pid": "", "thermal": ["Thermal Status: 0"],
  "user_idle_s": 498, "dom_playing": true }
```

`dom_playing=true`, letzte Tableteingabe 498 s < 10 min, pid leer — exakt das Sperren-Muster der
Vorgänger-Lane (m10-fps-pacing-after-verify K1, 20:46Z). Regel laut Briefing K1b: **kein Retry,
kein Polling** → Blocked-Pfad mit Bedarfszeile (`~/games/.dispatch/requests.md`, 21:04Z) und
`.lane-done`. Beleg: `~/games/.evidence/m10-panel-hz-remeasure-r2/k1-preflight.json` +
`preflight-bridge-status.json`.

**Skript-Provenienz: PASS.** `scripts/m10-panel-hz-device-check.mjs` unverändert, lane-committet in
main (18039f33 → e9a130c8); `git diff main -- scripts/m10-panel-hz-device-check.mjs` = leer.

## K2/K3 — nicht ausgeführt (Bewertung entfällt)

Die Messung (K2a: Standardstart 60 Hz erwartet · K2b: Menü-Pfad BILDRATE:max → Vera-Geräte-E2E-Beleg
lfhz_panel → Neustart → Panel 120 Hz · K2c: Brücken-Override `/launch?hz=max`) wurde **nicht
angefangen**: Bedingung (b) stoppt vor K2, und auch Bedingung (a) hätte allein nicht gereicht, weil
die Messung während aktiver Spieler-Sperre nicht starten darf. Es gibt keine Messwerte; die
Urteilstabelle je K2a/K2b/K2c bleibt offen. **Kein Selbst-Fix, kein Befund am Build**: Der
APK-/Kennzeichen-Teil der Kette ist sauber belegt — der Blocker liegt ausschließlich am
Geräte-Fenster.

## Offener Bedarf (siehe requests.md 21:04Z)

1. **Freies Geräte-Fenster** (Spieler-Sperre abgelaufen, `dom_playing=false`), dann Job
   `m10-panel-hz-remeasure-r2` **EINMAL erneut anstoßen**. Skript liegt unverändert bereit
   (main 18039f33); Messsperre `flock -w 1800 /home/ai/games/.lf-perf.lock`; Renderer-String
   (Gerät = Adreno 710) muss im Beleg stehen; Belege nach `~/games/.evidence/`.
2. **CDP-Leere nach /stop+/launch** (offener Bedarf 2 der Vorgänger-Lane, 19:3xZ) unverändert:
   bei CDP-Leere zuerst `~/device-bridge/guard.log` lesen (Guard-Connection-Close ist kein
   WebView-Problem), kein Polling.

## Belegpfade

- `~/games/.evidence/m10-panel-hz-remeasure-r2/k1-preflight.json` — Preflight-Entscheid
- `~/games/.evidence/m10-panel-hz-remeasure-r2/preflight-telemetry-raw.json` — Rohtelemetrie /latest
- `~/games/.evidence/m10-panel-hz-remeasure-r2/preflight-bridge-status.json` — Bridge /status
