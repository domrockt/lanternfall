# Lane m11-assets-gegner-8typen-import

**Ziel (Briefing):** 8 Gegnertypen ohne Forge-Dir im Build (bomber, centipede, horror, mudling,
slime, toad, treant, wolf) auf Forge-/Proc-Atlas-Bindung prüfen und ggf. backen/binden.
Dom 2026-11-30 07:50Z: „alle 30 Typen als Forge-Figuren, keine v1-Sprites als Dauerlösung."

## K1 Verify-first (#26738) — **BEFUND: bereits gedeckt, keine Änderung nötig**

**Probe:** `scripts/m11-enemies-8typen-probe.mjs` (Live-Frame `?sim=bind&res=host&noastc=1`,
Renderer `Mesa Intel(R) Graphics (RPL-S)`, kein SwiftShader).
Belege: `~/games/.evidence/m11-assets-gegner-8typen-import/probe-k1.json` + 9 Shots
(`shot-natuerlich-k1.png`, `shot-typ-<id>-k1.png` × 8).

### Befund

Die 8 Typen sind **bereits als Rezept-/Proc-Atlas-Klassen gebunden** und werden **nicht** als
v1-Sprites/Mock gerendert:

1. **Code-SSOT:** `src/render3d/billboards.ts` — alle 8 stehen in `RECIPE_CLASS_IDS`
   (wolf, slime, toad, centipede, mudling, horror, bomber, treant) und werden über
   `REAL_CLASSES` in den kombinierten Atlas gebacken (Runtime-Bake aus
   `assets/recipes/enemies/<typ>-prop.json`, Muster m11-render3d-billboard-atlas).
   `TYPE_CLASS_IDS` mappt damit **alle 30 Gegner-Ids** (16 Humanoid-Sheet-Klassen +
   14 Rezept-Klassen) auf echte Klassen — `null`/Fallback gibt es nicht.
2. **Live-Atlas:** `atlas.blocks=6, real=30, fallback=[], baked=true, sheetsReady=true`
   (probe-k1.json). Kein Typ fällt in den Mock-Fallback-Block (Mock-Block = 30,
   Typ-Blöcke 0–29).
3. **GPU-Truth je Typ:** Block-Inhalt nicht leer, proc-gebacken mit Toon-Shading
   (Alpha-Pixel / Farbvielfalt / mittlere Luma): bomber 34 742/15/54 · centipede 6 264/7/128 ·
   horror 91 368/11/21 · mudling 55 272/9/30 · slime 55 246/7/48 · toad 69 200/9/39 ·
   treant 21 466/12/32 · wolf 21 156/10/25. Zum Vergleich Mock-Block: 5 Farben, Luma 69.
4. **Sichtprüfung:** Override-Shots (`setBlockOverride`) zeigen je Typ die echte Figur auf
   allen Instanzen — wolf: Vierbeiner mit Ohren/Augen, treant: Krone/Stamm. Kein Mock-Klotz,
   keine Fallback-Planken.
5. **Gegner-Inventar im Natural-Run** (55 s, seed 90210, 1024 alive): von den 8 Typen war
   **toad live im Frame** (2 Instanzen, Block 4 im aData-Histogramm); die anderen 7 spawnen
   später (tier 2–4) — ihre Renderpflicht ist über 2./3. belegt.

### Warum die 8 trotzdem keine Typ-Dirs haben

Die Typ-Dirs (`public/v2/enemies/<id>/atlas.png + sheet.json`) sind das Ablageformat der
**Schmiede-Sheets** (Humanoid-16, loadSheetCanvas-Pfad). Die 14 Rezept-Klassen (u. a. die 8)
brauchen kein Dir: sie werden pro Boot deterministisch aus dem Rezept in den kombinierten
Atlas gebacken — gleiches Sampler-/Block-Vertragswerk, kein v1-Asset beteiligt.

### Probe-Gate-Historie (ehrenhalber dokumentiert)

- Iteration 1: Pixel-Scan crashte den Tab flaky (iGPU) → Scan auf EINEN Durchlauf umgestellt.
- Iteration 2: Row-Scan-Bug (nur 1 Pixelreihe je Block) → korrigiert.
- Gate-Korrektur: `distinct > 8` war als Tor zu streng (Toon-Rezepte haben legitim 5–8
  Farben; centipede/slime = 7). Trennung Mock/real läuft über Block-Index + `fallback`-Array +
  Override-Shots, nicht über die Farbzahl. Eine Wiederholung nach Gate-Fix: PASS,
  Werte byteidentisch zum ersten Lauf (deterministischer Bake).
- Ein Ressourcen-404 bleibt: `/render3d/gen/fx-bake.json` — **fremde Lücke**, gehört nicht in
  diesen Claim (vermutlich VFX-Bake-Kette). Hier nur dokumentiert, kein Bedarf seitens dieser
  Lane.

### Konsequenz für K2–K5 (#26739–#26742)

Laut Briefing K1: „Sind sie bereits als Forge-/Proc-Atlas gedeckt: Befund dokumentieren,
keine Änderung, .lane-done." → K2 (Bake), K3 (Bindung), K4 (Tests+Probe), K5 (AD-Kontaktbogen)
**entfallen**; Karten zurück in `backlog` mit Verweis auf diesen Befund.

**Offener Hinweis an Lead/Dom (kein Blocker):** Falls „alle 30 Typen als Forge-Figuren"
bedeutet, dass auch die 14 Rezept-Klassen als Schmiede-Sheets (Typ-Dirs) vorliegen sollen,
ist das ein **neuer Bedarf** (Rezepte → Schmiede, 8 Dirs) — aus dieser Lane heraus nicht
entschieden. Ist-Stand: 30/30 gerendert, davon 16 Forge-Sheets + 14 Runtime-Proc-Bake,
0 v1-Sprites, 0 Mock-Fallback.

## Abnahme (Lane)

- [x] K1-Probe belegt Renderweg (Probe-JSON + 8 Override-Shots + Natural-Shot)
- [x] 0 JS-Fehler (einzig fremder 404 fx-bake.json dokumentiert)
- [x] Bestands-Typen unangetastet (keine Änderung an public/v2/enemies/** außer keine;
      wisp/moor-queen/KTX2-Kette unberührt)
- [x] K2–K5 entfallen laut Briefing-Regel
- [x] **Reviewer PASS** (ses_dd234e03, 2026-11-30): Lane-Scope 3 Dateien, Tabus unberührt
      (diff leer), keine Secrets, Befund-Logik mit billboards.ts verifiziert, Belegpfade
      existieren, 5013 Tests grün. Nit: Probe-Skript kam in die Supervisor-WIP-Commits
      (91c26f29/4079b015), Befund-Commit f354ef71 — Lane-Gesamtdiff = Scope, unschädlich.
