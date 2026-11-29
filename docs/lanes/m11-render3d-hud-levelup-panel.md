# Lane m11-render3d-hud-levelup-panel — Level-up-Panel im v2-HUD-Overlay (Pixelstil)

**Ziel:** Grafik-Todo v2 Zeile 3.6 🟡 — das Level-up-Panel fehlte im v2-HD-2D-Renderer
als Pixelstil-Panel (Stand 13:40Z). Sim-Seite war vorhanden: `SIM_LEVELUP_EVENT_CAPACITY`
+ `SimEventRing` (K1 m11-render3d-simsource-levelup); es fehlte die Panel-Darstellung im
HUD-Adapter. Schließt die M11-port-Lücke (Wünsche 20:40Z Punkt 3e: UI portieren).

## Karten

| Karte | Inhalt | Commit |
|---|---|---|
| #20934 K1 | Level-up-Panel in `src/render3d/hud.ts` (Feed + ViewModel + Ops + `renderLevelupPanel`) | 2c02abac (+ WIP 7368d563, Nachbesserung Fokus dfd1283e) |
| #20936 K3 | Gepinnter Test `tests/render3d-hud-levelup-panel.test.ts` | 175c40f2 |
| #20935 K2 | Probe `scripts/m11-hud-levelup-probe.mjs` + Abnahme-Shots | a7fdc425 (Nachlauf nach Fokus-Fix) |
| #20937 K4 | Lane-Doku + art-director-Sicht (PASS 4,5/5) + `.lane-done` | (dieser Commit) |

## K1 — Implementierung (`src/render3d/hud.ts`, nur eigene Datei)

- **Zustand aus dem Levelup-Ereignisring:** `LevelupPanelFeed` implementiert
  `SimEventHandler` (Vertrag `src/sim/events.ts`); Konsum via
  `SimEventRing.drain(feed)` mit der Kapazität `SIM_LEVELUP_EVENT_CAPACITY`
  (16, aus `src/render3d/simSource.ts` — nur Konsum). `SIM_EVENT.LEVEL_UP`
  (aux = neues Level) startet das Panel.
- **Angebote wie im v1-Vertrag:** `generateOffers` (`src/logic/levelup.ts`),
  deterministisch: `levelupOfferSeed(level) = (level*7919 + 0x5f37) >>> 0` →
  `SeededRng`. Gleicher Seed → gleiche 3 Optionen (gepinnt).
- **Timeout/Auswahl-Vertrag:** v1 pausiert die Welt bis zur Auswahl; der
  v2-Overlay-Pfad hat (noch) keine Eingangsverkabelung, daher schließt das
  Panel nach `LEVELUP_PANEL_TIMEOUT_S = 20` s ohne Auswahl und sofort bei
  `feed.pick(i)`. Konstante gepinnt im Test.
- **Draw im bestehenden Glyph-System:** `planLevelupPanelOps` erzeugt die
  bestehenden `HudOp`-Arten (`rect`/`icon`/`text`) plus EINEN neuen Op
  `textScaled` (ganzzahlige Skala 2 für den Titel — Mixel-Regel in
  `auditHudOps` geprüft). Konsumiert `GLYPH_W/GLYPH_H/GLYPH_ADVANCE`
  (5/7/6) über `cache.key`/`textDrawX` — **kein eigener Font-Pfad**.
  `renderLevelupPanel(ctx, width, height, fields, cache, icons?)` ist der
  Auftrag genannte Render-Einstieg (Planung rein, Executor = `applyHudOps`).
- **Geometrie/Texte 1:1 aus dem v1-Panel gespiegelt** (UI.ts `createLevelUpUI`/
  `showOffers`/`levelUpPanelBoxes`/`wrapText` — nur gelesen, fremder Bereich):
  270er-Band mittig, Karten nightMid + nightSlate-Stroke, Slots nightDeep +
  ink-Stroke (16×16-Icons @ Skala 3 = 48 px über den SSOT-Atlas), Trennlinie,
  Nummer (lantern), Name (candleWhite), `NEU|STUFE n` (amber), 3
  Beschreibungszeilen (mist, Wortumbruch), Fußzeile (fog), Dim ink @ 0.86.
- **Kein Alloc im Frame-Pfad (Muster hud.ts):** Demo-Angebote je Level
  memoisiert (dasselbe Array-Objekt, gepinnt), Feed hält das Angebot im Slot
  (dieselbe Referenz über `fields()`-Aufrufe), Glyphen kommen aus dem Cache.
- **Kein eigener Font, keine Edits an `main.ts`/`billboards.ts`/`simSource.ts`.**

### Verkabelung (offen, EINE Zeile in main.ts — Bedarf gemeldet)

`main.ts` ist belegt (merge-m11-render3d-mocksim-entry-fallback). Die Verkabelung
des ECHTEN Rings bleibt als Ein-Zeile-Änderung vorbereitet:

```ts
// in main.ts, nach dem bindSource-Block:
setLevelupPanelSource((_vm) => levelupFeed.fields(sim.time, state.weapons, state.passives));
// + je Frame: bindSource.events.drain(levelupFeed)   (im FX-Ring-Update)
```

Bedarf ist in `~/games/.dispatch/requests.md` eingetragen. Bis dahin liefert die
**Demo-Quelle** (`demoLevelupPanelFields`, Default) ein deterministisches Panel:
erstes `LEVELUP_PANEL_DEMO_VISIBLE_S = 12` s jedes 20-s-Level-Rasters ab Level 2 —
identisch zum Demo-Muster der Boss-Banner-Lane (Demo-Zustand bis zur Bind-Verkabelung).

## K3 — Gepinnter Test (21/21 grün)

`tests/render3d-hud-levelup-panel.test.ts`:
- Angebots-Feed deterministisch: gleicher Seed → gleiche 3 Optionen; zwei Feeds
  mit identischen Ring-Ereignissen → bitgleiche Angebote; Ring-Konsum mit
  `SIM_LEVELUP_EVENT_CAPACITY`.
- Auswahl/Timeout: `pick()` schließt sofort; `LEVELUP_PANEL_TIMEOUT_S` schließt;
  Demo-Fenster < Timeout, Level 1 nie.
- Glyphen ganzzahlig: `auditHudOps` über Kern+Panel = [] in 640x360, 1280x720,
  2560x1600; Titel-Skala ganzzahlig; alle Panel-Boxen auf Spielpixeln.
- 0 Überlappungen: Panel-Rechtecke (alpha 1, Dim-Scrim ausgenommen — v1-Vertrag,
  Scrim liegt by design über allem) vs. Kern-HUD-Ops und vs. hud-core-Ankerzonen.
- Kein Alloc im Frame-Pfad: Memo-/Slot-Referenz-Pins, Plan deterministisch.
- Legacy-Pins: `planHudOverlay` ohne 4. Arg op-identisch (Bestands-Tests unverändert).

## K2 — Probe (rc=0, 1. Lauf, keine Edit-Iteration)

`node scripts/m11-hud-levelup-probe.mjs` (kein flock — Screenshots/Pixelprüfung
sind lastunabhängig), Formate 1280x720 und 2560x1600 (Viewport = Backing):

| Beleg | Wert |
|---|---|
| WebGL-Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — **kein SwiftShader** |
| JS-Fehler | 0 (pageerror/console.error, beide Formate) |
| Panel-Marker | `textScaled "LEVEL UP"` Skala 2 (nur das Panel nutzt textScaled) |
| Glyph-Messung | 22 Glyph-Ops, alle Höhe == Ganzzahl × GLYPH_H (7 px Text, 14 px Titel), 0 Subpixel |
| Überlappungen Panel vs. HUD-Block | 0 (1280x720 UND 2560x1600) |
| pass | true |

Belege: `~/games/.evidence/m11-render3d-hud-levelup-panel/hud-levelup-probe.json`
+ 1x-Krops. Abnahme-Bilder (git): `shots/abnahme/m11-hud-levelup-{1280x720,2560x1600}{,-panel-4x}.png`.

## K4 — art-director-Sicht

Vergleich gegen das v1-Level-up-Panel (`~/games/.evidence/m10-levelup-panel-crisp/
m10-levelup-panel-after-*.png`), Subagent-Abnahme 2026-11-29:

**PASS — Note 4,5/5** (Abnahmeziel ≥ 4 erfüllt). Je Kriterium: Pixelstil-
Konsistenz v1 **4** — alle Elemente vorhanden/messbar (60-px-Slots, max. 3
Zeilen, Wortumbruch, Footer, echte 16×16-Icons @3x); Glyphen **5**
(`badGlyphs: []`, Titel 14 px, 4x-Nearest-Blockcheck Abweichung 0.00000);
Lesbarkeit **4,5** (Kontraste: Name 13,9:1, Gold 9,5:1, Beschreibung 3,78:1 —
konsistent mit v1-Grau); Dim/HUD-Trennung **5** (`overlaps: []` beide
Formate); Aufnahme-Verzerrung **5** (exakt 4x NEAREST). „muss neu": nichts.

**Nachbesserung (umgesetzt, Commit dfd1283e):** Selektionszustand wie v1 —
Fokus-Karte (Start Karte 0) mit goldener Fassung (amber), `focusIndex` im
`LevelupPanelFields`-Vertrag, Test-Pin 21/21. Probe nach dem Fix erneut rc=0
(0 Überlappungen, 0 badGlyphs, Mesa Intel RPL-S); Abnahme-Shots zeigen den
goldenen Fokus-Rahmen.

Nicht umgesetzt (explizit, kein Abnahme-Blocker lt. art-director): v1-
Goldeckpunkte an den Panel-Ecken und goldener Divider-Akzent unter dem Icon-
Slot — Kosmetik jenseits des Kriterienkatalogs, als Folge-Karte denkbar.

## Verifikation

- `npx tsc --noEmit` grün
- `npm test`: 372 Dateien / 3924 Tests grün (inkl. 21 neue Pins)
- Bestands-HUD-Pins (bind/boss-banner/safe-banner/icons) unverändert grün
- Probe rc=0, 2 Läufe (nach Fokus-Nachbesserung erneut): Mesa Intel iGPU,
  0 JS-Fehler, 0 Überlappungen, 0 fraktionale Glyphen — beide Formate

## Offene Punkte

1. **main.ts-Verkabelung des echten Rings** (EINE Zeile + `events.drain(feed)`
   im Frame-Update) — Datei belegt; Bedarf in `~/games/.dispatch/requests.md`.
   Bis dahin Demo-Quelle (deterministisch, Muster Boss-Banner-Demo).
2. Eingabe (1-3/Pfeile/Maus) für das Panel ist v1-Port-Scope, nicht HUD-Overlay —
   folgt mit der Eingangsverkabelung (`feed.pick` ist als Vertrag vorhanden).
3. `hint-0/hint-1` (Evolutionspfad-Zeilen im v1-Panel) sind bewusst NICHT
   portiert — sie hängen an `evolutionReadyList` aus dem Run-Zustand, den die
   HUD-Overlay-Seite (noch) nicht sieht; Folge-Karte nach der Verkabelung.
