# Lane m11-render3d-levelup-wahl-echt — die Level-up-WAHL muss den Build bestimmen

Worktree/Branch: `m11-render3d-levelup-wahl-echt`. Karten #33039–#33045.
Ziel (Dom): Spieler wählt (Tastatur UND Maus/Touch) und GENAU das gewählte Angebot landet im Build;
Bot-/Auto-Pfad bleibt bitgleich.

## K0 — VERIFY-FIRST (Befund, vor jeder Code-Änderung)

Basis: `dist`-Build des Lanes-HEADs, Entry `?sim=bind` (Spielermodus), Probe
`scripts/m11-levelup-wahl-echt-probe.mjs before`.
Beleg: `~/games/.evidence/m11-render3d-levelup-wahl-echt/before.json`.

### Zwei Angebots-Quellen (belegt, nicht vermutet)

| Quelle | Code | RNG/Seed | Angebote |
|---|---|---|---|
| Panel (Anzeige) | `src/render3d/hud.ts:1044-1062` `LevelupPanelFeed.fields` | `new SeededRng(levelupOfferSeed(level))` | deterministisch aus dem **Level** |
| Grant (Build) | `src/render3d/powerups.ts:555-560` `PowerupsLayer.consumeLevelUp` | `this.rng` (`PowerupsLayerOptions.offerSeed`, Default `POWERUP_OFFER_SEED`) | eigener Strom, zählt Ereignisse |

Sie sind **nicht** identisch — Messung (Lvl 2, `before.json`):

- Panel bot `[Glutfunke(ember L3), Kettenflegel(flail L3), Eisenherz(heart L1)]`,
  der Grant im selben Moment schrieb `flail 1 → 2` in den Build, also **nicht** das
  angezeigte Angebot 0 (`flail 3`).
- Lvl 3: Panel `[ember 3, flail 3, heart 1]`, Grant schrieb `ember 1 → 2`.
- Taste `1`/`2` (bzw. Maus-Klick) änderte den Build **nicht** (`added: []`):
  `pick()` schließt nur (`hud.ts:1065`), der Grant lief schon im LEVEL_UP-Ereignis.

### Panel pausiert die Welt nicht (Ist)

`grantAtEvent: true` in allen drei Level-Ups; Tick-Delta bei offenem Panel
**17 / 37 / 37 Ticks** (600 ms Sample) — die Gegner laufen weiter.
Maus-Pick: Klick auf die Kartenmitte wird von keinem Handler konsumiert; das Panel
schloss erst durch den 20-s-Timeout (`closedAfterMs: 19005`) **ohne** Build-Änderung.

### Probe-Gates `before` (Baseline)

```
picksApplied            false   (gewaehlt 0/1/2 → Build unveraendert)
noGrantBeforeChoice     false   (Grant laeuft im Ereignis, nicht nach der Wahl)
worldPausedWhileOpen    false   (17/37/37 Ticks bei offenem Panel)
mousePick               true*   (*Panel schloss, aber erst per 20-s-Timeout, ohne Grant)
keyboardPick            true*   (*dito: schliesst, ohne Grant)
```

### Abgeleiteter Vertrag dieser Lane

1. **Eine Angebots-SSOT**: die beim Öffnen gecachten Panel-`offers` sind die Wahl —
   der Grant wendet `offers[i]` an, kein zweiter RNG-Zug im Spielermodus.
2. Spielermodus: Welt steht, solange das Panel offen ist; Panel-Uhr (Timeout 20 s)
   läuft auf der Render-Uhr weiter (sonst friert der Timeout mit der Sim ein).
3. Maus/Touch wählt über `levelupCardIndexAt` (reine Geometrie, gleiche Konstanten
   wie das gerenderte Panel).
4. Bot/`combatMode !== "player"`: Sofort-Grant von Angebot 0 über den bisherigen
   `consumeLevelUp()`-Pfad — unverändert, bitgleich.

## Umsetzung (K1–K3, Commits)

| Karte | Commit | Datei | Inhalt |
|---|---|---|---|
| K1 | `db6fee459` | `src/render3d/powerups.ts` | `grantLevelUp(offers, index)` → `applyOffer(offers[index])`; Bounds-Check (nicht ganzzahlig/außerhalb/leer) = stiller No-op; kein RNG. `consumeLevelUp()` (Bot) unverändert: eigener RNG, Angebot 0. |
| K2 | `f0510a05b` | `src/render3d/hud.ts` | `begin(level, weapons, passives)` erzeugt die Angebote EINMAL beim Ereignis (Angebots-SSOT); `pick(index)`/Timeout liefern `LevelupResolution {level, offers, index, timeout}`; `takeResolution()` genau einmal. `levelupCardRects(viewportW, viewportH)` + `levelupCardIndexAt(x, y, w, h, count)` rein/ohne DOM — `levelupPanelViewModel` nutzt dieselben Rechtecke (kein zweites Layout). |
| K3 | `90c3d6428` | `src/render3d/main.ts` | Spielermodus (`combatMode === "player"`): LEVEL_UP → `begin()` statt Sofort-Grant; `levelupPaused = playerCombat && levelupFeed.open` → **kein** `source.advance(dt)`; `panelClockS += dt` trägt Timeout/Render-Uhr; im Frame `takeResolution()` → `grantLevelUp(res.offers, res.index)`; `pointerdown` auf das Canvas → `levelupCardIndexAt` (Client → Backing → Content-Auflösung via `hudContentScaleStep`). Taste 1–3 / Pfeile+Enter nutzen denselben `pick`-Vertrag. Bot-Pfad unverändert. |
| K4 | `cefbbd059` | `tests/render3d-levelup-wahl-echt.test.ts` | 19 Pins (a)–(e) siehe unten (+ 1 Pin für gestaute Level-Ups in K3b → 20). |
| K5 | `ded966ea7` | `scripts/m11-levelup-wahl-echt-probe.mjs` | Probe + Abnahme-Shots. |
| K3b | `a7857d4a8` | `hud.ts`/`main.ts`/Test | Nachzug: mehrere Stufen in EINEM Tick (Truhen-/Boss-XP) wurden sonst auf ein Panel reduziert — `begin()` staut jetzt (`backlog`), `resume()` eröffnet die nächste Stufe mit dem **dann** aktuellen Build (v1 `pendingLevelUps`-Kette). |
| K3c | `71c5ee522` | `hud.ts`/`main.ts`/Test | **Reviewer-FAIL behoben**: `levelupCardIndexAtClient(clientX, clientY, rect, canvasW, canvasH)` rechnet Client → Backing → **Content** (`/k`). Vorher wurden Backing-Pixel gegen Content-Rechtecke geprüft: bei `?res=native` (2560×1600, k=2) traf der Klick daneben, die Dim-Fläche links lieferte 0/1 — also falsches Angebot im Build. Zusätzlich: `begin()` öffnet bei leeren Angeboten (alles gemaxt + alle Evolutionen angenommen) **kein** Panel (vorher 20 s Weltstillstand ohne Wahl), ViewModel-Guard für >3 Angebote, `pointerdown` nur Primärtaste/erster Finger. |

**Vertragsänderung (begründet):** zwei Rohtext-Pins erwarteten
`levelupFeed.fields(sim.time, …)` (`tests/render3d-hud-levelup-panel.test.ts`,
`tests/render3d-levelup-anschluss.test.ts`). Sie pinnen jetzt `panelClockS`:
mit `sim.time` würde der 20-s-Timeout mit der (korrekt stehenden) Sim einfrieren
— der alte Pin hielt also den Zustand fest, in dem die Welt im Panel *weiterlief*.
Alle übrigen Pins (`tests/simsource-levelup.test.ts` Grant-Menge/IDs,
hud-levelup-panel-Semantik, anschluss-Fan-out) blieben unverändert grün.

## Belege (K5, nach dem Fix)

`scripts/m11-levelup-wahl-echt-probe.mjs after` →
`~/games/.evidence/m11-render3d-levelup-wahl-echt/after.json`; Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader),
0 JS-Fehler, alle Gates grün:

| Level | Eingabe | gewählt | Build VOR → NACH | angewendet | Tick-Delta offen | Ticks danach |
|---|---|---|---|---|---|---|
| L2 | Taste `1` | Index 0 `flail 2` | `flail 1` → `flail 2` | ja | 0 | 46 / 0,7 s |
| L3 | Taste `2` | Index 1 `flail 3` | `flail 2` → `flail 3` | ja | 0 | 42 / 0,7 s |
| L4 | **Maus** Kartenmitte (818, 383) | Index 2 `heart 1` | `+ p:heart:1` | ja | 0 | 42 / 0,7 s |
| L5 | **Maus** 640×360 Karte 2 | Index 1 `ember 1` (NEU) | `+ w:ember:1` | ja | — | — |
| L6 | **Maus** native 2560×1600 (**k=2**) Karte 2 | Index 1 `whetstone 1` (NEU) | `+ p:whetstone:1` | ja | — | — |

`gewaehlt == angewendet` in allen Fällen; `noGrantBeforeChoice` = wahr
(Build bei offenem Panel unverändert — der Grant wartet auf die Wahl).

**K3c-Korrektur (Reviewer):** Der erste k=2-Lauf war ein Fehlalarm — Probe und
Handler rechneten beide um Faktor k daneben und stimmten deshalb überein. Nach dem
Fix (`/k` in `levelupCardIndexAtClient`) misst die Probe den **echten** Gerätestandard
`?res=native`: Klick auf die sichtbare Kartenmitte (Content 640×423 → Client) wählt
Index 1 `whetstone`, Panel schließt, Build `+ p:whetstone:1`. Die Probe rechnet die
Kartenmitte jetzt als `content × k × css-Skala`; 4 Unit-Fälle pinnen die Umrechnung
(CSS == Backing, halbiertes CSS, versetzter Rahmen, k=1).

**Timeout-Fallback live** (`~/games/.evidence/…/timeout-fallback.json`): ohne
Eingabe schließt das Panel nach 21,7 s Wanduhr, `resolution {index: 0,
timeout: true, offerId: "weapon:flail:2"}`, Build `flail 1 → 2`, Tick-Delta
offen 0, danach 42 Ticks/0,7 s — Pause endet, kein Stillstand.

**Gates `after`:** `picksApplied, mousePick, keyboardPick, worldPausedWhileOpen,
tickResumesAfterPick, panelClosedByChoice, noGrantBeforeChoice, threeDistinctPicks,
jsErrors, rendererValid` = alle `true`. (`before`: `picksApplied`,
`worldPausedWhileOpen`, `noGrantBeforeChoice` = `false`.)

**Zwei Stufen in EINEM Tick** (`~/games/.evidence/…/double-levelup.json`):
`grantXp(8 + 9)` (xpToNext(1)+xpToNext(2)) → Level 3, Panel L2 (3 Angebote) →
pick 0 `flail 1→2` → **Panel L3** (3 Angebote, Build zeigt schon flail 2) → pick 0
`+ p:hourglass:1`. Kein Level-Up verloren, 0 JS-Fehler.

## Abnahme-Shots (in git)

- `shots/abnahme/m11-levelup-wahl-echt-panel-1280.png` / `…-panel-1280-2x.png`
  (Panel offen, 3 Karten, Fußzeile „1-3, PFEILE + ENTER ODER MAUS")
- `shots/abnahme/m11-levelup-wahl-echt-panel-640.png` (640×360-Content, 2× CSS)
- `shots/abnahme/m11-levelup-wahl-echt-build-1280.png` (Welt läuft nach der Wahl,
  HUD zeigt den Build)

## Tests / Build

- `npx vitest run tests/render3d-levelup-wahl-echt.test.ts` → 25/25 grün
- `npm test` → 541 Dateien / 5839 Tests grün
- `npm run build` (tsc --noEmit + vite build) → rc=0
- `npx tsc --noEmit` → rc=0

## Offene Punkte

1. **Touch auf dem Gerät** ist über `pointerdown` mitgedeckt (Playwright-Maus
   erzeugt denselben Pointer-Pfad), aber nicht auf dem Redmi Pad gemessen —
   Gerätebeleg (`device-bridge`) steht aus. Die Koordinatenrechnung ist seit K3c
   auflösungsunabhängig **belegt** (k=1 und k=2 in Unit-Tests + Live-Probe), nicht
   nur behauptet.
2. **Panel-Uhr vs. Sim-Zeit:** `elapsed_s` im Panel zählt jetzt Render-Zeit
   (vorher Sim-Zeit). Im laufenden Spiel sind beide ~gleich; nur bei stehender
   Sim (Panel offen) ist das der gewollte Unterschied. Kein Pin auf den Zahlenwert.
3. **Bot-Modus** zeigt weiterhin ein Panel, dessen `pick` den Build nicht ändert
   (Sofort-Grant ist dort gelaufen) — bewusst unverändert (Bitgleich-Pflicht).
   Sollte der Bot optisch „wählen", wäre das eine eigene Karte (Panel im
   Bot-Modus ausblenden oder auf die Grant-Offers umstellen).
4. `scripts/m11-levelup-wahl-echt-probe.mjs` brauchte mehrere kleine Stand-Fixes
   (PIL → ImageMagick, Klick-Timing, k-korrekte Kartenmitte); danach eingefroren.
5. `LevelupPanelFeed.reset()` wird im Entry nicht aufgerufen — dieser Spike hat
   keinen Restart-/Szenenwechsel-Pfad (nur Reload). Ein künftiger Run-Neustart im
   selben Renderer MUSS `levelupFeed.reset()` rufen, sonst bliebe ein offenes
   Panel (und damit die Pause) stehen. Pause hält ohnehin höchstens 20 s
   (Timeout → Angebot 0), ein dauerhafter Stillstand ist ausgeschlossen.
6. Trefferfläche = Kartenrechteck; die oberste Pixelzeile des Icon-Slots liegt
   1 px über der Kartenoberkante und ist nicht klickbar (kosmetisch, 1 px).

