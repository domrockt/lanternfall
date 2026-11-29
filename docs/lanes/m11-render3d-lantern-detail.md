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

(tbd nach Umsetzung)

## K3 art-director

(tbd)

## K4 Härtung (a) — applyLanternReaction vom Retry-Fenster entkoppelt

(tbd)

## K5 Härtung (b) — Replace-Verifikation

(tbd)

## Offene Punkte

- Absolute after5-Anker (v. a. warmFleckNah ≥ 21,77) gelten auf der aktuellen Basis nicht
  mehr — für Folge-Lanes: Anker immer auf dem Stand des eigenen Rebase-Commits registrieren.
