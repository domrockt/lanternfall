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

## K5 — Kontrolleure

**perf-check: PASS** (2026-11-29). Belege: Renderer-String iGPU RPL-S gültig (kein SwiftShader);
Draw-Calls 22–26 / 120, Tris 185 329–185 347 / 250 000 (§10-Korridor); K6-Worst-Case +6 Calls =
28 ≤ 120 (konstruktiv begrenzt: 1 Mesh-Eintrag je Boss-ID, geteilter Schatten-Instanz-Slot);
keine Allokationen im Frame (setLantern = Uniform-copy, syncMirror = Typed-Array-Zugriffe +
Scratch); Guard-Test 6/6. Boss-Beleg mit Calls im Frustum: after-uebersicht-Shot zeigt
`calls 26 tris 185347` (+4 ggü. Baseline 22/185329) mit Boss-Billboards im Bild.
Hinweis (nicht diese Lane, an m11-bosses-v2-integrate): `syncMirror` nutzt
`entries.find(...)` je Slot/Frame — index-map wäre sauber; K6-Diff berührt bosses.ts nicht.

**art-director Runde 1: FAIL** (gameentry 2 / nah 2 / uebersicht 3 / ufer 3). Muss-Punkte:
(1) Game-Entry liest als Tageswiese, (2) Gegner nativ nicht als Wolf/Slime/Crow lesbar,
(3) kein Spieler im Nah-Shot, (4) Totholz-Bäume als weiße Nebel-Silhouetten,
(5) Torbogen im Ufer-Shot ausgewaschen. Positiv gesehen: Laternenpfahl mit Warmkern,
Grab/Mooskissen/Mooskiesel als GLB, Wasser-/Ufer-Stimmung.

**Korrekturrunde (K2, commit `89d0c6ce`):**
- Muss 1: Moor-Ton-Nahband in `worldfield.ts` (Anfrage in `.dispatch/requests.md`; kein
  aktiver Claim — moor-palette done+gemerged) komprimiert die Splat-Luminanz jetzt auf die
  dunkle Moor-Ziel-Luminanz. Wert-Historie verbindlich: 0,55 → 71,26 / 0,75 → 68,49 /
  Mechanismus-Fix (Chroma-Basis lumaOut statt lumaSrc) → **63,65**. Fern-Pfad konstruktiv
  unberührt (moorW → 0 bei uMoorFar; overview-Kamera > 100 m; uebersicht 45,09 → 45,11,
  ufer 34,92 → 34,43 = nicht heller).
- **Kontext-Erkenntnis:** die gemergte dawn-cycle-Lane (K5, art-director PASS 4/5) hat
  night game **68,08** als akzeptierte Nacht-Baseline auf main — der Game-Entry-Shot liegt
  mit 63,65 darunter. NIGHT_EXPOSURE 0,85 ist SSOT (dawn-cycle-K2/K3-Tests pinnen Nacht
  bitgleich) — eine weitere Abdunklung über Exposure würde deren Abnahmevertrag brechen.
  Befund Ursache des verbleibenden Grün-Eindrucks: helles Gras-Albedo im Splat (uT3) plus
  fehlender Nah-Fog im Terrain-Shader (dist/200, während Props three-Fog 12–44 m haben) —
  lese „Nacht" in der Distanz, „Wiese" in der Nähe.
- Muss 2/3 (Gegner-Lesbarkeit, Spieler im Nah-Shot): Fixes liegen in fertigen, aber noch
  nicht gemergten Lanes — m11-render3d-bone-minsize (Sprite-Mindestgröße),
  m11-render3d-atlas-humanoid-classes (mehr echte Klassen), m11-render3d-hero-billboard
  (Spieler-Billboard), m11-render3d-player-light (sichtbare Laterne am SPIELER). Kein
  Doppelbau; Folgeabnahme nach deren Merge.
- Muss 4/5 (weiße Silhouetten/Auswaschung): Ursache Fog-Reichweite Prop-Materialien
  (three-Fog 12–44 m) vs. Terrain (dist/200) — lights.ts bei pending-merge player-light;
  diesmal nicht geändert, als offener Punkt gemeldet.

**art-director Runde 2: PASS (qualifiziert)** — gameentry 2 → **3,5**, nah 2 → **3**,
uebersicht 3, ufer 3 → **3,5**. Urteil: „Muss 1 (Lane-eigen) = erledigt und belegt. Muss
2/3/4/5 sauber auf die vier pending Merges delegiert. Kein Doppelbau." Zuordnung der
Rest-Mängel: Gegner-Lesbarkeit → m11-render3d-bone-minsize + atlas-humanoid-classes;
Spieler im Nah-Shot → m11-render3d-hero-billboard; Laterne am Spieler/Nah-Fog/weiße
Baum-Silhouetten/Torbogen-Auswaschung → m11-render3d-player-light (lights.ts, Fog 12–44 m
auf Props vs. Terrain dist/200). NIGHT_EXPOSURE-SSOT korrekt respektiert.
**Folgeabnahme-Pflicht:** finale Szenen-Abnahme (Noten ≥ 4 je Shot) wiederholen, sobald
hero-billboard + player-light + bone-minsize + atlas-humanoid-classes gemerged sind.
Übergabe-Idee (nicht Muss, mit player-light abstimmen — Doppelbau-Gefahr): per-Billboard-
Fog-Dämpfung in billboards.ts (Prop-/Gegner-Atlanten weniger Fog als Terrain).

## K6 — Boss-Billboards im Spiel-Entry (main.ts)

Verkabelung wie vom bosses.ts-Header versprochen: `loadBossTextures("/v2/bosses")` +
`BossBillboardLayer` beim Boot (nur bei gebundener Sim — Mock-Fallback hat keinen
BossMirror, kein Demo-Doppelbau), je Frame `setLantern` + `syncMirror(bindSource.bossView,
Laterne, tick)`. Probe-Beleg (scene-after.json bossHook): **loaded alle 6
(moor_queen/bone_lord/pale_shepherd/bell_golem/coven/hollow_king), failed [], 3 Bosse
gespawnt (Slots 0/1/3) → alive 3, visible 3** — im uebersicht-Shot sichtbar (warm glühender
Boss nahe dem Spieler-Zentrum). Keine Rezept-Claims: Austausch nur über public/v2/bosses/.


## Bilanz / Belege / offene Punkte

**Kontrolleure (K5, alle Urteile in den Karten-Notizen):**
- perf-check: **PASS** — Renderer-String iGPU RPL-S gültig; Draw-Calls 22–26/120, Tris
  185 329–185 347/250 000 (§10); K6-Worst-Case +6 Calls = 28 ≤ 120; keine Frame-Allokationen;
  Boss-Beleg mit Calls im Frustum (uebersicht-Shot `calls 26 tris 185347`).
- art-director: Runde 1 FAIL (2/2/3/3) → Korrekturrunde → **Runde 2 PASS (qualifiziert)**:
  gameentry 3,5 / nah 3 / uebersicht 3 / ufer 3,5. Lane-eigene Mängel erledigt und belegt;
  Rest auf pending Merges delegiert (bone-minsize, atlas-humanoid-classes, hero-billboard,
  player-light). **Folgeabnahme nach deren Merge = Pflicht** (Noten ≥ 4 je Shot).
- reviewer: **PASS** — Befunde umgesetzt (bossLoad-.catch gegen Crash bei defektem Atlas,
  Probe-mkdirSync in den Fehlerpfad, unstubAllGlobals, Kommentar präzisiert). Dispose-Lücke
  bossLayer = bewusste Proto-Entscheidung (wie props/billboards/details, Renderer-Lifetime =
  Page-Lifetime). Pre-existing, nicht lane-verursacht: fx-layer-Heap-Flake
  (tests/render3d-fx-layer.test.ts:298, isoliert grün, Datei zuletzt cb4c078 auf main).
- commit-gate: **PASS** — Scope je Karte, worldfield.ts-Anfrage belegt, tsc rc=0, Guard-Test
  6/6, Board in keinem Lane-Commit, Secret-Scan leer. Anmerkung: künftig Doku-Commits einer
  einzelnen Karte zuordnen.

**Belege:** `~/games/.evidence/m11-render3d-scene-abnahme/` (scene-before.json,
scene-after.json — iGPU „Mesa Intel(R) Graphics (RPL-S)“, lumaMean/Michelson/Near-White je
Shot, Atlas-/Props-/Boss-/Szenen-Status). Abnahme-Shots in git:
`shots/abnahme/m11-render3d-scene-abnahme-after-{gameentry,nah,uebersicht,ufer}.png`
(1280×720 nativ, Overlay lf3d-status, Game-Entry `?res=host&sim=bind`).

**Korridor-Tabelle (final, nach Korrektur):**

| Shot | lumaMean (Alt / Vorher → nach) | Michelson | Tor |
|---|---|---|---|
| gameentry (Pflicht Game-Entry) | 111,7 (Alt-FAIL) / 80,07 → **63,65** | 0,5987 | ≤ 110 ✓ ≥ 0,2198 ✓ |
| uebersicht | 45,08 → 45,11 | 0,4912 | nicht heller ✓ |
| nah | 76,04 → 64,86 | 0,4989 | — |
| ufer | 34,67 → 34,50 | 0,7391 | nicht heller ✓ |

**Offene Punkte / Folgeabnahmen (kein Doppelbau, alle gemeldet):**
1. Nach Merge von hero-billboard + player-light + bone-minsize + atlas-humanoid-classes:
   Szenen-Abnahme wiederholen (art-director ≥ 4 je Shot) — neue Karte im Board backlog.
2. Fog-Reichweiten-Inkonsistenz (Props three-Fog 12–44 m vs. Terrain dist/200) — lights.ts
   bei player-light; Idee per-Billboard-Fog-Dämpfung nur nach Abstimmung (Doppelbau-Gefahr).
3. NIGHT_EXPOSURE-SSOT 0,85 unverändert; verbleibender Grün-Rest = Gras-Albedo (uT3) im
   Splat + fehlender Nah-Fog im Terrain-Shader — Bedarf nur mit Begründung melden.
4. `syncMirror`-`entries.find` je Slot/Frame (bosses.ts, fremde Lane) — index-map-Idee an
   m11-bosses-v2-integrate übergeben (perf-check-Hinweis).
