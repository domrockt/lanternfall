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

## K2 — Fix (#24441)

*(folgt)*
