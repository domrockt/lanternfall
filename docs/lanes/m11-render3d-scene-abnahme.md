# Lane m11-render3d-scene-abnahme — Szenen-Abnahme Moor-Nacht (2026-11-29)

Owner: env-artist (Theo) für Licht-Stimmung + Szene-Inhalt, engine-dev (Mika) für Instancing-/Bind-Fragen.
Kontrolle: art-director (NEUE harte v2-Kriterien), perf-check (§10-Budget, iGPU-Renderer-String Pflicht).
Karten: #18112 (K1) … #18117 (K6), reservierter Block #18112–#18131.

## K1 — Befund: Alt-Abnahmen NICHT BESTANDEN (Vorher-Referenz)

Die beiden art-director-Abnahmen der Szenen-Optik waren zu milde und gelten als **NICHT BESTANDEN**
(Claude-KORREKTUR 2026-11-29 03:40Z, Argus-Sichtung 03:37Z per Vision):

| Alt-Shot (in git) | Befund |
|---|---|
| `shots/abnahme/m11-render3d-post-grade-after-game.png` (PASS 4 — widerufen) | **Helle grüne TAGESWIESE** (lumaMean(game, mit Post) 111,7 > Korridor 110), KEINE erkennbaren Requisiten (nur dunkle Punkte), KEINE Lichtwirkung (keine Laterne, kein Mondlicht-Schattenwurf, kein Nebel). |
| `shots/abnahme/m11-render3d-lighting-mood-after-nah-1280x720.png` (PASS 4/5 — widerufen) | Derselbe Tageswiesen-Eindruck im Nah-Shot; Alt-Abnahme damit hinfällig. |

Nachtrag Argus 04:2xZ (nach Merge night-exposure `4321de14`, Kontroll-Shots `ea8cd835`):
- `shots/abnahme/m11-render3d-night-exposure-after-fern-1x.png` — dunkle Nacht-Palette, zentrale
  Lichtzone, nichts geclippt → Exposure-Korridor im **Probe-/Fern-Pfad** wirksam.
- `shots/abnahme/m11-render3d-night-exposure-after-game-2x.png` (**aktueller Vorher-Stand**,
  ersetzt die beiden Alt-Shots als Vergleichsbasis) — **weiterhin helle grüne TAGESWIESE**, gleiche
  Overlay-Zeile wie der Fern-Shot (`sim 300 enemies`, `calls 12`).

**Entkräftet** (Argus 03:37Z): „Gegner werden nicht gerendert" — die Gegner-Billboards SIND
gerendert (8–12 sichtbar im Ausschnitt; „sim 300/500 enemies" ist die Sim-Zahl, der Kamera-Ausschnitt
erklärt die Differenz). Das Problem ist die **Szene selbst** (Tag-Testfeld statt Moor-Nacht-Spiel-
Szene), nicht der Billboard-Pfad.

### Ursachen-Befund (Quell-Lektüre, Alt-Probe-Skripte nur gelesen — nicht geändert)

1. **Requisiten fehlen, weil die GLBs 404en**: `PropFieldGltf` lädt `/v2/props/<rezept>.glb`
   (propsGltf.ts, PROP_BASE_URL). In den Alt-Shot-Läufen (night-probe-Muster ohne Route-Interception)
   schlagen alle Ladungen fehl (`propsStatus.failed: moor-baum-totholz/moor-laternenpfahl/
   ruinen-grab/ruinen-torbogen: HTTP 404`, Beleg ~/games/.evidence/m11-render3d-night-exposure/
   night-after.json) → Low-Poly-Fallback-Klötze bzw. „dunkle Punkte". Die Schmiede-GLBs existieren
   (~/games/.assetforge/done/…): moor-mooskiesel, moor-leuchtpilz, moor-mooskissen, ruinen-grab,
   moor-baum-totholz, moor-laternenpfahl u. a. — sie müssen im Abnahme-Lauf WIE im
   m11-render3d-light-probe.mjs per Route-Interception serviert werden.
   (Lane m11-render3d-props-dist-404 fixt den dist-Pfad — done, Merge steht noch aus.)
2. **Exposure-Korridor nur im Metric-Sinn wirksam**: night-exposure senkt game auf lumaMean 109,47
   (≤ 110 — knapp), aber nur als uniforme ×0,85-Multiplikation im Luminanz-Gate. Der FarbTON des
   Nah-Bodens bleibt Tageswiesen-Grün (moor-palette ist luminanzehaltend). Helligkeits-Hebel sind
   dieser Lane VERBOTEN (Exposure/Tag-Nacht = post.ts/daynight.ts → Lane m11-render3d-dawn-cycle
   läuft; materials.ts → m11-render3d-player-light, done, Merge steht aus).
3. **Gegner-Atlanten sind korrekt verdrahtet** (billboards.ts: kombiniertes Atlas-Bake,
   Klassen wolf/slime/crow aus assets/recipes/enemies/, Alpha-Test, Toon-Licht mit Laterne-Mix).
   Der Shot-Nachweis „aus Atlas-Textur" (Status `baked:true`, `real` nicht leer) fehlte bislang in
   den Abnahme-JSONs — K3/K4 liefern ihn.
4. **Bosse sind nie im Spiel-Entry gerendert**: bosses.ts (m11-bosses-v2-integrate) hat nur einen
   Probe-Entry (`bootBossesProbe`), der Header verspricht „Verkabelung in main.ts folgt" — K6.

### Offene Punkte / Übergaben (kein Doppelbau)

- **Laterne sichtbar am Spieler** (Glow-Sprite + Körper + PointLight 4,5/15/1,6 + Material-Reaktion
  `applyLanternReaction`): Lane **m11-render3d-player-light** (done, Merge ausstehend). Diese Lane
  nutzt/prüft die Wirkung erst NACH deren Merge; bis dahin bleibt die warme Laterne im Terrain-
  Shader (lanternTerm in worldfield.ts TOON_HEAD) die sichtbare Wirkung.
- **Gegner-Atlas humanoid-16/coven**: Lane m11-render3d-atlas-humanoid-classes (done, Merge
  ausstehend). Bestand dieser Lane = bereits produzierte Typen (wolf/slime/crow); humanoid/coven
  sind KEIN Blocker (Folgeabnahme nach Merge).
- **dist-Props** (/v2/props in dist): Lane m11-render3d-props-dist-404 (done, Merge ausstehend) —
  bis dahin serviert das Probe-Skript die GLBs per Route-Interception (Muster light-probe).
- **Exposure/Tag-Nacht-Kurve**: post.ts/daynight.ts → m11-render3d-dawn-cycle (läuft). Falls der
  Nacht-Korridor im Game-Entry danach immer noch nicht belegbar ist: eigener Commit NACH deren
  lane-done (Bedarf in ~/games/.dispatch/requests.md gemeldet).

## K2 — Szene Moor-Nacht (Dom-Latte 21:50Z, Wuensche von Dom.md Punkte 1/3/5)

**Befund (Vorher-Messung, `~/games/.evidence/m11-render3d-scene-abnahme/scene-before.json`,
iGPU „Mesa Intel(R) Graphics (RPL-S)"):** Die Szene ist auf dem Stand nach moor-palette
bereits Moor-Nacht — der Game-Entry-Shot misst lumaMean 80,07 (≤ 110) / Michelson 0,7147.
Die Alt-Shots (111,7) entstanden VOR dem moor-palette-Merge: deren „Tageswiese" ist auf
aktuellem main behoben (Farbton-Hebel moor-palette, Helligkeits-Hebel blieben unangetastet).

**Umsetzung ohne Doppelbau:**
- **Requisiten** (Pilz = Pilz, Stein = Stein, Grab = Grab, Torbogen, Baum, Laternenpfahl):
  die Schmiede-GLBs existieren, wurden in den Alt-Shot-Läufen aber nie serviert (404 →
  Fallback-Klötze, Befund K1). Das Probe-Skript serviert sie per Route-Interception
  (Muster m11-render3d-light-probe.mjs). Ergebnis propsStatus: **51 GLB-Instanzen, 0 failed**
  (moor-mooskissen 6×, moor-leuchtpilz 9×, moor-mooskiesel 5×, ruinen-grab 7×, baum 14×,
  laternenpfahl 10×) + Fallback nur für ruin_fence/ruin_wall (kein Einzel-GLB im Budget).
- **Dunkler Boden / Material-Reaktion**: materials.ts NICHT angefasst (Claim
  m11-render3d-player-light). Die Boden-Reaktion auf die Laterne (`applyLanternReaction`)
  und die sichtbare Laternen-Quelle am SPIELER kommen mit deren Merge — bis dahin ist die
  warme Lichtwirkung im Bild über die Terrain-lanternTerm-Beleuchtung und die 6 flackernden
  Laternenpfahl-Akzentlichter sichtbar (im gameentry-/ufer-Shot klar erkennbar).
  **Offener Punkt:** Nach Merge von player-light erneut im Game-Entry prüfen (Folgeabnahme).
- **Kühles Mondlicht + Nebel**: LightsRig (moon paleMist 0,9, Schatten an; Nebel fog/mist)
  wirkt — im uebersicht-/ufer-Shot mit Nebelschwaden und dunklem Wasser erkennbar.

**Korridor-Bewertung fern (relativ):** ufer 34,67 (before) → 34,92 (after), uebersicht
45,08 → 45,09 — nicht heller als die Vorher-Baseline auf diesem Pin (Kriterium erfüllt;
der absolute Alt-Korridor fern ≥ 55 stammt aus dem Stand vor lighting-mood und bleibt
unerreichbar ohne Helligkeits-Hebel — Befund moor-palette 04:3xZ, Neubaseline angemeldet).

## K3 — Gegner-Billboards aus den Schmiede-Atlanten

**Kein Code-Edit nötig** (und billboards.ts/sprites.ts blieben unberührt — Claim
atlas-humanoid-classes, Merge steht aus): der Ladepfad ist verkabelt, der Probe-Beleg fehlte
bislang nur. Beleg scene-after.json: Atlas-Status **baked: true, real: [wolf, slime, crow],
fallback: []** (kein Farbquadrat-Platzhalter im Shot), Billboard-Instanzen 1024 (Sim-Zahl,
Kamera-Ausschnitt zeigt die sichtbare Teilmenge). Sichtbare Gegner in nah/gameentry/uebersicht.
Humanoide/coven: KEIN Blocker (Folgeabnahme nach Merge atlas-humanoid-classes).

## K4 — Probe + Nacht-Korridor (Vorher/Nachher)

Skript `scripts/m11-render3d-scene-probe.mjs` (Muster light-probe/night-probe — gelesen,
nicht geändert): ECHTER Game-Entry-Pfad `render3d/index.html?res=host&sim=bind`
(createRenderer, Overlay `render3d sight | sim REAL (bound, seed=90210) | 1024 enemies |
calls 23 tris 185331`), native Auflösung 1280×720 1:1, 4 Shots (gameentry/nah/uebersicht/ufer)
+ lumaMean/Michelson/Near-White je Shot + Atlas-/Props-/Boss-/Renderer-Status.

| Shot | lumaMean vor→nach | Michelson nach | Tor |
|---|---|---|---|
| gameentry (Game-Entry, Pflicht) | 80,07 → **80,10** | **0,7129** | ≤ 110 ✓ / ≥ 0,2198 ✓ |
| uebersicht | 45,08 → 45,09 | 0,4914 | nicht heller ✓ |
| nah (closeup) | 76,04 → 80,11 | 0,6800 | — |
| ufer | 34,67 → 34,92 | 0,7871 | nicht heller ✓ |

Near-White 0,02 % (≤ 4,16) überall. Renderer-String im JSON (iGPU RPL-S, kein SwiftShader).
Guard-Test `tests/render3d-scene-abnahme.test.ts` 6/6: Nacht-Lichter an, Gegner-Instanzen
> 0, Requisiten-Instanzen > 0, GLB-Bindungen, Boss-Atlanten im Repo.

## K6 — Boss-Billboards im Spiel-Entry (main.ts)

Verkabelung wie vom bosses.ts-Header versprochen: `loadBossTextures("/v2/bosses")` +
`BossBillboardLayer` beim Boot (nur bei gebundener Sim — Mock-Fallback hat keinen
BossMirror, kein Demo-Doppelbau), je Frame `setLantern` + `syncMirror(bindSource.bossView,
Laterne, tick)`. Probe-Beleg (scene-after.json bossHook): **loaded alle 6
(moor_queen/bone_lord/pale_shepherd/bell_golem/coven/hollow_king), failed [], 3 Bosse
gespawnt (Slots 0/1/3) → alive 3, visible 3** — im uebersicht-Shot sichtbar (warm glühender
Boss nahe dem Spieler-Zentrum). Keine Rezept-Claims: Austausch nur über public/v2/bosses/.

