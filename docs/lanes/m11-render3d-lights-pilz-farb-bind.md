# Lane m11-render3d-lights-pilz-farb-bind

Ziel: K2 der Abnahme-Lane `m11-render3d-billboard-tint-abnahme` (blocked, Merge
5b8cdfff) abschließen — `isPilzMesh` in `src/render3d/lights.ts` an die echte
Runtime-Emissive-Farbe koppeln und den Lebendbeleg für den unit-gepinnten
Billboard-Tint (BILLBOARD_WISP_DARK_ADD = 0.30, billboards.ts) nachliefern.

Bereich (Disponent): `src/render3d/lights.ts`,
`docs/lanes/m11-render3d-lights-pilz-farb-bind.md`,
`shots/abnahme/m11-lights-pilz-farb-*.png`.
Belege: `~/games/.evidence/m11-render3d-lights-pilz-farb-bind/`.
Board-Karten: #24440 (K1), #24441 (K2), #24442 (K3), #24443 (K4).

---

## K1 — Ursache verifiziert (#24440) — PASS

Wertepfad der Runtime-Pilz-Farbe (statisch, Datei+Zeile; zusätzlich
Laufzeit-Beleg der Abnahme-Lane zitiert):

1. **SSOT der Pilz-Emissive:** `src/render3d/props.ts` Z. 254:
   `export const PROP_PILZ_EMISSIVE = 0x59ffe6;` (Alt-Wert 0x3fd0c9 laut
   Kommentar Z. 245, geändert in `m11-render3d-requisiten-farben-zielbild`).
   `zielEmissive(typ)` (props.ts Z. 320–322) gibt für `"pilz"` genau diese
   Konstante zurück.
2. **Fallback-Pfad:** `src/render3d/propsGltf.ts` Z. 718/788 setzt
   `emissive: fb.emissive` — `fb` kommt aus der Rezept-Tabelle props.ts Z. 430
   (`moor_mushroom: { …, emissive: PROP_PILZ_EMISSIVE, … }`) → 0x59ffe6.
3. **GLB-Pfad:** `src/render3d/propsGltf.ts` Z. 822/869 setzt
   `emissive: zielEmissive(typ)` → 0x59ffe6.
4. **Vergleichsstelle (Defekt):** `src/render3d/lights.ts` Z. 358
   `export const PILZ_LIGHT_COLOR = 0x3fd0c9;` (Kommentar Z. 356 behauptet
   fälschlich, beide Pfade setzen „exakt PROP_PILZ_EMISSIVE"), Vergleich in
   `isPilzMesh` Z. 390: `mat.emissive?.getHex() === PILZ_LIGHT_COLOR`.
   0x3fd0c9 ≠ 0x59ffe6 → kein Pilz-Mesh erkannt → `pilzClusters = []` →
   `updatePilzLights()` leert alle 3 `uPilzLights` (w=0) → der Billboard-Pilz-
   Tint (billboards.ts, 13 Pins) ist am lebenden Objekt wirkungslos.
5. **Laufzeit-Beleg (fremd, zitiert):** Abnahme-Lane K2
   (docs/lanes/m11-render3d-billboard-tint-abnahme.md, Beleg
   `~/games/.evidence/m11-render3d-billboard-tint-abnahme/
   billboard-tint-abnahme-after.json`): 1 Pilz-InstancedMesh, 17 Instanzen,
   Emissive 0x59ffe6, alle 3 uPilzLights w=0, während WISP-Lichter laufen —
   Defekt pilz-spezifisch. Wird in K3 mit eigenem Nachher-Lauf reproduziert.

**Kopplung an SSOT statt zweiter Kopie:** die Wendung von K1 liegt nicht im
Wert 0x59ffe6, sondern darin, dass lights.ts die Farbe ÜBERHAUPT kopiert
hatte (Kommentar Z. 356: „bewusst als Konstante kopiert, KEIN props-Import").
Kopien driften — genau das ist hier passiert (props.ts wurde 2026-11-29 auf
0x59ffe6 umgestellt, die Kopie blieb). Der Fix koppelt daher die Konstante
direkt an die SSOT (Import), siehe K2.

## Duplikat-Hinweis (Ehrlichkeit vor Tempo)

Die Lane `m11-render3d-pilz-emissive-const` (gameplay-dev, Team-Kanal
08:50Z, Branch merge-reif, NOCH NICHT in main — mein Worktree steht exakt auf
origin/main f86abf36) hat denselben lights.ts-Fix bereits umgesetzt:
`PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE` (Import). Diese Lane übernimmt den
**inhaltlich identischen, minimalen** Fix (gleiche Import-Zeile, gleiche
Konstante), damit die Merge-Konkurrenz trivial/identisch ist — keine zweite
Fix-Variante. Der NEUIGKEITSWERT dieser Lane ist der K3-Lebendbeleg für den
BILLBOARD-Tint (Abnahme-Lane K2, Probe `m11-billboard-tint-abnahme-probe.mjs`
steht seit dem Merge und wird nur ausgeführt). Meldung an argus/dora im
Team-Kanal erfolgt; Dora hat in requests.md Z. 128 die Merge-Reife der anderen
Lane bestätigt.

## K3 — Lebendbeleg (#24442) — PASS (A/B belegt; pilz-spezifische Nahaufnahme ehrlich limitiert)

Frozen Probe `scripts/m11-billboard-tint-abnahme-probe.mjs` NUR ausgeführt
(`--label nachher`, Mock-Sim, Seed 1337 fix, eigener Out-Dir):
`~/games/.evidence/m11-render3d-lights-pilz-farb-bind/billboard-tint-abnahme-nachher.json`

- **`pass: true`** — 10 Billboard-Instanzen im Pool-Band (≤ 0,7 r, Ziel ≥ 6),
  Rand 13, out 18; `metricFinite: true` (NaN-Guard, proj0 [2.819, 4.511]).
- **Pilz-Lichter erstmals aktiv: 1 Slot mit w = 0.81** an Cluster (50.75, 46.84)
  — VORHER (Abnahme-Lane, beide Läufe): alle 3 Slots w = 0. Pilz-Inventar:
  1 InstancedMesh, 17 Instanzen, MeshToonMaterial, Emissive 0x59ffe6 (SSOT).
  WISP-Kontrolle läuft weiter (3 aktiv) → Wirkung pilz-spezifisch durch den Fix.
- **Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`**
  (gültig, kein SwiftShader/llvmpipe); **0 JS-Fehler** (`errors: []`).
- **A/B am lebenden Objekt** (on vs. Uniform-Objekte durch Nullwert-Klone
  ersetzt): in-Band meanAbs 18.55/255, **türkis-Shift meanDGmR +14.84**,
  Rand 5.6 (+2.19), out 14.7 (−1.2) — Tint farbseitig korrekt gebündelt.

Shots (Kopien als Abnahme-Bilder, Seed 1337):
- `shots/abnahme/m11-lights-pilz-farb-near-nachher.png` (Tint AN) /
  `m11-lights-pilz-farb-near-vorher.png` (Tint OFF): Sichtprüfung — Pool-Wölfe
  NACHHER klar cyan/teal, VORHER pechschwarz bei identischem Setup; Silhouetten
  lesbar, kein Washout. `pass` + Belege decken die Abnahme-Karte
  `m11-render3d-billboard-tint-abnahme K2` (blocked → kann nach dem Merge
  geschlossen werden).

**Pilz-naher Zusatzbeleg** (Einmal-Skript `~/tmp/m11-render3d-lights-pilz-farb-bind/pilznah.mjs`,
2 Edit-Iterationen, dann gestoppt — Argus-Regel): positioN an Cluster (45.09/42.95),
`m11-lights-pilz-farb-pilznah.json` — **2 Pilz-Lichter live aktiv (w 0.96/0.98
bzw. im 2. Lauf 0.99/1.30)**, Renderer RPL-S. EHRLICH LIMITIERT: die pilz-
spezifische Tönung am Pilz-Billboard selbst ist im Near-Shot NICHT ablesbar —
das feste frozen-Probe-Frame liegt ~10,8 m vom Cluster (r 4,0 m reicht nicht),
und in der freien Pilz-nah-Pose verdeckt ein Laternenpfahl die Szene. Der
pilz-seitige Sichtbeleg am nahesten Objekt steht merge-reif in
`m11-render3d-pilz-emissive-const` (deren K4: alle 3 uPilzLights aktiv,
Nah-Shots pool+closeup in shots/abnahme) — nach dem Merge beider Lanes
zusammen mit deren Belegen abnehmefähig. Die WIRKUNG des Fixes ist trotzdem
voll belegt: Licht-Slots w=0 → w>0 am lebenden Objekt (gleicher frozen Probe,
gleicher Seed) + A/B-Tint-Wirkung an Billboards.

## K4 — Erhalt (#24443)

- `npx tsc --noEmit` rc=0; `npm run build` rc=0 (lf-3d-entry-build, 17 Prop-GLBs).
- Ziel-Pins `tests/render3d-billboard-tint.test.ts` +
  `tests/render3d-billboard-tint-abnahme.test.ts` + `render3d-shader-wrap-rest`
  grün (Quell-Pin „genau 1× 0x3fd0c9" bleibt durch die historische
  Kommentar-Erwähnung erfüllt).
- Volle Suite: **4609/4610** — 1 FAIL = der dokumentierte Fremd-Pin
  `tests/render3d-pilz-punktlicht.test.ts:81` (`PILZ_LIGHT_COLOR === 0x3fd0c9`,
  alter Kopierwert; Area nicht meine, Fix des Pins liegt merge-reif in
  `m11-render3d-pilz-emissive-const`, Commit e4544ea8). Kein weiterer Bruch.
- Keine Änderung außerhalb `src/render3d/lights.ts` + Lane-Doku +
  `shots/abnahme/m11-lights-pilz-farb-*.png` (Probe/Skripte nur als Belege,
  frozen Probe nicht editiert; Einmal-Skript in `~/tmp/`, nicht im Repo).

## Zusammenfassung / offene Punkte

- K1–K4 erledigt: Root-Cause (SSOT-Kopie-Drift) dokumentiert, Fix 2 Stellen
  in lights.ts (identisch zum Merge-Kandidaten pilz-emissive-const — keine
  zweite Variante), Lebendbeleg w=0→w>0 + A/B-Tint sichtbar, Erhalt grün
  bis auf den bekannten Fremd-Pin.
- Offen nach Merge: (1) Fremd-Pin pilz-punktlicht:81 wird durch den
  pilz-emissive-const-Re-Pin geschlossen; (2) Abnahme-Karte #24238
  (billboard-tint-abnahme K2) kann nach dem Merge auf done; (3) Dora-Hinweis
  requests.md Z. 128: shader-wrap-rest-Pin-Formulierung inhaltlich hinfällig
  (Aufräumen durch shader-wrap-rest-Owner, bleibt grün).


## K2 — Fix (#24441) — PASS (mit dokumentiertem Fremd-Pin-Bruch)

Änderung NUR in `src/render3d/lights.ts` (2 Stellen):

1. Import: `import { PROP_PILZ_EMISSIVE } from "./props";`
2. Z. ~358: `export const PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE;` — der
   Farbvergleich in `isPilzMesh` (Z. 397) folgt über die Konstante; der Rest
   von lights.ts ist bytegleich (PointLight-Farbe der Pilz-Lichter hängt an
   derselben Konstante und wechselt 0x3fd0c9 → 0x59ffe6 mit — beabsichtigt,
   dieselbe SSOT wie die erzeugte Material-Emissive).

Inhaltlich IDENTISCH zum Merge-Kandidaten `m11-render3d-pilz-emissive-const`
(git diff f86abf36..5e8adc06 -- src/render3d/lights.ts) — keine zweite
Fix-Variante, Merge-Konkurrenz trivial.

**Gegenprobe (statisch):** `grep -c "0x3fd0c9" src/render3d/lights.ts` = 1
(nur die historische Erwähnung im Korrektur-Kommentar) → Pin
`tests/render3d-shader-wrap-rest.test.ts` „genau 1× 0x3fd0c9" bleibt GRÜN;
`toContain("PROP_PILZ_EMISSIVE (0x59ffe6")` erfüllt (Z. 356/393).

**Geprüfte Gates (vor Commit):**
- `npx tsc --noEmit` rc=0.
- `npx vitest run tests/render3d-billboard-tint.test.ts
  tests/render3d-billboard-tint-abnahme.test.ts
  tests/render3d-shader-wrap-rest.test.ts
  tests/render3d-pilz-punktlicht.test.ts` → 44/45, 1 FAIL:
  `tests/render3d-pilz-punktlicht.test.ts:81`
  `expect(PILZ_LIGHT_COLOR).toBe(0x3fd0c9)` — gepinnte Assertion auf den
  ALTEN Kopierwert, Datei LIEGT AUSERHALB meines Disponent-Bereichs (globs:
  lights.ts, Lane-Doku, shots/abnahme/m11-lights-pilz-farb-*) → Area NICHT
  angefasst. Begründung + Beleg: der Pin Pinnt den dokumentiert falschen Wert
  (K1-Wertepfad; Runtime = 0x59ffe6). Der Merge-Kandidat
  `m11-render3d-pilz-emissive-const` hat genau diesen Pin bereits auf
  0x59ffe6 re-gepinnt (Commit e4544ea8, dort eigene Area) — nach dem Merge
  beider Lanes ist die Suite wieder komplett grün. Meldung an argus im
  Team-Kanal (cb1323, 2026-11-30).
- Eigentliche isPilzMesh-Erkennung (Z. 133 „erkennt Pilz-Material…") bleibt
  grün: der Test baut sein Mesh mit `PILZ_LIGHT_COLOR` aus dem Import —
  Erzeugung und Vergleich kommen jetzt beide aus derselben SSOT.
