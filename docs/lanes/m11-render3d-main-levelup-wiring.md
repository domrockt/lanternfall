# Lane m11-render3d-main-levelup-wiring — Verifikation der Level-up-Panel-Verkabelung (Befund: bereits geliefert)

**Ziel (Briefing):** Level-up-Panel-Verkabelung des echten Levelup-Ereignisrings in
`src/render3d/main.ts` — `setLevelupPanelSource(...)` + `bindSource.events.drain(levelupFeed)`
im Frame-Update; Bedarf aus requests.md Z.25 (m11-render3d-hud-levelup-panel #20934,
K1-Nachzug). Details: docs/lanes/m11-render3d-hud-levelup-panel.md, Abschnitt „Verkabelung“.

## Zentraler Befund: Arbeit bereits geliefert und gemergt

Die Lane **m11-render3d-hud-levelup-verkabelung** hat exakt diesen Umsetzungsumfang
geliefert; ihr Merge **719cff95** (16:30:10Z) liegt in diesem Worktree (Basis
374d1929). Der Disponent hatte diesen Job 18:0xZ in die Queue gestellt (requests.md
Z.25, „after m11-render3d-hero-gameentry-bind … dessen Merge inzwischen gelandet ist
43090928“) — die Serialisierung griff nicht, weil die Verkabelungs-Lane parallel
fertig wurde und gemergt hat. **Doppelbooking bewusst vermieden: kein main.ts-Churn,
kein Duplikat-Test.**

Ist-Stand im Worktree (ungeändert, Zeilenbeleg):
- `src/render3d/main.ts` Z.455-461: `LevelupPanelFeed` + `setLevelupPanelSource(...)`
  NUR im `if (bindSource)`-Zweig (Demo-Fallback bleibt `?mock=1` vorbehalten,
  `demoLevelupPanelSource`-Default unangetastet).
- `src/render3d/main.ts` Z.731: `bindSource?.events.drain(levelupFeed)` im Frame-Loop,
  VOR dem HUD-Update (Vertrag src/sim/events.ts: kein Push während des Drains).
- Probe-Hook `__lf3d.grantXp(amount)` / `__lf3d.level` (Z.811-815).

### Test-Abdeckung statt neuem Test-File (Begründung)

Briefing-Karte 3 sah `tests/render3d-levelup-verkabelung.test.ts` vor. Der gepinnte
Test `tests/render3d-hud-levelup-panel.test.ts` (26/26 grün) enthält seit Merge
719cff95 den Verkabelungs-Block (Z.365-429) mit genau den geforderten Pins:
- Echte Kette `createSimBindSource().grantXp(9)` → `events.drain(feed)` → `feed.fields`
  — Panel-Offers der Run-Logik, 2 Läufe bitgleich; ≠ Demo-Angebote.
- main.ts-Rohtext: Quelle aus dem Feed (Z.407), drain je Frame im Frame-Pfad (Z.412),
  Gate „echtes Panel nur MIT Bindung“ (Z.415-422), Probe-Hook (Z.426-428).
Ein zweites Test-File würde dieselben Pins duplizieren (Wartungsrisiko, Review-Rauschen)
— daher bewusst NICHT angelegt; Abnahmekriterium „Verkabelung gepinnt“ ist erfüllt.

## Verifikation (diese Lane, 19:47-19:49Z)

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| `npx vitest run tests/render3d-hud-levelup-panel.test.ts` | 26/26 grün (5 Verkabelungs-Pins) |
| `npm run build` | rc=0 (Log: ~/tmp/m11-render3d-main-levelup-wiring-build.log) |
| Probe `scripts/m11-hud-levelup-probe.mjs` (`?sim=bind`, `grantXp(9)` → Level 2) | Panel-Checks ok:true in BEIDEN Formaten (1280x720: Panel nach 175 ms; 2560x1600: nach 131 ms; Titel `LEVEL UP` textScaled 2, 24 Glyph-Ops, 0 badGlyphs, 0 Überlappungen, Renderer Mesa Intel RPL-S — kein SwiftShader) |
| Probe gesamt | **pass:false — nur wegen fremder Shader-Regression, siehe unten** |

Belege: `~/games/.evidence/m11-render3d-main-levelup-wiring/`
(`hud-levelup-probe-verkabelung-check.json` + 4 Shots inkl. 4x-Nearest-Krops).
Die in git getrackten Abnahme-Shots `shots/abnahme/m11-hud-levelup-*.png` der
Verkabelungs-Lane wurden durch den Probe-Lauf nur regeneriert (gleicher Pfad, gleicher
Inhalt) und auf den HEAD-Stand zurückgesetzt — die Lane fügt keine Bild-Churn-Commits zu.

## Fremd-Befund (Blocker für „0 JS-Fehler“ im Game-Entry — NICHT diese Lane)

Die Probe meldet WebGL-Fragment-Shader-Kompilierfehler in BEIDEN Formaten:
`ERROR: 0:98: 'vWorld' : undeclared identifier` im Laternen-Patch
(`lfLanternOrigMain`, uniforms `uLanternPos`/`uLanternParams`, Kommentar
„Lane m11-render3d-props-matband K2“) — Material: ShaderMaterial ohne Namen.

- **Nicht von dieser Lane verursacht:** keine src-Änderung; dieselbe Probe lief in der
  Verkabelungs-Lane 16:3xZ noch mit 0 JS-Fehler (deren Lane-Doku, Tabelle K2/K3).
- **Prime-Suspekt:** nachgelagerter Merge **m11-render3d-nebel-senken**
  (lights.ts 17:14Z/17:55Z, Merge 18:26Z) bzw. die Patch-Komposition
  `applyLanternReaction` (materials.ts, String-Guard `src.includes("varying vec3 vWorld")`,
  materials.ts Z.179) × `patchLanternReaction` (lights.ts Z.1314) — der Guard matcht den
  STRING, nicht die effektive Deklaration im gepatchten Fragment.
- **Scope:** lights.ts/materials.ts sind fremde Claims → kein Fix in dieser Lane.
  Gemeldet via Team-Kanal an tech-lead (Rhea, Post d565a6) mit Beleg-Pfad; Fix-Job
  (Root Cause: welcher Material-Shader den Guard passiert, ohne vWorld effektiv zu
  deklarieren) gehört auf lights.ts/materials.ts.
- Die Level-up-Verkabelung selbst ist von dem Fehler NICHT betroffen: Panel-Quelle,
  Drain und Feed arbeiten (Panel erscheint ereignis-getrieben < 200 ms nach dem Grant).

## Karten

| Karte | Inhalt | Ergebnis |
|---|---|---|
| #22358 K1 | Verifikation der (bereits gemergten) Verkabelung + Lane-Doku + Abschluss | dieser Commit |

## Offene Punkte

1. **Shader-Regression lights.ts/materials.ts** (oben) — Fix-Job nötig, danach Probe
   `pass:true` mit 0 JS-Fehler erwartet; Panel-Pins müssen dabei unverändert bleiben.
2. Ownership-Anschluss (aus Verkabelungs-Lane übernommen): sobald der PowerupsLayer mit
   ProgressionBuild in main.ts liegt (m11-render3d-powerups-bind), LEVELUP_BIND_WEAPONS/
   PASSIVES durch `powerupsLayer.build.weapons/.passives` ersetzen.
3. hint-0/hint-1 (Evolutionspfad-Zeilen) + Eingangsverkabelung (feed.pick) bleiben
   Folge-Karten (Verkabelungs-Lane-Doku).
