# Lane m11-render3d-evo-shape-form — Evo-SignaturFORM im 3D-Proto

**Ziel (offener Punkt aus m11-zielszene-minute25-ref / Übergabe m11-render3d-weapon-fx-zielbild):**
Die 6 Evo-Signaturen nutzten nur den radialen Quad-Glow-Pfad — die 2D-SignaturFORM
(`EVOLUTION_SIGNATURES.shape`, gen-fx.ts) steuerte nur die TTL-Rampe. Ziel: jede Evolution hat
eine erkennbare, unterscheidbare Signaturform im 3D-Proto.

**Bereich:** `src/render3d/weaponsVfx.ts` + `src/render3d/fx.ts` (Quad-Glow-Pfad), Probe
`scripts/m11-evo-shape-probe.mjs`, Test `tests/render3d-evo-shape.test.ts`. Kein neuer
Rezept-Pfad — das Mapping liest nur die BESTEHENDEN `shape`/`palette[0]`-Felder. TTL-/Balance-
Zahlen unverändert (gepinnt).

---

## K1 — Vorher-Beleg (Probe `scripts/m11-evo-shape-probe.mjs`, Commit d01e49ec)

Probe-Muster wie m11-weapon-fx-zielbild-probe (Vite-Dev-Server + Route-Interception von main.ts,
Schmiede-GLBs, Zielszene 1:1 createZielszeneRenderer + fx.update). Renderer-Pflicht erfüllt:
**Mesa Intel(R) Graphics (RPL-S)**, 0 JS-Fehler.

**Shape-Kennzahl (forminvariant gegen Größe/Intensität):** Diff (mit − ohne Effekt) in der
Effekt-Region, Koordinaten um das Effekt-Zentrum normalisiert (1 = Halbbreite), Radialprofil
(6 Bins) + Azimutprofil (12 Bins), Vektor L2-normiert; paarweise Distanz = euklidisch.
**Schwelle 0.20 — fixiert VOR dem Vorher-Lauf.**

**Vorher (alle 6 radial, nur Farbe unterschiedlich):**

| Evo | Anisotropie | Befund |
|---|---|---|
| phoenix | 1.11 | radiale Grundform |
| wrath_pendulum | 1.14 | radiale Grundform |
| eternal_winter | 1.10 | radiale Grundform |
| thorn_storm | 1.17 | radiale Grundform |
| thunder_seal | 1.11 | radiale Grundform |
| soul_beacon | 1.40 | radiale Grundform (leicht gestreckt durch Höhen-Override 1.4 m) |

**pairMinDist Vorher: 0.0137** (kleinstes Paar phoenix~eternal_winter) — Gate 0.20 klar
verfehlt. Ausgangslage belegt: die FORM trägt keine Identität.

Belege: `~/games/.evidence/m11-render3d-evo-shape-form/` — evo-shape-probe-vorher.json,
still-<id>.png, crop-<id>.png.

## K2 — Form-Darstellung (Commit 179efa37)

- **weaponsVfx.ts:** `WEAPON_VFX_FORM` (feste Form-Codes) + `evoForm(shape, palette0)` —
  deterministische Ableitung aus dem Rezept, KEINE Stellschrauben:
  `ring → Zackenring (wrath_pendulum)`, `beam → vertikaler Zickzack-Blitz (thunder_seal)`,
  `splitter → Speichen-Kranz (phoenix + thorn_storm; Speichenzahl 4 + variant%3, Rotation
  variant*0.37 — wie die 2D-Signatur ihre Variante aus palette[0]%7 zieht)`,
  `cloud mit palette[0]===9 → asymmetrische Eiswolke (eternal_winter, 2D-Zweig)`,
  `cloud sonst → aufsteigender Geist-Wisp (soul_beacon, 2D-Kommentar „aufsteigender Wisp")`.
  `WeaponVfxPlan` trägt `form`/`variant`; Shots bleiben radial (Form 0).
- **fx.ts:** Quad-Shader (`QUAD_FRAG`) um form-abhängige Maske `glowMask` erweitert; Meta-
  Attribut iMeta vec2 → vec4 (+form/+variant). **Radial-Pfad (Form 0) bitgleich zur alten
  Formel** — Schüsse + Sim-Events (HIT/DEATH/CHEST) unverändert (Pins grün). TS-Spiegel
  `quadGlowMask` exportiert (gleiche Formel wie GLSL — Kennzahl-Tests ohne WebGL).
- **TTL/Balance unberührt:** TTL-Rampe, Intensitäten, Größen, Höhen, Kern-Mixe — alles
  unverändert; die Form ist der EINZIGE Hebel (K3-Pins).

## K3 — Gepinnter Test (tests/render3d-evo-shape.test.ts, Commit c8a540d8)

11 Tests, grün:
- **6/6 paarweise unterscheidbar:** alle 15 Paare > Gate 0.20 (via quadGlowMask-Spiegel).
- **Kein Radial-Blob mehr:** Distanz jedes Evo-Vektors zur Radial-Referenz > 0.20.
- **Form folgt dem Rezept:** plan.form/variant = evoForm(shape, palette[0]) je Evo; Mapping-
  Tabelle gepinnt; phoenix/thorn_storm durch Variante getrennt (20%7=6 → 4 Speichen,
  30%7=2 → 6 Speichen).
- **Kein Off-Palette:** Farben exakt nach der PAL-Mischformel (core bleibt 2D-SSOT-Kern),
  TTL = deathLifetime, Intensität 0.76, Höhen inkl. soul_beacon-Override 1.4 m, Evo-Größen
  96/80/56 — alles unverändert gepinnt.
- **Maske-Vertrag:** radial bitgleich ((1−d)²), alle Formen finite/kein NaN.

Genau EIN Masken-Edit über alle Runden: cloudIce-Asymmetrie geschärft (Kern-Blob dominierte
und ließ eternal_winter bei 0.157 fast radial lesen) — begründeter Umbau, kein Trial-and-Error;
danach 11/11 grün.

## K4 — Nachher + Abnahme

**Nachher (Probe-JSON `evo-shape-probe-nachher.json`, alle Tore PASS, Mesa Intel iGPU,
0 JS-Fehler):**

| Evo | form/variant | Anisotropie |
|---|---|---|
| phoenix | splitter 3/6 | 1.80 |
| wrath_pendulum | ring 1/0 | 1.10 (absichtlich 8-fold symmetrisch — Signatur sitzt im Radialprofil) |
| eternal_winter | cloudIce 4/2 | 1.46 |
| thorn_storm | splitter 3/2 | 1.60 |
| thunder_seal | beam 2/5 | 2.29 |
| soul_beacon | wisp 5/4 | 2.19 |

**pairMinDist: 0.0137 → 0.2181** (15.9×) — Gate 0.20 PASS. Kleinste Paare:
thunder_seal~soul_beacon 0.2181, phoenix~eternal_winter 0.2332, eternal_winter~thorn_storm 0.2832.

**Abnahme-Bilder (git, `shots/abnahme/`):** `m11-evo-shape-<id>.png` (6, 300×300 Volllösungs-
Crops um das Effekt-Zentrum). Mess-/Probe-Belege: `~/games/.evidence/m11-render3d-evo-shape-form/`
(stills, crops, beide Probe-JSONs).

**art-director-Sichtprüfung:** siehe unten (Urteil wird nach Abschluss eingetragen).

**Vorher/Nachher-Kennzahl:** alle 6 radial (0.0137, Anisotropie 1.10–1.40) → 6 unterscheidbare
Formen (0.2181, Anisotropie 1.10–2.29 bei formgemäßer Verteilung).

## Verifikation

- `npx tsc --noEmit` rc=0.
- Gepinnte FX-Tests (weapon-vfx, fx-cap, weapon-fx-zielbild, ambient-life, zielszene-m25,
  glow-punktlicht, evo-shape): 77 Tests grün.
- Full-Suite + Build: siehe Lane-Abschluss unten.

## Offene Punkte / Nebenfund

- thunder_seal~soul_beacon ist das knappste Paar (0.2181 — beide vertikal, getrennt durch
  Breite/Warmton/Schweif). Falls eine spätere Abnahme mehr Trennung will: Beam-Breite bzw.
  Wisp-Kontur sind feste Masken-Typen (kein Wertetuning nötig).
- PAL-Chroma-Deckel + Post-Tonung dim-additiver Glows bleiben eigene Themen (Übergabe-Kontext,
  nicht Teil dieser Lane).
- Terrain-Nahtkante im Boden (bereits von m11-render3d-weapon-fx-zielbild gemeldet) auch in
  diesen Crops sichtbar — Welt-Ebene, nicht FX.
