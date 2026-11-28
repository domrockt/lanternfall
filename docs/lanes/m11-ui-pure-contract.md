# Lane m11-ui-pure-contract (M11-Vorbereitung, Vorrat-Job)

Ziel: Die UI-Logik in `src/ui/**` ist ohne Szenen-/Phaser-Bezug wiederverwendbar
für den v2 (HD-2D) Umbau. Menü-Logik (Fokus/Repeat, Options-Zeilen, Touch-Hit-Zonen)
bleibt Inhalt von v2; Framework-Griffe nur in dünnen Adapterstellen.

Karten: #14882 (K1 Audit) · #14883 (K2 Vertrag) · #14884 (K3 Trennung) ·
#14885 (K4 Nachweis) · #14886 (K5 Doku/Done). Worktree `m11-ui-pure-contract`.

## K1 — Audit (Vorher-Beleg)

Skript: `scripts/m11-ui-audit.mjs` (Import-Scan über `src/ui/**`; Framework-Kategorien:
`phaser`, `src/scenes/**`, `src/audio/**`, `src/render3d/**`).

- **Vorher (`--tag=before`, exit 1 = Befund, 10 Befunde):**
  `~/games/.evidence/m11-ui-pure-contract/audit-before.json` (gitSha f91d9f54^, 21:44Z)
  - Alle bis dahin reinen Exports (`menuButtonVisual`, `BUTTON_PRESSED_ALPHA`,
    `menuRepeatTick`, `MENU_REPEAT_*`, `MenuFocus`, `hoverRowAllowed`) lagen in
    Dateien mit `import Phaser` — beim Import würde Phaser mitgeladen.
  - Options-Zeilen-Logik (Wrap, ZURÜCK-Zeile, "<"-Glyph-Delta) war nur in der
    Phaser-Klasse `OptionsMenu` vorhanden.
  - Framework-frei waren nur `src/ui/touch-targets.ts` (`fitTouchRect`, `MIN_TOUCH_SIZE`).

## K2 — Rein-Vertrag

Reine Kern-Exports (müssen aus framework-freien Dateien kommen; im Audit als
`PURE_CONTRACT` verankert, Liste stabil vor/nach):

| Export | Zweck (v2-Inhalt) | Datei |
|---|---|---|
| `menuButtonVisual`, `ButtonVisualState`, `ButtonVisual`, `BUTTON_PRESSED_ALPHA` | Menü-Knopf-Optik als Zustandsmatrix (Fokus/Hover/Pressed, AE=0 idle) | `src/ui/menu-core.ts` |
| `menuRepeatTick`, `MenuRepeatState`, `MENU_REPEAT_FIRST_MS/NEXT_MS` | Repeat-Debounce für gehaltene Richtungen (200/100 ms, driftfrei) | `src/ui/menu-core.ts` |
| `MenuFocus`, `MenuFocusButton`, `MenuFocusCallbacks` | Fokus-Kreis über Knopfliste (Wrap, confirm feuert genau 1 Event) | `src/ui/menu-core.ts` |
| `hoverRowAllowed` | Hover-Guard: stillstehender Zeiger wählt beim Öffnen keine Zeile | `src/ui/options-core.ts` |
| `wrapRowIndex`, `isOptionsBackRow`, `arrowHitDelta`, `ARROW_HIT_TOLERANCE_PX` | Options-Zeilen: Auswahl-Wrap, ZURÜCK-Zeile, "<"-Glyph-Treffer | `src/ui/options-core.ts` |
| `fitTouchRect`, `TouchRect`, `MIN_TOUCH_SIZE` | Touch-Hit-Zonen: min 44×44, in der View gehalten | `src/ui/touch-targets.ts` (war schon rein) |

Adapter-Allowlist (dünne Stellen, baut v2 neu): `src/ui/menu.ts` (Phaser-Widgets
`createMenuButton`/`createHitZone`), `src/ui/options-menu.ts` (`OptionsMenu`-Klasse,
Phaser-Container + Audio-Anwendung). Beide re-exportieren die puren Namen, damit
Szenen-/Test-Importpfade unverändert bleiben.

## K3 — Minimal-Trennung (Audit-Befund → greift)

- Neu: `src/ui/menu-core.ts` (null Framework-Imports; einziger Import: reine
  `../palette`), `src/ui/options-core.ts` (null Imports).
- Adapter nutzen die puren Helfer (`wrapRowIndex`, `isOptionsBackRow`,
  `arrowHitDelta`, `hoverRowAllowed`, `menuRepeatTick`) — Verhalten bitgleich
  (gleiche Arithmetik, gleiche Semantik; Hover-/Fokus-/Repeat-Pfade und
  Touch-Target-Geometrie unangetastet).
- Nicht angefasst (Claims): tests/**, src/sim|logic|scenes|systems|gfx|input|audio,
  src/main.ts, src/config.ts, src/render3d/**, package.json, assets/**.

## K4 — Nachweis

- `audit --tag=after`: exit 0 (Vertrag hält), JSON:
  `~/games/.evidence/m11-ui-pure-contract/audit-after.json`
- `audit --probe`: exit 0; synthetischer Menü-Tick (Fokus-Wrap+confirm, Repeat-
  Sequenz 200/100 ms, Options-Wrap/ZURÜCK/Glyph, Touch-Rect-Clamp) läuft über
  Vite-SSR **ohne Phaser** — Modul-Graph-Check: kein phaser, Adapter nicht geladen.
  JSON: `~/games/.evidence/m11-ui-pure-contract/probe-after.json`
- Belege liegen nach `~/games/.evidence/m11-ui-pure-contract/` (nicht in git,
  Dom/Vera 28.11: Mess-JSONs sind Belege, keine Deliverables).

## Test-/Build-Status (Endstand, 2333ae89)

- `npx tsc --noEmit`: grün.
- `npm run build`: grün (366 ms).
- `npm test`: 2709/2709 Tests in 252 Dateien grün.
- Audit nachher: 5 Dateien in `src/ui/**`, 0 Befunde, exit 0.
- Probe: 15/15 Checks PASS, exit 0 (davon Modul-Graph: kein phaser, Adapter nicht geladen).
- Commits: f91d9f54 (#14882) → 72e3dbde (#14883) → b7676c5d (#14884) → 2333ae89 (#14885).

## Offene Punkte

- `menuButtonVisual` nutzt `C.lantern` aus der reinen `palette.ts` (eine Quelle);
  menu-core hat genau diesen einen Import — für v2 unproblematisch (Palette ist
  framework-frei).
- src/gfx/font.ts (PixelText) importiert Phaser — gehört zum Adapter-Teil und wird
  von v2 neu gebaut; nicht Teil des Rein-Vertrags.
