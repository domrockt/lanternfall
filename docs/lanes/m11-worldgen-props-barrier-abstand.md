# Lane m11-worldgen-props-barrier-abstand — Barrier-Ausschluss für Baum-/hohe Props

**Datum:** 2026-11-30 · **Owner:** coder · **Karten:** #24585 (K1), #24586 (K2), #24587 (K3)
**Auftrag:** Toter Baum clippt durch die Ost-Barrier-Wand (x≈127.5–128, z≈8–10) und verdeckt
G5-wallTop. Geplanter Fix: Platzierungs-Ausschluss ≥ 1,5 m vor den Barrier-Wänden im
Worldgen-SSOT `placePropsForChunk` (src/worldgen/props.ts). Bedarfsmeldung der Lane
m11-render3d-kulisse-fix-sued (requests.md 2026-11-30), Beleg:
`~/games/.evidence/m11-render3d-kulisse-fix-sued/nachher3-kante-ost.png`.

## K1 — Ergebnis: SSOT-Bestätigung mit negativem Befund → Stopp gemäß Briefing

Das Briefing hat diesen Fall explizit geregelt: *„falls der eigentliche Placement-Code doch
in render3d sitzen sollte: stoppen und melden, nicht editieren.“* Genau das trifft zu.

### Grep-/Code-Befund (Vollbeleg: `~/games/.evidence/m11-worldgen-props-barrier-abstand/grep-befund-ssot.txt`)

1. **Kein Barrier-/Boundary-Ausschluss in `src/worldgen/props.ts`** (Vorbefund 30.11.
   bestätigt): `grep -inE "barrier|boundary|wand|grenze|127\.5|rand" src/worldgen/props.ts`
   → 0 Treffer.
2. **Der tote Baum ist kein Worldgen-Prop.** `grep -rn "moor-baum-totholz|moor_baum"
   src/worldgen/ assets/world/` → 0 Treffer. Die Worldgen-Sets kennen keinen Baum:
   `MOOR_SET` = moor_stone (0,9 m) / moor_mushroom (0,35 m) / moor_bush (1,1 m);
   `RUINS_SET` = nur ruin_* (Mauer, Zaun, Grab, Säule 3,4 m, Kapellenwand 3,6 m, Statue,
   Brunnen, Treppe, Bogen). `placePropsForChunk` kann den Clipper daher strukturell nicht
   erzeugen — ein Ausschluss dort wäre toter Code für diesen Bug.
3. **Fix-Ort liegt in render3d (fremd-geclaimed):** `src/render3d/propsGltf.ts:704` —
   `EXTRAS`-Eintrag `{ name: "moor-baum-totholz", targetHeight: 5.0, count: 14,
   rMin: 6, rMax: 40, seed: 901 }`. Platzierung über `placeInstances` (propsGltf.ts:838–853):
   Ring um Spieler-/Anker-Position (`cx, cz` = `sim.playerX/Z` bzw. `anchor`, main.ts:623),
   **einziger Ausschluss `walkableAt(x, z)` — keine Feldrand-Marge**. Da der Ring bis
   r = 40 m um den Spieler reicht, landen Bäume bei Spielernähe zur Ost-Wand bei
   x ≈ 127.5–128 → Clipping durch die Barrier-Wand, G5-wallTop verdeckt. Gleiches Muster
   betrifft die weiteren EXTRAS (moor-laternenpfahl rMax 30, ruinen-obelisk 36,
   ruinen-torbogen 34, geroell-steine 40) — der Hebel „≥ 1,5 m vor den Sim-Grenzen“ gehört
   in `placeInstances`/`EXTRAS` (propsGltf.ts), nicht in src/worldgen/props.ts.
4. **Worldgen-Pfad unberührt:** die einzigen `placeProps`-Aufrufe im Render-Pfad
   (propsGltf.ts:919–920, zielszene.ts:281–282) konsumieren MOOR_SET/RUINS_SET — hohe
   ruin_*-Typen (Säule/Kapellenwand ≤ 3,6 m) sind nur im Vignetten-Band
   (VIGNETTE_BAND_OUTER_M = 40 m ab Feldmitte) platziert und erreichen bei 128-m-Feld
   (Feldmitte 64) die Randzone x ≥ 126.5 nicht. Boden-Details (detail_tuft u. a.) sind
   planar und laut Auftrag bewusst nicht ausgeschlossen.

### Konsequenz

- **Kein Edit** in `src/render3d/propsGltf.ts` (Claim m11-render3d-* läuft), keine Änderung
  an src/worldgen/props.ts (wäre Wirkungslos-Code). Karte #24585 → blocked mit Befund.
- Bedarf an die besitzende Lane zurückgemeldet (Team-Kanal + Hinweis in dieser Doku):
  Fix-Hebel = Feldrand-Marge in `placeInstances` (propsGltf.ts:838): Position verwerfen,
  wenn `x < 1.5 || z < 1.5 || x > FIELD_M - 1.5 || z > FIELD_M - 1.5` (bzw. analog für die
  Barrier-Wand-Fluchten), deterministisch über seed/guard — gleiche Konstruktionsweise wie
  der geplante Worldgen-Ausschluss.

## Kartenstatus

| Karte | Status | Notiz |
|---|---|---|
| #24585 K1 | blocked | SSOT bestätigt — Fix-Ort ist render3d (propsGltf.ts EXTRAS/placeInstances), fremd-geclaimed; Briefing-Anweisung „stoppen und melden“ befolgt |
| #24586 K2 | backlog | entfallen bis auf weiteres: Ausschluss im Worldgen wäre wirkungslos (Worldgen platziert keinen Baum); Test folgt sinnvoll in der render3d-Fix-Lane |
| #24587 K3 | backlog | entfallen bis auf weiteres: Vorher-Bild existiert (kulisse-fix-sued); Nachher-Beleg kann erst nach dem render3d-Fix entstehen |

## Belege

- `~/games/.evidence/m11-worldgen-props-barrier-abstand/grep-befund-ssot.txt` (grep + Code-Auszüge)
- `~/games/.evidence/m11-render3d-kulisse-fix-sued/nachher3-kante-ost.png` (Bug-Bild, Bedarfsmeldung)
- Code: src/render3d/propsGltf.ts Z. 704, 838–853, 1109; src/render3d/main.ts Z. 623; assets/world/moor-set.ts / ruins-set.ts
