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

(Zeilen hier werden je Karten-Fortschritt ergänzt.)
