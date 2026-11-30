# Lane m11-render3d-main-levelup-anschluss — Level-up-Panel: Ownership-Anschluss + Evo-Hints + Eingabe

**Ziel (Briefing):** Offene Punkte 2 + 3 der Lane m11-render3d-main-levelup-wiring
(docs/lanes/m11-render3d-main-levelup-wiring.md „Offene Punkte") nachziehen — das
Level-up-Panel hing noch an Demo-/Übergangs-Quellen (leere `LEVELUP_BIND_*`-Konstanten,
keine hint-Zeilen, keine Eingangsverkabelung), obwohl Produzent (`SimBindSource`-
LEVEL_UP-Ring) und `PowerupsLayer` auf main sind.

## K1 — Ownership-Anschluss (#22910, Commit b21f2451)

`src/render3d/main.ts`:

- **PowerupsLayer im Spiel-Entry:** `new PowerupsLayer(scene, { offerSeed: POWERUP_OFFER_SEED })`
  — der Layer ist jetzt die SSOT des `ProgressionBuild` im Live-Pfad (vorher nur
  Probe-Entry, offener Punkt m11-render3d-powerups-bind/simsource-levelup).
- **Panel-Quelle aus der Build-SSOT:** `setLevelupPanelSource(() => levelupFeed.fields(
  sim.time, powerupsLayer.build.weapons, powerupsLayer.build.passives))` — die leeren
  `LEVELUP_BIND_WEAPONS/PASSIVES`-Konstanten der Verkabelungs-Lane sind entfernt.
- **Fan-out-Drain:** EIN `bindSource?.events.drain(levelupFanout)` je Frame (Ring-Vertrag:
  drain leert, Push während des Drains verboten), zwei Consumer in Grant-Panel-Reihenfolge:
  `powerupsLayer.onSimEvent` (zieht den Grant, `consumeLevelUp`) → `levelupFeed.onSimEvent`
  (registriert das Panel-Ereignis).
- **Frame-Pfad:** `powerupsLayer.stepSim(dt)` + `powerupsLayer.render(pxToM(sim.playerX),
  pxToM(sim.playerZ), lights.lantern.position, tSec)` nach `billboards.update` — ohne
  Grants `mesh.count = 0` (PARK-Slots, kein Draw, Mock-Pfad unverändert).
- **Fremd-Touch (begründet):** `tests/render3d-hud-levelup-panel.test.ts` — die 2 Rohtext-
  Pins der Verkabelungs-Lane pinnten exakt die ersetzten Zeilen (`LEVELUP_BIND_*`,
  `drain(levelupFeed)`); Pins 1:1 auf die neue SSOT-Quelle umgezogen (`powerupsLayer.build.…`,
  `drain(levelupFanout)`), Semantik gepinnt statt gelockert. Eintrag in
  `/home/ai/games/.dispatch/requests.md` (2026-11-29).

## K2 — hint-Zeilen (Evolutionspfad) + Eingangsverkabelung (#22911, Commit c959589f)

- **hint-0/hint-1 (src/render3d/hud.ts, fremd — claim-frei laut claims.json, minimal
  angefasst, hier begründet):** `LevelupPanelFields.evoReady?: string[]` (Namen der
  bereiten Evolutionen); `levelupHintLines` (Spiegel `levelUpEvolutionHint` aus UI.ts,
  nur gelesen); `LEVELUP_PANEL_HINT_Y = 66` / `LEVELUP_PANEL_HINT_PITCH = 8`
  (v1-Positionen); vm `hints[]` + Anker-Boxen `hint-0`/`hint-1`; lantern-Text-Ops
  zentriert zwischen Untertitel und Karten. Ohne `evoReady`: keine Zeilen/Ops/Boxen —
  Demo-/Leer-Pfad bitgleich (Bestands-Pins unverändert grün).
- **Quelle der Namen (main.ts):** im **Ereignis-Moment** — der Fan-out berechnet bei
  `event.kind === SIM_EVENT.LEVEL_UP` VOR dem Layer-Grant `evolutionReadyList(
  powerupsLayer.build.weapons, .passives).map(e => e.name)` (je Ereignis EINMAL, keine
  Frame-Allokation; wie v1: Run-Zustand beim Level-Up, vor der Angebotsanwendung).
  Die Panel-Quelle hängt `focusIndex` (Fokus, Start 0, Reset je Ereignis) + `evoReady` an.
- **Eingangsverkabelung (main.ts):** `keydown` nur bei offenem Panel (`levelupFeed.open`)
  — `1-3` → `levelupFeed.pick(i)`, Pfeile → Fokus (modular), `Enter/Leer` →
  `levelupFeed.pick(fokus)`. Maus (Karten-Klick) folgt als eigene Karte (offener Punkt 3).

## K3 — Probe + Tests (#22912, Commit 03be6d16)

**Tests** `tests/render3d-levelup-anschluss.test.ts` (neu, 11/11): Fan-out (EIN drain →
Grant im Layer UND Ereignis im Feed), Panel-Offerten bitgleich `generateOffers` über die
build-SSOT und ≠ leere Besitz-Arrays, Rohtext-Pins (kein `LEVELUP_BIND_*` mehr, Fan-out,
Eingabe, hint-Erfassung im Ereignis-Moment VOR `layer.onSimEvent`), hint-vm/ops/Boxen
(Position 66/8, lantern, leer = keine Zeilen), `pick()`-Vertrag.

**Probe** `scripts/m11-levelup-anschluss-probe.mjs` (Browser, dist, `?sim=bind`, 1280×720,
kein flock): echtes `grantXp(9)` → Level 2 → Panel **85 ms** nach dem Grant (ereignis-
getrieben, Demo-Raster läge bei t ≥ 20 s); in-page-Vergleich gerenderte Karten ==
`generateOffers` über die build-SSOT (`__lf3d.levelup.expectedOffers`); Evolutionspfad
über die echte Layer-API (`applyOffer` frost 8 + hourglass 1, Debug-Inszenierung Muster
bosses.spawn) → Einzel-Level-Grants → nächstes echtes LEVEL_UP → hint-Zeile
**„EVOLUTION BEREIT: EWIGER WINTER"** aus dem echten Pfad (Erfassung vor dem Grant,
wie v1); Tastatur „2" schließt das Panel (`feed.pick`); `dropped === 0`.

| Gate | Ergebnis |
|---|---|
| Renderer | ANGLE, Mesa Intel(R) Graphics (RPL-S) — kein SwiftShader |
| JS-Fehler | 0 |
| Panel nach echtem Grant | 85 ms (< 10 s Tor) |
| Panel-Offerten == build-SSOT | true (vor + nach Evo-Pfad) |
| hint aus echtem Pfad | true (`EVOLUTION BEREIT: EWIGER WINTER`) |
| Eingabe pick schließt | true |
| Ring-Überlauf `dropped` | 0 |

Belege: `~/games/.evidence/m11-render3d-main-levelup-anschluss/` (probe.json + Shots);
Abnahme-Bilder in git: `shots/abnahme/m11-levelup-anschluss-panel-level2.png`,
`…-panel-hints-4x.png` (4x nearest, Sichtprüfung: hint-Zeile lantern zentriert, goldener
Fokus Karte 1).

**Build/Test-Stand (K3):** `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npm test`
414 Dateien / 4319 Tests grün.

## Karten

| Karte | Inhalt | Ergebnis |
|---|---|---|
| #22910 K1 | Ownership-Anschluss (build-SSOT + Fan-out) | b21f2451 |
| #22911 K2 | hint-Zeilen + Eingangsverkabelung | c959589f |
| #22912 K3 | Probe + Tests | 03be6d16 |
| #22913 K4 | Doku + Abschluss | dieser Commit |

## Offene Punkte

1. **Panel-Wahl treibt keinen Grant:** der Layer zieht den Grant ereignis-getrieben über
   SEINEN Angebots-Strom (SeededRng(POWERUP_OFFER_SEED), erstes Angebot — Bot/Autoplay-
   Referenzpfad); der Panel-Pick (`feed.pick`) schließt nur (Vertrag der Verkabelungs-
   Lane). Die Panel-Offerten nutzen `levelupOfferSeed(level)` — beide Ströme sind
   getrennt (dokumentierter Interim aus m11-render3d-simsource-levelup). Folge-Karte:
   Pick-Ergebnis an `applyOffer` binden (v1-Vertrag „Wahl bestimmt die Belohnung").
2. **Maus-Eingabe** (Karten-Klick, v1 pointerover/click) fehlt — Tastatur 1-3/Pfeile/
   Enter ist verkabelt; HUD-Canvas hat `pointerEvents: none`.
3. **Evo-Hint nach Evolution im selben Ereignis:** wendet der Layer als Grant direkt die
   Evolution an, ist der Pfad im Folgereignis verbraucht (hint leer) — die Erfassung im
   Ereignis-Moment zeigt den Pfad korrekt NUR im Ereignis, das ihn auslöste. Kosmetisch,
   beobachtet in der Probe (phoenix-Fall), kein Abnahme-Blocker.
4. **LV-/Timer-Zeile im HUD-Kern** bleibt `demoHudCoreState` (wie gehabt) — echter XP-/
   Level-Kern ist die eigene Lane m11-render3d-hud-bind.
