# Lane m11-render3d-fx-nearest-und-review-fix

Zwei belegte Restpunkte am FX-Pfad in einem Job (nach Merge `m11-render3d-hit-evo-atlas`,
main `f8a0cf8e0`; Worktree-Basis `016617492`):

1. **Sprite-Sampling**: FX-Atlas soll mit `magFilter = NearestFilter` laden
   (`minFilter` bleibt Linear), damit 1-Texel-Strukturen nicht bilinear verschmieren.
2. **Reviewer-PASS-Nachtrag** aus `m11-render3d-hit-waffen-id`: Prototype-Ketten-Ids
   (`toString`/`__proto__`/`constructor`) dürfen nicht als Waffen-Ids durchschlagen.

---

## K0 — Verify-first (kein Produktions-Umbau, keine Code-Änderung)

Zeitbox eingehalten; Produktionsdateien nur gelesen.

### (a) Ist-Stand: der MagFilter-Hebel ist BEREITS auf main

| Befund | Beleg |
|---|---|
| `tex.magFilter = THREE.NearestFilter` | `src/render3d/fx.ts:453` (vor dieser Lane identisch vorhanden) |
| `tex.minFilter = THREE.LinearFilter` | `src/render3d/fx.ts:454` |
| `tex.generateMipmaps = false` | `src/render3d/fx.ts:455` |
| Eingeführt von | `cde233250` — Lane `m11-render3d-fx-lod-fenster`, Karte #30470 K5 („Hebel (a) NearestFilter umgesetzt") |

Damit war der im Briefing genannte Hebel (`LinearFilter` → `NearestFilter`) schon
gemergt, bevor diese Lane startete (die Atlas-Lane lief davor). **K1 ist deshalb
kein Code-Hebel mehr, sondern der fehlende Vertrag (Test-Pin) plus die offene
Smoothing-Frage im Bake-Pfad.**

### (b) Patch-Apply auf dem neuen main

`git apply -p1 --check ~/games/.evidence/m11-render3d-hit-waffen-id/review-fix-post-merge.patch`

| Datei | Ergebnis |
|---|---|
| `src/render3d/fx.ts` | OK (Hunk passt) |
| `src/sim/events.ts` | OK (Hunk passt) |
| `tests/render3d-fx-hit-einschlag.test.ts` | **FAIL** bei Zeile 221 (Kontext durch hit-evo-atlas-Merge verschoben) |
| `tests/sim-events.test.ts` | **FAIL** bei Zeile 269 (dito) |
| `docs/lanes/m11-render3d-hit-waffen-id.md` | (Doku-Hunk, nicht nötig) |

→ K2 wendet die zwei `src`-Hunks per Patch an und **portiert die zwei Test-Hunks
von Hand** (gleiche Assertions, an den neuen Kontext angepasst).

### (c) Historie der beiden Dateien

```
git log --oneline -5 -- src/render3d/fx.ts src/sim/events.ts
d44366f23 M10-m11-render3d-hit-evo-atlas: #33121 WIP — AD-Fix Runde 1 (…)
27909c84b m11-render3d-hit-evo-atlas: Supervisor-Snapshot WIP (9 Dateien …)
7cc64e711 M6-m11-render3d-hit-evo-atlas: #33119 K2 Bake + Mapping …
0f2b8b4ec M6-m11-render3d-hit-waffen-id: #32842 K2 Fix — SimEvent.weaponId …
3714858b7 M6-m11-render3d-fx-hit-einschlag: #32606 K4 R2 …
```

### (d) Bake-Pfad/Smoothing

`public/v2/fx/*.png` sind **exakt 128×128 px** (Stichprobe + Zählung: 84 Dateien),
`FX_SPRITE_TILE_PX = 128` (`src/render3d/fx.ts:222`). Der Bake blittet also 1:1 —
`ctx.imageSmoothingEnabled` hat dort **keine Wirkung** (kein Resample). Der alte
Kommentar „Downsample 512→128, geglättet" war veraltet; K1 korrigiert ihn und
setzt das Flag bewusst auf `false` (falls je ein größerer Quell-Frame kommt).

### (e) Vorher-Messung

Ein „Vorher" (Linear) lässt sich auf dem neuen main **nicht** durch bloßes Messen
reproduzieren, weil der Hebel dort schon Nearest ist — und K0 darf Produktionscode
nicht patchen. Die belastbare Vorher/Nachher-Zahl liefert deshalb K3 als echtes
A/B: identischer Build, identische Pose/Seed, **nur** der Filter wird im
Probe-Kontext (Route-Interception) umgeschaltet. Referenz aus der Vorlane
(Linear, gleiche Metrik): storm-Kern/Ring 27,03 % → nach Rebake 32,33 %.

Offene Referenzwerte der Vorlane (Sprite-Seite 3× nearest, Blitz f0–f3):
28,5/16,8/18,1/16,5 % → 58,9/63,4/38,6/38,3 %.

---

## K2 — Review-Fix aus `m11-render3d-hit-waffen-id` (Herkunft: Patch + Portierung)

Quelle: `~/games/.evidence/m11-render3d-hit-waffen-id/review-fix-post-merge.patch`
(Reviewer-PASS-Nachtrag, geprüft gegen main `ec0520481`).

| Teil | Herkunft |
|---|---|
| `src/sim/events.ts` (`simWeaponIdOf`) | **Patch angewandt** (`git apply -p1 --include='src/*'`), `hasOwnProperty`-Guard |
| `src/render3d/fx.ts` (`fxHitImpactTileForWeapon`, `fxHitTintForWeapon`) | **Patch angewandt**, gleiche Guard-Semantik |
| `tests/sim-events.test.ts` | **von Hand portiert** (Hunk FAIL bei Zeile 269): 3 Prototype-Assertions, Legacy-Feld-Pin per Destructuring, Produzenten-Test mit Kommentar-Strip |
| `tests/render3d-fx-hit-einschlag.test.ts` | **von Hand portiert** (Hunk FAIL bei Zeile 221): harte Tiles 59–63, 3 Prototype-Fälle (Tile + Tint) |
| `docs/lanes/m11-render3d-hit-waffen-id.md` | nicht übernommen (fremde Lane-Doku, Merge-Pipeline) |

**Eine bewusste Vertrags-Abweichung:** der Patch pinnte `lantern → Default-Tile`.
Seit `m11-render3d-hit-evo-atlas` hat lantern ein eigenes Einschlag-Tile —
`FX_HIT_IMPACT_BY_WEAPON.lantern = "lantern-einschlag"` (`src/render3d/fx.ts:313`)
und `fxHitImpactTileForSimWeapon(SIM_WEAPON_ID.lantern) = 64`. Der portierte Pin
lautet deshalb **64** (Begründung im Test-Kommentar); die Semantik des Fixes
(Guard gegen Prototype-Ketten) ist unverändert.

Belege: `npx vitest run tests/sim-events.test.ts tests/render3d-fx-hit-einschlag.test.ts`
→ 53/53 grün, `npx tsc --noEmit` rc=0.

---

## K3 — Messung (A/B nur Filter, identischer Build)

Werkzeug: `scripts/m11-fx-nearest-probe.mjs` — abgeleitet von
`scripts/m11-fx-zielbild-ad-probe.mjs` (gleiche Pose/Seed/Frame-Zählung,
`?zielszene=m25`); **einzige** Erweiterung: `--filter=linear|nearest` ersetzt
im Probe-Kontext (Route-Interception von `src/render3d/fx.ts`) die
magFilter-Zeile. Produktionscode bleibt unberührt, beide Läufe sind sonst
bytegleich verdrahtet.

Läufe (Renderer jeweils gültig, 0 JS-Fehler, 300 Gegner):
- `node scripts/m11-fx-nearest-probe.mjs --tag=vorher --filter=linear`
- `node scripts/m11-fx-nearest-probe.mjs --tag=nachher --filter=nearest`
- `node scripts/m11-fx-nearest-probe.mjs --analyze`

| Kennzahl (storm, 1280×720) | Linear | Nearest | Delta |
|---|---|---|---|
| Kern/Ring-Kontrast | 18,52 % | **59,55 %** | **+221,5 %** (Tor ≥ +15 %) |
| Kern-Luma | 218,15 | 208,53 | −4,4 % |
| Kern b−r | 16,44 | 23,26 | +6,82 |
| Knochen p99 | 157,82 | 154,25 | — |
| Kern : Knochen | 1,382 | 1,352 | −0,03 |
| Harte Kanten (Sobel-Share) | 0,577 | 0,569 | −0,008 |
| Draw-Calls / Tris | 30 / 773 430 | 30 / 773 430 | 0 |

- `texFilters` belegt: vorher `mag=1006 Linear`, nachher `mag=1003 Nearest`,
  `min=1006 Linear`, `mips=false` — beide Läufe wie gefordert.
- Sprite-seitig (3× nearest, Vorlane-Census) 58,9/63,4/38,6/38,3 % und
  `rampMedian`/`alphaStufen` unverändert (Filter sampelt nur, Sprite-Pixel
  bleiben bitgleich; `spritesWithIslandsLe2 = 0`, `maxMidToneShare = 0,726822`).
- **Nebenbefund:** mein Zusatz-Tor „kein Effekt verliert In-Game-Sobel-Kanten"
  schlägt für `frost` (0,741→0,529), `wrath_pendulum`, `eternal_winter`, `thorn`
  an — nicht Teil der Abnahme (der Still wird zeitbasiert bei 60 % TTL
  captured, also ggf. anderer Flipbook-Frame); Hypothese nicht separat belegt,
  bleibt Restpunkt.

Belege: `~/games/.evidence/m11-render3d-fx-nearest/` (`fx-nearest-vorher.json`,
`fx-nearest-nachher.json`, `fx-nearest-analysis.json`, `fx-nearest-summary.md`,
Stills/Sheets), Abnahme-Bilder in git:
`shots/abnahme/m11-fx-nearest-{vorher,nachher}-{1x,4x}.png` (Crop 218×218 @
195,75; 4× per Nearest-Replikation).


