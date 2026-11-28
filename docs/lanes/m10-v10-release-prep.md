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

## K3 — Tag-Vorschlag + Freigabe-Notiz für Dom

*(folgt mit Karte #14460)*
