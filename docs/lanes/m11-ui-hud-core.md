# Lane m11-ui-hud-core — Run-HUD als framework-freier Kern (M11 T3-Vorbereitung)

Ziel: Den Run-HUD aus `src/scenes/UI.ts` (1432 Zeilen, NUR GELESEN) als framework-freien,
reinen Kern `src/ui/hud-core.ts` extrahieren, damit der v2-Renderer (Three.js) ihn
unveraendert uebernehmen kann. Muster: `m11-ui-pure-contract` (pure core + duenner
Adapter) und `m11-audio-decouple` (type-only/adapter allowlist).

Karten: #16291 (K1 Bestandsaufnahme) · #16292 (K2 hud-core) · #16293 (K3 Tests) ·
#16294 (K4 Adapter + Abnahme) · #16295 (K5 Doku/Done). Worktree `m11-ui-hud-core`,
Branch `m11-ui-hud-core`.

Disponent-Dateien: `src/ui/hud-core.ts`, `src/ui/hud.ts`, `tests/hud-core.test.ts`,
`docs/lanes/m11-ui-hud-core.md`, `.lane-done`. `src/scenes/UI.ts` wird NUR gelesen;
eine minimale Anbindung (K4) nur mit Begruendung hier in der Notiz.

## Ergebnis (2026-11-29)

| Karte | Ergebnis | Commit |
|---|---|---|
| #16291 K1 | Datenliste K1.1–K1.8 (dieser Datei, oben) — UI.ts nur gelesen | fd0e234b |
| #16292 K2 | `src/ui/hud-core.ts` (NEU, 0 Framework-Imports: nur src/logic/safearea, src/data/weaponIds, resolveScale aus src/audio/options gelesen) | 9ce54234 |
| #16293 K3 | `tests/hud-core.test.ts` (NEU): 20 Tests — Anker je Format vs M10-Tabelle, Konstanz vs UI.ts-Spiegel, Banner-Kette, Slots/Edge-Cases; Fix: `bannerFrame(t<=0)` unsichtbar | b4435115 |
| #16294 K4 | `src/ui/hud.ts` (NEU): duenner Adapter — ViewModels (HUD/Boss/Banner) mit Paletten-Indizes, Textur-Keys, ganzzahligen Fuellbreiten; `hud-core` ergaenzt (`hudEvoHintLines`, `HUD_MAX_ICONS`) | 394a5017 |
| #16295 K5 | Abnahme + `.lane-done` (dieser Abschnitt) | s. u. |

Abnahme (K4/K5, 2026-11-29):
- `npx vitest run tests/hud-core.test.ts` → 20/20 gruen.
- Gesamtsuite `npx vitest run` → 273 Dateien / 2934 Tests, 0 fehlgeschlagen.
- `npm run build` → rc=0.
- HUD-Anker-Beleg `node scripts/m10-hud-anchor.mjs --tag after-hud-core` (OHNE flock)
  → **RESULT PASS violations=0 ae=0 errors=0** (4 Formate, AE-vs-640ref = 0 Abweichungen).
  JSON: `~/games/.evidence/m11-ui-hud-core/m10-hud-anchor-after-hud-core.json`.

### K4-Entscheidung: UI.ts NICHT angebunden

Keine Zeile in `src/scenes/UI.ts` geändert (fremder Bereich, fremde Claims). Begruendung:
- UI.ts ist heute funktional bitgleich zur 640x360-Referenz; der Anker-Beleg (AE=0)
  wuerde durch eine Adapter-Umstellung riskiert, ohne einen v2-Nutzen jetzt zu haben.
- Der Adapter `src/ui/hud.ts` liefert bereits DARSTELLUNGSDATEN (Boxen, Paletten-Indizes,
  Textur-Keys, Fuellbreiten, Banner-Frames) — genau das, was der v2-Renderer konsumiert.
  Die verbleibende Differenz ist nur der Phaser-Objekt-Pfad (add.rectangle/PixelText/Tweens),
  der beim T3-Port eh neu geschrieben wird.
- Die reinen Funktionen (crispFillWidth, bossBarGeometry, hudAnchorBoxes) sind per
  Konstanz-Test in tests/hud-core.test.ts 1:1 gegen die UI.ts-Spiegelwerte geprueft —
  Drift zwischen Kern und Szene wird sofort rot. Beim Merge kann UI.ts spaeter aus
  hud-core importieren (Follow-up, fremde Datei).

### Pure-Vertrag (fuer den v2-Port, wie m11-ui-pure-contract K2)

| Export | Zweck | Datei |
|---|---|---|
| `hudAnchorBoxes`, `HudAnchorInput`, `AnchorBox` | Topstreifen-Anker je Format (level/timer/kills/hp/xp/iconrow-bg/icons/evo-hint) | `src/ui/hud-core.ts` |
| `crispFillWidth`, `bossBarGeometry`, `bossNamePlateRect`, `bossFillWidth` | ganzzahlige Fuell-/Boss-Geometrie | `src/ui/hud-core.ts` |
| `BANNER_FADE_IN_MS/HOLD_MS/FADE_OUT_MS/TOTAL_MS`, `bannerFrame`, `bannerForEvent` | Banner-Kette 120/2400/380 ms + Texte | `src/ui/hud-core.ts` |
| `hudIconSlots`, `hudIconTextureKey`, `hudTopLineTexts`, `hudHpColor/Ratio`, `hudXpRatio`, `hudEvoHintLines` | HUD-Zustand -> Texte/Farben/Slots | `src/ui/hud-core.ts` |
| `resolveScale` | Skalierung (AUTO/Stufe), gelesen aus `src/audio/options.ts` | `src/ui/hud-core.ts` |
| `hudViewModel`, `bossViewModel`, `bannerViewModel` | Adapter: konkrete Darstellungsdaten (Paletten-Indizes, Keys, Boxen) | `src/ui/hud.ts` |

Bekannte Einschraenkung (dokumentiert, gewollt): Icon-Textur-Keys werden in hud-core
gespiegelt (`icon_{weapon|passive|evo}_{id}`), weil `src/gfx/icons.ts` Phaser importiert;
Konstanz ueber Tests (K3 prueft die Key-Formate) + UI.ts-Spiegel-Test abgedeckt.

---

## K1 — Bestandsaufnahme: HUD-Bausteine als Datenliste (Quelle: src/scenes/UI.ts)

### K1.1 Anker-/Margin-Konstanten (UI.ts Z. 34–79, 55–63)

| Konstante | Wert | Bedeutung |
|---|---|---|
| `HUD_MARGIN_X` | 5 | Safe-Area-Seitenrand (Spielpixel) |
| `HUD_TOP_Y` | 1 | Safe-Area-Oberkante |
| `HUD_HP_X` | =HUD_MARGIN_X (5) | HP-Leiste links |
| `HUD_HP_W` | 106 | HP-Leisten-Breite |
| `HUD_ICONS_X` | 122 (=5+106+11) | Icon-Reihe sitzt 11 px rechts der HP-Leiste |
| `HUD_ICON_PITCH` | 17 | Abstand der HUD-Icons |
| `HUD_MAX_ICONS` | 12 | max. sichtbare Icons |
| `HUD_EVO_HINT_X` | 330 | Evo-Hinweis 13 px hinter der vollen Icon-Reihe |
| `HUD_HP_FILL_W` | 82 | feste HP-Fuellbreite (Spielpixel) |
| `BANNER_FADE_IN_MS / HOLD / FADE_OUT` | 120 / 2400 / 380 | Banner-Timings (Dom 4b) |
| `BOSS_NAME_PLATE_ALPHA` | 0.95 | Alpha der Textband-Platte |

### K1.2 HUD-Topstreifen — Elemente je Zustand (create(), Z. 467–491)

Alle Y-Werte sind `+topOff` mit `topOff = safeTop - HUD_TOP_Y`; X-Werte `+iconShift`
mit `iconShift = safeLeft - HUD_MARGIN_X`. Ohne Insets: bitgleich zur 640x360-Referenz.

| Element | Position (Spielpixel) | Groesse | Stil | Depth |
|---|---|---|---|---|
| Topstreifen-BG | (0, topOff) | (viewW, 12) | nightDeep, Alpha 0.82 | 10 |
| XP-BG | (mLeft, 8+topOff) | (viewW−mLeft−mRight, 4) | ink + nightSlate-Stroke | 11 |
| XP-Fill | (mLeft+1, 9+topOff) | 1-px-Basis, Scale = `crispFillWidth(xpBaseW, ratio)`; `xpBaseW = viewW−mLeft−mRight−2` | amber | 12 |
| Level-Text | (mLeft, mTop) | Glyph 6x7 | "LV n", lantern, links | 13 |
| Timer-Text | (viewW/2, mTop), center | | "MM:SS" (`floor(s.time)`, padStart 2), candleWhite | 13 |
| Kills-Text | (viewW−mRight, mTop), right | | "KILL n", bone | 13 |
| HP-BG | (mLeft, 15+topOff) | (106, 9) | ink + nightSlate-Stroke | 11 |
| HP-Label | (9+iconShift, 16+topOff) | | "HP", bone | 12 |
| HP-Fill | (25+iconShift, 17+topOff) | 1-px-Basis, Scale = `crispFillWidth(82, hpRatio)` | Farbe: ratio<0.3 → hotRed, <0.6 → amber, sonst crimson | 12 |

`crispFillWidth(baseW, ratio)` (Z. 73–76): Ratio clamp [0,1], Fuellbreite = GANZZAHLIGE
Spielpixel via `Math.round(r*baseW)` — keine fraktionale Kante (m10-xp-hud-crisp).
Dirty-Gates: Texte/Fills nur bei Aenderung (hudCache, Z. 404–421) — 60x/s-Refresh bleibt billig.

### K1.3 Waffen-/Powerup-Icons + Evo-Hinweis (createHudIcons/createHudEvoHint/refreshHud, Z. 545–567, 1163–1191)

| Element | Position | Details |
|---|---|---|
| Icon-BG | (HUD_ICONS_X+iconShift−8, 13+topOff) | Breite `8 + n*17` (n=Iconzahl, 0 → unsichtbar), Hoehe 19, nightDeep Alpha 0.6 |
| Icons | (HUD_ICONS_X+iconShift + i*17, 15+topOff), origin (0,0) | 16 px Texturen, unsichtbar wenn leer |

- **Icon-Reihenfolge** (refreshHud, Z. 1169–1172): erst Waffen
  (`iconTextureKey(isEvolutionWeapon(id) ? "evolution" : "weapon", id)`), dann Passives
  (`iconTextureKey("passive", id)`); `slice(0, HUD_MAX_ICONS=12)`; leere Slots unsichtbar.
  Signatur `id:level`-Listen (buildSig) statt jede Frame `evolutionReadyList`.
- **Cooldown-Darstellung: existiert im v1-HUD NICHT** — Icons zeigen nur Anwesenheit
  (Waffe/Powerup), kein Ring/Balken. Fuer hud-core (K2) wird die Darstellung als
  reines Datenfeld vorgesehen (`cooldownRatio` je Slot, 1 = voll), das der v1-Adapter
  ignoriert und v2 optional rendert — v1 bleibt bitgleich.
- **Evo-Hinweis** (Z. 558–567, 1395–1399): 2 Zeilen PixelText bei (330+iconShift, 15+topOff + i*8),
  lantern, unsichtbar wenn leer. Textregeln `hudEvolutionHint(ready)`:
  1 bereit → ["EVOLUTION BEREIT", NAME]; sonst → ["EVOLUTION BEREIT (n)", "U.A. NAME"].

### K1.4 Boss-Warnung / Boss-Bar / Banner (createBossUI, Z. 569–661)

- `bossBarGeometry(viewWidth)` (Z. 96–109, rein): `barW = round(min(236, max(1, w−48)))`,
  `left = round(w/2 − barW/2)`, `fillX = left+4`, `fillW = barW−8`, 8 Segment-Trenner bei
  `round(left+4 + i*(barW−8)/9)` (i=1..8), Kappen bei `round(left−5)` / `round(left+barW−5)`.
  Leiste y=46 (origin 0,0.5), 12 px hoch, ink 0.95 + amber Stroke; Fill 1-px-Basis
  (Scale `crispFillWidth(fillW, ratio)`, y 46, 6 px), Schatten y 48 (fillW, 2 px, PAL 23).
- `bossNamePlateRect(viewWidth)` (Z. 125–131, rein): Platte (g.left, 28, g.barW, 12),
  Alpha 0.95 — Boss-Name (cx, 33, center, amber) und Phase (left+barW−6, 33, right,
  candleWhite, nur ab Phase 2: "PHASE n") liegen in der Platte.
- **Banner** (showBanner, Z. 644–661): Rect aus `bossHudRects(GAME_WIDTH).banner`
  (Kette BossSystem, Dom 4b — UI-Rect und safeTop-Kette sehen dasselbe Rect);
  BG = nineslice "ui_frame", Titel bei banner.y+16, Sub bei banner.y+30 (beide center).
  Ablauf: killTweensOf → alpha 0, y −6 → Fade-In 120 ms (Quad.Out, y→0) → Hold
  2400 ms → Fade-Out 380 ms (y→−6, dann unsichtbar). Re-Show killt laufende Tweens.
- Banner-Texte (Ereignis → Titel/Sub/Farbe): bossSpawn → Bossname ("DER HOHE KÖNIG" +
  "3 PHASEN - SIEG BEI SEINEM TOD" bei index 5), amber; bossDefeated → "NAME BESIEGT" /
  "EINE TRUHE ERSCHEINT", amber; evolution → "EVOLUTION" / Name, lantern; bossPhase
  (index 5) → "PHASE n" / "DER KÖNIG BRENNT"|"NEUE ANGRIFFE", amber; dawn →
  "MORGENDÄMMERUNG" / "DU HAST ÜBERLEBT", lantern.

### K1.5 Safe-Area-Kette (src/logic/safearea.ts, gelesen)

- `readDeviceSafeAreaInsets(doc?)`: body-Padding = env(safe-area-inset-*); ohne DOM → 0.
- `insetsOverCanvas(insets, rect, screenW, screenH)`: nur der Inset-ANTEIL ueber dem
  Canvas wirkt (Pixel 7: body-Padding rueckt Canvas bereits in die Safe-Area).
- `insetsToGamePx(viewWidth, cssWidth, insets)`: Spielpixel = ceil(css * viewW/cssW); NaN/≤0 → 0.
- `hudSideMargin(base, inset, width)` = clamp(base+inset, 0, floor(width/3)); inset 0 → bitgleich.
- `hudTopMargin(base, inset)` = max(base, inset).

### K1.6 Skalierung (src/audio/options.ts, NUR GELESEN)

- `resolveScale(setting, vpW, vpH, gameW, gameH)`: fixed = clampScale(setting)
  (round, clamp [0, SCALE_MAX]); fit = max(1, floor(min(vpW/gameW, vpH/gameH)));
  fixed>0 → min(fixed, max(1, fit)), sonst fit. `scaleLabel`: 0 → "AUTO", sonst "nX".
- Fuer hud-core: HUD-Anker sind reine Spielpixel — Skalierung wirkt NUR ueber den
  Viewport (gameW/gameH je Format), nicht auf der HUD-Geometrie. Der Kern exponiert
  daher `resolveScale` als (gelesene) Skalierungshilfe fuer Format-/Viewportfragen.

### K1.7 Framework-Kopplung in UI.ts (Befund fuer K2/K4)

- Reine, phaser-freie Funktionen bereits in UI.ts: `crispFillWidth`, `bossBarGeometry`,
  `bossNamePlateRect`, `hudAnchorBoxes` (+ Konstanten). Sie liegen ABER in der
  Phaser-Szenendatei — Import wuerde Phaser mitladen (Muster m11-ui-pure-contract K1).
- `hudAnchorBoxes(width, height, input, safe?)` (Z. 149–174) ist der Anker-SSOT:
  level/timer/kills/hp/xp/iconrow-bg/icons/evo-hint je Format; Glyph-Breite = chars*6.
- Framework-Griffe (Phaser-Objekte, Tweens, Timer) sind in create/refresh/show-Bloecken
  — genau die Stellen, die K4 als duenner Adapter ersetzt/umgeht. Die Szenenklasse UI
  bleibt unangetastet (fremder Bereich); K4 liefert `src/ui/hud.ts` als Adapter, der
  hud-core-Zustand in konkrete Darstellungsdaten uebersetzt.

### K1.8 Anker je Referenzformat (M10-Display-Tabelle, tests/hud-anchor.test.ts)

| Format | logische View | Quelle |
|---|---|---|
| 640x360-ref | 1920x1080 @1, n=3 | Referenzpfad, AE=0 |
| 780x360@3 | 2340x1080 @3, n=3 | breites Format |
| 1280x720 / 1920x1080 @1 | 640x360 (n=2/n=3) | identische Boxen zur Referenz |
| 960x540 | v2 HD-2D "hoch" (verify-3d, render3d/main.ts Z. 173) | v2-Renderer-Ziel |
