# Lane m10-v10-release-prep — Release-Vorbereitung v1.0 (2026-11-28)

Ziel: Doms Abschluss-Schritt vorbereiten (Wünsche von Dom 10:00Z, Punkt 3): „Wenn die Tore auf dem
Gerät grün sind: Endabnahme-Lauf, dann v1.0 markieren (Tag + README + latest-build-APK)".
Diese Lane macht **nur Vorbereitung + Freigabe-Unterlage** — kein push, kein Tag-Setzen, kein
Release-Publish; Markieren/Veröffentlichen bleibt Dom vorbehalten. Karten #14457–#14461.

- K1 (#14457): Prüfwerkzeug `scripts/m10-v10-release-check.mjs` ausgeführt → Freigabe-Unterlage
  `docs/qa/v10-release-prep-2026-11-28.md` (alle 4 Teile mit Urteil, Hebel-Liste mit Verantwortlichkeiten).
- K2 (#14458): README v1.0-Abschnitt (nur ergänzend).
- K2b (#14459): `docs/v1-reference.md` (Referenz-Messwerte von v1, Belegpfad je Zeile).
- K3 (#14460): Tag-Vorschlag + Freigabe-Notiz für Dom (hier in dieser Datei, Abschnitt unten).
- K4 (#14461): `.lane-done`.

## K1 — Release-Check-Lauf (20:56Z)

Tool-Lauf rc=0, Report **`docs/qa/v10-release-prep-2026-11-28.md`**, Roh-JSON
`~/games/.evidence/m10-v10-release-prep/release-check-2026-11-28.json`. Gesamturteil FAIL
(a Gerätetore: K3 FAIL — 2-Vsync-Pacing 50,1 FPS / p95 33,4 ms, janky 0 %; b Endabnahme: Urteils-
zeile parsebar, Lane-Empfehlung „v1.0 NOCH NICHT" mit 3 FAIL-Toren; c APK 36 min hinter HEAD;
d 79 Commits seit APK). Verantwortlichkeiten je FAIL-Punkt in der Unterlage, Abschnitt
„FAIL/OFFEN-Punkte: Ursache + wer heilt".

## K3 — Tag-Vorschlag + Freigabe-Notiz für Dom (21:0xZ)

**Status: NICHTS ausgeführt.** Kein Tag gesetzt, kein push, kein Branch — nur Empfehlung.

### Tag-Vorschlag

- **Name:** `v1.0` (annotierter Tag; Alternative `v1.0.0` falls semantische Versionierung gewünscht).
- **Commit-Empfehlung:** der main-HEAD **nach** dem v10-final-Merge — Kandidat beim Lane-Start:
  `37bb6dd0` (liegt bereits nach dem final-run-Merge; HEAD zum Zeitpunkt des Release-Check-Laufs
  20:56Z). Vor dem Tag setzen: Nachmessung gegen den Fix-Build (`b7155a2`+) muss grün sein (Hebel 1/2
  in der Freigabe-Unterlage), dann HEAD neu bestätigen und auf genau diesem Commit taggen.
- **Voraussetzungen:** `npm run build` grün auf dem Tag-Commit; latest-build-APK entspricht exakt
  dem Tag-Commit (Teil (c) des Release-Checks PASS → Tool erneut laufen lassen).

### Freigabe-Notiz für Dom

- Freigabe-Unterlage: `docs/qa/v10-release-prep-2026-11-28.md` — alle 4 Prüfteile mit Urteil,
  Gesamturteil FAIL, Hebel-Liste mit Verantwortlichkeiten. Der Tag-Entscheid ist bewusst bei Dom.
- Tore-Stand bei Lane-Start: Gerätetore K1/K2/K4/K5 PASS, K3 FAIL (2-Vsync-Pacing 50,1 FPS,
  janky 0 %); Endabnahme 5/8 PASS (alle Content-Tore am Gerät grün), FAILs: JS-Fehler (reiner
  Build-Stand, Fix im Build `b7155a2` enthalten), FPS knapp (Pacing), Heap retained +50,5 % (echter
  plattformübergreifender Befund, Fix-Karten nötig).
- Beleglücke Panel-Hz: A/B 17:45Z ohne Evidence-JSON; lfhz-Lesung fehlt im published-APK —
  Nachholbeleg bei Vera (APK mit lfhz-Lesung) + Nachmess-Lane.
- Kurz-Referenz der v1-Messwerte für den M11-Vergleich: `docs/v1-reference.md` (K2b).

### Empfehlung: Referenz-Zweig `release/v1` (Doms 20:40Z/20:50Z-Folgeschritt)

**Nur notiert, nichts ausgeführt** (Branch/Push bleibt Dom/Supervisor vorbehalten): nach dem
v1.0-Tag Branch **`release/v1`** vom Tag-Commit anlegen und als **Referenz-Zweig** pflegen — nur
Hotfixes, keine Features; die M11-Entwicklung läuft auf `main` hinter `?r=three`. Zusammen mit
`docs/v1-reference.md` hat der Overhaul damit einen eingefrorenen Vergleichsstand (Code UND Messwerte).
