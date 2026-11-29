# Lane m11-render3d-billboard-block0 — Block-0-Bug (Slime/Crow unsichtbar) prüfen/fixen

**Auftrag:** Offene Karte des Lead-K5-Abschlusses `m11-render3d-billboard-atlas`:
„Billboard-Shader rendert nur Block-0-Inhalte zuverlässig (Slime/Crow unsichtbar trotz
korrektem Atlas-Dump)". K1 Repro auf main → falls belegt behoben: Doku-only-Abschluss,
keine src-Änderung.

**Board-Karten:** #18821 K1 (Ist-Stand-Repro) · #18822 K2 (Root Cause + Fix, entfallen) ·
#18823 K3 (Test, entfallen) · #18824 K4 (Probe + Abnahme + Abschluss).

## K1 — Ist-Stand-Repro auf main 436bb508 (#18821)

**Befund: Der Block-0-Bug ist auf aktuellem main BEHOBEN.** Slime (Block 1), Crow
(Block 2) und der natürliche Bind-Lauf (Block 3/8) rendern Block > 0-Inhalte korrekt
und lesbar. Keine src-Änderung nötig (#18822/#18823 entfallen).

### Belege (alle unter `~/games/.evidence/m11-render3d-billboard-block0/`)

| Beleg | Aussage |
|---|---|
| `probe-k1.json` | Probe PASS: Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (iGPU, kein SwiftShader), 0 JS-Fehler, Atlas `blocks=6, real=30, fallback=[]`, aData-Histogramm natürlich `{3:1018, 8:6}` |
| `shots/abnahme/m11-billboard-block0-natürlich-k1.png` (git) | Bind-Lauf 55 s, closeup: rotes Vierbeiner-Pack (Block 3) + Block-8-Gegner direkt am Spieler sichtbar |
| `shots/abnahme/m11-billboard-block0-block1-k1.png` (git) | Override Block 1: Slime-Herde mit Glutaugen deutlich sichtbar |
| `shots/abnahme/m11-billboard-block0-block2-k1.png` (git) | Override Block 2: Crow-Schwarm mit ausgebreiteten Flügeln sichtbar |
| `shots/abnahme/m11-billboard-block0-ohne-billboards-k1.png` (git) | Gegenprobe (Billboard-Mesh aus): nur Gras/Deko — die Gegner in den anderen Shots sind Billboards |
| `natural-t55.png`, `override-blk1/2/14-t55.png` | Erste Sichtbelege (unabhängiger Lauf, gleicher Befund) |
| `cpu-truth.json`, `clone-report.json`, `gpu-atlas-*.png`, `gpu-blk*-*.png` | Diagnose-Truths: CPU-DataTexture-Bytes je Block opak/avg, GPU-Dump via APP-Renderer (Klon-Upload Nearest ohne Mipmaps = identisch) |

### Warum der Bug behoben ist (Root-Cause-Einordnung, kein eigener Fix)

Der K5-Stand der Atlas-Lane (billboards.ts auf K3-Stand zurückgesetzt, Debug-Reihe
„Instanz-Attribut-Upload bzw. Block-Y-Flip") ist durch zwei spätere Merges überholt:

1. **`sprites.ts` → `buildBillboardAtlas` uploadet den kombinierten Atlas inzwischen als
   `DataTexture`** (getImageData → RGBA-Bytes) statt `CanvasTexture` — der Codekommentar
   nennt genau unseren Bug als Grund: „der Canvas-Upload mit Mipmaps +
   premultiplied-Alpha-Quirks hat in der App zu Block-Sampling-Ausfällen geführt (nur
   Block 0 sichtbar)". Der Upload-Pfad war also die Ursache, nicht die Shader-/UV-Mathe.
2. **`m11-render3d-atlas-humanoid-classes` (Commits be2a05b1, 281ec26c, 349c2aa9)** hat
   den Block-Auswahl-Pfad auf `TYPE_CLASS_IDS`/`SHEET_CLASSES` (defIndex-SSOT, 30/30
   Klassen, Atlas 6 Blöcke = 3072²) umgebaut und mit `render3d-atlas-humanoid.test.ts`
   (11 Tests, u. a. `billboardCellUv`-Shader-Spiegel) gepinnt.

Meine Diagnose-Kette bestätigt: CPU-Seite der Textur korrekt (`cpu-truth.json`, alle
Blöcke 0–30 mit Inhalt), GPU-Kopie identisch (`clone-report.json`), Shader-Sampling
antwortet je `aData.x` (Override-Shots), `blocksPerType` konsistent
(`[3,8,7,2,19,4,18,12,14,20,1,21,0,22,23,5,15,10,16,24,25,26,11,17,9,6,27,13,28,29]`).

### Methodik-Hinweise (für Folgelanes)

- **Override-Shots nur auswerten, wenn Gegner IM BILD sind:** Welle 1 startet mit
  ~24 m Spawn-Abstand — im Closeup (dist 7.5, FOV 25) sind früh alle Billboards
  außerhalb des Frustums; „nichts sichtbar" heißt dort nicht „Block unsichtbar".
  Erst nach ~55 s Laufzeit (Gegner am Spieler) sind Override-Shots beweiskräftig.
- **Pixel-Diff-Baselines über Sim-Frames sind Rauschen** (Gegner/Kamera bewegen sich);
  Sicht-Shots + aData-Histogramm sind die stabileren Belege.
- GPU-Dumps über RT-Quad-Readback sind **vertikal gespiegelt** (flipY=false +
  Plane-UV + bottom-up-Readback) — Block-Positionen im Dump nur mit dieser Reflexion
  deuten, sonst „verschwinden" Blöcke scheinbar (hat 2 Debug-Runden gekostet).

## K2/K3 — entfallen (#18822, #18823)

K1 belegt den Fix auf main; kein Fix nötig, kein neuer Test nötig (Shader-/UV-Mathe ist
durch `tests/render3d-atlas-humanoid.test.ts` + `tests/render3d-billboard-atlas.test.ts`
abgedeckt — beide vor dem Commit grün gesehen, siehe unten).

## K4 — Probe + Abnahme + Abschluss (#18824)

- `scripts/m11-billboard-block0-probe.mjs`: Bind-Lauf (`?sim=bind&res=host`), wartet bis
  die Gegner den Spieler erreicht haben (`--wait-ms`, Default 55000), aData-Histogramm
  je Block, natürlicher Shot + Gegenprobe ohne Billboard-Mesh, Override-Shots je Block
  (`--blocks 1,2`). iGPU-Pflicht (Renderer-String im JSON), kein flock (keine FPS-Messung).
- Probe-Lauf: PASS (siehe K1-Tabelle).
- art-director-Sichtcheck der Override-Shots (Slime + Crow, Lesbarkeit ≥ 4/5): **PASS,
  je Shot Note 4/5** (2026-11-29). Slime: ~14 Slimes mit Glutaugen klar erkennbar,
  kein Block-0-Fallback sichtbar; Crow: ~15 Krähen mit Flügelsilhouetten + Glutaugen,
  eindeutig vom Slime-Rezept unterscheidbar. Rezept-Konformität gegen
  `slime-prop.json`/`crow-prop.json` verifiziert (kantiger Box-Look = Rezept, kein
  Platzhalter). Optischer Verbesserungspunkt (kein Bind-Fehler): Crow-Flügel als
  1-2 px dünne gerade Diagonalen mit Jaggies — Krümmung/2-px-Tapering würde auf
  4,5 heben (Bedarf gehört den Rezept-Lanes, nicht dieser Bind-Lane).
- Bestehende billboard/atlas-Tests grün, `npx tsc --noEmit` rc=0 (keine src-Änderung).

## Offene Punkte

- Einzige Restbeobachtung: im natürlichen Lauf sind die Wave-1/2-Gegner (Block 3) als
  rote Vierbeiner gerendert — die Zuordnung Typ→Rezept (`blocksPerType[0]=3` →
  `bog_rat` als `ENEMY_LIST[0]`) ist Sache von m11-render3d-sim-bind/-data, nicht
  dieser Lane; keine Abweichung zum Block-Vertrag feststellbar.
- Der GPU-Dump-Abschnitt des Probe-Skripts (Version im K1-Verlauf, Evidence-PNGs)
  war vertikal gespiegelt; das committete Skript verzichtet darauf zugunsten der
  Override-Shots (beweiskräftig und orientierungsfest).
