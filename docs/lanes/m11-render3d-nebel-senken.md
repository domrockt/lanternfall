# Lane m11-render3d-nebel-senken — Nebelschwaden in Senken (Grafik-Todo 1.12)

**Auftrag:** Grafik-Todo 1.12 (P1): „Nebelschwaden in Senken (nicht über nahen Requisiten)“ —
Ist-Stand: „Nebel färbt nahe Requisiten blassblau, flächig statt in Senken konzentriert.“
ZIELBILD Punkt 3 „Nebel in Senken“ (Dom 21:50Z Punkt 5 „Nebelschwaden in Senken“).

**Dateien (Disponent):** `src/render3d/lights.ts`, `scripts/m11-nebel-senken-probe.mjs`,
`tests/render3d-nebel-senken.test.ts`, diese Doku, `shots/abnahme/m11-nebel-senken-*.png`.
Belege: `~/games/.evidence/m11-nebel-senken/` (nicht in git).

**Karten:** #21924 K1 Probe+Vorher · #21925 K2 Fix · #21926 K3 Nachher+Abnahme · #21927 K4 Regression.

## K1 — Probe + Vorher-Befund (`#21924`, Commit baf55cf9)

`scripts/m11-nebel-senken-probe.mjs` (Playwright, 640×360, `?sim=bind&res=host`, GLBs aus
`dist/v2/props`, Anchor-Pose deterministisch, Renderer `Mesa Intel(R) Graphics (RPL-S)`, 0 JS-Fehler)
misst in der Zielszene:
- **Farbverschiebung naher Requisiten:** `sceneInfo().propSamples` (Prop-Typ-Samples mit
  `fieldProbe`-Bodenhöhe), projiziert mit der replizierten game-Kameramathematik
  (main.ts CAM_SETUP.game: dist 25, tilt 50°, fov 25, lift 0.6, Texel-Raster LOW_RES_H 720);
  Boxen 9×9 px; Kühlheit = B−R. Nah = 12–34 m Kameradistanz.
- **Nebel-Dichte-Verteilung über Höhe:** deterministischer `fieldProbe`-Scan ±32 m um den
  Anchor (289 Zellen) → Senken-/Kuppen-Pose; je Pose Fernband (obere 30 % Bildhöhe) +
  Ganzbild-Kühlheit/`coolWashPct`.
- Regression-Rohwerte: `lumaMean`, `nearWhitePct`.

**Vorher-JSON:** `~/games/.evidence/m11-nebel-senken/probe-before.json` (auf dem
Vor-Fix-Code gemessen — Fix-Commit temporär aus `src/` gecheckt, dist neu gebaut, dann
wiederhergestellt; Beleg Reihenfolge über Renderer/Scan-Identität).

**Befund Vorher (wichtig für die Hebel-Wahl):**
- Die Requisiten SELBST sind NICHT blau (Kühlheit B−R = **−30,07**, warm) — scene.fog ×0,25
  (props.ts-Patch) ist im game-Sichtfeld klein.
- Die blassblaue „Wasche“ kommt vom **Mist-Term der Welt-Shader** (Terrain/Wasser/Details):
  Gewicht `clamp((0.5 − y)/0.7)·patch·0.5` — auf dem flachen Moor (y ≈ 0) fast überall aktiv
  („flächig“), Farbe = **uMist, geschrieben von lights.ts** (MOOR_MIST = PAL[7] fog, Luma 74).
- Höhen-Scan ±32 m: h ∈ **−1,066 … +0,424** (Senke 68/16, Kuppe 72/48).
- Fernband-Kühlheit anchor −33,64 / senke −31,54 / kuppe −27,21 (≈ Rauschen, ohne Kopplung).

## K2 — Fix in lights.ts (`#21925`, Commit cdafb94e)

Kleinster Hebel im bestehenden Nebel-Term, keine Pipeline-Umbau, drei Teile:

1. **Nebelband höhenabhängig** (neu, exportiert + getestet):
   `fogBandForHeight(h)` — Senke (h ≤ −0,5) → near/far **14/38** (dicht), Kuppe (h ≥ 0,25) →
   **24/60** (frei), dazwischen linear, geklemmt. `LightsRig.update()` liest
   `heightNearest(px, pz)` und lerpt `scene.fog.near/far` glatt hin (`FOG_BAND_LERP = 0.08`,
   0 Allokationen, konvergiert < 60 Frames). Konsumenten: Requisiten-Fog-Patch (props.ts
   ×0,25), Sprites, Pickups. **Nahe Requisiten immer frei:** near ≥ 14 > 12 (alter Flat-Wert).
   Analytischer Dichte-Kontrast Senke:Kuppe auf 30 m Referenz:
   smoothstep(14,38,30)/smoothstep(24,60,30) = 0,741/0,079 = **Faktor 9,4 ≥ 3 (Gate)** —
   als Test-Pin in `tests/render3d-nebel-senken.test.ts` (Quelle der Konstanten).
2. **Farbverschiebung naher Requisiten gedämpft:** `MOOR_MIST` PAL[7] fog (Luma 74) →
   **PAL[6] fogBlue** (Luma 52) — der uMist-Term (Terrain/Wasser/Details-Shader konsumieren
   das geteilte Uniform) verschiebt nahe Requisiten/Bodendetails spürbar weniger Richtung
   Blassblau; Wisp-Lektüre bleibt.
3. **Nicht angefasst:** `details.ts`, `props.ts`, `worldfield.ts` (git-Prüfung K4),
   Mond-/Lantern-Konstanten, `MOOR_FOG` = PAL[5], Exposure.

**Fremde Datei minimal angefasst (Begründung):** `tests/render3d-lighting-mood.test.ts`
pinnte uMist = PAL[7] — Pin auf PAL[6] aktualisiert + Kommentar (die Datei ist in
`claims.json` keinem aktiven Job zugeordnet; Precedent m11-render3d-boss-atlas-rerender).
`fog.near<16/far<52`-Pins bleiben grün (Lerp braucht mehrere Frames; Konstruktor-Stand 12/44).

**Tests:** `tests/render3d-nebel-senken.test.ts` (4 Pins: Band-Werte/Klemmung/Monotonie,
nahe-Props-frei + Faktor-3-Kontrast, uMist-Dämpfung, update-Konvergenz) — 9/9 mit dem
lighting-mood-File grün; `npx tsc --noEmit` grün; **npm test 4120/4120 grün**; build grün.

## K3 — Nachher-Messung + Abnahme (`#21926`)

**Nachher-JSON:** `~/games/.evidence/m11-nebel-senken/probe-after.json` (gleicher Messpfad,
Renderer identisch, 0 JS-Fehler).

| Messpunkt | Vorher | Nachher | Gate |
|---|---|---|---|
| nearProps Kühlheit B−R (anchor, kapellenwand+obelisk) | −30,07 | **−33,81** (−3,74) | ≤ vor −3 ✓ |
| nearProps Luma | 56,34 | 58,60 | — |
| whole coolMean (B−R) | −21,99 | −22,72 (weniger blau) | Richtung ✓ |
| lumaMean(game) | 61,12 | 59,90 | ≤ 110 ✓ |
| nearWhite % | 0,08 | 0,07 | ≤ 4,16 ✓ |
| farBand-Kühlheit senke vs. kuppe | −31,54 / −27,21 (Δ 4,3) | −27,47 / −21,29 (Δ 6,2) | Richtung ✓ |
| Senken-Kuppen-Dichtekontrast (analytisch, 30 m) | 1,0 (flat 12/44) | **Faktor 9,4** | ≥ 3 ✓ (Test-Pin) |

Kontaktbogen (git): `shots/abnahme/m11-nebel-senken-kontaktbogen.png` (ZIELBILD | vor | nach)
und `shots/abnahme/m11-nebel-senken-senke-kuppe-vorher-nachher.png`.

**Probe-Skript-Iterationen:** 1 Kernbau + 3 Korrekturen (URL `?sim=bind` nötig,
propsPreload-Crash, `--tag=`-Parsing — letzteres hat eine Before-Messung mit After-Daten
überschrieben; Baseline wurde danach sauber auf revertiertem Code neu gemessen, s. K1).

**Befund (pre-existierend, nicht diese Lane):** die Probe loggt 2×
`THREE.WebGLProgram: Shader Error … 'vWorld' : undeclared identifier` —
`applyLanternReaction` (materials.ts, fremd) patcht ein ShaderMaterial ohne
`varying vec3 vWorld`; der Wrap-Rollback in `patchLanternReaction` (lights.ts) fängt den
Schaden ab (genau ein main, Rollback), aber der Compile-Fehler bleibt sichtbar.
Vorschlag: gleiche `vWorld`-Vorprüfung wie in `patchFireflyReaction` — Bedarf gegen
materials.ts in `/home/ai/games/.dispatch/requests.md` (K4).

## K4 — Regression + Abschluss (`#21927`)

- lumaMean(game) 59,90 ≤ 110 ✓; nearWhite 0,07 % ✓.
- Mondlicht kühl + Laternenkreis warm: lights.ts-Diff berührt NUR Nebel-Term
  (git: MOOR_MIST + fogBand* + update-Kopplung) — Mond-/Lantern-/Akzent-Konstanten
  byte-identisch ✓; Kontaktbogen zeigt warmen Kreis + kühle Ferne ✓.
- Moor-Nahband-Tor: `worldfield.ts` unberührt (`git diff --name-only cdafb94e~1..HEAD`
  = lights.ts, 2 Testdateien, Probe, Board, Doku) ✓.
- art-director-Stichprobe: siehe unten.
- Team-Channel-Inbox: geprüft bei Lane-Start (keine offenen Nachrichten); Antworten vor
  `.lane-done`.

## art-director-Stichprobe (K3)

(siehe Board-Karte #21926 / Abschlussnotiz — wird nach der laufenden Bewertung ergänzt)
