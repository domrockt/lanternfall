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
  tail **instead of legs** …". Derselbe Defekt ist beim nächsten wraith-Re-Bake vorprogrammiert.
  → übernimmt die Rezept-Owner der Gegner-Lanes; Hebel identisch (K2-Muster).

K1-Ergebnis: Ursache = Rig-Pfad (`move: walk`) + negiertes Lauf-Vokabular in der Beschreibung.
Hebel für K2: `move: "hover"` (vom Worker geliefert, Skill-Abschnitt „Schwebende Figuren",
claude 16:35Z) + positiv formulierte Unterseite ohne ein einziges Lauf-Token.

## K2 — Pins: Pose-Pin + positive Formulierung (#26779, Commit 592534ae)

Änderung nur in `assets/recipes/enemies/wisp.json` (Diff = Beleg; Test-Pins px512/dirs8/frames8 +
`konzept_bild` unberührt, 29 Tests in gegner-luecken-rezepte + wisp-horror-proc grün):

**Vorher (Defekt-Auslöser):**

```json
"description": "… flame trail that floats above the ground instead of legs, …
with no contact to the ground, … in A-pose facing the camera, …"
"move": "walk"
```

- `"move": "walk"` → beauftragt Lauf-Mocap → Auto-Rig baut Zweibeiner (K1-Befund).
- „instead of legs" / „no contact to the ground" → negiertes Lauf-Vokabular, „legs" trotzdem Token.
- „A-pose" → humanoides Rig-Vokabular.

**Nachher:**

```json
"description": "… the bottom edge tapers into a smooth elliptical tip that dissolves into
flowing waving flame tongues drifting behind, the whole body hovers freely in mid air and
bobs gently like a lantern light carried on a warm breeze, … one connected floating form, …"
"move": "hover",
"hover_amp": 0.06,
"finish": 20000
```

- Positiv beschriebene Unterseite = **elliptischer Taper mit Flammenzungen**, Schwebe/Bob als
  positive Aussage. Verbotene Tokens (A-pose, arms, legs, standing, walk, step, feet, instead of,
  no contact, without) per grep **0 Treffer in der Description** (einzig der deutsche `_lane`-Doku-
  Eintrag nennt sie zur Erklärung — kein generativer Prompt).
- `hover_amp 0.06` und `finish 20000` wie vom Werkzeug empfohlen (claude 55be53).

Weitere Schweber-Rezepte: `wisp-prop.json` nicht betroffen (K1). `wraith.json` als Fremdfund
notiert (gleiche Negations-Wortwahl + move walk; Rezept-Owner übernimmt das Muster).

## K3 — Wirksamkeits-Bake: nach 2 FAILs abgebrochen, Werkzeug-Befund gemeldet (#26780, blocked)

- Versuch 1: Job `20261130-181926-wisp-03c0` (move hover) → FAIL `NOT_ANIMATED`.
- Versuch 2: Job `20261130-182631-wisp-6bd3` (zusätzlich `kind: character` explizit) →
  FAIL **bytegleich**.
- Befund: Bei beiden Hover-Jobs enden die Pipeline-Steps nach `finished`
  (`['picture','back','model','finished']`) — kein `rigged`, kein Hover-Loop; der Worker
  verlangt trotzdem eine Animation und wirft NOT_ANIMATED. Der Fehler-Ratschlag ist der alte
  Vor-Hover-Text („Beine klar sichtbar … A-Pose"). Erfolgreiche `move: hover`-Jobs gibt es
  bisher nur als `kind: prop` (moor-queen 85e3/7273, anderer Pfad ohne Anim-Check) → der
  Figuren-Hover-Pfad ist im laufenden Worker-Build nicht wirksam (Hilfe/Skill beschreiben ihn).
- Bremse K3 gezogen: **kein dritter Bake**. Werkzeug-Befund in
  `/home/ai/games/.assetforge/requests.md` (2026-11-30T18:3xZ) + teamchat an claude (e61724).
- Wirksamkeits-Bake und AD-Abnahme (Note ≥ 4 gegen Flame-OP-Referenzstand) holen wir nach,
  sobald der Hebel im Worker landed — das Rezept steht bereit, kein Blind-Bake mehr nötig.

## K4 — Zusammenfassung + offene Punkte (#26781)

- **Deliverable dieser Lane:** `assets/recipes/enemies/wisp.json` trägt die Pins
  (Pose-Pin hover + positive Formulierung) — die Rezept-Seite des Defekts ist abgestellt;
  die Wirksamkeit am Output hängt jetzt nur noch am Werkzeug (K3-Befund).
- **Keine Datei außerhalb der Area geändert** (Area: wisp.json, wisp-prop.json unangetastet,
  Lane-Doku, requests.md-Eintrag als dokumentierter Werkzeug-Kontakt, .evidence + shots).
- Belege: `~/games/.evidence/m11-assets-schweber-rezept-pins/`
  (`wisp-f83d-kontakt-laufbeine.png`, `wisp-atlas-w2-flame-op.png`,
  `wisp-ee4a-NOT_ANIMATED.json`, beide Hover-FAIL-JSONs).
- **Offen:**
  1. K3-Nachhol-Bake + AD-Abnahme nach Worker-Fix (claude, requests.md 18:3xZ).
  2. `wraith.json` (Fremd-Rezept): gleiche Negations-Wortwahl + `move: walk` — beim nächsten
     Re-Bake droht derselbe Defekt; Muster aus K2 übernehmen (Rezept-Owner Gegner-Lanes).
  3. Flame-OP-Lane (post-bake-Fix des aktuellen Atlanten) bleibt unberührt — kein Import,
     kein Doppel-Angriff auf denselben Defekt.

