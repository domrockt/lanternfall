# Lane m11-render3d-hero-layer-namen (2026-11-30)

**Auftrag:** Bedarfsmeldung der Lane `m11-render3d-main-attribution-hooks` (Karte #23918,
`/home/ai/games/.dispatch/requests.md` 2026-11-30): Die Layer-A/B-Attribution im Endurance-Guard
(Fix-Empfehlung 3, `scripts/m11-main-attribution-probe.mjs`) soll JEDES Top-Level-Szenen-Kind
namentlich adressieren können. `HeroLayer` hielt seine Billboard-Meshes privat — `main.ts` /
Attribution-Probe konnten die Hero-Kinder nicht benennen, ohne `hero.ts` zu editieren.

**Bereich (Disponent):** `src/render3d/hero.ts`, `tests/render3d-hero-layer-namen.test.ts`,
`docs/lanes/m11-render3d-hero-layer-namen.md`. Keine andere Datei angefasst. GAME.md unverändert.

## Karten

### K1 — HeroBillboard-Meshes benennen (#24029, Commit 93546ee3)

`src/render3d/hero.ts`, Konstruktor `HeroBillboard`:

- `this.mesh.name = "hero"`
- `this.shadow.name = "hero-shadow"`

Rein additiv: kein Verhaltens-/Render-Change, keine Umbenennung bestehender Namen, keine
API-Signatur-Änderung. Namen werden im Konstruktor gesetzt (also für beide Hero-Instanzen
`kael`/`mira` konsistent, analog zur `heroes`-Map des Layers).

### K2 — Öffentlicher Lese-Zugriff (#24030, Commit fc6d4a08)

`HeroLayer` um Z. 491:

- Neu: `get heroes(): ReadonlyMap<HeroId, HeroBillboard>` — nur lesend.
- Die private Map blieb intern schreibbar; sie hieß bisher `heroes` (Kollision mit dem Getter),
  deshalb intern umbenannt zu `heroesById`. Einzige Schreibpfade bleiben `attach()` und der
  Lade-Pfad im Konstruktor; `setHero()`/`update()`/`active`-Semantik unangetastet.
- Eine zweite/factory-Variante der Klasse existiert NICHT: `bootHeroProbe()` (Probe-Entry,
  Z. ~620) nutzt eine lokale Map ohne Klasse — dort war keine Änderung nötig; der Probe-Hook
  `activeHero()` bleibt wie er ist.

### K3 — Unit-Test (#24031, Commit 294e97ee)

`tests/render3d-hero-layer-namen.test.ts` (6 Tests, Muster `render3d-hero-gameentry.test.ts`,
echter Billboard-Pfad, nur `makeShadowTexture` auf leere Textur gepinnt):

1. **Namen:** nach attach tragen alle Hero-Meshes `name === "hero"`, alle Schatten
   `name === "hero-shadow"`; nach activate (update) KEINE Dublette (je genau 2 in der Szene)
   und kein leerer `name`.
2. **Accessor:** `layer.heroes` liefert GENAU die attached-Instanzen (Identität `toBe`,
   Größe == attach-Set, bleibt über `update`/`setHero`/attach-Ersatz stabil).
3. **Negativ-Check:** ein Nicht-Hero-Kind (Dummy-Mesh, wie der Probe-/Attributions-Harness
   es setzt: benannt `attribution-dummy` und unbenannt) trägt die Namen NICHT.
4. **Bind-Smoke (Erhalt-Pflicht):** attach → update bindet Pose unverändert (Position = Sim-Sicht
   bitgleich), aktiver Held sichtbar, Wechsel versteckt den bisherigen (Ghost-Fix bleibt).

### K4 — Doku (#24032, dieser Commit)

## Namenskonvention (für konsumierende Lanes)

| Top-Level-Szenen-Kind | `name` |
|---|---|
| Hero-Billboard-Plane | `hero` |
| Hero-Kontakt-Ellipse (Schatten) | `hero-shadow` |

Regeln: Namen liegen am Mesh-Objekt (`Object3D.name`), gesetzt im `HeroBillboard`-Konstruktor —
sie gelten für JEDE HeroBillboard-Instanz (auch zukünftige), nicht pro HeroId. Wer Hero-Kinder
identifizieren will, prüft `mesh.name`/`shadow.name` direkt oder nutzt
`heroLayer.heroes` (Map HeroId → Billboard mit `mesh`/`shadow`), statt `scene.children` zu raten.

## Hinweis an die konsumierende Lane (m11-render3d-main-attribution-hooks)

Die Attribution-Probe (`scripts/m11-main-attribution-probe.mjs`, Fix-Empfehlung 3) kann die
Hero-Kinder jetzt namentlich adressieren: HeroLayer-Kinder erscheinen als `hero` /
`hero-shadow`; der Lese-Accessor `heroLayer.heroes` liefert zusätzlich die Zuordnung
HeroId → Billboard. Kein Edit an `hero.ts` mehr nötig. (Probe-Skript selbst = fremder Bereich,
nicht angefasst.)

## Testlauf-Belege

- `npx tsc --noEmit` → rc=0 (je Karte).
- `npx vitest run tests/render3d-hero-layer-namen.test.ts` → 6/6 grün (Commit 294e97ee).
- Erhalt-Pflicht: alle 7 hero-bezogenen Testdateien
  (`render3d-hero-layer-namen`, `render3d-hero-gameentry`, `render3d-hero-bind`,
  `hero-figures-bind`, `hero-contrast`, `hero-idle-frames`, `render3d-hero-salmon-bind`)
  → **49/49 grün**; Beleg: `~/games/.evidence/m11-render3d-hero-layer-namen/hero-tests-erhalt-24031.txt`.
- Bind-Smoke im neuen Test belegt Bindung/Animation-Pfad/Schatten unverändert (Pose bitgleich,
  Visibility-Verhalten inkl. Ghost-Fix). Ein bitgleiches gerendertes Hero-Bild ist über die
  bestehenden Pins hinaus nicht messbar — aber K1 setzt nur `Object3D.name` (kein Shader/Geometrie/
  Material-Change), alle Pins der bestehenden Tests bleiben grün.
- Mess-Sperre (`flock /home/ai/games/.lf-perf.lock`) nicht nötig: kein FPS/Echtzeit-Lauf.

## Offene Punkte

- Keine. Der Verbraucher (Attribution-Probe) kann den Namen direkt konsumieren.
