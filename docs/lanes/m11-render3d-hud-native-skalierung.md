# Lane m11-render3d-hud-native-skalierung — HUD-Skalierung im nativen v2-Frame

Datum: 2026-11-30 · Worktree: `lf-lanes/m11-render3d-hud-native-skalierung` ·
Branch: `m11-render3d-hud-native-skalierung` · Karten #26139–#26142 (K1–K4).

## Auftrag

Argus 12:53Z („Boss-Leiste 236 px — 640er-Cap auch im 1280-Native-Frame, AD PASS
trotzdem: wenn v2 auf 2560-nativ geht, HUD-Skalierung prüfen") + Dom-Entscheidung
native Auflösung (21:45Z; requests.md 29.11: Faktor bei 2560x1600 ~2–3x, „doch
relevant"). v2 rendert nativ (`?res=native` = 2560×1600, Gerät-Standard Redmi Pad);
Elemente, die auf 640er-Basis fix sind, sind am Gerät ggf. unterproportional.
`src/ui/hud-core.ts` ist tabu (Fremd-SSOT, Leihe evo-hint-wiring) — alle Edits in
`src/render3d/hud.ts`.

## Akzeptanzband (VOR der Messung festgelegt)

Proportionales Gegenstück der Dom-Band-Regel „Bosse >= 15 % Bildhöhe" (gilt für
Figuren): dieselbe 15 %-Schwelle, auf die **Framebreite** gemappt, weil HUD-Zonen
horizontal verankert sind —

- **BAND-1:** Boss-Leisten-Breite >= 15 % der Framebreite (1280-Referenz-Ist 18,4 %).
- **BAND-2:** Proportions-Konsistenz: native-% ≈ Referenz-% je HUD-Zone (± 2 pp) —
  Elemente mit fixer 640er-Basis-Pixelgröße behalten im nativen Frame die
  Referenz-Proportion des geräteechten Frames.
- Erhalt (hud-gesamt-Gates): 0 fraktionale Kanten (auditHudOps), 0 Mixel
  (Glyph-Bänder = 7er-Multiple), Kontrast >= 3.0, 640/1280-Pfade bitgleich.

## K1 Ist-Messung (#26139)

Probe: `scripts/m11-hud-native-probe.mjs` (einmal gebaut, max-2-Edits-Regel).
Echte Quellen wie m11-hud-gesamt-probe: `?sim=bind`, Boss via `__lf3d.bosses.spawn(0)`
(BossMirror), Level-up via `__lf3d.grantXp(9)` (Ereignisring).
Belege: `~/games/.evidence/m11-render3d-hud-native-skalierung/` —
`hud-native-probe.json` + 6 Shots (run-frueh/boss-aktiv/levelup × 2560x1600-native /
1280x720-ref).

**Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`**
(iGPU, kein SwiftShader/llvmpipe). 0 JS-Fehler, auditHudOps = 0 in allen
Zustand×Format-Kombis.

Kernzahlen (boss-aktiv, Boss-Leiste 236×12 px in BEIDEN Formaten — die 640er-Basis
skaliert NICHT mit dem Frame):

| Zone (boss-aktiv) | 1280-Ref px | 1280-Ref % B | 2560-native px | 2560-native % B |
|---|---|---|---|---|
| Boss-Leiste | 236×12 | **18,4** w / 1,7 h | 236×12 | **9,2** w / 0,8 h |
| Boss-Platte | 236×12 | 18,4 / 1,7 | 236×12 | 9,2 / 0,8 |
| Icon-Zeile (12 Slots) | 203×16 | 15,9 / 2,2 | 203×16 | 7,9 / 1,0 |
| Evo-Hint-Zone | 120×15 | 9,4 / 2,1 | 120×15 | 4,7 / 0,9 |
| Level-up-Frame | 544×220 | **42,5** / **30,6** | 544×220 | **21,3** / **13,8** |
| Glyph-Höhe (Topline) | 7 | 1,0 | 7 | 0,4 |

**Urteil: BAND-1 FAIL (9,2 % < 15 %) und BAND-2 FAIL (Diffs bis −21,2 pp, Toleranz
± 2 pp) — belegte Unterproportion im nativen Frame, überall exakt Faktor 2.**
Sichtprüfung (Crop boss-aktiv, native 1:1 vs. Ref 2× nearest = Geräte-Realität
bei DPR 2, `devicePxPerBackingDpr2 = 2` je Stufe): die Boss-Leiste wirkt im
nativen Gerät-Bild halb so groß wie in der abgenommenen 1280-Referenz. Das
Level-up-Panel fällt mit 21 % Framebreite (Ref 42,5 %) am stärksten auf.

Damit ist K2 (Fix) laut Auftrag gerechtfertigt.
