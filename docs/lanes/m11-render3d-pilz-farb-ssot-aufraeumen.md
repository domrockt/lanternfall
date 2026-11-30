# Lane m11-render3d-pilz-farb-ssot-aufraeumen (Vorrat-Job, 2026-11-30)

Ziel: Stale Pilz-Farb-Reste nach dem SSOT-Fix (merge-m11-render3d-pilz-emissive-const,
SSOT = `PROP_PILZ_EMISSIVE = 0x59ffe6`, src/render3d/props.ts:254) aufräumen.
Karten: #24688 (K1 Inventar), #24689 (K2 lights.ts-Kommentar), #24690 (K3 shader-wrap-rest-Pin).
Board-Block: reserviert #24688–#24707.

## K1 — Inventar aller 0x3fd0c9 / 0x59ffe6-Referenzen (grep 2026-11-30, Worktree-Stand)

SSOT: `0x59ffe6` (props.ts:254). Der alte Briefing-Wert `0x3fd0c9` (Hue ≈ 177°,
tuerkis-korridor K1) ist **keine Laufzeit-Farbe mehr** — er darf nur noch als
Historie in Kommentaren/Tests vorkommen, nie in Code-Werten.

| Ort | Wert | Art | Entscheidung |
|---|---|---|---|
| src/render3d/props.ts:254 | 0x59ffe6 | `export const PROP_PILZ_EMISSIVE` | **SSOT** — unverändert (fremde Datei, Erhalt-Pflicht) |
| src/render3d/props.ts:245–246 | 0x3fd0c9→0x59ffe6 | Doku-Kommentar (tuerkis-korridor K1 Historie) | Historie bleibt — props.ts fremd |
| src/render3d/lights.ts:31 | 0x59ffe6 | Doku-Kommentar (Prop-Layer, Emissive = SSOT) | korrekt, bleibt |
| src/render3d/lights.ts:356–365 | 0x59ffe6 ×3, 0x3fd0c9 ×1 | Doku-Kommentar (SSOT-Korrektur-Kommentar, Karte #24262) | **bereits SSOT-Stand** (Commit 4628154d); die eine 0x3fd0c9 ist die dokumentierte Historie („wurde NIE als Emissive gesetzt") — bleibt, K2 poliert nur die Formulierung |
| src/render3d/lights.ts:393 | 0x59ffe6 | Doku-Kommentar (isPilzMesh, Emissive = SSOT) | korrekt, bleibt |
| src/render3d/lights.ts:559 | 0x59ffe6 | `export const WISP_LIGHT_COLOR` | bewusste gleiche Farbe (Wisp-Familie), kein SSOT-Verstoß — bleibt |
| src/render3d/water.ts:621 | 0x59ffe6 | `export const MUSHROOM_MIRROR_COLOR` | gleiche Farbe bewusst (Spiegelung der Pilze) — bleibt (fremde Datei) |
| src/worldgen/preview/textures.ts:393 | 0x59ffe6 | `export const MUSHLIGHT_LEUCHT` (Kommentar verweist auf SSOT) | bleibt (fremde Datei) |
| tests/render3d-pilz-punktlicht.test.ts:14–17, 58–63, 84–85, 138, 154–165 | 0x59ffe6 gepinnt, 0x3fd0c9 als Negativ-Test | Test-Pins: Lichtfarbe = SSOT; fremde Farbe 0x3fd0c9 wird abgewiesen | **Erhalt-Pflicht** — Semantik ist schon SSOT-gepinnt, bleibt unverändert |
| tests/render3d-leuchtpilz-glow.test.ts:69 | 0x59ffe6 | Kommentar (Farbraum-Pin Hue 165–200°) | bleibt |
| tests/render3d-pilz-emissive.test.ts:57 | 0x59ffe6 | Kommentar (Pin-Ziel) | bleibt |
| tests/render3d-props-farben.test.ts:89–90 | 0x59ffe6 gepinnt, 0x3fd0c9 als Historie im Kommentar | Test-Pin SSOT | bleibt |
| tests/render3d-tuerkis-korridor.test.ts:65 | 0x59ffe6 | Test-Pin SSOT | bleibt |
| tests/render3d-shader-wrap-rest.test.ts:19 | 0x59ffe6/0x3fd0c9 | Doku-Kommentar (Korrektur historisch) | bleibt, Z. 90–92 aber **K3**: Erwartung „PILZ_LIGHT_COLOR (0x3fd0c9) bleibt legitime Licht-Farbe" ist hinfällig → auf SSOT-Stand umformulieren |
| tests/render3d-shader-wrap-rest.test.ts:88–89, 92 | 0x59ffe6 gepinnt; Zähl-Pin 1× 0x3fd0c9 in lights.ts | Quell-grep-Pin | Zähl-Pin bleibt bei 1, aber mit neuer Semantik: genau die Historie-Erwähnung im Korrektur-Kommentar, 0× in Code-Zeilen |

**Kein Fund verlangt eine Verhaltensänderung.** Einziger inhaltlich hinfälliger Rest:
shader-wrap-rest.test.ts Z. 90–92 (K3). Der K2-Rest („Kommentar behauptet 0x3fd0c9")
war zum Briefing-Zeitpunkt (requests.md 2026-11-29, Lane m11-worldgen-mushlight-tint)
real — er wurde aber zwischenzeitlich durch merge-m11-render3d-pilz-emissive-const
(Commit 4628154d, 2026-11-30) behoben: lights.ts:355–365 steht bereits auf SSOT-Stand.

## K2 — lights.ts-Kommentar (Ergebnis: bereits behoben, Formulierung gepolstert)

Befund: Der Kommentar lights.ts:355–365 behauptet **nicht** mehr, 0x3fd0c9 sei die
Licht-Farbe — Commit 4628154d („M6-m11-render3d-pilz-emissive-const: #24262 K2 SSOT-Fix
… veralteter SSOT-Kommentar korrigiert") hat das vor diesem Vorrat-Job erledigt.
Die Karte beschränkt sich auf die versprochene Kommentar-Politur: die doppelte
SSOT-Nennung („SSOT ist … — direkt IMPORTIERT statt kopiert (SSOT props.ts …)")
wird zu einer klaren Aussage zusammengezogen, 0 Verhalten, weiterhin genau 1×
0x3fd0c9 als Historie. Beleg: git diff des K2-Commits (nur Kommentarzeilen 355–365).

## K3 — shader-wrap-rest-Pin auf SSOT-Stand

tests/render3d-shader-wrap-rest.test.ts („Nebenfund + Probe-Tore"):
- Weg: die Erwartung „PILZ_LIGHT_COLOR (0x3fd0c9) bleibt legitime Licht-Farbe"
  (PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE = 0x59ffe6 seit 4628154d — die Formulierung
  war nach dem SSOT-Fix inhaltlich falsch).
- Neu (gepinnt statt gelockert): props.ts Pin unverändert; lights.ts enthält
  0x59ffe6-SSOT-Verweis; genau **1×** 0x3fd0c9 in lights.ts UND diese Fundstelle
  liegt in einer Kommentarzeile (Historie), 0× in Code-Zeilen.
- Erhalt-Pflicht beachtet: tests/render3d-pilz-punktlicht.test.ts und
  tests/render3d-pilz-dezim.test.ts unangetastet, Suite grün.

## Abnahme

- `npx tsc --noEmit` rc=0; `npm test` grün (vollständige Suite), inkl.
  render3d-pilz-punktlicht.test.ts + render3d-pilz-dezim.test.ts.
- Keine Code-Verhaltensänderung: nur Kommentare + Test-Erwartung.
- Ein Commit je Karte (Präfix `M6-m11-render3d-pilz-farb-ssot-aufraeumen:`).

## Offene Punkte

- Keine.
