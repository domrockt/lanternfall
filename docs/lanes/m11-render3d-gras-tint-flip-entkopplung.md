# Lane m11-render3d-gras-tint-flip-entkopplung

**Auftrag (Briefing):** Belegter Resthebel aus `m11-render3d-gras-fernband-varianten-8`,
AD-Befund 4: „gespiegelte Halme sind systematisch 0–6 % heller“. Ursache in
`src/render3d/grass.ts:800/802/815` — das Spiegel-Bit ist `flipU = step(0.5, ph)`
und **dieselbe** Instanz-Hash-Zahl `ph` ist `vTint`. Damit liegt jeder gespiegelte
Halm in der oberen Tint-Hälfte (0,5…1) und jeder ungespiegelte in der unteren
(0…0,5) → Tint korreliert 1:1 mit der Spiegelung. Fix: Tint entkoppeln;
`flipU`/`aVariant` bleiben bitgleich.

**Karten:** #36788 K0 · #36789 K1 · #36790 K2 · #36791 K3.

## Messdefinition (VOR jeder Messung fixiert, 2026-12-02)

**Probe:** `scripts/m11-gras-tint-flip-probe.mjs`, Pfad
`src/render3d/index.html?sim=bind` (= ausgelieferter v2-Stand), Spiel-Kamera,
Pose p0 (Spawn-Anker), Viewports **1280×720 und 640×360**, Uhr eingefroren
(`performance.now` konstant + Frame-Loop gestoppt), damit Maske und Farbframe
denselben Zustand zeigen.

**Maske:** eigenes Probe-Material (nur im Page-Speicher, kein Produktionspfad):
Vertex gibt `flipU` und `step(distanz(halm, spieler) <= 10 m)` als Farbkanäle aus,
alle anderen Szenenobjekte ausgeblendet, Post umgangen. Farbframe = normaler
Spieler-Screenshot (Post an). Ein Pixel ist Gras, wenn der Masken-Kanal B = 255 ist.

**Kennzahl `dluma`** = `(mean_luma(flip=1) − mean_luma(flip=0)) / mean_luma(flip=0) · 100 %`
über alle Gras-Pixel im Nahband (≤ 10 m um den Spieler), getrennt je Viewport.

| Gate | Grenze | Begründung |
|---|---|---|
| Repro (K0) | `abs(dluma) >= 1,0 %` in mind. einem Viewport | AD-Befund 0–6 %; darunter kein belegter Hebel → Karte ohne Fix schließen |
| Fix (K2) | `abs(dluma) <= 1,0 %` in **beiden** Viewports | Tint-Effekt ±6 % aus, Restrauschen ≤ 1 % |
| Determinismus | 2 × derselbe Frame = pixelgleich (sha256) | Uhr eingefroren + Loop gestoppt |
| Feld-Varianz | Nachher/Vorher 0,90 … 1,10 | Tint-Verteilung bleibt U(0,1) (Mischung zweier Hälften = uniform) |
| `near_repeat` | ≤ 6,39 % (Pin-Lane-Wert 640) | Flip/Variant bitgleich |
| Draw-Calls | +0 | reine Shader-Konstante |
| Renderer | Mesa/ANGLE Intel (kein SwiftShader) | sonst Beleg ungültig |
| JS-Fehler | 0 | – |

**Mechanik-Beleg (analytisch, ohne Pixel):** je Instanz werden `origin`, `ph`
(Flip-Bit) und die Tint-Hash-Funktion aus `grass.ts` gelesen; gemeldet wird
`mean_tint(flip=1)` vs. `mean_tint(flip=0)`. Vorher erwartet: 0,75 vs. 0,25;
nachher beide ≈ 0,50.

**Belege:** `~/games/.evidence/m11-render3d-gras-tint-flip-entkopplung/`,
Abnahme-Bilder in `shots/abnahme/m11-gras-tint-flip-*`.
