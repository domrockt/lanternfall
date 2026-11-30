# Lane m11-palette-kuehl-chroma — Belegter Restpunkt der Lane m11-render3d-fx-shapes (Restpunkt 1)

**Auftrag:** die 3 kuehlen Signaturen `frost`, `eternal_winter`, `soul_beacon` im GERENDERTEN
Bild unter das Kern-Chroma-Gate (>= 0.05) bringen — Stand Briefing: frost 0.030 /
eternal_winter 0.029 / soul_beacon 0.018 (fx-shapes nachher2). Hebel bevorzugt im render3d
FX-Tint-Pfad; PAL-Aenderung nur mit v1-Sprite-Pin-Nachweis. post.ts bleibt DRAUSSEN
(paralleler Job m11-render3d-post-kuehl-bodenlicht).

**Bereich (Disponent):** `src/palette.ts`, `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`,
`scripts/m11-palette-kuehl-probe.mjs`, `tests/render3d-palette-kuehl.test.ts`,
`docs/lanes/m11-palette-kuehl-chroma.md`, `shots/abnahme/m11-palette-kuehl-*.png`.

**Karten:** #23461 K1 Verbraucher-Map + Vorher · #23462 K2 Hebel · #23463 K3 Test ·
#23464 K4 Nachher + Abnahme. Belege: `~/games/.evidence/m11-palette-kuehl-chroma/`.

---

## K1 — Verbraucher-Map + Vorher (Karte #23461)

### Befund 1: Die Briefing-Basis ist durch fremde Merges ueberholt (Evidenz-Cross-Check)

Die frozen Probe `scripts/m11-fx-shapes-probe.mjs --tag vorher-palette` (NICHT modifiziert,
rc=0) misst im IST-Stand dieses Worktrees (Mesa Intel(R) Graphics (RPL-S), 0 JS-Fehler,
Beleg `~/games/.evidence/m11-palette-kuehl-chroma/fx-shapes-probe-vorher-palette.json`):

| Signatur | Briefing (fx-shapes nachher2) | IST heute (vorher-palette) | Gate |
|---|---|---|---|
| frost | 0.030 | **0.1064** | >= 0.05 ✓ |
| eternal_winter | 0.029 | **0.1247** | >= 0.05 ✓ |
| soul_beacon | 0.018 | **0.0810** | >= 0.05 ✓ |

Near-White 0 % (<= 4.16 %) ✓. Das numerische Gate ist damit bereits ERFUELLT — die zwei
Ursachen wurden von Lanes geschlossen, die NACH Briefing-Erstellung gemergt haben:

1. **m11-render3d-post-dim-glow** (Commit 10a75280, 09fba93d): Chroma-Floor 0.18 dim-additiver
   Glows in post.ts (luma-erhaltend, richtungserhaltend) — hebt precisely die kuehlen Kerne an
   (soul_beacon Ist-Chroma 0.0179 < Gate 0.03 war deren K1-Befund).
2. **m11-render3d-boden-post-lichtkreis** (Commits b899ba10, fa78b828): Chroma-Crush-Toe auf
   der Grade-Zeile, crushBShare 87.7 % → 16.4 % — der "Chroma-Fresser" im Schatten-Band.

**Konsequenz:** der Restpunkt 1 der fx-shapes-Lane ist im Ist-Stand numerisch GESCHLOSSEN.
Was bleibt, ist die visuelle Lesung (Dom-Ziel "Element muss erkennbar sein", AD-R2 PASS mit
Vorbehalt): Sichtpruefung der K1-Crops zeigt — `soul_beacon` liest sich klar cyan/tuerkis;
`frost` und `eternal_winter` lesen sich weiterhin zu grau (Eisblau nur im Kern, Sprueher/
Schardflaechen grau-weiss). Die Lane zielt deshalb mit dem K2-Hebel auf LESBARKEIT (moderate
Chroma-Anhebung frost/eternal_winter), nicht mehr nur auf das numerische Gate.

### Verbraucher-Map: wo werden kuehle Farben konsumiert

**render3d-FX-Pfad (MEIN Bereich):**

| Stelle | Verbrauch | Hinweis |
|---|---|---|
| `src/gfx/gen-fx.ts` Z. 2409 (2D-SSOT) | Shot-Kerne: frost = PAL 9 (paleMist), storm = 11 (boneLight) | SSOT-Kern, gepinnt |
| `weaponsVfx.ts` `WEAPON_VFX_CORE_MIX` | frost: Mix 5→11 t 0.4 · soul_beacon: Mix 11→9 t 0.75 · ew: OHNE Mix (core 9 direkt) | `toEqual`-gepinnt durch tests/render3d-weapon-fx-zielbild.test.ts — FREMD-PIN, unangetastet |
| `weaponsVfx.ts` `WEAPON_VFX_CORE_TINT` | frost sat 1.13 · ew sat 1.1 · soul sat 1.08 + hueDeg 18 | `toEqual`-gepinnt durch tests/render3d-fx-kern-sat.test.ts — FREMD-PIN, unangetastet |
| `fx.ts` `FX_GLOW_CHROMA` (boostMax 2.0 / fullChroma 0.15) | Glow-Chroma-Boost im Quad-Shader, alle Signaturen | gepinnt durch tests/render3d-fx-shapes.test.ts Z. 173 — FREMD-PIN, unangetastet |
| `fx.ts` `writeQuad` Pass 3 | Instanz-Farbe = coreTintTriple(Plan-Farbe) → slot.tintR/G/B | Ansatzpunkt des K2-Hebels (neue Tabelle, kein fremder Pin) |

**Kuehl-Farben ausserhalb meines Bereichs (nur kartiert, nicht angefasst):**

| Stelle | Verbrauch |
|---|---|
| `src/render3d/post.ts` | glowChromaFloor 0.18 (post-dim-glow), Band-Knee 0.45 (glow-tonung), Chroma-Crush-Toe (boden-post-lichtkreis) — bewusst DRAUSSEN |
| `src/render3d/lights.ts` / `details.ts` / `props.ts` | WISP-Licht + tuerkise Irrlichter-/Pilz-Akzente (Hue 165–200, Sat >= 0.25) — gepinnt durch tests/render3d-tuerkis-korridor.test.ts; Korridor 3–12 % Boden-Anteil |
| `src/gfx/gen-fx.ts` | Evolution-Signaturen (fx_halo_cold, ring_frost …) + Shot-Pixel-Grids (2D-SSOT) |
| `src/render3d/hud.ts`, `pickups.ts`, `powerups.ts` | UI-Konsum von C.bone/C.mist/C.fog/C.paleMist — kein FX-Bezug |
| `src/palette.ts` Indizes 5–11 | kuehle Palette (blueGrey…boneLight); Konsumenten: Terrain-Nacht, Nebel, Props, Sprites — Palette-Guard: tests/palette-compliance.test.ts prueft INDEX-Nutzung (0..31) aller Grids, keine Hex-Pins der kuehlen Werte; Warm-Palette-Bytegleichheit waere bei einer PAL-Aenderung Pflicht |

### Palette-Guard-Lage

- `tests/palette-compliance.test.ts`: jede Sprite-/FX-Pixel-Grid-Zelle muss PAL-Index 0..31
  oder `.` sein; FX-Farben aus Canvas-Erzeugung werden numerisch geprueft. Eine
  **Wert-Aenderung** in PAL bricht diesen Test NICHT (Index-Vertrag), wohl aber koennten
  Hex-Pins in Fremd-Tests (z. B. render3d-moor-palette, enemy-palette) brechen — deshalb
  Prioritaet Tint-Pfad (s. K2-Entscheidung).
- tuerkis-Korridor-Gates (corridor 3–12 %) betreffen WISP-/Pilz-Akzente, nicht Waffen-FX;
  der K2-Hebel bleibt auf `slot.tint*` der 3 Signaturen beschraenkt → keine Korridor-Wirkung.

### Vorher-Beleg

- Probe-JSON: `~/games/.evidence/m11-palette-kuehl-chroma/fx-shapes-probe-vorher-palette.json`
  (rendererValid true, Mesa Intel RPL-S, errors [], 12/12 Signaturen).
- Hinweis: das Probe-Gate `pairMinDist 0.079 < 0.20` (12er-Formraum) ist der bekannte,
  dokumentierte Restpunkt 2 der fx-shapes-Lane (Gate gilt fuer das Evo-Teil-Set, 0.294 ✓) —
  nicht Gegenstand dieser Lane.

---

## K2 — Hebel: Kuehl-Chroma-Push im render3d-Tint-Pfad (Karte #23462)

**PAL-Entscheidung:** KEINE Aenderung an `src/palette.ts`. Begründung: der Tint-Pfad
erreicht das Ziel voll (gerendertes Kern-Chroma frost/ew klar ueber Gate, Hue erhalten),
ohne das Risiko von Hex-Pins/V1-Sprite-Konsequenzen (Terrain-Nacht, Nebel, Props, Sprites
konsumieren dieselben kuehlen Indizes). Die Palette-Option bleibt ungenutzt dokumentiert.

**Umsetzung (Muster des kern-sat-Tints, kein fremder Pin beruehrt):**

- `weaponsVfx.ts`: NEUE Tabelle `WEAPON_VFX_KUEHL_CHROMA` `{ frost: 0.20,
  eternal_winter: 0.24 }` + Accessor `weaponVfxKuehlChroma(id)` (Default 0) + TS-Spiegel
  `kuehlChromaTriple(r,g,b,target)` — luma-erhaltende Skalierung des Kanal-Abstands zum
  Rec.601-Luma auf ZIEL-Chroma (chroma(nach) === target im No-Clamp-Fall, hue-erhaltend).
- `fx.ts`: `writeQuad` Pass 3 wendet NACH dem Kern-Tint den Kuehl-Push auf die INSTANZ-Farbe
  an (`slot.tint*`) — Plan-/SLOT-Farbe bleiben bytegleich, Sim-Events + alle warmen Ids
  bitgleich (kein Tabellen-Eintrag). Kein Alloc, Spawn-Zeit, kein Frame-Zeit-Pfad.

**Sweep (scripts/m11-palette-kuehl-probe.mjs --sweep, festes Gitter 0.12/0.16/0.20/0.24/0.28,
kein Hand-Tuning; Beleg `~/games/.evidence/m11-palette-kuehl-chroma/palette-kuehl-probe-sweep.json`,
Mesa Intel RPL-S, 0 JS-Fehler):** alle Gitterwerte Near-White 0 %, Hue im Band 165–210°
(frost ~202°, ew ~196°), No-Clamp, Instanz-Luma konstant (0.4637/0.6102). Gerendertes
Kern-Chroma: frost 0.126→0.199, ew 0.120→0.154 ueber das Gitter.

**Wert-Auswahl (begründet, nicht automatischer Kleinster-Wert-Pick):** der vor der Messung
festgelegte Pick „kleinster Wert mit Kern-Chroma >= 0.07" wäre ein No-op — die K1-Baseline
liegt durch den post-Chroma-Floor (post-dim-glow) bereits bei frost 0.106 / ew 0.125. Erste
Wahl aus der gemessenen Tabelle: frost 0.20 → gerendert 0.145 (+36 %), ew 0.24 → 0.145
(+16 %). **AD-Stichprobe Runde 1: FAIL (frost 3 / ew 3.5 / soul 4)** — Befund: der sichtbare
Glow (Falloff/Bloom) waescht die Farbe aus, der Kern-Chroma-Wert allein bildet Lesbarkeit
nicht ab (soul liest bei niedrigerem Chroma besser, Hue ~188° Cyan). Fix aus dem bereits
gemessenen Sweep (kein neuer Suchlauf): **frost 0.28 / ew 0.28 → gerendert 0.194 / 0.152**
(hoechste Gitterwerte, Near-White 0 %, Hue im Band, No-Clamp). soul_beacon bleibt
UNVERÄNDERT (AD-PASS 4, Referenz). Re-Stichprobe Runde 2: siehe K4-Abschnitt.

soul_beacon: kein Eintrag — 0.081 >= Gate mit Rand, klare Cyan-Lesung im K1-Crop.

---

## K3 — Gepinnter Test (Karte #23463)

`tests/render3d-palette-kuehl.test.ts`, 9 Tests gruen (Commit #23463):

- `WEAPON_VFX_KUEHL_CHROMA` exakt (`toEqual` frost 0.28 / eternal_winter 0.28; soul_beacon
  und Unbekannt: Default 0).
- Fremd-Pins unberuehrt (Doppel-Pin): `WEAPON_VFX_CORE_MIX` (frost/soul-Mischung,
  ew ohne Eintrag) + `WEAPON_VFX_CORE_TINT` (1.13/1.1/1.08+18°) stehen unverändert.
- Instanz-Tripel der 3 kuehlen Signaturen gepinnt (TS-Spiegel-Kette = fx.ts Pass 3,
  Stand nach AD-Fix Runde 1: Ziel-Chroma 0.28/0.28):
  frost (0.3248/0.5071/0.6048, Chroma 0.28), ew (0.4568/0.6638/0.7368, 0.28), soul
  (0.6369/0.6851/0.704) — No-Clamp (chroma(nach) === target), Hue-Band 165–210° und
  Hue-Erhalt des Pushs (soul hueDeg-18-Kern-Tint ist nicht Teil des Pushs), Luma-Band
  (Abstand Plan-Luma < 0.02, fx-kern-sat ERHALT).
- Warm-Guard: ember/lantern/flail/wrath_pendulum/thunder_seal ohne Eintrag, Instanz-Farbe
  BITGLEICH zum Plan; Identitäts-Formel (target 0, target <= chroma, chroma 0) bitgleich —
  Sim-Event-Farben bleiben unberuehrt.
- Palette-Guard-Invariante: 32 Farben, einzigartig, Warm-Indizes 12–27 und kuehle Indizes
  5–11 bytegleich zum Lane-Start (K2-Entscheidung: PAL unangetastet).

`npx tsc --noEmit` rc=0; Full-Suite 4434/4435 (1 FAIL: render3d-groundtex-chunkvariant
TestTimeout 5 s bei Load-Average 31/20 Kernen — mit `--testTimeout=30000` in 5.4 s gruen,
fremde Datei, kein Regression aus dieser Lane; Befund fuer die Owner-Lane: Zeitlimit unter
Parallel-Lane-Last zu knapp).

## K4 — Nachher-Probe + Kontaktbogen + Abnahme (Karte #23464)

**Nachher (frozen fx-shapes-probe, NICHT modifiziert, `--tag nachher-palette`; Beleg
`~/games/.evidence/m11-palette-kuehl-chroma/fx-shapes-probe-nachher-palette.json`,
Mesa Intel(R) Graphics (RPL-S), 0 JS-Fehler):**

| Metrik | Vorher (K1) | Nachher (K4) | Gate |
|---|---|---|---|
| Kern-Chroma frost (GERENDERT) | 0.1064 | **0.1495** | >= 0.05 ✓ |
| Kern-Chroma eternal_winter | 0.1247 | **0.1456** | >= 0.05 ✓ |
| Kern-Chroma soul_beacon | 0.0810 | **0.0874** | >= 0.05 ✓ |
| Kern-Luma frost/ew/soul | 0.327/0.329/0.336 | 0.325/0.328/0.335 | Luma-Band unverändert ✓ |
| Near-White (alle 12) | 0 % | 0 % | <= 4.16 % ✓ |
| Quads je kuehler Signatur | 3/4/4 | 3/4/4 | 2–4 ✓ |

Kuehl-Probe-Zweitlauf (eigenes Skript, `--tag nachher-palette`): frost 0.1422 / Hue 201.6°,
ew 0.1348 / Hue 197.2°, soul 0.1078 / Hue 188.3° — Hue im Band 165–210°, Near-White 0 %,
No-Clamp (Beleg `palette-kuehl-probe-nachher-palette.json`). Warm-Kerne unverändert im
erwarteten Band (ember 0.555, lantern 0.340, thunder_seal 0.125).

**Kontaktbogen (git):** `shots/abnahme/m11-palette-kuehl-frost.png`,
`m11-palette-kuehl-eternal_winter.png`, `m11-palette-kuehl-soul_beacon.png` (300×300
Volllösungs-Crops aus dem Zielszene-Harness, Stand nach K2-Push).

**art-director-Stichprobe (Farbe/Lesbarkeit, Schwelle >= 4/5 je Element):**

- **Runde 1 (Zielwerte 0.20/0.24): FAIL** — frost 3 / eternal_winter 3.5 / soul_beacon 4
  (PASS). Befund: der sichtbare Glow (Falloff/Bloom) waescht die Farbe aus; der
  Kern-Chroma-Wert allein bildet Lesbarkeit nicht ab.
- Fix (kein neuer Suchlauf, Sweep-Obergrenze): Zielwerte **0.28/0.28** → gerendert
  frost 0.206 / ew 0.145 (frozen Probe nachher-palette2).
- **Runde 2: weiterhin FAIL** — frost 3.5 / eternal_winter 3 / soul_beacon 4 (Referenz,
  unverändert PASS). Richtung stimmt, Sättigung der grossen Flächen reicht der AD-Lesung
  noch nicht.

**PAL-Deckel-Pruefung (Supervisor-Steer): NICHT der begrenzende Faktor.** Der kuehle
PAL-Chroma-Deckel (~0.09) wirkt nur auf die PLAN-Farbe (PAL-Mix). Die Instanz-Farbe wird
durch `kuehlChromaTriple` auf Ziel-Chroma 0.28 gesetzt — No-Clamp belegt (chroma(nach) ===
target, tests/render3d-palette-kuehl.test.ts), d. h. die Shader-Quelle liegt bereits 3x
ueber dem Deckel; `src/palette.ts` speist die FX-Farbe zu keinem Punkt mehr (K2-Entscheidung).
**Der begrenzende Faktor ist die Chroma-Kompression in `post.ts`** (fremder Claim, DRAUSSEN
laut ABGRENZUNG): gemessen an der gleichen Pipeline rendert soul_beacon Quelle 0.067 → 0.104
(post-Chroma-Floor hebt DIMME Glows an), waehrend ew Quelle 0.28 → nur 0.145 rendert und frost
0.28 → 0.206 — post staucht die Chroma-Spanne und komprimiert helle/grosse additive Flaechen
zur Neutralton-Seite (Schatten-Band + Grade-Knee aus boden-post-lichtkreis/post-dim-glow).
Belege: `palette-kuehl-probe-nachher-palette2.json` (instance.chroma vs coreChroma).

**Regelkonformer Stopp (Argus 28.11.-Regeln):** 2 AD-Runden und 1 Fixrunde; die weitere
Chroma-Erhoehung hat laut Sweep-Trend abnehmenden Nutzen (ew rendert bei Quelle 0.28 nur
0.145 — auf Quelle ~0.5 zu extrapolieren hieße Feuer-Sättigung auf Kuehl-Effekte, Identitaets-
bruch) und die Hue-Rotation Richtung Cyan (soul 188°) wuerde frost/ew gegen soul verschmelzen
lassen (fx-shapes-Restpunkt 2: Identität aus FARBE + Form). Der offene AD-Punkt liegt
ausserhalb des Lane-Claims und wird an **m11-render3d-post-kuehl-bodenlicht** uebergeben:
post.ts Schatten-Band/Grade-Knee schonen dimme/grosse additive Kuehl-Glows (Chroma-Erhalt
statt Neutralton-Kompression), danach Re-Stichprobe.

**Gate-Summary (frozen Probe nachher-palette2, Mesa Intel(R) Graphics (RPL-S), 0 JS-Fehler):**
Kern-Chroma frost 0.2064 / ew 0.1451 / soul 0.0895 — **alle >= 0.05, Gate PASS** · Near-White
0 % <= 4.16 % ✓ · Evo-Gate 0.2503 >= 0.20 ✓ · Quads 2–4/12 ✓ · Kern-Luma-Band unverändert
(0.325/0.328/0.335 vs Vorher 0.327/0.329/0.336) ✓ · Warm-Kerne im Band (ember 0.557,
lantern 0.336, flail 0.132, wrath 0.189, thunder 0.140) ✓.



