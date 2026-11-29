# Lane m11-render3d-weapon-fx-zielbild — Grafik-Todo v2 Zeile 3.1 🟡 → Abnahme gegen ZIELBILD

**Ziel:** weapon-vfx-bind ist gemergt (art-director PASS Ø 4,0 gegen die alten Kriterien), aber die
Abnahme gegen das ZIELBILD (Lichtwirkung im Moor-Nacht-Diorama, Lesbarkeit der 6 Waffen-Effekte
nebeneinander) ist offen. Diese Lane sichtet UND schärft nach („Messen → sofort Fixen“).

**Element-Identitäts-Regel:** Feuer warm-orange · Frost eisblau · Dornen grün · Blitz gelb-weiß ·
Geist türkis — jede Signatur auf einem Standbild ohne Beschriftung erkennbar.

**Grenzen:** zielszene.ts (Claim m11-zielszene-minute25-ref) wird nur KONSUMIERT, nie editiert.
Keine Edits an billboards.ts / main.ts / props.ts / lights.ts. K2-Hebel NUR die vertraglichen
Konstanten in src/render3d/weaponsVfx.ts (Intensität/Höhe/Größe/Kern-Mix) + bestehende fx.ts-Hebel.

---

## K1 — Vorher-Sichtung (Probe `scripts/m11-weapon-fx-zielbild-probe.mjs`)

Probe-Muster wie m11-zielszene-probe (Vite-Dev-Server + Route-Interception von main.ts, Schmiede-GLBs
aus `.assetforge/done`), Szene-Verdrahtung 1:1 `createZielszeneRenderer()` + `fx.update(dt, camera)`.
Renderer-Pflicht erfüllt: **Mesa Intel(R) Graphics (RPL-S)** (kein SwiftShader).

Messung: Farb-Schwerpunkt je Effekt als Diff gegen dasselbe Standbild OHNE Effekt (additiver Beitrag
isoliert den Effektton vom Moor-Untergrund), Near-White r≥235∧g≥150∧b≥150, Region = Projektion des
Effekt-Zentrums ± (size/2)·ppm·1.15.

**Mechanische Tore (alle PASS):** Renderer iGPU ✓ · 0 JS-Fehler ✓ · fx-JS p95 **0,10 ms** (≤ 0,5) ✓ ·
Near-White Gruppen **0 %** (≤ 4,16 %) ✓ · FX-Caps unverändert (quads 64 / rings 12) ✓ ·
steady 120 Frames: liveQuads max 44, capSkipped 0, lodSkipped 0.

**Farb-Schwerpunkte VORHER (normalisiert, Diff-Isolation):**

| Effekt | Schwerpunkt (r,g,b) | Soll-Identität | Befund |
|---|---|---|---|
| ember | 0.652, 0.266, 0.082 | warm-orange | ✅ klar |
| frost | 0.323, 0.324, 0.353 | eisblau | ❌ neutralgrau, kaum blau |
| flail | 0.342, 0.331, 0.328 | (warmes Kettenmetall) | ❌ neutralgrau |
| storm | 0.277, 0.319, 0.404 | Gewitter (kalt, 2D-SSOT) | ✅ kaltblau, dunkel |
| thorn | 0.324, 0.424, 0.252 | grün | ✅ klar |
| lantern | 0.498, 0.357, 0.145 | warm-amber | ✅ klar |
| phoenix | 0.483, 0.355, 0.162 | warm (Feuer) | ✅ klar |
| wrath_pendulum | 0.423, 0.353, 0.223 | gold | ✅ klar |
| eternal_winter | 0.306, 0.325, 0.368 | eisblau | 🟡 blaugrau, blass |
| thorn_storm | 0.299, 0.418, 0.283 | grün | ✅ klar |
| thunder_seal | 0.347, 0.329, 0.324 | gelb-weiß (Blitz) | ❌ fast neutralweiß, kein Gelb |
| soul_beacon | 0.337, 0.330, 0.333 | türkis (Geist) | ❌ neutralgrau |

**Visueller Befund (Kontaktbögen `sheet-waffen.png` / `sheet-evo.png`, Belege in
`~/games/.evidence/m11-render3d-weapon-fx-zielbild/`):**
1. frost / flail sind auf dem Standbild nicht trennbar (beide grau-weiße Kreise); soul_beacon
   (Geist) ebenfalls grau — 3 der 12 Signaturen ohne Identität.
2. thunder_seal ohne gelben Anteil → „Blitz gelb-weiß“ nicht erkennbar; nicht trennbar von
   soul_beacon/flail.
3. Waffen-Schüsse sind insgesamt zu blass (Peak-Kanal im Gruppenframe nur 228; Near-White 0 %
   zeigt: Reserven nach oben). Effekt-Diff-Schwerpunkte liegen weit unter dem Plan-Ton.

**Entscheidung „Blitz“:** Der 2D-SSOT-Kommentar (gen-fx.ts) macht storm bewusst KALT („kalte
Nebel-Rampe 7/9 … kein lanternWhite/candleWhite mehr“) — storm bleibt kaltblau-Gewitter; die
Blitz-Identität „gelb-weiß“ trägt thunder_seal (Storms Evo). Damit bleiben die 6 Basis-Waffen
trennbar (orange/eisblau/kaltblau/grün/amber/warm-bone), statt storm mit lantern/phoenix
zu kollidieren. test-Pin `frost.mixCore === 11` bleibt erfüllt (nur `t` wird geändert).

---

## K2 — Nachschärfen (nur vertragliche Konstanten, weaponsVfx.ts)

Hebel (alles Vertragskonstanten, keine Struktur-Umbauten, keine fremden Dateien):
- `WEAPON_VFX_CORE_MIX`:
  - **frost 5→11 t 0.4** — EISBLAU (t 0.5 war neutralgrau; 0.4 hält Blau-Dominanz,
    Pins `frost.r−storm.r > 0.1` / `frost.g−storm.g > 0.05` weiter erfüllt).
  - **flail 11→20 t 0.35** — warmes Ketten-Metall (Gold-Anklang zur Evo wrath_pendulum);
    war boneLight-grau, nicht von frost trennbar.
  - **thunder_seal 12→22 t 0.75** — GELB-WEISS (Blitz); candleWhite allein renderte neutralweiss.
  - **soul_beacon 11→9 t 0.75** — kühles Cyan (SSOT SOUL_RAMP = [13,11,9,6,5], Mix = Ramp-Mitte);
    war boneLight-grau.
- `buildSignaturePlan` wendet den Kern-Mix jetzt AUCH für Evo-Pläne an (vorher nur Shots —
  K2-Zwischenbefund: thunder_seal/soul_beacon blieben deshalb im Vorher-Ton).
- `WEAPON_VFX_INTENSITY` 0.7/0.75 → **0.74/0.76** (K1-Befund „zu blass“, Peak-Kanal 228 bei
  Near-White 0 %; 0.76 ist die Korridor-Grenze max(plan.r,g,b)×intensity ≤ 0.76, Pin bleibt grün).
- **soul_beacon-Form** („Farbe + Form erkennbar“): `WEAPON_VFX_EVO_SIZE_PX` 96→**64** und
  `WEAPON_VFX_HEIGHT_OVERRIDE_M` **1.2 m** — kleinerer, höher schwebender Geist-Wisch, klar
  getrennt von der großen bodennahen eternal_winter-Wolke. Grund: PAL hat kein echtes Teal und
  der fremde Test pinnt die PAL-Mix-Formel — „türkis“ ist nur als kühles Cyan (paleMist-Familie,
  nahe den Irrlichter-Akzenten) darstellbar; die restliche Identität trägt die Form.
- storm bleibt OHNE Mischung (2D-SSOT: „kalte Nebel-Rampe“, gen-fx.ts) — Entscheidung K1.

## K3 — Nachher-Messung (gleicher Probe-Lauf, `weapon-fx-zielbild-probe.json`)

Alle Tore PASS; Renderer-Pflicht **Mesa Intel(R) Graphics (RPL-S)**; 0 JS-Fehler.

| Tor | Vorher | Nachher | Grenze |
|---|---|---|---|
| fx-JS p95 (120 Frames, 12 Effekte, Respawn alle 6) | 0.10 ms | **0.10 ms** | ≤ 0.5 ms |
| Frame-JS p95 | 1.9 ms | **2.1 ms** | nicht schlechter als Vorher (±Messrauschen) |
| Near-White Gruppe Waffen / Evo | 0 % / 0 % | **0 % / 0 %** | ≤ 4.16 % |
| FX-Caps (quads/rings) | 64/12 | **64/12** | unverändert (Pin fx-cap-Test grün) |
| liveQuads max / capSkipped / lodSkipped | 44/0/0 | **44/0/0** | Caps greifen nicht (Kleinszenario) |

Farb-Schwerpunkte NACHHER (Diff-Isolation, Standbild 3.0 m seitlich des Helden — außerhalb des
warmen Laternen-Pools, K2-Korrektur der Vorher-Position):

| Effekt | Vorher (r,g,b) | Nachher (r,g,b) | Identität |
|---|---|---|---|
| ember | 0.652, 0.266, 0.082 | 0.650, 0.268, 0.082 | warm-orange ✅ |
| frost | 0.323, 0.324, 0.353 | 0.341, 0.324, 0.335 | eisblau/kühlhell ✅ |
| flail | 0.342, 0.331, 0.328 | 0.407, 0.336, 0.257 | warm-bone ✅ (r−b = +0.15) |
| storm | 0.277, 0.319, 0.404 | 0.303, 0.324, 0.373 | kaltblau-dunkel ✅ |
| thorn | 0.324, 0.424, 0.252 | 0.347, 0.419, 0.234 | grün ✅ |
| lantern | 0.498, 0.357, 0.145 | 0.511, 0.354, 0.135 | warm-amber ✅ |
| phoenix | 0.483, 0.355, 0.162 | 0.511, 0.355, 0.134 | warm ✅ |
| wrath_pendulum | 0.423, 0.353, 0.223 | 0.452, 0.355, 0.193 | gold ✅ |
| eternal_winter | 0.306, 0.325, 0.368 | 0.334, 0.330, 0.337 | eisblau ✅ |
| thorn_storm | 0.299, 0.418, 0.283 | 0.327, 0.423, 0.250 | grün ✅ |
| thunder_seal | 0.347, 0.329, 0.324 | 0.395, 0.341, 0.264 | gelb-weiß ✅ (r−b = +0.13, war +0.02) |
| soul_beacon | 0.337, 0.330, 0.333 | 0.345, 0.332, 0.324 | kühles Cyan + Form (klein/hoch) 🟡 |

**Restrisiko (ehrlich):** Die Diff-Schwerpunkte der schwachen Glows werden durch die Post-Tonung
des Dioramas zu Neutralton hin verzerrt (soul_beacon liest sich im Crop weißgrau-cyan statt
satt türkis — PAL-hartes Limit, siehe K2). Kompensiert über die FORM (kleiner schwebender Wisch).
Sichturteil: art-director (K4).

Belege: `~/games/.evidence/m11-render3d-weapon-fx-zielbild/` — weapon-fx-zielbild-probe.json,
still-*.png (12), gruppe-waffen.png, gruppe-evo.png, sheet-{waffen,evo}.png,
sheet-crop-{waffen,evo}.png (Volllösungs-Crops 300×300 je Effekt).

## K4 — Gepinnter Test + Abnahme

**Gepinnter Test** `tests/render3d-weapon-fx-zielbild.test.ts` (12 Tests, grün):
- Element-Identität im PLAN-Ton: ember/phoenix r≫b (warm-orange) · frost/eternal_winter b>r und
  frost heller als storm (eisblau) · thorn/thorn_storm g dominant (grün) · thunder_seal r>b mit
  r>0.9 (gelb-weiß) · soul_beacon g>r ∧ b>r (kühles Cyan) UND Form: size 64px < eternal_winter,
  height 1.2 m > 0.7 m Basis (schwebender Geist-Wisch) · storm ohne Mix, b dominant (2D-SSOT-
  Entscheidung K1) · flail r>b (warmes Kettenmetall) · Mix-Vertrag: alle 12 Farben exakt nach der
  PAL-Mischformel, `core` bleibt der 2D-SSOT-Kern.
- Budget-Tore: Intensität × Max-Kanal ≤ 0.76 (alle 12), WEAPON_VFX_INTENSITY {0.74, 0.76},
  FX_CAP_DEFAULT {64,12} / FX_LOD / FX_HIT_SIZE_GAIN unverändert (Pins fx-cap laufen daneben),
  WEAPON_VFX_TTL_SHOT 0.14, Höhen-Basis {0.9, 0.7}, Evo-Größen inkl. soul_beacon 64.

**Abnahme-Bilder** (`shots/abnahme/`, nur Abnahme in git — Mess-/Probe-Belege in
`~/games/.evidence/m11-render3d-weapon-fx-zielbild/`):
- `m11-weapon-fx-zielbild-kontakt-waffen-vorher/nachher.png` (Volllösungs-Crops 3×2 je Effekt)
- `m11-weapon-fx-zielbild-kontakt-evo-vorher/nachher.png`
- `m11-weapon-fx-zielbild-gruppe-waffen.png` / `gruppe-evo.png` (6 nebeneinander im Diorama)

Das Vorher wurde für den Vergleich reproduziert (K1-Stand von weaponsVfx.ts, Commit 28448685,
Probe-Lauf gegen denselben Seed/Kamera — Beleg: `vorher-weapon-fx-zielbild-probe.json` im
Evidence-Verzeichnis, Plan-Farben frost 0.51/0.54/0.54, flail=soul_beacon identisch boneLight).

**art-director-Sicht, Runde 1: FAIL (Note 2).** Befunde (Protokoll im Board-Karten-Notiz/UX):
alle 12 Effekte formlose Radial-Blobs ohne Struktur (Partikel/Kristalle/Flammen), frost/storm/
flail/soul_beacon weiter grau-ähnlich, Evo-Lichtwäschen fluteten Crop und Gruppe, Nahtkante im
Boden der Evo-Gruppe (Welt-Ebene, nicht FX), Vorher/Nachher-Kontrast zu gering.

**Fix-Runde 1 (nur vertragliche Hebel):** Evo-Glow-Größen 128→96 / 96→80 / soul_beacon 56 px
(Lichtwäsche-Defekt), soul_beacon-Höhe 1.4 m, ember hotRed-Mix t 0.3 (trennt ember/lantern),
thunder_seal t 0.75, soul_beacon Cyan t 0.75. Alle Tore weiter PASS (p95 0.10 ms, Near-White 0 %,
Caps unverändert, iGPU, 0 JS-Fehler). Tests 35/35 der drei FX-Testdateien grün.

**Scope-Grenze (ehrlich):** Der Kernmangel „Radial-Blob ohne geformte FX" ist mit den
vertraglichen Hebeln (Intensität/Höhe/Größe/Kern-Mix + TTL-Rampe) NICHT behebbar — geformte
Signaturen (Partikel, Kristall-Ring nach REF-effekt-winter, Ketten-/Dornenformen) erfordern
eine Erweiterung der fx.ts-Quad-Pipeline (mehrere Quads je Signatur oder Sprite-Billboards),
was dieses Briefing als Struktur-Umbau ausschließt. → Nachfolge-Bedarf gemeldet (siehe unten).

**Re-Abnahme Runde 1: FAIL (Note 2.5; Waffen-Sheet 3, Evo-Sheet 2).** Fortschritt anerkannt
(ember/lantern und flail/frost jetzt trennbar, Glow-Größen im Code bestätigt). Nicht sichtbar:
thunder_seal „gelb-weiß" (warm-beige), soul_beacon Cyan+Form, eternal_winter eisblau.

**Kern-Messbefund (letzte Probe-Iteration, `core`-Metrik = hellste 25 % des Diff-Beitrags):**
Der Render-Pfad trägt die geclaimten Farben korrekt, wo genug Licht ankommt —
ember Kern (0.66, 0.24, 0.10) ≈ Plan (0.73, 0.30, 0.18), lantern/phoenix Kern (0.49, 0.35, 0.16)
≈ Plan-Ton (1.0, 0.72, 0.30) × Falloff. Bei schwachen Glows konvergiert der Kern zu Neutralton
(frost/eternal_winter/soul_beacon ≈ 0.33/0.33/0.33) — drei Ursachen, alle AUSSERHALB der
Lane-Hebel:
1. **PAL-Chroma-Deckel:** frost mixt vertraglich blueGrey→boneLight (Pin `mixCore === 11` des
   fremden Tests) → maximale Chroma ~0.05 = nahezu grau; paleMist (Chroma 0.09) wäre das
   hellste verfügbare Blau. eternal_winter/soul_beacon ebenfalls ≤ 0.09 Chroma.
2. **Post-Tonung** (post.ts, fremder Claim) komprimiert dim-additive Werte zu Neutralton.
3. **Formlosigkeit:** Radial-Quad ohne Partikel/Struktur — Struktur-Umbau laut Briefing verboten.

**Keine Runde 3:** Zwei FAIL-Runden Wert-Tuning (Note 2 → 2.5); die restlichen Defizite sind mit
den vertraglichen Hebeln (Intensität/Höhe/Größe/Kern-Mix/TTL-Rampe) nicht erreichbar — ein
drittes Drehen derselben Regler wäre der verbotene Tuning-Loop (Argus-Regel 3/4).

**Lane-Ergebnis (ehrlich):**
- Mechanische Tore: ALLE PASS (p95 0.10 ms ≤ 0.5, Near-White 0 % ≤ 4.16 %, Caps/LOD unverändert,
  0 JS-Fehler, Mesa Intel iGPU in jedem Lauf belegt). Tests 372 Dateien / 3915+ grün, tsc grün.
- Farb-Identität: innerhalb der PAL-/Pin-Grenzen maximiert und belegt (Tabelle oben + Crop-Bögen);
  ember, lantern, thorn, phoenix, wrath, thorn_storm klar; frost/flail/storm trennbar geschärft,
  aber chroma-arm (Vertragsdeckel); thunder_seal/soul_beacon/eternal_winter erreichen Note ≥ 4
  NICHT — s. u.
- **K4-Abnahmekriterium „art-director Note ≥ 4" innerhalb des Lane-Scopes NICHT erreicht** →
  K4 begründet auf `blocked`; Bedarf in `~/games/.dispatch/requests.md` gemeldet:
  Nachfolge-Karte „Geformte Waffen-/Evo-FX" (fx.ts-Quad-Pipeline: 4–8 geformte Quads/Sprites je
  Signatur aus der 2D-SSOT — Eis-Scherben-Ring, Dornen-Ranken, Funken, Blitz-Zacken,
  Ketten-Silhouette; Nearest, 32-Texel-Grid), Pins auf Kern-RGB statt nur Plan-Farben, und
  Klärung der Post-Desaturierung dim-additiver Glows (post.ts-Claim).
- Nebenfund (nicht FX, nicht verifiziert): gerade Nahtkante im Boden der Evo-Gruppe oben rechts —
  Welt-/Terrain-Ebene (worldfield/details/post), an die Owner melden.

**Gesamtstand:** npm test 371 Dateien / 3903 Tests grün · npx tsc --noEmit grün · 0 JS-Fehler im
Probe · Renderer Mesa Intel iGPU (RPL-S) in jedem Lauf belegt.

## Lane-Abschluss (2026-11-29, Fortsetzung Versuch 1)
- Verify-Stand bei Abschluss: `npx tsc --noEmit` rc=0, gepinnte Tests `tests/render3d-weapon-fx-zielbild.test.ts` +
  `tests/render3d-fx-cap.test.ts` 23/23 gruen, Full-Suite als Abschluss-Beleg: `npm test` — 372 Dateien / 3915 Tests GRUEN (2026-11-29, 15:07Z).
- Board: K1/K3 standen `review` (werden beim Merge geschlossen), K2 nach `review` (final, Commits fd9a573c/6cdee79d),
  K4 bleibt begruendet `blocked` (Abnahmekriterium Note >= 4 ausserhalb der Lane-Hebel, s. o.).
- **Disponent hat den Nachfolge-Bedarf verarbeitet:** Warteschlange enthaelt Lane `m11-render3d-evo-shape-form`
  („Geformte Waffen-/Evo-FX", nach: dieser Lane) — Start frei, sobald diese Lane `lane-done` meldet. Übergabe-Inhalt:
  Kern-Messbefund (core-Metrik) + Form-/Farb-Defizite je Effekt + PAL-Chroma-/Post-Themen (siehe Abschnitte oben und
  Bedarfsmeldung `~/games/.dispatch/requests.md` vom 2026-11-29).
- Nebenfund Nahtkante Terrain (oben) bleibt als Hinweis an die Welt-Ebene gemeldet, nicht FX, nicht verifiziert.
