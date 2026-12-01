# Lane m11-render3d-fx-licht-ssot-rest — Rest-Kopien der Türkis-Licht-Ausnahme

**Ziel:** die zwei von der Vorlane (`m11-render3d-fx-licht-ssot`) bewusst
stehen gelassenen Kopien der Türkis-Licht-Ausnahme in die bestehende SSOT
`src/render3d/fxLights.ts` ziehen — **wertneutral**: Bitgleichheit der Optik
ist das Gate, keine neue Farbe, keine neue Zahl.

- Branch/Worktree: `m11-render3d-fx-licht-ssot-rest`
- Anlass: `docs/lanes/m11-render3d-fx-licht-ssot.md` §6 Punkte 1+2
- Karten: #33718 (K0) · #33719 (K1) · #33720 (K2) · #33721 (K3) · #33722 (K4)
- Commits: `f89ffb7c3` (K0) · `676c4a3fc` (K1) · `27db2f0c4` (K2) ·
  `31c4f7ce8` (K3) · dieser Commit (K4)

---

## 1. Inventar VORHER (Ist-Stand, im Code nachgeprüft)

`grep -rn '0x59ffe6\|0x8fa0a6' src/render3d/*.ts` → **11 Treffer**
(Probe-Zähler `hexScan.total`, inkl. Kommentare):

| Datei:Zeile | Fund | Art |
|---|---|---|
| `src/render3d/lights.ts:31` | `0x59ffe6` | Kommentar (Prop-Layer-Emissive) |
| `src/render3d/lights.ts:422` | `0x59ffe6` | Kommentar (`PILZ_LIGHT_COLOR`) |
| `src/render3d/lights.ts:429` | `0x59ffe6` | Kommentar (SSOT-Korrektur) |
| `src/render3d/lights.ts:459` | `0x59ffe6` | Kommentar (`isPilzMesh`) |
| `src/render3d/lights.ts:716` | `0x8fa0a6` | **Code**: `const hot` im Pilz-Glint |
| `src/render3d/lights.ts:805` | `0x59ffe6` | **Code**: `WISP_LIGHT_COLOR` (3. Kopie) |
| `src/render3d/bosses.ts:2403` | `0x59ffe6` | Kommentar (Klöppel-Muster) |
| `src/render3d/bosses.ts:2443` | `0x59ffe6` | Kommentar (`MOOR_QUEEN_GLOW_COLOR`) |
| `src/render3d/bosses.ts:2445` | `0x59ffe6` | **Code**: `MOOR_QUEEN_GLOW_COLOR` (4. Kopie) |
| `src/render3d/post.ts:383` | `0x59ffe6` | Kommentar (Pilz-Quell-Erhalt, fremde Lane) |
| `src/render3d/eliteRim.ts:678` | `0x8fa0a6` | Kommentar (Paletten-Hinweis, fremde Lane) |

`FIREFLY_LIGHT_COLOR` (`lights.ts:387`) war bereits `PAL[C.amber]`; offen war
nur die dokumentierte Modul-Zuordnung (warm, **nicht** die türkise SSOT).

## 2. Änderungen NACHHER (wertneutral)

| Datei | vorher | nachher | Wert |
|---|---|---|---|
| `lights.ts` | `WISP_LIGHT_COLOR = 0x59ffe6` | `= FX_LIGHT_V2.mushroomMirror` (Import `./fxLights`) | identisch (`0x59ffe6`) |
| `lights.ts` | `const hot = 0x8fa0a6` | `const hot = PAL[C.paleMist]` | identisch (`0x8fa0a6`) |
| `lights.ts` | `FIREFLY_LIGHT_COLOR = PAL[C.amber]` | unverändert + Kommentar: bewusst warm, nicht die Türkis-SSOT | identisch (`0xffb84d`) |
| `lights.ts` | 4 Hex-Kommentare | auf `FX_LIGHT_V2.*` / `PROP_PILZ_EMISSIVE` referenziert | – |
| `bosses.ts` | `MOOR_QUEEN_GLOW_COLOR = 0x59ffe6` | `= FX_LIGHT_V2.mushroomMirror` (Import) | identisch (`0x59ffe6`) |
| `bosses.ts` | 2 Hex-Kommentare | auf `FX_LIGHT_V2.mushroomMirror` referenziert | – |
| `post.ts:383` | Kommentar mit `0x59ffe6` | `FX_LIGHT_V2.mushroomMirror` | **nur Kommentar**, kein Code |
| `eliteRim.ts:678` | Kommentar mit `0x8fa0a6` | `mist PAL-Index 8, paleMist PAL-Index 9` | **nur Kommentar**, kein Code |

`post.ts` / `eliteRim.ts` sind laut `claims.json` **von keinem Job belegt**
(geprüft 01.12. 20:2xZ); der Eingriff ist ausschließlich ein Kommentar-Text
zur Erfüllung der Abnahme-Zeile „grep … = 0, Kommentare mitzählen“ und
ändert keinen Code, keine Farbe, keine Zahl.

## 3. Quell-Scan-Guard (`tests/m11-fx-licht-ssot-rest.test.ts`, 10 Tests)

- **(a) Pixel-Pin** — liest `shots/abnahme/m11-fx-licht-ssot-rest-pixel.json`
  (kompakter Vorher/Nachher-Vergleich der eingefrorenen Probe) und prüft je
  Auflösung Frame-Diff ≤ 0,05 %, Regions-Diff ≤ 0,05 %, |ΔLuma| ≤ 0,5,
  Draw-Calls Δ = 0, Mesa-Renderer, 0 JS-Fehler.
- **(b) Werte-Pin** — `WISP_LIGHT_COLOR == MOOR_QUEEN_GLOW_COLOR ==
  FX_LIGHT_V2.mushroomMirror`, `FIREFLY_LIGHT_COLOR == PAL[C.amber]`,
  `PAL[C.paleMist] == 0x8fa0a6`, `lights.ts`-Code ohne Roh-Hex.
- **(c) Quell-Scan** — kein `0x59ffe6`/`0x8fa0a6` in `src/render3d/*.ts`
  (weder Code noch Kommentar) außer in `fxLights.ts`, und dort nur als
  Doku-Kommentar (der Code rechnet den Wert aus).

**Rotlauf belegt:** temporäres `const _restProbe = 0x59ffe6;` in `lights.ts`
→ **3 failed / 7 passed** (`AssertionError: expected [ 'lights.ts' ] to
deeply equal []`), Literal mit `git checkout` entfernt → **10/10 grün**.
Log: `~/tmp/m11-render3d-fx-licht-ssot-rest/k3-guard-rot.log`.

## 4. Bitgleichheits-Beleg (K0 vs. K3)

Werkzeug `scripts/m11-fx-licht-ssot-rest-probe.mjs` (Muster der Vorlane,
**nach dem Vorher-Lauf eingefroren** — Supervisor-Steer 20:2xZ: kein weiterer
Probe-Edit). Gates im Header + `gateFixed` im JSON, **vor** dem Fix fixiert.
Zusätzlich zwei sichtbare Zeugen-Quads im Frame (WISP- und MoorQueen-Farbe
als echtes `MeshBasicMaterial`), Region `zeugen`.

| Metrik | 960x540 | 1280x720 |
|---|---|---|
| Frame-Diff (Pixel) | **0 / 518 400** | **0 / 921 600** |
| Region Pilz-Kappe Diff / ΔLuma | 0 px / **0.0000** | 0 px / **0.0000** |
| Region Spiegelung Diff / ΔLuma | 0 px / **0.0000** | 0 px / **0.0000** |
| Region Geröll Diff / ΔLuma | 0 px / **0.0000** | 0 px / **0.0000** |
| Region Zeugen (WISP+MoorQueen) Diff / ΔLuma | 0 px / **0.0000** | 0 px / **0.0000** |
| Draw-Calls/Frame | 22 → 22 (Δ 0) | 22 → 22 (Δ 0) |
| Live-Werte (`?sim=bind`) | Geröll/Emissive gleich | gleich |
| Determinismus (2×) | bitgleich | bitgleich |
| JS-Fehler | 0 | 0 |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | idem |

Abnahme-Bilder: `shots/abnahme/m11-fx-licht-ssot-rest-harness-960x540.png`,
`…-harness-1280x720.png`; kompakte Zahlen:
`shots/abnahme/m11-fx-licht-ssot-rest-pixel.json`.
Vollbelege (JSON + Rohpixel + Live-PNGs):
`~/games/.evidence/m11-render3d-fx-licht-ssot-rest/` (`vorher-probe.json`,
`nachher-probe.json`).

## 5. Vertrags-Nachzüge (fremde, jetzt veraltete Pins)

Der Fix macht drei bestehende Fremd-Tests rot, weil sie den alten Ist-Stand
(Hex-Literal bzw. „lights.ts bleibt unangetastet“) gepinnt hatten. Nachgezogen
mit Begründung im Test-Kommentar — **kein** Lockern einer Produkt-Anforderung:

| Test | Rotgrund | Nachzug |
|---|---|---|
| `tests/m11-fx-licht-ssot.test.ts` | Allowlist erwartete `0x59ffe6` in lights.ts/bosses.ts | Einträge entfernt; zweiter Scan-Test erwartet jetzt `[]` |
| `tests/render3d-shader-wrap-rest.test.ts` | Source-Text-Pin `PROP_PILZ_EMISSIVE (0x59ffe6` | Pin auf neuen Kommentar (`(= Ableitung` + `FX_LIGHT_V2.pilzEmissive`) |
| `tests/m11-decal-lichtterm.test.ts` | „lights.ts darf nicht im Lane-Diff sein“ (Claim der alten Lane) | lights.ts aus der Verbotsliste; worldfield/terrain bleiben verboten |

## 6. Offene Punkte

1. **`fxLights.ts` Doku-Zeile** (`:43`, `pilzEmissive = … = 0x59ffe6`) bleibt
   als SSOT-Pin stehen (Datei ist Tabu dieser Lane, „nur lesen“). Damit liefert
   das wörtliche `grep -rn 0x59ffe6 src/render3d/*.ts` **1** Treffer — genau
   die Definitionsstelle, kein Verbraucher. Soll auch diese Zeile verschwinden,
   braucht es eine Mini-Karte mit `fxLights.ts`-Claim (Kommentar umformulieren,
   Test `(c)` pinnt den Hex weiterhin als Zahl).
2. **`0x8fa0a6`**: 0 Treffer in `src/render3d/*.ts` (auch Kommentare), der
   Wert lebt nur noch in `src/palette.ts` (`PAL[9]`).
3. **`water.ts:965-972`** (`0x3a4a5c`, `0x101724`) — Paletten-Duplikat, bereits
   als Job `m11-render3d-wasser-palette-ssot` vergeben (nicht diese Lane).
4. **`src/worldgen/preview/textures.ts`** (`MUSHLIGHT_*`) — v1-Preview, eigener
   Pfad, offen bis v1-Sheets neu gebacken werden (unverändert aus Vorlane §6.3).
5. Probe ist eingefroren; der Nachher-Lauf nutzte exakt dieselbe Datei wie der
   Vorher-Lauf (kein Gate-Tuning). `~/tmp/m11-render3d-fx-licht-ssot-rest/`
   enthält nur Logs, keine Deliverables.

## Merge auf main (2026-12-01)

- Basis aktuell (`merge-base` = main 94028c444), daher kein Rebase nötig.
- `git merge --no-ff` → `6c0c8b901`, keine Konflikte (nur `board.json` + `.lane-done` lagen bei).
- `.lane-done` nach dem Merge entfernt (`7f5c9a976`); `board.next` 33723 → 33858 (Kollisionsschutz).
- Board: 3048 → 3053 Karten, keine main-Karte verloren; Lane-Karten `#33718`–`#33722` auf `done`
  (Notiz `lane #<alt>, Merge 6c0c8b901`).
- Build grün (Vite + 17 Prop-GLBs), 560 Testdateien / 6054 Tests grün.
- Kontroll-Screenshots (`--wait 4000`, 0 JS-Fehler): `shots/merge-m11-render3d-fx-licht-ssot-rest-check-960.png`,
  `shots/merge-m11-render3d-fx-licht-ssot-rest-check-1280.png` — Terrain voll gefüllt, keine schwarzen Streifen, Nebel/Glühen unverändert.
