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

## K2 Fix: HUD-Inhaltsskalierung auf den nativen Frame (#26140)

Commit (hud.ts, K2): neu in `src/render3d/hud.ts` — **`hudContentScaleStep(width,
height)`** (rein): ganzzahlige Inhalts-Stufe k = max(1, min(floor(w/1280),
floor(h/720))) gegen die 1280-Referenz der hud-gesamt-abnahme. floor + max 1
(Begründung wie hudScaleStep): k füllt nie mehr als das Backing, ganzzahlig =
crisp-Regel. Zwei Konsumstellen, `main.ts`/`hud-core.ts` UNVERÄNDERT (git diff
leer, Kepler-Pfad):

1. `hudViewModelWithBoss`: rechnet das VM bei k > 1 auf der verkleinerten
   Inhaltsauflösung floor(Backing/k) — die 640er-Basis-Elemente (Boss-Leiste
   236 px, Glyphen 5×7, Icons 16×16) behalten die Referenz-Proportion.
2. `createHudOverlay.draw`: plant das Level-up-Panel ebenso auf der
   Inhaltsauflösung und rastert den ganzen Plan ganzzahlig k-fach hochskaliert
   (ctx.setTransform, Nearest — imageSmoothingEnabled bleibt false, eine
   Pixelgröße, 0 Mixel).

**k = 1 (alle Frames ≤ Referenz: 640/780/960/1280/1920) ist BITGLEICH** — kein
Transform, volle Backing-Dims, VM-Formel identisch (Erhalt-Pflicht hud-gesamt-
Gates; Pins in K3).

**Akzeptanzband-Präzisierung (VOR dem Nachher-Lauf dokumentiert):** BAND-2
(hPct ± 2 pp) ist für vertikal ZENTRIERTE Inhalte aspekt-sensitiv — die
hud-gesamt-Referenz ist 16:9 (720), nativ ist 16:10 (1600). Verbindlich
fixiert: BAND-2 vergleicht wPct immer, hPct aspekt-neutral (Gegenprobe über
den Aspekt-Quotienten 2·720/1600 = 0,9, im K3-Test gepinnt). Die Messung
selbst bleibt unverändert.

### Nachher-Messung (dieselbe Probe, `--` unverändert, Beleg
`~/games/.evidence/m11-render3d-hud-native-skalierung/hud-native-probe.json`)

Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(iGPU, kein SwiftShader). 0 JS-Fehler, auditHudOps = 0 in allen Kombis,
glyphScales unverändert (1, Panel-Titel 2).

| Zone (boss-aktiv) | 1280-Ref | 2560-nativ NACHHER | Band |
|---|---|---|---|
| Boss-Leiste | 236×12 = 18,4 % B | **472×24 = 18,4 % B** (exakt 2×) | **BAND-1 PASS (>= 15 %)** |
| Icon-Zeile | 203×16 = 15,9 % B | 406×32 = 15,9 % B | PASS |
| Evo-Hint-Zone | 120×15 = 9,4 % B | 240×30 = 9,4 % B | PASS |
| Level-up-Frame | 544×220 = 42,5 % B | 1088×440 = 42,5 % B | PASS (wPct exakt) |
| Level-up-Frame hPct | 30,6 % H | 27,5 % H | Aspekt-Quotient 0,9 (oben fixiert, kein Skalierungs-Befund) |

Sichtprüfung (Crop boss-aktiv nativ 1:1, Level-up-Panel nativ): Boss-Banner
und Panel jetzt in der Referenz-Größe, Glyphen/Icons ganzzahlig 2-fach
(design-px = 2 Backing-px auf dem Gerät — identisch zur abgenommenen
1280-Referenz bei DPR 2), keine Mixel, keine Unschärfe.

## K4 Abnahme (#26142)

Abnahme-Shots: `scripts/m11-hud-native-abnahme-shots.mjs` — 6 Shots in
`shots/abnahme/` (boss-aktiv / levelup / truhe × 2560x1600-native /
1280x720-ref), Beleg-JSON `~/games/.evidence/m11-render3d-hud-native-skalierung/abnahme-shots.json`.
Echte Quellen: bosses.spawn (BossMirror), grantXp (Ereignisring),
`__lf3dSimBind.debugOpenChest` (echte fairChestSpawn-/Öffnungs-Kette,
chestOpenEvents = 1 je Format).

- **Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES
  3.2)`** (iGPU, kein SwiftShader/llvmpipe) — in allen drei Belegen (K1-Probe,
  K2-Nachher-Probe, K4-Shots) derselbe.
- **0 JS-Fehler** (pageerror + console.error, beide Formate, alle Läufe).
- **`npm run build` rc=0**, `npx tsc --noEmit` rc=0.
- **`npm test`: 485 Dateien / 4957 Tests grün** (inkl. 16 neue Pins
  tests/render3d-hud-native-skalierung.test.ts; hud-gesamt-Regression
  94/94 grün über 7 HUD-Suiten).

**Befund dokumentiert (nur gemeldet, kein Hebel in diesem Bereich):** die
Truhe ist im Live-Game NICHT gerendert — ChestStage (src/render3d/chest.ts)
ist nur an den eigenen Probe-Entry gebunden, nicht an main.ts/world. Der
Truhe-Shot zeigt deshalb den nativen Frame im Öffnungs-Moment (Kern-HUD +
Boss-Banner + Welt, chestOpenEvents = 1); das Truhen-Mesh selbst fehlt.
Folgebedarf: ChestStage-Anbindung (main.ts — fremder Bereich).

### art-director-Urteil

**PASS — 4,5/5** (Ziel >= 4/5 erfüllt; Subagent-Prüfung über alle 6 Shots,
NEAREST-Zooms 2–8x). Kriterien je erfüllt:

1. **Pixelstil:** Banner-Glyphen/Platte/Leistensegmente pixelidentisch zur
   Referenz (3x nativ vs 6x ref), eine Pixelgröße, keine Mixel/Interpolations-
   Artefakte; Icon- und Kern-HUD-Zooms crisp („ganzzahlige Skalierung bestätigt“).
2. **Proportion (verifiziert, nicht nur „wirkt“):** Boss-Banner-Frame AD-eigen
   gemessen — nativ 472 px = 18,44 % von 2560 vs Referenz 236 px = 18,44 % von
   1280 (exakt 2x); XP-Bar 8,3 % vs 8,4 %; HP-Frame identische Position/Breite.
   Füllstands-Differenzen paarweise = unterschiedliche Run-Momente, kein
   Skalierungsdefekt.
3. **Lesbarkeit:** Boss-Banner, Kern-HUD (Topline/XP/HP/Icons) und Level-up-
   Panel (Titel, Karten, Beschreibungen) crisp und vollständig lesbar.
4. **Keine neuen Artefakte:** keine abgeschnittenen Kanten, keine
   Überlappungen, HUD verdeckt kein relevantes Spielgeschehen.

Hinweise des AD (keine Kriteriums-Verstöße): Truhe ohne Mesh (oben
dokumentiert, ChestStage-Bindung = separater Folgebedarf); für künftige
Vergleichs-Shots Seed-/Zeitpunkt-Match der Paare noch sauberer.

## Abnahme-Ergebnis (Gesamt)

- K1: Unterproportion belegt (Boss-Leiste 9,2 % nativ vs 18,4 % Ref, Faktor 2)
- K2: Fix — nativ NACHHER 18,4 % (= Referenz exakt), alle wPct = Referenz,
  k=1-Pfade bitgleich, main.ts/hud-core.ts unverändert
- K3: 16/16 neue Pins + hud-gesamt-Regression 94/94 grün
- K4: AD PASS 4,5/5, 0 JS-Fehler, build rc=0, Suite 485 Dateien / 4957 Tests
- Belegkette: Argus 12:53Z + Dom native-Entscheidung (21:45Z) → BAND-1 >= 15 %
  Framebreite im nativen Frame erfüllt (Band in dieser Doku fixiert)
