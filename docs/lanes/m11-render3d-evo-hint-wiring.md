# Lane m11-render3d-evo-hint-wiring

**Auftrag:** Die Evo-Hint-Zone im v2-HUD ist stumm — `evolutionReady` erreicht das HUD nie
(Quelle: m11-render3d-hud-gesamt-abnahme, K3 Beobachtung 2 + AD-Restpunkt 2, dort Zeile 80–81 + 111).
Karten #25779–#25782. Bound: `src/ui/hud-core.ts` ist FREMD (SSOT, gepinnt) — nur die Quelle verdrahten.

## K1 — Vertragsanalyse (Belege)

### Was der Consumer (hud-core, FREMD, nur gelesen) erwartet
- `HudCoreState.evolutionReady?: EvoReadyItem[]` — **fehlt oder leer → keine Zeilen** (src/ui/hud-core.ts:165, Kommentar Zeile 164).
- `EvoReadyItem = { name: string }` (src/ui/hud-core.ts:252).
- `hudEvoHintLines(ready)` (src/ui/hud-core.ts:169): 0/undefined → `[]`; 1 → `["EVOLUTION BEREIT", "<NAME>"]`; ≥2 → `["EVOLUTION BEREIT (n)", "U.A. <NAME>"]`.
- Zone-Anker: `hudAnchorBoxes` → `"evo-hint"` (src/ui/hud-core.ts:139, Glyph-Breite aus `evoHintChars` Zeile 123).

### Draw-Pfad ist bereits verkabelt — nur die Zustandsquelle ist stumm
- `hudViewModel` liest `state.evolutionReady` → `vm.evoHint.lines` via `hudEvoHintLines` (src/ui/hud.ts:156–157).
- `hudOverlay.draw` zeichnet die Zeilen in die Zone (src/render3d/hud.ts:639–641).
- **Lücke:** `hudSource` in main.ts (src/render3d/main.ts:602) spreadet nur `demoHudCoreState` + `liveBossBannerFields`;
  `demoHudCoreState` setzt `evolutionReady` nicht (src/render3d/hud.ts:133–159) → Zone immer leer (Vision-Beleg: Shot m11-hud-gesamt-levelup-1280x720.png).

### Woher `evolutionReady` kommt (Produzent)
- **Kein Einzel-Ereignis, sondern ein abgeleiteter Build-Zustand:** `evolutionReadyList(weapons, passives)`
  (src/logic/evolution.ts:66, rein/deterministisch) — Basiswaffe Stufe ≥ 8 + passendes Powerup ≥ 1 + implementiert +
  Evolution noch nicht im Slot (`evolvableList`, Zeilen 39–53: `weapons.some(w => w.id === evo.id)` → übersprungen).
- Zustandsänderungen passieren über die Progressions-Kette: `SIM_EVENT.LEVEL_UP` (src/sim/events.ts:65) →
  `PowerupsLayer.consumeLevelUp` → `applyOfferToBuild` (src/render3d/powerups.ts:540/508) — derselbe Ring, den main.ts
  bereits drainiert (`levelupFanout`, main.ts:631). Muster grantXp: Ereignis → Build-Änderung → HUD.
- **Reset vertraglich:** `applyEvolution` ersetzt die Basiswaffe im Slot (src/sim/systems-progression.ts, „Evolution
  ersetzt die Basiswaffe im Slot", Stufe = maxLevel) → der Pfad fällt aus `evolvableList` heraus → Liste leer.
  **Kein erfundener Timeout, kein „IN 0S"-Ghost** (Briefing-Vorgabe): die Ableitung aus dem echten Build ist der Reset.
- v1-Präzedenz für die Ableitung mit Signatur-Cache (0 Frame-Allokation): src/scenes/UI.ts:1164–1186
  (`buildSig` aus `id:level`, Neuberechnung nur bei Änderung).

### Fazit (K2-Design)
1. **Bind-Pfad (?sim=bind):** `hudSource` ergänzt `evolutionReady` je Frame aus
   `evolutionReadyList(powerupsLayer.build.weapons, powerupsLayer.build.passives)` — Signatur-Cache
   (Muster UI.ts), Items `{name}`. Leere Liste ist vertraglich = Zone leer.
2. **Demo-Pfad (?mock=1):** `__lf3d.evoHint.set(names)/clear()`-Hook (Präzedenz grantXp, Debug-Inszenierung)
   setzt einen Demo-Override; ohne Setzen bleibt das Verhalten bitgleich (Zone leer).
   Im Bind-Pfad gewinnt die echte Build-SSOT — kein Vermischen, keine Ghost-Zustände.

## K2 — Verkabelung (Umsetzung)
- main.ts `hudSource` (Bind): `evolutionReady: evoReadyItems` mit `evoReadySig`-Cache
  (Signatur `id:level` über weapons+passives, Neuberechnung nur bei Änderung — 0 Allokation im stehenden Frame).
- main.ts Demo-Pfad: `demoEvolutionReady`-Override nur wenn gesetzt; sonst bitgleich alter Zustand.
- `__lf3d.evoHint`: `set(names: string[])`, `clear()`, `ready()` (Beleg-Hook für Probes; im Bind-Pfad die echte Liste).

## K3 — Probe
`scripts/m11-evo-hint-probe.mjs` (Muster m11-hud-gesamt-probe): ?sim=bind, iGPU, Renderer-String,
Zustände **aus** (frischer Run → Zone leer) / **an** (`__lf3d.levelup.applyOffer` ember Stufe 8 + `grantPowerup("tome",1)`
über die echte Progressions-API → Hint-Band sichtbar), Formate 960×540 + 1280×720,
Kontrast-Gate ≥ 3.0 gegen gemessene Backdrop-Luminanz (Methodik m10-menu-contrast/hud-gesamt).
Belege: `~/games/.evidence/m11-render3d-evo-hint-wiring/`, Abnahme-Shots: `shots/abnahme/m11-evo-hint-<zustand>-<format>.png`.

## K4 — Ergebnis
(nach Umsetzung)

## Offene Punkte / Blockaden
(noch keine)
