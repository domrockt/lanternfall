# Lane m11-audio-decouple — Audio-Schicht vom Renderer entkoppeln (M11 HD-2D)

Ziel: Die Audio-Logik (Mixer, Budgets, Options) ist unabhängig vom Renderer nutzbar.
v2 rendert mit Three.js (`src/render3d`); die Audio-Schicht in `src/audio` baut KEINEN
Three.js-Code und bekommt einen frameworkfreien Sink-Vertrag, damit ein künftiger
Three.js- (oder Node-) Sink andocken kann, ohne die Mixer-Logik anzufassen.

Karten: #14773 (K1 Audit) · #14774 (K2 Vertrag) · #14775 (K3 Refactor) · #14776 (K4 Nachweis) · #14777 (K5 Doku/Done)

## K1 — Audit, Vorher-Befund (2026-11-28, 21:34Z)

Skript: `scripts/m11-audio-audit.mjs` (statischer Import-Scan über `src/audio/**`:
AudioSystem.ts, mixing.ts, options.ts, settings.ts). Belege:

- Vorher-Report: `shots/m11-audio-decouple-audit-before.json` (+ Kopie `~/games/.evidence/m11-audio-decouple/`)
- `node scripts/m11-audio-audit.mjs --out shots/m11-audio-decouple-audit-before.json` → **rc=1** (erwartet, Vorher)

Befund Vorher:

| Datei | Zeile | Import | Art |
|---|---|---|---|
| src/audio/AudioSystem.ts | 1 | `import Phaser from "phaser";` | RUNTIME (verboten) |

- `mixing.ts`, `options.ts`, `settings.ts` sind bereits framework-frei (keine Funde).
- Die einzige Runtime-Kopplung ist der Phaser-Wert-Import in AudioSystem.ts. Er dient
  NUR als Typquelle (`Phaser.Game`, `Phaser.Scene`, `Phaser.Sound.BaseSound`); zur
  Laufzeit kommt Phaser ausschließlich als injiziertes `game`-Objekt herein
  (`initAudio(game)`, `this.game.sound.add(...)`).
- Indirekte Importe in options.ts/settings.ts (`../logic/fps-cap`, `../logic/panel-hz`)
  sind renderer-frei (src/logic, erlaubt) — vom Scan nicht beanstandet.

## K2 — Vertrag src/audio/sink.ts

`sink.ts` ist eine dünne Vertragsdatei ohne Framework-Importe:
- `SoundHandle`: struktureller Vertrag für einen abgespielten Sound (play/setVolume/stop/destroy/on).
- `SoundSink`: Fabrik-Vertrag (`add(key, opts): SoundHandle | null`) — genau das, was
  AudioSystem vom injizierten `game.sound` nutzt.
- Re-Export der reinen Logik-Typen (`SoundRequest`, `NoteOptions`, `MixerState`, `SfxConfig`)
  aus `mixing.ts` — mixing.ts bleibt die reine Logik-SSOT, nichts umkopiert.

## K3 — Minimal-Refactor AudioSystem.ts

- `import Phaser from "phaser"` → `import type Phaser from "phaser"`: keine
  Runtime-Abhängigkeit mehr; Phaser-Typen nur noch an der markierten Adapterstelle
  (`// BEGIN/END FRAMEWORK-ADAPTER`): Konstruktor-Feld `game`, `initAudio()`,
  `static preload()`.
- Intern läuft die Klasse über den `SoundSink`-Vertrag (Getter auf `game.sound`,
  identischer Aufruf — kein Verhaltenswechsel): Voice-Pool, Musik, Limiter,
  Cooldowns/Budgets bitgleich.
- Öffentliche API unverändert (belegte Tests importieren `AudioSystem`, `MUSIC_KEYS`,
  `SFX_CONFIG`, `SFX_KEYS`, `getAudio`, `initAudio`, `applyOptions` aus AudioSystem.ts).

## K4 — Nachweis (2026-11-28, 21:39Z)

`node scripts/m11-audio-audit.mjs --smoke --out shots/m11-audio-decouple-audit-after.json` → **rc=0**:

- Audit: 5 Dateien gescannt (inkl. neuem sink.ts), **0 Runtime-Verstöße**, 1 dokumentierte
  Adapterstelle (`AudioSystem.ts` type-only `phaser`).
- Smoke (reiner Node, `--experimental-strip-types` + Resolve-Hook, kein Phaser/kein Browser),
  8/8 Checks OK:
  - mixing: planPlay/newMixerState, Limiter (Peak < 0 dBFS), 23 SFX-Keys
  - settings: getSettings ohne Browser (sfx=0.8, music=0.55)
  - AudioSystem: getAudio-NOOP, applyOptions, Konstruktor + play() gegen Fake-Sound-Sink
    (sfxPlayed=1), Voice-Freigabe über complete-Listener (Budget eingehalten)
- After-Report: `shots/m11-audio-decouple-audit-after.json` (+ `.evidence`-Kopie).
- Die Audio-Logik lädt das Phaser-Modul zur Laufzeit nicht mehr — die Schicht ist damit
  renderer-unabhängig und für einen Three.js-/Node-Sink über `SoundSink` andockbar.

## Lane-Abschluss (K5)

- Build: `npm run build` rc=0 (392 ms).
- Tests: `npm test` rc=0 — **250 Dateien / 2692 Tests**, alle grün (bestehende Audio-Tests
  unverändert; `tests/**` wurde nicht angefasst).
- Diff in src/audio: sink.ts neu (38 Zeilen, nur Typen), AudioSystem.ts 32+/9−
  (import type, sink-Getter, SoundHandle-Typen, Adapter-Kommentare), mixing/options/settings
  UNBERÜHRT (reine Logik-SSOT bleibt unverändert).
- Restpunkte:
  - `AudioSystem.game`-Feld ist typisiert `Phaser.Game` (type-only) — Teil der markierten
    Adapterstelle. Ein künftiger Three.js-Sink implementiert `SoundSink` und ersetzt nur
    `initAudio`/Adapter, nicht die Mixer-Logik.
  - Die Tests mocken `vi.mock("phaser", …)` (audio-mix.test.ts) — nach der Entkopplung
    redundant, aber harmlos; Aufräumen ist Sache der tests-Lane (tests/** belegt).

## Abnahme-Ergebnis

- audit-before/after JSONs committed (shots-Whitelist `!shots/m11-audio-decouple-*.json`
  in `.gitignore` ergänzt — minimaler, begründeter Griff in fremde Datei: shots/* ist
  global ignoriert, die Abnahme verlangt commit­ted JSONs, der Disponent hat mir
  `shots/m11-audio-decouple-*` zugewiesen; Belegkopien zusätzlich in
  `~/games/.evidence/m11-audio-decouple/`).
- `--smoke` rc=0 (siehe K4).
- `tests/**` ist belegt (m11-split + Split-Kette): Abnahme läuft über Audit + Smoke statt
  neuer Unit-Tests; bestehende Audio-Tests bleiben unverändert grün (2692/2692).
- Keine Datei außerhalb der Area angefasst außer der begründeten `.gitignore`-Whitelist
  (2 Zeilen) — keine Claims anderer Lanes berührt.

