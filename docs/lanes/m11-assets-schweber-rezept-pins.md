# Lane m11-assets-schweber-rezept-pins — Schweber-Rezept-Pins (wisp)

Ziel: Den wiederholten Forge-Defekt „Schweber bekommt Laufbeine" an der Rezept-Seite abstellen
(Pose-Pin `move: "hover"` + positive Wortwahl ohne Lauf-Vokabular), damit künftige Re-Bakes
ohne dritten Blind-Bake durchlaufen. Die laufende Lane m11-assets-wisp-flame-op repariert den
wisp-Atlas post-bake — diese Lane sichert nur die Rezepte.

**Tabus eingehalten:** `public/v2/enemies/wisp/**` nicht angefasst (Flame-OP-Lane), Forge-Infra
nicht angefasst.

## K1 — Rezept-Analyse (#26778)

**Belege (Kopien in `~/games/.evidence/m11-assets-schweber-rezept-pins/`):**

1. `wisp-f83d-kontakt-laufbeine.png` (done-Job `20261130-151029-wisp-f83d`, w2-Re-Bake, Beleg
   auch im w2-Evidence-Dir): Kontaktbogen zeigt in **jedem Frame Ärmchen und Laufbeine** am
   schwebenden Irrlicht — Defekt 2× reproduziert.
2. `wisp-ee4a-NOT_ANIMATED.json` (failed-Job `20261130-131325-wisp-ee4a`):
   `NOT_ANIMATED: … geriggt, aber keine Bewegung angewendet … "Rigged. Preset moves are …"`
   — Defekt 1 (erste Reproduktion).
3. `wisp-atlas-w2-flame-op.png`: importierter w2-Atlas mit denselben Gliedmaßen (Auslöser
   dieses Jobs, requests.md 30.11 16:2xZ, Karte #26165).

**Ursachenkette (mechanisch, nicht Zufall):**

- `result.json` beider done-Jobs zeigt die Pipeline-Steps
  `… finished → rigged → animated` — das **Auto-Rig der Schmiede kennt nur Menschen-Skelette
  und Mocap-Presets (walk, idle …)**. Es macht aus jedem Figuren-Körper einen Zweibeiner,
  egal was die Beschreibung sagt (Skill forge-results-review, Abschnitt „Schwebende Figuren
  ohne Füße"; Claude im Team-Kanal 55be53, 16:35Z: „Ein anderer Prompt oder ein Konzeptbild
  ändert daran nichts — beim wisp zwei Fehlversuche").
- `assets/recipes/enemies/wisp.json` trägt `"move": "walk"` — der Forge-Hebel für die
  Lauf-Animation und damit die direkte Aufforderung, ein Beinpaar zu bauen/beizubehalten.

**Wortwahl-Befund wisp.json (negativ/indirekt, unter anderem „legs" als Token vorhanden):**

- `"… tapers into a flowing waving flame trail that floats above the ground instead of legs …"`
  → Negation **„instead of legs"** — das Wort „legs" steht trotzdem im Prompt.
- `"… with no contact to the ground …"` → Negation ohne Ersatzform.
- `"… in A-pose facing the camera …"` → humanoides Rig-Vokabular (A-pose), provoziert das
  Zweibeiner-Rig zusätzlich.

**wisp-prop.json — NICHT betroffen (kein Änderungsbedarf):**

- `assets/recipes/enemies/wisp-prop.json` ist ein **Proc-Rezept für den Renderer**
  (Parts + `procHover`, Muster wolf-prop-Pilot); es wird **nicht der Forge gefüttert** —
  die Negationen dort („kein Bein/Kontakt", „kein Huepfer", „KEIN Bodenkontakt") sind
  Spec-Dokumentation für den prozeduralen Bau, kein generativer Prompt. Der Proc-Weg liefert
  den Schweber belegt ohne Beine (proc-anim-Lane, AD-PASS). Unverändert gelassen, um die
  Proc-Test-Pins (tests/wisp-horror-proc.test.ts) nicht anzutasten.

**Fremdfund (nur Notiz, fremde Datei — nicht geändert, Disponent-Claim nur wisp\*):**

- `assets/recipes/enemies/wraith.json` (archetype phaser = Schweber-Kandidat) trägt
  `"move": "walk"` UND dieselbe Negations-Muster-Wortwahl: „… a single solid ghostly cloth
  tail **instead of legs** …". derselbe Defekt ist beim nächsten wraith-Re-Bake vorprogrammiert.
  → übernimmt die Rezept-Owner der Gegner-Lanes; Hebel identisch (K2-Muster).

K1-Ergebnis: Ursache = Rig-Pfad (`move: walk`) + negiertes Lauf-Vokabular in der Beschreibung.
Hebel für K2: `move: "hover"` (vom Worker geliefert, Skill-Abschnitt „Schwebende Figuren",
claude 16:35Z) + positiv formulierte Unterseite ohne ein einziges Lauf-Token.
