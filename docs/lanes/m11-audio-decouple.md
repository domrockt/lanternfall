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

## K4 — Nachweis

- `node scripts/m11-audio-audit.mjs --smoke --out shots/m11-audio-decouple-audit-after.json` → rc=0
- Smoke (reiner Node, `--experimental-strip-types`, kein Phaser): mixing/planPlay/Limiter,
  settings ohne Browser, `getAudio()`-NOOP, `applyOptions`, AudioSystem-Kern gegen
  Fake-Sound-Sink (play/setMusic/debugState/Voice-Freigabe).
- After-Report: `shots/m11-audio-decouple-audit-after.json` (+ `.evidence`-Kopie).

## Abnahme / Restpunkte

- audit-before/after JSONs committed (shots-Whitelist `!shots/m11-audio-decouple-*.json`
  in `.gitignore` ergänzt — minimaler, begründeter Griff in fremde Datei: shots/* ist
  global ignoriert, die Abnahme verlangt commit­ted JSONs, der Disponent hat mir
  `shots/m11-audio-decouple-*` zugewiesen).
- `tests/**` ist belegt (m11-split + Split-Kette): Abnahme läuft über Audit + Smoke statt
  neuer Unit-Tests; bestehende Audio-Tests müssen unverändert grün bleiben.
- Restpunkt: `AudioSystem.game`-Feld ist typisiert `Phaser.Game` (type-only) — die
  Adapterstelle. Ein künftiger Three.js-Sink implementiert `SoundSink` und ersetzt nur
  `initAudio`/Adapter, nicht die Mixer-Logik.
