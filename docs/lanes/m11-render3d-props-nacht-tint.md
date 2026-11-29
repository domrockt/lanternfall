# Lane m11-render3d-props-nacht-tint

**Auftrag:** Muss 3 der Folgeabnahme (art-director R2, 2/3/3/3/3 — docs/lanes/m11-scene-folgeabnahme.md K2 auf main seit f7c3c01f):
GLB-Props wirkten in Übersicht/Ufer **entfärbt blassgrau** statt als Nacht-Objekte. Hebel (Lane-Empfehlung):
Material-Ambient/Nebel-Anteil der GLB-Props in `src/render3d/props.ts` / `propsGltf.ts` so tonen, dass die dunkle
Grundtönung erhalten bleibt und warme Laterne-Akzente auf der Lichtseite wirken.

## Karten

- **K1 (#19330) Bestandsaufnahme + Baseline-Probe** — Commit fedf6793. Probe `scripts/m11-props-nacht-tint-probe.mjs`
  (Shots übersicht/ufer 1280×720 nativ, WebGL-Renderer-String, 0 JS-Fehler, propsStatus, p95 rAF). Vorher-Shots +
  JSON in `~/games/.evidence/m11-render3d-props-nacht-tint/` (props-nacht-tint-vorher.json, -vorher-*.png).
- **K2 (#19331) Nacht-Tönung** — Commit b853b148. Nachher3-Shots in `shots/abnahme/` + Belege im Evidence-Ordner.
- **K3 (#19332) Tests + Nachweise** — Commit 60996237. `tests/render3d-props-nacht-tint.test.ts` (7 Tests),
  Regression-Pins aus der Folgeabnahme-Belegung bestätigt: **56 GLB-Instanzen, `failed: []`** (propsStatus im
  Nachher3-JSON).
- **K4 (#19333) Doku + .lane-done** — dieses Dokument.

## Root cause (K2-Diagnose, Versuch 2)

Die Szene hat `Fog(#607183, 12, 44)`. Die Übersicht-Kamera (eye 126/92/134, ~148 m) liegt **weit über fogFar=44**:
sie fegte ALLE Prop-Materialien (MeshToonMaterial mit `fog: true`) zu 100 % in die helle Nebelfarbe #607183 —
exakt das blassgrau des FAIL-Befunds. Terrain/Wasser sind ShaderMaterials mit `fog=false` und blieben nachtdunkel.
Der blassgrau-Anteil war also überwiegend **Fog**, nicht Ambient. Diag-Belege: scene-dump-nachher3.json,
exp-hide-on/off-Shots im Evidence-Ordner (Props versteckt → blassgrau verschwindet).

## Umsetzung (src/render3d/props.ts + propsGltf.ts)

Vier Zahlen, zusammen wirksam (alle im Test gepinnt):

| Hebel | Wert | Wirkung |
|---|---|---|
| `PROP_NIGHT_GRADIENT_STEPS` | `[46, 92, 205]` | eigene 3-Stufen-Toon-Rampe der Props, Top-Stufe < 255 → Mondseite erreicht kein Near-White (geteilte Rampe hatte 255) |
| `PROP_NIGHT_TINT` | `0x7e8899` | kühler Multiplikator (r<g<b) auf Albedo/Fallback-Farbe → dunkle entsättigte Grundtönung statt Tagschau-Grau |
| `PROP_NIGHT_AMBIENT_SCALE` | `0.45` | Ambient-/Hemi-Irradiance im Fragment gedimmt (onBeforeCompile, idempotent, eigener `customProgramCacheKey`); direkte Lichter unangetastet → warme Laterne bleibt |
| `PROP_NIGHT_FOG_SCALE` | `0.4` | Fog-Faktor derselben Materialien gedimmt — Props behalten Tiefenstaffelung, lesen sich aber aus der Übersicht als Nacht-Objekte |

Werte-Rationale (Analyse-Regel 3, kein Hand-Tuning im Loop): ein Sweep gegen das Zielbild war nicht automatisierbar
(visuelles Kriterium, art-director). Entscheidung festgehalten: Ambient ×0,45 (≈ Hemi 0,55 → effektiv ~0,25,
Moor-Nacht-Richtung der lighting-mood-Lane), Rampe ≈ ×0,8 der geteilten Stufen, Fog ×0,4 (Rest-Dunst hält Tiefe).

## Messwerte (iGPU, RPL-S)

Renderer (Pflicht je Beleg): `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein SwiftShader.
Alle Läufe 0 JS-Fehler, 1280×720 nativ.

| Metrik | Vorher | Nachher3 |
|---|---|---|
| lumaP98 Übersicht | 81,15 | **69,45** |
| lumaP98 Ufer | 82,15 | **62,58** |
| Michelson-Kontrast Übersicht | 0,562 | 0,506 |
| **p95 JS-Frame-Zeit** | **16,70 ms** | **16,70 ms** (300 rAF-Samples; unverändert — Patch ist Uniform/Fragment-only, keine Allokation im Frame) |

Sichtvergleich: vorher blassgraue Silhouetten (Bäume/Grabsteine/Zäune nahezu weiß), nachher dunkle kühle Objekte mit
warmem Laterne-Kern auf der Lichtseite (shots/abnahme/m11-props-nacht-tint-{vorher,nachher3}-*.png).

## Tests (K3)

`npx vitest run tests/render3d-props-nacht-tint.test.ts` → 7/7 grün; Full-Suite grün (3671 Tests). Gepinnt: Rampe,
Tint-Kanäle, Ambient-/Fog-Skalare, GradientMap-Cache (Nearest, keine Mipmaps), Patch-String-Replacements + Idempotenz
+ Program-Cache-Key, keine Mutation der Eingabefarbe. Nebenfix: Beleg-Hook `__lf3dProps` über `globalThis` statt
`window` (Browser-äquivalent; props-bind-/ruinen-props-Node-Tests wieder grün).

## Abnahme (K4)

- **Art-Director (Sichtabnahme, 2026-11-29): PASS** — Übersicht vorher 2 → nachher3 4, Ufer vorher 2 → nachher3 4.
  Muss-3-Kriterium „Props als Nacht-Objekte lesbar, kein blassgrau-Auswaschen“ erfüllt; Laternen-Warmakzente ok.
  Nachbessern-Hinweis (nicht Muss, an Lead/Port-Lane): **Zäune und der große Ufer-Baum (oben rechts) bleiben
  blassgrau** — vom Nacht-Tint ausgespart; bei der nächsten Gesamt-Szenen-Abnahme prüfen. Gegner sind in den Shots
  nur als winzige Punkte erkennbar (nicht Gegenstand dieses Kriteriums).
- **Reviewer: PASS** — Patchlogik gegen three 0.187.0 (exakt gepinnt) verifiziert: `RE_IndirectDiffuse` für Toon
  definiert, `irradiance`-Skalierung wirkt vor dem Konsum in `lights_fragment_end`; `fog_fragment`-Replacement
  entspricht dem Linear-Zweig; keine Allokation im Frame. Folgekarten-Vorschläge (blockieren nicht):
  1. Fog-Patch implementiert nur den linearen Fog und löscht den `FOG_EXP2`-Ast — bei Fog-Wechsel würden Props
     stillschweigend falschen Nebel bekommen (heute linear, latent).
  2. `customProgramCacheKey` greift auch bei Materialien, deren Replace-Anker ins Leere laufen → unnötige
     Program-Variante; Anker-Treffer asserten.
  3. Replace-Anker sind upgrade-brüchig: nach einem three-Upgrade Probe (`scripts/m11-props-nacht-tint-probe.mjs`,
     lumaP98) erneut laufen lassen.

## Grenzen / offene Punkte

- `propsGltf.ts` war bis zum after-Merge in der ruinen-bind-Lane beansprucht; Änderungen beschränken sich auf die
  Night-Tönung + Hook (after: merge-m11-render3d-ruinen-bind).
- Rezepte/GLBs unverändert; Props-Bindung unverändert (56 GLB-Instanzen, `failed: []` — Regression-Pin bestätigt).
- Eine erneute Folgeabnahme legt der Lead separat an (nicht diese Lane, 3-FAIL-Regel).
