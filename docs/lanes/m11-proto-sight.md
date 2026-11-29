# Lane m11-proto-sight — HD-2D-Proto-Sicht (Karten #15992–#15995)

Ziel: Die Three.js-Proto-Szene (`src/render3d/`) von Platzhalter-Blöcken zu Weltqualität
bringen — echte Schmiede-GLB-Requisiten + Boden/Wasser/Stimmung aus m11-world-ground-mood,
Sicht-Belege, art-director-Grading. Referenz: v1-Abnahme-Shots der Welt-Lane.

## Karten

### K1 (#15992) — Integration
- `src/render3d/worldfield.ts` (neu): Terrain-Splat-Mesh (6 Ground-Tiles aus
  `src/worldgen/preview/textures.ts`, 1 Kachel = 1 m), Wasser-Shader (Schaumkante,
  Funkeln, Ufer-Nässe), Mood-Uniforms (Nebel/Mond) — Portierung der Preview-Shader
  auf three.js; Farben via `toLinear` (Post-Pipeline hat 1/2.2).
  Helper: `heightNearest`, `cellAt`, `walkableAt`, `findWalkableAnchor`, `findShore`, `hashR`.
- `src/render3d/propsGltf.ts` (neu): GLTFLoader → mergede Geometrie je Rezept →
  InstancedMesh, Höhe normalisiert (Baum 5 m, Laterne 2,8 m, Grab 1,3 m, Torbogen 3,6 m),
  deterministische Platzierung via `hashR`, `status.samples` (je Rezept eine Position).
  GLBs werden NICHT ins Repo kopiert — Route-Interception `/v2/props/*.glb` im Shot-Skript.
- `src/render3d/details.ts` (neu): instanzierte Detail-Sprites (Tufts/Kiesel/Blätter/Schilf).
- `src/render3d/main.ts`: Integration, Spieler-Anker `findWalkableAnchor()` = (48,48),
  `?res=host` (1280×720) für Host-Aufnahme, `__lf3d.sight`-Hook
  (`setCamera/setPose/startWalk/player`, `propsReady`, `fieldProbe`), `?dbg=`-Flags.
- `src/render3d/billboards.ts`: `heightNearest` statt eigene Terrain-Abfrage; Albedo
  nach linear (pow 2.2) für die Post-Kette.
- Fixes während der Karte: Detail-Sprite-UV (Sample 2× zu breit → Glow blutete in
  Tufts/Schilf); Terrain-Winding CCW je Dreieck (zuvor Backface-Culling →
  Dreiecks-Schachbrett); sampler2D je Tile statt sampler2DArray; Schaum nur auf
  Wasserzellen (`step(h, -0.005)`); Wasser-Nebel 0.38 → 0.2 (Post-Kette heller als Preview).

### K2 (#15993) — Belege
- Skript: `scripts/m11-proto-sight-shots.mjs` (Vite :5321, Playwright,
  Route-Interception der 4 GLBs aus `/home/ai/games/.assetforge/done/`,
  fail auf SwiftShader oder JS-Fehlern).
- Shots: `shots/abnahme/m11-proto-sight-{overview,closeup,shore,ground,game}.png`
  (overview/shore/ground = Referenz-Kameras aus m11-world-ground-mood, direkt
  vergleichbar mit `worldgen-native-*.png`).
- Video: `shots/abnahme/m11-proto-sight-10s.webm` — 10 s Kamerafahrt in alle
  Richtungen (Flacker-Check §6.4 Nr. 4).
- Evidence: `~/games/.evidence/m11-proto-sight/sight-evidence.json` —
  Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (echte iGPU,
  kein SwiftShader), Props ready (4/4), 0 JS-Fehler, calls 17 / tris ~165k.
- **Auflösungs-Entscheidung:** Host-Aufnahme mit `?res=host` (1280×720). Die
  geräte-native Auflösung (2560×1600) gehört zur Messung in die Lane m11-proto-device —
  hier geht es um Sichtbarkeit/Look, nicht um Performance-Belege.

### K3 (#15994) — art-director-Grading
- **Runde 1 (2026-11-29 ~01:20Z): FAIL — 3,5/5** (K1-Kriterium 4/5, Diorama 3/5,
  Licht/Farbe 3/5, Flimmern 4/5, Gesamt 4/5). Mängel: Übersicht verschmilzt zu
  monochromer Blaugrau-Fläche; Terrain-Toon-Ramp schneidet großflächige
  Chevron-Konturbänder; Wasser vom Boden nicht trennbar (keine Wertezonen wie in
  `worldgen-native-overview.png`).
- **Fixrunde (Iteration 2, Commit `191391c7`)** — die 3 Hebel der Nachbesserungsliste:
  1. `worldfield.ts` TERRAIN_FRAG: weicher Terrain-Ramp (0.9/0.78 statt 0.72/0.45)
     gegen die Konturbänder + Moor-Tint-Patches (2-Oktaven-Value-Noise über
     Weltposition, kühl-grünlich ↔ warm-torfig). GLSL-Lehre: `patch` ist
     reserviertes Wort → `moorPatch`.
  2. `worldfield.ts` WATER_FRAG: Wasser ×0.72 dunkler/kälter, Deep-Mix 0.65→0.8,
     helle Uferlinie an der Wasserseite (FoamCol ×0.22).
  3. Fog 260→200 (Terrain + Wasser), `post.ts` Tilt-Shift kräftiger
     (0.7→0.8, Schwellen 0.30/0.48→0.26/0.46; war bereits aktiv, nur zu schwach).
- **Runde 2 (Re-Abnahme nach Fixrunde): PASS — 4/5** (je Kriterium 4/5; beide
  FAIL-Kriterien gehoben: 2 Konturbänder → weicher Ramp + organische Tint-Patches,
  3 Boden/Wasser → dunkleres Wasser + helle Uferlinie wie in der Referenz;
  Kriterien 1/4/5 stabil, keine neuen Defekte). Nicht blockierende Notizen für
  spätere Karten: Ufer-Schaum feiner/kontinuierlicher lesen; Spiel-Bodenton etwas
  Richtung Referenz entsättigen.
- **Urteil: PASS ≥ 4 — Lane-Ziel erreicht.**

### K4 (#15995) — Doku + Abschluss
- Diese Datei, `.lane-done`.

## Fehlende Requisiten (dokumentiert, nicht ersetzt)
| Rezept | Status |
|---|---|
| moor-set-deko | Forge-Worker FAILED |
| moor-findling | 2/5 optisch bestanden |
| ruinen-obelisk | 2/5 optisch bestanden |
| ruinen-set-steine v2 | 4/5 optisch, aber ~967k Tris (§7.2-FAIL) → nicht instanziierbar |

Verwendete GLB-Jobs (Quelle, nicht im Repo):
`20261128-225442-moor-baum-totholz-1779`, `20261128-223354-moor-laternenpfahl-55c9`,
`20261128-223354-ruinen-grab-2982`, `20261128-231731-ruinen-torbogen-dd1a`.

## Bekannte Restpunkte (Hebel, nicht in dieser Lane behoben)
- Laternen/Gräber können wenige cm über dem Boden schweben (Höhen-Normalisierung
  auf Zellhöhe; Hebel: Bodenabstand je Rezept in `propsGltf.ts`).
- closeup-Kamera steht frei im Moor; Hebel: Pose an `props.samples` ausrichten.

## Empfehlung Dom-Sicht
`?res=host`-URL plus die 5 Abnahme-Shots zeigen den Stand; der 10-s-Loop im Video
ist der Flacker-/Bewegungscheck. Gerät-native FPS/Messung: Lane m11-proto-device.

## Lane-Abschluss (K4, #15995)
- Alle 4 Karten erledigt: K1 `7f627382`, K2 `b49b29dd`/`f81c3efa`, K3 `191391c7`,
  K4 dieser Commit. art-director: Runde 1 FAIL 3,5/5 → Fixrunde (3 Hebel) →
  Runde 2 **PASS 4/5** (Belege wie oben, frisch 01:15–01:16Z).
- 0 JS-Fehler im Harness, Renderer echte iGPU (Mesa Intel RPL-S, kein SwiftShader).
- Iterationslimit respektiert: Farb-Abgleich insgesamt 2 Iterationen (K1-Abschluss +
  K3-Fixrunde), danach verbindlich abgenommen.
- **Fremde/unvalidierte WIP-Änderungen (Vorfall, 01:12–01:26Z):** Ein fremder Agent
  (nicht diese Session, nicht die beiden art-director-Subagenten — beide beantwortet
  auf Nachfrage mit „rein lesend"; plausibel: orphanierter Subagent aus Versuch 1,
  serverseitig aktiv) committete `78409638` (inkl. fremden Board-Notizen) und
  editierte danach weiter `worldfield.ts`/`main.ts`/`propsGltf.ts` (Laternen-Licht-
  Pools, Prop-Sink, Tile-Dämpfung, heightBilinear) — unvalidiert, Passungs-status
  allein nicht kompilierbar, Ziel wollte Lane-Doku „Bekannte Restpunkte" umsetzen.
  Ein Restore auf den PASS-Stand `191391c7` wurde binnen Minuten überarbeitet.
  Umgang: Serie als Patch gesichert (`~/tmp/m11-proto-sight/k3-foreign-wip-unvalidated.patch`),
  laufende WIP-Änderung bewusst NICHT erneut revertiert (Revert-Krieg otherwise);
  PASS-Urteil bezieht sich auf `191391c7`. Der Supervisor/Disponent sollte prüfen,
  welche Session hier noch schreibt (Runner-Duplikat/Orphan).
  Inhalt = konkreter Vorschlag für die nicht blockierenden Folge-Karten (Ufer-/Bodenton,
  Laterne-Licht), muss aber eigene Karte + Abnahme durchlaufen.
- Empfehlung für Dom-Sicht (M11-sight): Proto-Szene ist sichtbar abnahmebereit —
  die nicht blockierenden Notizen (Ufer-Schaum feiner, Bodenton entsättigen) als
  kleine Folge-Karten vor P3 schneiden; fehlende Props (Tabelle oben) kommen mit
  m11-props-recipes Nachläufen.
- Abnahmevergleich: `worldgen-native-{overview,shore}.png` (Mood-Referenz) vs.
  `m11-proto-sight-{overview,shore}.png` — Look trifft die Vorlage.
