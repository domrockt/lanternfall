# Lane m11-render3d-fx-licht-ssot — ein SSOT für die v2-FX-Lichtfarben

**Ziel:** die im v2-Renderpfad (Three.js) verstreuten FX-Lichtfarben/-gains in
**ein** Modul ziehen, die Ableitung aus der Palette ausdrücklich dokumentieren
und einen Wächter gegen neue Streu-Literale setzen — **ohne sichtbare
Änderung** (Bitgleichheit ist das Gate, nicht das Ziel der Optik).

- Branch/Worktree: `m11-render3d-fx-licht-ssot`
- Anlass: requests.md 15:20Z, K1-Befund der Lane `m11-palette-fx-licht-gruppe`
  (Beleg dort: `docs/lanes/m11-palette-fx-licht-gruppe.md`, K1)
- Karten: #33366 (K0) · #33367 (K1) · #33368 (K2) · #33369 (K3) · #33370 (K4)
- Commits: `887033868` (K0) · `0746dd6dc` (K1) · `269300e56` (K2) · `47995de32` (K3)

---

## 1. Inventar VORHER (Ist-Stand main 337fb868, im Code nachgeprüft)

| Ort | Konstante | Wert | Aufrufer / Wirkung |
|---|---|---|---|
| `src/render3d/props.ts:254` | `PROP_PILZ_EMISSIVE` | `0x59ffe6` | `zielEmissive("pilz")` (props.ts:329), Fallback-Pilz `moor_mushroom` (props.ts:437), GLB-Pfad `propsGltf.ts:1296/1366` (`emissive` + `PROP_PILZ_EMISSIVE_INTENSITY 0.9`) → Kappen leuchten türkis; gelesen von `lights.ts:44/432` (`PILZ_LIGHT_COLOR`) und `post.ts:383` (Bloom-Quelle) |
| `src/render3d/water.ts:621` | `MUSHROOM_MIRROR_COLOR` | `0x59ffe6` | **zweite Kopie desselben Werts**; `water.ts:1974` `uMushroomCol` → Kap-Ellipse/Halo der Pilz-Spiegelung im Wasser-Shader; Kommentar dort: „nur gelesen, im Test gepinnt, um den Claim nicht anzufassen“ |
| `src/render3d/propsGltf.ts:1207` | `PROP_GEROELL_LICHT` | `{r:3.2, g:3.5, b:3.9}` | **frei stehender Gain-Tripel**; `propsGltf.ts:1605` `mat.color.setRGB(...)` auf die geroell-only Shadow-Gruppe (Atlas 1) — Material-Multiplikator > 1, damit Steine nicht als Schwarz-Silhouette lesen |
| `src/render3d/lights.ts:266` | `GLOW_SCREEN_BLEND` | Blend-Faktoren | **keine Farbe** (Korrektur zum K1-Befund der Palette-Lane: `AddEquation`, `OneMinusDstColorFactor`, `OneFactor`, `ZeroFactor`) — kein Lichtfarb-Ort, bleibt unangetastet |
| `src/render3d/lights.ts:387` | `FIREFLY_LIGHT_COLOR` | `PAL[C.amber]` | bereits Paletten-Referenz, kein Literal — offen ist nur die **Modul-Zuordnung** (nicht der Wert) |
| `src/render3d/lights.ts:805` | `WISP_LIGHT_COLOR` | `0x59ffe6` | **dritte Kopie** des Türkis-Tons (Wisp-Punktlicht) — fremder Claim (`m11-render3d-mondboden-hemm`), nicht angefasst. Stand 19:16Z: diese Lane hat ihren Branch beendet (ohne `.lane-done`, Tip d7bfe4b20) → `lights.ts` ist claimfrei, der Folgebedarf ist ab jetzt vergebbar |
| `src/render3d/bosses.ts:2445` | `MOOR_QUEEN_GLOW_COLOR` | `0x59ffe6` | **vierte Kopie** (Moorkönig-Krone/Brust/Moos-Sockel) — fremder Claim (Bosse-Lane) |
| `src/render3d/water.ts:965-972` | Wasser-Tief/Nebel | `0x3a4a5c`, `0x101724` | PAL-Kopien (`PAL[6]` fogBlue, `PAL[2]` night) — kein FX-Licht, aber Paletten-Duplikat |
| `src/worldgen/preview/textures.ts:393` | `MUSHLIGHT_LEUCHT` | `0x59ffe6` | v1-Preview-Sprite (nicht `src/render3d/`) — außerhalb des Claims |

**Folge des Ist-Stands:** eine Palette-/Optik-Änderung wirkt auf v1/`FX_LIGHT`,
aber nicht auf den v2-Pfad; die „Licht-Ausnahme“ war an drei Stellen
unabhängig veränderbar (`props.ts`, `water.ts`, `propsGltf.ts`) und von keinem
Guard erfasst.

## 2. SSOT NACHHER: `src/render3d/fxLights.ts`

Ein Definitionsort, drei Verbraucher importieren (Namen bleiben, damit Pins
und Uniform-Verträge stabil sind):

```ts
export const PROP_PILZ_EMISSIVE    = FX_LIGHT_V2.pilzEmissive;    // props.ts
export const MUSHROOM_MIRROR_COLOR = FX_LIGHT_V2.mushroomMirror;  // water.ts
export const PROP_GEROELL_LICHT    = FX_LIGHT_V2.geroellLicht;    // propsGltf.ts
```

Im Modul selbst steht **kein** Hex-Literal im Code — der Wert entsteht aus den
benannten Konstanten (eine Doku-Zeile nennt den gepinnten Hex-Wert).

### Ableitungstabelle PAL → Wert

| Stufe | Konstante | Wert | Begründung |
|---|---|---|---|
| Basiston | `FX_LIGHT_V2_BASIS` = `PAL[C.mist]` | `0x6b7c86` (h≈209°, s≈0.20, v≈0.53) | hellster kühler Palette-Ton = Familie des v2-Nachtlichts; Albedo, **kein** Licht |
| Hue | `FX_LIGHT_V2_HUE_DEG` | `171` | Mitte der gepinnten Türkis-Familie (wispTint-AN 165–200°, `WISP_TINT_ON` = 0.35/1.0/0.9 ≙ 170,9°) |
| Sättigung | `FX_LIGHT_V2_SAT` | `0.65` | Sättigung der AN-Stufe, bewusst kein Neon |
| Lichtstufe | `FX_LIGHT_V2_LEVEL` | `1.0` | emittierende Fläche ist heller als jede Palette-Albedo (Basiston v≈0.53) — **das** ist die Licht-Ausnahme |
| Ergebnis | `hsvToRgbHex(171°, 0.65, 1.0)` | **`0x59ffe6`** | byte-exakt wie vorher (Test `(c)`) |
| Spiegelung | `FX_LIGHT_V2.mushroomMirror` | = `pilzEmissive` | dieselbe Lichtquelle, gespiegelt — keine zweite Zahl |
| Geröll | `FX_LIGHT_V2.geroellLicht` | `{3.2, 3.5, 3.9}` | **Material-GAIN > 1**, kühl gerichtet (b>g>r = Mondlicht auf Stein); Herkunft: R1/R2-Shot-Messungen der Lane `m11-render3d-geroell-wandfuss`, nicht im Loop gedreht |

Warum keine Ableitung per Farbwert-Arithmetik `PAL[i] × Gain`: **kein**
Palette-Ton ist türkis (nächster `mossDark` h≈142° = Grün, 29° entfernt) — der
Test `(c)` pinnt das („kein PAL-Ton im Türkis-LICHT-Korridor“). Der ehrliche
Weg ist deshalb Basiston (Familie) + benannte Licht-Konstanten statt einer
neuen Magic-Number-Tabelle.

## 3. Wächter: `tests/m11-fx-licht-ssot.test.ts` (12 Tests)

- **(a) Werte-Pin** — `pilzEmissive`/`mushroomMirror` = `0x59ffe6`,
  `geroellLicht` = `{3.2,3.5,3.9}`, Re-Export-Kette = SSOT, in props/water/
  propsGltf steht kein `0x59ffe6` mehr.
- **(b) Quell-Scan `src/render3d/**`** — jedes `0x`-RGB-Literal (6 Hex-Stellen,
  Kommentare gestrippt) muss exakt der begründeten Allowlist entsprechen.
  **Rotlauf belegt** (K2-Commit `269300e56`): temporäres
  `const _rotlaufProbe = 0x123456;` in `props.ts` →
  `AssertionError: src/render3d/props.ts: Werte-Liste … expected ['0x000000','0x123456',…] to deeply equal ['0x000000','0x62d6cc',…]`,
  1 failed / 11 passed; Literal entfernt → 12/12 grün, Datei byte-gleich.
- **(c) Ableitung** — HSV→Hex byte-exakt, Basiston ≠ Licht-Ton, kein PAL-Ton im
  Korridor, Hue/Sat/Level-Drift ⇒ anderer Wert (Pin ist echt).
- **(d) Determinismus** — keine `Math.random`/`Date`/`performance`-Quelle.

**Grenze (ehrlich):** die Allowlist pinnt Werte-Mengen je Datei; ein
zusätzliches Literal mit einem in derselben Datei bereits erlaubten Wert
bleibt grün. Für den Zweck („neuer Streu-Ort“) reicht das, der Zähler wäre
gegen Kommentar-/Format-Änderungen zu fragil.

### Allowlist (Ist-Stand, je Datei mit Grund)

| Datei | Werte | Grund |
|---|---|---|
| `bosses.ts` | 0x565c66, 0x59ffe6, 0xffb84d | fremder Claim; Klöppel-Kontur/-Emissive (0xffb84d = PAL[20]) + `MOOR_QUEEN_GLOW_COLOR` = **4. Kopie** des Türkis-Tons → Folgebedarf |
| `chest.ts` | 0x000000, 0x0000ff, 0x00ff00, 0xff0000, 0xffff00, 0xffffff | Render-to-Mask-**Kanal-IDs** (body/lid/emissive/trim), keine Bildfarben |
| `eliteRim.ts` | 0xa8bfff | Mond-Rim-Kante, bewusst außerhalb der Albedo-Palette |
| `hero.ts` | 0x9aa0a8 | Held-Rim-Ton der Hero-Lane |
| `lights.ts` | 0x59ffe6, 0x8fa0a6 | **fremder Claim** zum Messzeitpunkt (`m11-render3d-mondboden-hemm`, 17:38Z; Branch endete 19:16Z → claimfrei): `WISP_LIGHT_COLOR` (**3. Kopie**) + `0x8fa0a6` = PAL[9] als Literal |
| `props.ts` | 0x000000, 0x62d6cc, 0x7e8899, 0x8a948e, 0xb08868, 0xb0b0b0 | Albedo-Ziel-/Nacht-Tint-Töne der Requisiten-Lane + Emissive-Default |
| `propsGltf.ts` | 0x000000, 0x7a4a2a, 0xffffff | Extras-Bronze-Ton, Emissive-Default, Material-Grundfarbe |
| `sprites.ts` | 0x000000, 0xffffff | Neutral-Schwarz/Weiß (Sampler-Defaults) |
| `water.ts` | 0x101724, 0x3a4a5c | PAL-Kopien (PAL[2] night, PAL[6] fogBlue) im Wasser-Shader |

## 4. Bitgleichheits-Beleg (K0 vs. K3)

Werkzeug `scripts/m11-fx-licht-ssot-probe.mjs`, Gates **vor** der ersten
Messung fixiert (Header + `gateFixed` im JSON):

- Harness `__probe`: deterministischer Frame aus den Produktionsmodulen
  (`TerrainRing`, `LightsRig`, `Water.setMushroomLights`, `zielEmissive("pilz")`,
  `MUSHROOM_MIRROR_COLOR`, `PROP_GEROELL_LICHT`), feste `T = 7.25`, 2× render.
  Regionen aus projizierten Weltpunkten (Kappe, Wasser-Spiegelpunkt, Geröll) —
  im Vorher-JSON eingefroren, Nachher nutzt exakt dieselben Rechtecke.
- Live: `src/render3d/index.html?sim=bind&probe=1`, Werte am lebenden Objekt
  (`globalThis.__lf3dProps`).

| Metrik | 960x540 | 1280x720 |
|---|---|---|
| Frame-Diff (Pixel) | **0 / 518 400** | **0 / 921 600** |
| Region Pilz-Kappe: Diff / ΔLuma | 0 px / **0.0000** (Luma 0.4613) | 0 px / **0.0000** (0.5164) |
| Region Spiegelung: Diff / ΔLuma | 0 px / **0.0000** (0.4597) | 0 px / **0.0000** (0.5522) |
| Region Geröll: Diff / ΔLuma | 0 px / **0.0000** (0.3142) | 0 px / **0.0000** (0.3147) |
| Draw-Calls/Frame | 20 → 20 (Δ 0) | 20 → 20 (Δ 0) |
| Motivation der Regionen | Kappe 424 Türkis-px, Spiegelung 1392, Geröll 2808 Stein-px | idem (Motiv-Nachweis G7) |
| Determinismus | 2× bitgleich | 2× bitgleich |
| JS-Fehler | 0 | 0 |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | idem |

Live-Pfad (echter Renderer, `?sim=bind`), vorher **und** nachher identisch:
`propbake:atlas1:shadow` Materialfarbe `{r:3.2, g:3.5, b:3.9}`,
`prop:moor_mushroom` Emissive `0x59ffe6` (17 Instanzen), Intensität `0.9`.

Verifikation: `npx tsc --noEmit` rc=0, `npm run build` rc=0,
`npm test` **548 Dateien / 5919 Tests grün**.

Abnahme-Bilder: `shots/abnahme/m11-fx-licht-ssot-harness-960x540.png`,
`…-harness-1280x720.png`, `…-live-1280x720.png`.
Vollbelege (JSON + Rohpixel `.raw`, ~8 MB): `~/games/.evidence/m11-render3d-fx-licht-ssot/`
(`vorher-probe.json`, `nachher-probe.json`, `*-harness-*.png/.raw`, `*-live-*.png`).

## 5. Abweichung von der Abnahme-Zeile (ehrlich)

Die Zeile „`grep -c "0x59ffe6" src/render3d/*.ts` = 1“ ist **innerhalb des
Claims nicht erreichbar**: nach dieser Lane steht `0x59ffe6` weiterhin in
`lights.ts` (1 Code-Zeile `WISP_LIGHT_COLOR` + 4 Kommentarzeilen) und
`bosses.ts` (1 Code-Zeile `MOOR_QUEEN_GLOW_COLOR` + 2 Kommentarzeilen) sowie
als Kommentar in `post.ts:383` — alle drei Dateien sind tabu/fremd geclaimt.
Im Claim-Bereich ist das Ziel dagegen scharf erreicht:
`props.ts` 0 · `water.ts` 0 · `propsGltf.ts` 0 · `fxLights.ts` 1 (Doku-Zeile,
Code rechnet den Wert aus). Damit existiert genau **ein** Definitionsort; die
verbleibenden Vorkommen sind Inventar + Folgebedarf (unten), nicht Streuung
im v2-FX-Lichtpfad.

## 6. Offene Punkte / Folgebedarf

1. **`lights.ts`** (Claim `m11-render3d-mondboden-hemm` endete 19:16Z ohne `.lane-done`, Datei damit claimfrei): `WISP_LIGHT_COLOR`
   (`0x59ffe6`, 3. Kopie) auf `FX_LIGHT_V2.mushroomMirror` ziehen;
   `0x8fa0a6` (GLSL-Glint) auf `PAL[C.paleMist]`. `FIREFLY_LIGHT_COLOR`
   (Z. 387) ist schon `PAL[C.amber]` — nur Modul-Zuordnung offen, kein Wert.
2. **`bosses.ts`**: `MOOR_QUEEN_GLOW_COLOR` (4. Kopie) → Import aus
   `fxLights.ts`; danach `grep 0x59ffe6 src/render3d/*.ts` = 1 (nur lights.ts
   Kommentare) bzw. 0 nach Punkt 1.
3. **`src/worldgen/preview/textures.ts`** (`MUSHLIGHT_LEUCHT`,
   `MUSHLIGHT_KERN`, `MUSHLIGHT_HALO`): v1-Preview-Farben; gleiche
   Licht-Ausnahme, aber anderer Pfad — eigene Karte, sobald v1-Sheets neu
   gebacken werden.
4. **`water.ts:965-972`** (`0x3a4a5c`, `0x101724`) auf `PAL[C.fogBlue]` /
   `PAL[C.night]` umstellen (Paletten-Duplikat, kein FX-Licht) — kleine Karte,
   Optik bitgleich erwartbar, aber nicht in diesem Claim geprüft.
5. **`props.ts` Ziel-/Nacht-Tint-Töne** (`PROP_ZIEL_STEIN/HOLZ/PILZ_HUT`,
   `PROP_NIGHT_TINT`): Migrationskandidaten für PAL-Indizes; die Töne liegen
   bewusst außerhalb (Licht-/Material-Ausnahme) — Entscheidung der
   Props-/Palette-Lane, nicht hier.
6. `GLOW_SCREEN_BLEND` (lights.ts:266) ist **keine** Farbe (Blend-Faktoren) —
   Korrektur zum K1-Befund der Palette-Lane; kein SSOT-Bedarf.
7. Live-Pfad ist echtzeit- (nicht frame-)deterministisch → das Pixel-Gate
   läuft auf dem Harness aus den Produktionsmodulen; der echte Pfad ist über
   die Laufzeit-Werte (G6/G6b) abgesichert. Ein Frame-Freeze-Hook (z. B.
   `?frame=T`) wäre die Erweiterung, falls künftig ein Live-Pixel-Gate nötig
   wird (main.ts = fremder Claim).
