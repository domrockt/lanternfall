# Lane m11-render3d-hud-icons-bind

**Ziel:** Offener Punkt 2 der Lane m11-render3d-hud-bind — die echten
16×16-UI-Icons (SSOT: `src/gfx/icons.ts` `ICON_GRIDS`, generiert von
`src/gfx/gen-icons.ts` — AUTO-GENERIERT) in die HUD-Atlas-Textur des
3D-Renderers binden (Bildpfad: Grids → Atlas-Zellen → HUD-Quads). Die
16×16-Platzhalter-Rahmen (ink/nightSlate) entfallen.

**Karten:** #18930 K1 (Atlas-Verdrahtung) · #18931 K2 (Icon-Quads) ·
#18932 K3 (Tests) · #18933 K4 (Probe + Doku + Abschluss). Eine Karte = ein
Commit (`M6-m11-render3d-hud-icons-bind:`).

## Umsetzung

| Karte | Commit | Inhalt |
|---|---|---|
| K1 | b08f73d0 | `src/render3d/hud.ts`: `HUD_ICON_GRIDS` (SSOT-Spiegel: `GEN_ICONS[key].frames[0]`, 1:1-Derivation wie icons.ts), `hudIconAtlasCells()` (18 Zellen, keys sortiert, 5×4 → 80×64, ganzzahlig), `hudIconGridKey()`, `createHudIconAtlas()` (lazy Bake, EIN Target für alle 18) |
| K2 | 56cc128f | Op `kind:"icon"` (16×16, ganzzahlig, Key = Slot-TextureKey ohne `icon_`-Präfix), `applyHudOps` blittet aus dem Atlas-Canvas (`drawImage`, smoothing off), `auditHudOps` prüft Icon-Ops, `createHudOverlay` verdrahtet den Atlas (main.ts UNVERÄNDERT) |
| K3 | b41dbfc8 | `tests/render3d-hud-icons.test.ts` (7 Tests): 18 Zellen + Pixel-Vergleich gegen die SSOT-Grids (Fake-Atlas, je Pixel `.` vs. Palettenindex), `toBe`-Pin `HUD_ICON_GRIDS[k] === GEN_ICONS[k].frames[0]` (keine Kopie), Determinismus-Pin Ops-Plan, kein Platzhalter-Rest (keine 16×16-/14×14-Rahmen-Rechtecke), crisp-Audit leer |
| K4 | (dieser Commit) | `scripts/m11-hud-icons-probe.mjs` + Abnahme-Shots + Lane-Doku |

## Abnahme

- `npx tsc --noEmit` rc=0 · `npm test` 3565/3566 grün (1 Fail:
  `tests/bog-rat-toad-proc.test.ts` Dreiecksbudget 180 > 156 — **Vorher-Fail**,
  an unverändertem HEAD 288bf062 per Stash belegt; fremde Lane, nicht hier
  fixbar) · `npm run build` rc=0.
- Probe `node scripts/m11-hud-icons-probe.mjs` rc=0, **0 JS-Fehler**,
  Renderer-String `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültig, kein SwiftShader/llvmpipe), beide Formate ok:
  - 640×360: 4 Icon-Ops (`weapon_ember`, `weapon_frost`, `passive_boots`, `passive_tome`), nonInt 0, 23 distinct colors in der Icon-Reihe, `placeholderOnly: false`
  - 960×540: identische Befunde (hudCssW 960 → Skala 1, HUD 1:1 zur Render-Auflösung)
- Sichtprüfung (Screenshots angesehen): Icon-Reihe zeigt 4 echte Icons mit
  dunkler 1-px-Kontur, lesbar auf dem nightDeep-HUD-Band; keine
  Platzhalter-Rahmen. Krops 4x/3x nearest, ganzzahlig, unverzerrt.

**Belege** (außerhalb des Repos, überlebt Worktree-Abbau):
`~/games/.evidence/m11-render3d-hud-icons-bind/` — `hud-icons-probe.json`,
Run-Shots + Krops 1x und hochskaliert.

**Abnahme-Shots in git** (`shots/abnahme/`, explizit getrackt):
`m11-hud-icons-640x360.png`, `m11-hud-icons-960x540.png` und je Format
`-iconrow-4x`, `-topline-3x`, `-vitals-3x`.

## Abweichungen / Begründungen (fremde Bereiche, minimal)

1. **`src/gfx/icons.ts` wird NICHT importiert** (keine Änderung an src/gfx/**):
   die Datei importiert Phaser (hud.ts-Header-Vertrag: three-frei UND
   phaser-frei; Phaser-Import scheitert in Node-Tests mit `window is not
   defined`). Die Pixel-Quelle ist daher `src/gfx/gen-icons.ts` (rein,
   AUTO-GENERIERT) mit op-identischer Derivation (`frames[0]` je Key); der
   Test pinnt Identität (`toBe`), damit die Spiegel nie auseinanderlaufen.
2. **Icon-Ids über die hud-core-Slot-Texture-Keys** (`hudIconSlots` →
   `hudIconTextureKey`, Spiegel von `iconTextureKey`/`iconKeyForOffer` inkl.
   Evolution-Mapping `isEvolutionWeapon`): hud.ts konsumiert
   `vm.slots[i].textureKey` — dieselbe SSOT-Kette wie `iconKeyForOffer`, aber
   phaser-frei. `hudIconGridKey()` strippt nur das `icon_`-Präfix zur
   Atlas-Zelle.
3. **`demoHudCoreState`: Passiv-Id `magnet` → `tome`** (K3-Befund): "magnet"
   existiert nicht in der SSOT (`src/data/passives.ts`/gen-icons), das Icon
   hätte keine Atlas-Zelle (unsichtbarer Slot im Demo-HUD). Echte Ids:
   boots/tome/heart/charm/whetstone/hourglass. Kein Test pinnte "magnet".
4. **Minimalfix in 2 fremde Testdateien** (unvermeidbar: neue Op-Art
   verlangt Ikonauswertung in `opRect`-Helpern, sonst tsc-Fail):
   `tests/render3d-hud-boss-banner.test.ts` (opRect icon-Zweig),
   `tests/render3d-hud-safe-banner.test.ts` (dto.); außerdem
   `tests/render3d-hud-bind.test.ts`: Kernzeilen-Assertion
   "Platzhalter-Rahmen (ink 16×16)" → "Icon-Quads über Atlas-Zellen" (das
   Einführen dieser Lane). Kein Verhalten der getesteten Contracts geändert.
5. Board-Karten #18930–#18933 (reservierter Block), Disponent-Datei-Claims
   eingehalten (nur hud.ts, neue Test-/Probe-Dateien, Lane-Doku, shots,
   .lane-done).

## Offene Punkte

- Der Vorher-Fail `bog-rat-toad-proc` (Dreiecksbudget) gehört zur Lane
  m11-proc-anim-quadrupede/toad — dort beheben, nicht hier.
- Follow-up aus m11-render3d-hud-bind unverändert: ganzzahlige HUD-
  Skalierungsstufen für fraktionale DPRs (Gerät-Messung).

## Review

`reviewer`-Kontrolleur: **PASS** (Belege s. Board-Notiz #18930–#18933). Nits
ohne FAIL-Charakter, bewusst nicht nachgearbeitet: `rasterCount()` zählt auch
null-Backings (nur Test-Trait), Platzhalterfarben im Probe-Skript doppelt
gepflegt (Set + Inline-Array).
