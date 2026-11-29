# Lane m11-render3d-billboard-scale-fix (Zielbild-Umsetzung F3, Karte 2)

Ziel: Skalierungsfehler im Billboard-Pfad finden und beheben (Skelett 1,1 m
misst im Bild die errechnete Höhe ± 10 %). Karten #19529–#19532.

## K1 — Beleg statt Vermutung (#19529): ABGESCHLOSSEN

Probe: `scripts/m11-billboard-scale-probe.mjs` (Headless-iGPU,
`--use-angle=gles-egl`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
(RPL-S), OpenGL ES 3.2)` — kein SwiftShader). Lauf gegen `dist`
(`?res=host&sim=bind`, Seed 90210, 1024 Gegner, ~25 s Settle, game-Kamera
dist 14 / fov 25). Evidence:
`~/games/.evidence/m11-render3d-billboard-scale-fix/probe-vorher.json`.

### Messstufen und Ergebnisse

| Stufe | Messung | Ergebnis |
|---|---|---|
| Atlas-Zell-BBox | Alpha-BBox der Skeleton-Zelle (Block 18, frame 0/dir 0) im LIVE-Atlas (DataTexture-Bytes) | **117 px = 0,914 der 128er-Zelle** — die Figur füllt die Zelle (Verdacht (a) „Figur klein in der Zelle" WIDERLEGT) |
| Mikro-Render | Offscreen-Render 512², PRODUKTIONS-Shader/Material + echte Atlas-Textur, Quad 1,1 m bei dist 14 m / fov 25° | figurePx **70** vs. Erwartung 0,914 × 90,7 px = 82,9 px (−15 %, Kanten-/Mip-Effekt) — **kein Faktor 10** (Verdacht (b) „heightM doppelt umgerechnet" und (c) „Shader nutzt Zellbreite" WIDERLEGT) |
| Instanz-Blöcke | Histogramm `aData`-Block aller 1024 Instanzen | **`{"3": 1024}`** — ALLE Gegner rendern Block 3 = `bog_rat`, keine einzige Skeleton-Instanz (Block 18), obwohl die statische Zuordnung korrekt ist (`skelType 6 → Block 18`) |
| Kamera-Projektion / Hide-Diff | nicht messbar — keine Skeleton-Instanz im Mesh (Folge des Block-Bugs) | entfällt im Vorher-Lauf |

### Root Cause (Zeilenbeleg)

`src/render3d/simSource.ts` Zeile 638–641 (`mirrorRenderView()`):

```ts
const defIndex = soa.type[i];
v.type[i] = defIndex === ENEMY_TYPE_NONE
  ? 0
  : atlasRowForDef(ENEMY_LIST[defIndex]);   // ← Legacy-Mock-Mapping (radius ≥ 10 → 2, ≥ 8 → 1, sonst 0)
```

Der Render-Sicht-Typ wird über `atlasRowForDef()` (Mock-Atlas-Ära: 3 Reihen
„nach Größe") gemappt statt den `defIndex` durchzureichen. Der Vertrag in
`billboards.ts` (Kopfkommentar + `TYPE_CLASS_IDS`) verlangt aber
„Index = defIndex = ENEMY_LIST-Order". Fast alle Gegner haben `radius < 10`
→ Typ 0/1…, `blockForType(3)` → `ENEMY_LIST[3]` = `bog_rat` — damit erklären
sich die Abnahmebilder: alle Gegner-Specks sind bog_rat-Instanzen
(heightM 0,72, Rezept-Bake-Fenster = max BBox-Ausdehnung × 1,12 in
`sprites.ts bakeClassCells` — Querformat schrumpft die sichtbare Höhe auf
~⅓), auf Distanzen 14–80 m → ~1–3 % Bildhöhe. Das F3-Maß „~1,5 % statt ~18 %"
ist damit **kein Skalierungsfehler in billboards.ts**, sondern die
Typ→Block-Verfälschung (simSource.ts) plus Bake-Framing (sprites.ts).

Der Fix (eine Zeile: `v.type[i] = defIndex === ENEMY_TYPE_NONE ? 0 : defIndex;`)
ist **nicht in meinem Claim** (`simSource.ts` fremd) → Bedarf in
`~/games/.dispatch/requests.md` eingetragen; Karte #19530 `blocked`.

## K2 — Fix (#19530): BLOCKED (fremde Datei simSource.ts)

Grund s. o. Fix-Vorschlag mit Zeilenbeleg dokumentiert; nach_freigabe durch
Disponenten oder den sim-bind-Owner umsetzbar.

**Update Versuch 2 (2026-11-29):** Fix-Owner steht fest — Lane
`m11-render3d-simsource-humanoid-spawn` (Dora) hat `src/render3d/simSource.ts`
geclaimt und denselben Befund in deren K1 bestätigt (Commit `10fbdc46`,
Vorher-Baseline-Probe). Auf main ist der Einzeiler-Fix noch nicht gelandet
(`origin/main` Z.639–641 unverändert). K2 bleibt `blocked` bis deren Merge;
dann: gepinnten Test auf positive Pins umstellen (K4-Nachher) und
Vorher/Nachher-Pixelhöhen belegen.

## K3 — Gepinnter Test (#19531)

`tests/render3d-billboard-scale.test.ts` pinnt die PURE Teile der Kette:
- `TYPE_CLASS_IDS`-Zuordnung (Sim-Typ 6 = `skeleton`, Block 18, SSOT),
- `createAtlasLookup`: `worldHeightForType(skeletonType) === 1.1`,
  `blockForType(skeletonType) === 18`,
- **Vertrags-Pin der Sim-Sicht** (auf Vorher-Stand ROT): die echte
  SimBindSource muss `defIndex` in `view.type` durchreichen (ohne
  `atlasRowForDef`-Verfälschung) — genau die Zeile, die der K2-Fix ändert.
- Bemerkung: das ±10 %-Bild-Maß ist Probe-abgedeckt (Headless-iGPU); vitest
  läuft ohne WebGL — der Mikro-Render der Probe ist der Bild-Beleg.

## K4 — Vorher/Nachher (#19532): BLOCKED (hängt an K2)

Vorher-Belege liegen vor (`probe-vorher-with/without.png`, JSON). Nachher
erst nach dem K2-Fix (Merge-Karte: die laufende Kamera-Karte misst
Zielbild-Größen — deren endgültige Prüfung Held 8–10 % / Gegner 6–8 % erst
NACH diesem Fix belegen).

## Hinweise

- **Abnahme Versuch 2 (2026-11-29):** Kontrolleure über K1+K3: test-auditor
  PASS (Suite 3/3 + Full-Suite 347 Dateien / 3702 Tests grün, tsc rc=0,
  kein Vakuum — Vorher-Rot-Log `AssertionError: expected +0 to be 3`,
  Claim-Liste geprüft) und reviewer PASS (Scope sauber — nur Lane-Dateien,
  Zeilenbelege simSource.ts Z.638–641 exakt, keine Geheimnisse/Temp-Dateien).
  Reviewer-Anmerkung umgesetzt: Test-Pin geschärft
  `toThrowError(/expected .* to be/)` statt bare `toThrowError()` — ein
  beliebiger Crash zählt nicht mehr als Vorher-Rot. Offen bleiben K2/K4
  (blockiert, Fix-Owner-Lane s. o.).

- An fremden Karten wurde nichts geändert. Karte #19504 (merge-hud-icons-bind,
  `doing`) gehört nicht zu dieser Lane — dem Board gemeldet (Notiz), nicht
  verschoben.
- Evidence (außerhalb des Repos): `~/games/.evidence/m11-render3d-billboard-scale-fix/`
  (probe-vorher.json, probe-vorher-with.png, probe-vorher-without.png).
