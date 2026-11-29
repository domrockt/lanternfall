# Lane m11-render3d-ladezeit-v2 — Kaltstart-Ladezeit messen + EIN Hebel fixen

Ziel (Dom 2026-11-29 14:10Z): Kaltstart auf dem Redmi Pad Pro < 15 s (APK-Größe ~500 MB unkritisch).
Methode: 3 Kaltstarts vorher → Hebel-Analyse aus den Daten → 1 konservativer Fix im Lade-Pfad → 3 Kaltstarts nachher.
Regel „Messen → sofort Fixen“ (Argus 14:12Z), keine separate Mess-Lane.

## Setup

- Gerät: Redmi Pad Pro (SM7435, Android 16), device-bridge `172.17.0.1:5181`, CDP `172.17.0.1:9333`.
- Entry: `render3d/index.html?sim=bind` (echte Sim-Kette, Seed 90210).
- Probe: `scripts/m11-ladezeit-v2-probe.mjs` (Muster m10-apk-splash.mjs + m11-proto-device.mjs).
- Definition „Spiel bereit“ (zwei Marken):
  - `readyRendererMs` — `window.__lf3d` vorhanden (Entry-Boot abgeschlossen),
  - `readyAssetsMs` — zusätzlich `props.ready` + `bosses.ready()` settled (alle sichtbaren Assets).
- Lade-Posten: Resource-Timing der Seite, Top-3 je Start + Summen je Kategorie.
- Belege: `~/games/.evidence/m11-render3d-ladezeit-v2/` (Regel 28.11: Belege nicht in git).

## K1 — Vorher-Messung (#21331)

- [ ] 3 Kaltstarts: TBD (wird nach Messlauf eingetragen)

## K2 — Hebel-Analyse + Fix (#21332)

- [ ] TBD

## K3 — Test (#21333)

- [ ] TBD

## K4 — Nachher-Messung + Host-Smoke (#21334)

- [ ] TBD

## Offene Punkte / Rest-Hebel (Folge-Karten-Vorschlag)

- TBD
