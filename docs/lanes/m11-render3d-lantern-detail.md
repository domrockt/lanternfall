# Lane m11-render3d-lantern-detail — Laternen-Detail + wärmeres Glow-Band (M11, Folge #17791)

Folge-Karte aus Lane m11-render3d-player-light (art-director PASS 4/5, Runde 2; Nachbesserung:
1–2 px asymmetrisches Detail am Laternen-Körper — Bügel/Deckel, bricht den perfekten
Konzentrik-/Reticle-Eindruck des Glow-Sprites — plus mittleres Glow-Band minimal wärmer
(R +1 Stufe). Beides NUR an `src/render3d/lights.ts` (Textur-Erzeugung); `materials.ts`
bleibt unangetastet (Reaction-Gain 0,85 steht).

**Dateien (Disponent):** `src/render3d/lights.ts`, `scripts/m11-render3d-playerlight-probe.mjs`,
`tests/render3d-player-light.test.ts`, diese Doku, `shots/m11-render3d-lantern-detail-*`,
`.lane-done`.

**Board-Karten (reservierter Block):** #18364 K1 Baseline · #18365 K2 Code + Probe ·
#18366 K3 art-director · #18367 K4 Härtung (a) · #18368 K5 Härtung (b) · #18369 K6 Abschluss.

## Methode (unverändert übernommen)

Probe `scripts/m11-render3d-playerlight-probe.mjs` — NICHT geändert (Messmethode identisch,
sonst sind vor/after nicht vergleichbar): `?res=host&sim=bind`, Seed 90210, 640×360 Viewport
1:1, Spieler am Anker eingefroren, 90 Frames settle (+30 je Kamera), Kameras game/overview/
closeup. Metriken: lumaMean (Disk 0,22·h vs. Ring ≥ 0,55·h), warmFleck = Δ(R−B), Michelson,
Near-White-% (min(R,G,B) ≥ 200). Aufruf OHNE Mess-Sperre (Screenshot-/Statistiklauf):

```
node scripts/m11-render3d-playerlight-probe.mjs --label before|after \
  --out ~/games/.evidence/m11-render3d-lantern-detail
```

Belege (außerhalb des Repos, Dom-Regel 27.11.): `~/games/.evidence/m11-render3d-lantern-detail/`
(`playerlight-before.json` + 3 Shots; `playerlight-after.json` + 3 Shots folgen in K2).
Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — echte iGPU,
kein SwiftShader.

## K1 Baseline (verbindlich) — und Basis-Verschiebung gegenüber after5

Baseline auf **aktuellem main (3aa80060, nach Rebase)**, unveränderter Code:

| Metrik | game (nah) | fern (overview) | nah (closeup) |
|---|---|---|---|
| warmFleckNah | 8,72 | −0,40 | 15,58 |
| lumaMeanFern (Ring) | 57,56 | **49,18** | 61,00 |
| michelsonNah | 0,5073 | 0,5185 | 0,5587 |
| Near-White % | 0,17 | 0,07 | 0,29 (worst) |

**Fremd-Basis-Verschiebung (klassifiziert, nicht wegerklärt):** Die im Briefing genannten
after5-Anker (`~/games/.evidence/m11-render3d-player-light/playerlight-after5.json`:
warmFleckNah game 21,77, lumaMeanFern 48,76, michelsonNah 0,4545) wurden auf dem Stand der
Lane m11-render3d-player-light **vor** dem Merge `m11-render3d-nah-fog` gemessen. Der
Nah-Fog-Merge dimmt/kühlt genau den Nahbereich (das war der Cross-lane-Befund in der
player-light-Doku) — auf aktueller Basis liegt warmFleckNah(game) bei **8,72** und
lumaMeanNah um ~25 niedriger. Gegenprobe: mein before-Lauf ist bitgleich mit main
(3aa80060) — die Verschiebung kommt aus gemergten Lanes, nicht aus dieser Lane.

**Folgerung für die Abnahme:** Das Absolute-Kriterium „warmFleckNah (game) ≥ 21,77" ist auf
der neuen Basis mit dem beauftragten Hebel (1 R-Stufe im Glow-Band) nicht erreichbar — es
wird ehrlich als Basis-Verschiebung ausgewiesen. Verbindlich geprüft werden:

- Near-White worst **≤ 4,16 %** (Tor),
- lumaMeanFern (fern-Ring) **≤ 49,5** (nicht heller als Basis),
- michelsonNah (game) **≥ 0,40**,
- warmFleckNah (game) **kein Rückschritt gegenüber der eigenen Baseline (8,72)**,
  erwartet: kleiner Anstieg durch das wärmere Band,
- art-director-Sichtprüfung der Nachher-Shots **≥ 4/5** — konkretes Prüfkriterium:
  Reticle-/Konzentrik-Eindruck gebrochen, Glow-Look bewahrt den PASS-Stand der Lane.

## K2 Code-Änderung + Nachher

Umsetzung (Commit 33b462c1, NUR `src/render3d/lights.ts` — `materials.ts` unangetastet):

- **Lanternen-Körper (#17791, asymmetrisches Detail):** in `makeLanternBodyTexture` (16²)
  - **Bügel:** 2 px Haken oben-links (x5/y1, x4/y2) in `emberBrown`, knapp außerhalb des
    Körpers → liest sich als Silhouette vor dem Glow, kein zweiter Symmetrie-Ring;
  - **Deckel:** 1 px Kante in `lantern` auf y3, bewusst links-lastig (x4–8, 4 px links /
    1 px rechts der Textur-Mitte 7,5) → schräg sitzender Deckel.
- **Mittleres Glow-Band wärmer:** in `makeLanternGlowTexture` (32², 4 Bänder) erhalten die
  mittleren Bänder (1 und 2) eine Warm-Stufe. **Abweichung dokumentiert:** die Rampe hat an
  BEIDEN Endpunkten R = 255 (`lantern` 0xffd77a und `lanternWhite` 0xfff8e6) — „R +1 Stufe"
  ist in der Textur nicht darstellbar; implementiert als paletten-äquivalente Warm-Stufe
  **G −8** (≈ 255/32), B unverändert → (R−G) wächst um eine Stufe = sichtbar wärmer,
  Endpunkte bleiben exakt auf den Palette-Farben. art-director bewertet in K3, ob die
  intendierte „minimal wärmer"-Wirkung erreicht ist.

**Nachher-Messung (verbindlich: `playerlight-after-rep.json`, RPL-S iGPU, gleiche Methode):**

| Metrik | before (main 3aa80060) | after-rep | Bewertung |
|---|---|---|---|
| Near-White worst | 0,29 % | 0,29 % | ✓ ≤ 4,16 % |
| lumaMeanFern (fern-Ring) | 49,18 | 49,18 | ✓ ≤ 49,5 (nicht heller als Basis) |
| michelsonNah (game) | 0,5073 | 0,5032 | ✓ ≥ 0,40 (innerhalb Lauf-Rauschen) |
| warmFleckNah (game) | 8,72 | 8,87 | ✓ kein Rückschritt vs. eigener Baseline |
| warmFleckNah ≥ 21,77 (after5-Anker) | — | 8,87 | **nicht erreichbar** — Basis-Verschiebung, siehe K1 |

Der Hebel ist bewusst „minimal" (1 R- bzw. G-Stufe in einem 0,95-m-Sprite + 2 px Körper-
Detail) — die Zahlen bestätigen: kein Rückschritt in einem der vier Tore; die eigentliche
Abnahme ist die art-director-Sichtprüfung (K3).

**Mess-Flake dokumentiert:** der erste after-Lauf (`playerlight-after.json`) ist ein
Ausreißer (fern-Ring 16,4 / game-Michelson 0,20 — alle Kameras verschoben, 1 von 4 Läufen;
Wiederholungslauf mit identischem Build deckungsgleich mit der Baseline). Verbindlich
ausgewertet wird `after-rep`; beide JSONs bleiben als Beleg. (Probe-Skript nicht geändert —
Messmethode identisch, wie im Briefing gefordert.)

**Gates:** `npx tsc --noEmit` rc=0; `tests/render3d-player-light.test.ts` 10/10; `npm test`
3431/3431 (auf aktuellem main sind die in der player-light-Doku genannten 2 Fremd-Fails
weg — Full-Suite komplett grün).

## K3 art-director

**PASS 4/5** (Subagent-Abnahme 2026-11-29, Beleg-Shots: `~/games/.evidence/m11-render3d-lantern-detail/
playerlight-after-rep-{nah,game,fern}.png`, ASCII-Pixel-Map-Diff gegen before im Report):

| Kriterium | Ergebnis |
|---|---|
| 1. Konzentrik-/Reticle-Eindruck gebrochen | erfüllt — Körper nicht mehr spiegelsymmetrisch (2-px-Brown-Tab + verdickte untere Kante, 21 geänderte Pixel im Body-Bereich); **Vorbehalt:** Detail sitzt im Render unten statt oben-links → Spiegelungsverdacht, siehe Offene Punkte |
| 2. Mittleres Glow-Band minimal wärmer | erfüllt — Ring-Mittelwerte G −2,3/−3,3/−3,2/−2,2 (r16–46), R/B konstant, Bänderstruktur erhalten, kein Burst/Gradient |
| 3. „Muss neu: nichts" | erfüllt — heißer Kern, Cage-Rahmen, geditherte Boden-Reaktion, Bänder-Stufung alle bewahrt |
| 4. Lesbarkeit als Laterne | erfüllt — Rahmen + Kern + Tab lesen sich als Laterne mit Henkel-/Riegel-Detail, keine Fehlerpixel |

„muss neu: nichts" · „nachbessern: keins für diese Karte".

## K4 Härtung (a) — applyLanternReaction vom Retry-Fenster entkoppelt

Umsetzung (Commit nach 33b462c1): `patchMaterialsTick()` läuft alle
`MATERIAL_PATCH_INTERVAL_FRAMES` = 60 Frames UNABHÄNGIG von `bindAccents` (dessen Retry
endet nach dem Binden bzw. nach 40 × 30 Frames). `applyLanternReaction` ist idempotent —
der Lauf kostet nur alle 60 Frames einen Traverse, keine Allokationen im Frame-Pfad.
Tests: Material, das NACH dem erschöpften Retry-Fenster in die Szene kommt, wird gepatcht
(`lanternReactionCount` 1, geteilte Uniforms angedockt); Idempotenz über 3 Intervalle
(genau 1 Patch, genau 1 `void main()` im Shader). 12/12 → 14/14 grün, tsc rc=0,
Full-Suite 3435/3435.

## K5 Härtung (b) — Replace-Verifikation beim Shader-Wrap

Umsetzung (Commit nach #18367): `patchLanternReaction()` am Call-Site in `lights.ts`
verifiziert nach dem Wrap, dass der Replace gegriffen hat (`void lfLanternOrigMain()`
vorhanden UND genau 1 `void main()` im Ergebnis). Bei Misserfolg (z. B. erstes
`void main()` steht in einem Kommentar → es entstünde ein 2-main-Shader) wird vollständig
zurückgerollt (Shader/`needsUpdate`/Uniforms/`lfLanternApplied`-Flag) und das Material
per `lfLanternRejected` dauerhaft übersprungen — kein needsUpdate-Churn alle 60 Frames.
Getestet mit dem Fallbeispiel „void main() im Kommentar" (Rollback-Original exakt
wiederhergestellt, nie gezählt, kein erneuter Versuch) + Normalfall-Regression.
**Einschränkung:** Die saubere Fix-Stelle wäre `applyLanternReaction` selbst
(`src/render3d/materials.ts`) — Datei ist fremd geclaimt; Bedarf in
`/home/ai/games/.dispatch/requests.md` eingetragen. Der Call-Site-Schutz deckt beide
Aufrufstellen (bindAccents + patchMaterialsTick) ab.

## Kontrolleure

- **reviewer (K2+K4+K5, Diff gegen main 3aa80060): PASS** — Diff exakt im Claim-Scope
  (`materials.ts` leerer Diff), Logik geprüft (G−8 kein Uint8-Underflow: gBase ∈ {215…248};
  Handle-Guard gegen den d≥0,85-Cull nötig und korrekt; Replace-Verifikation tragfähig, da
  `LANTERN_GLSL` selbst ein main enthält; kein Double-Count), kein Tautologie-Verdacht in
  den Tests, tsc rc=0, 3435/3435 bestätigt. Nits (nicht blockierend): (1) konservative
  False-Negative-Grenze der Verifikation („void main()" im Kommentar NACH dem realen main
  → verlorene Reaktion, nie kaputter Shader) — als bekannte Grenze in lights.ts dokumentiert;
  (2) Multi-Material-Meshes im Tick-Lauf nicht behandelt — pre-existing, keine Regression;
  (3) RETRY_MAX_ATTEMPTS im Test als Literal gepinnt — bewusst; (4) board.json-Änderung
  außerhalb des Review-Diffs.
- **art-director (K3): PASS 4/5** — siehe K3-Abschnitt.

## Offene Punkte

- **Spiegelungsverdacht Lantern-Billboard (art-director-Beobachtung, Folge-Karte):** das
  Sprite-Detail (Bügel texture-oben-links) erscheint im Render unten-mittig-links —
  Verdacht: THREE.Sprite rendert die Textur vertikal gespiegelt (UV-Flip). Für die
  Symmetrie-Brechung folgenlos (PASS 4/5), aber künftige Sprite-Detail-Arbeit sollte die
  Render-Orientierung prüfen (Hebel wäre in materials/billboards, nicht lights.ts).
- Absolute after5-Anker (v. a. warmFleckNah ≥ 21,77) gelten auf der aktuellen Basis nicht
  mehr — für Folge-Lanes: Anker immer auf dem Stand des eigenen Rebase-Commits registrieren.
- Härtung (b): saubere Fix-Stelle `applyLanternReaction` in `materials.ts` (fremd) —
  Bedarf in `/home/ai/games/.dispatch/requests.md`; der Call-Site-Schutz in lights.ts
  deckt beide Aufrufstellen ab.
