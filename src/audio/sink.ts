/**
 * Framework-freier Audio-Sink-Vertrag (m11-audio-decouple K2).
 *
 * Diese Datei definiert NUR Typen: sie importiert kein Phaser, kein Three.js
 * und keine Szenen/Renderer-Module. Sie ist der Vertrag, über den der
 * frameworkfreie Kern in AudioSystem.ts (Mixer, Budgets, Cooldowns — SSOT:
 * mixing.ts) mit einer konkreten Sound-Engine spricht:
 *
 *   - Phaser heute: Adapterstelle in src/audio/AudioSystem.ts (injiziertes
 *     Phaser.Game erfüllt `SoundSink` strukturell über `game.sound`).
 *   - künftige Sinks (z. B. Three.js/Node): implementieren `SoundSink` und
 *     ersetzen nur die Adapterstelle — die Mixer-Logik bleibt unberührt.
 */
import type { MixerState, NoteOptions, SfxConfig, SoundRequest } from "./mixing";

/** Struktureller Vertrag für einen einmal erzeugten Sound (Stimme oder Musik-Loop). */
export interface SoundHandle {
  /** Startet die Wiedergabe; `false`, wenn der Start fehlschlägt (wie Phaser). */
  play(): boolean;
  /** Lautstärke zur Laufzeit setzen (Limiter-Rücknahme, Musik-Volumen). */
  setVolume(v: number): void;
  /** Stoppt die Wiedergabe (Verdrängung, Musikwechsel). */
  stop(): void;
  /** Gibt Backend-Ressourcen frei (Voice-Pool trimmt nicht, Musikwechsel schon). */
  destroy(): void;
  /** permanente End-/Stop-Listener (`"complete"` / `"stop"`), siehe acquireVoice. */
  on(event: string, cb: () => void): void;
}

/** Fabrik-Vertrag: erzeugt Handles für geladene Audio-Keys (`SFX_KEYS`/`MUSIC_KEYS`). */
export interface SoundSink {
  add(key: string, opts: { volume?: number; loop?: boolean }): SoundHandle | null;
}

/** Optionen-Vertrag der Audio-Schicht (SSOT: src/audio/options.ts). */
export type { Options } from "./options";

// Reine Logik-Typen (SSOT mixing.ts) dünn re-exportiert — ein Importort für
// Sink-Implementierungen, kein Umkopieren.
export type { MixerState, NoteOptions, SfxConfig, SoundRequest };
