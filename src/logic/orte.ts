/**
 * KARTE K538: Sechs entdeckbare Orte im festen Friedhof (reine Logik,
 * three-/phaser-frei, deterministisch je Startzahl).
 *
 * Jeder Lauf waehlt DREI der sechs Orte aktiv (Startzahl -> feste Auswahl,
 * Abstand zum Start >= 14 m). Ausgeloest wird durch 1,5 s Danebenstehen
 * (keine Taste, kein Menue); das Tor verlangt ab 8:00 zusaetzlich 20 s
 * Standzeit. Die Rechnung ist mit fester Startzahl nachspielbar und wird von
 * der Simulation (SimBindSource) sowie von Tests/Bots benutzt.
 *
 * Koordinaten: lokale Meter des Friedhofs (x Osten, z Sueden), Ursprung Mitte,
 * Start (0, 4) wie in friedhof.fest.json.
 */
import { SeededRng } from "./rng";

export type OrtId = "kapelle" | "gruft" | "mausoleum" | "teich" | "eiche" | "tor";
export type OrtCue = "glocke" | "gruft" | "kerzen" | "wasser" | "fluesterer" | "tor";

export interface OrtPunkt {
  x: number;
  z: number;
  radiusM: number;
}

export interface OrtStelle {
  id: OrtId;
  name: string;
  cue: OrtCue;
  /** Hauptpunkt (fuer Einzelorte; beim Mausoleum der erste Kerzenpunkt). */
  x: number;
  z: number;
  radiusM: number;
  /** Mausoleum: vier im Ort verteilte Kerzen; sonst leer. */
  kerzen: readonly OrtPunkt[];
  /** Kurzer Satz beim ersten Ausloesen (hoechstens 5 Woerter). */
  satz: string;
  /** Klang aus vorhandenen Klaengen (Audio3d/Sim-Key). */
  klang: string;
}

export const ORT_IDS: readonly OrtId[] = ["kapelle", "gruft", "mausoleum", "teich", "eiche", "tor"] as const;

export const ORT_START = { x: 0, z: 4 } as const;
export const ORT_ABSTAND_MIN_M = 14;
export const ORT_ANZAHL = 3;
export const ORT_HALT_S = 1.5;
export const ORT_TOR_FREI_S = 8 * 60;
export const ORT_TOR_HALT_S = 20;
export const ORT_GLOCKE_WELLE_S = 20;
export const ORT_TEICH_ANGRIFF_S = 1.2;
export const ORT_TEICH_HEILUNG = 0.25;
export const ORT_EICHE_REVEAL_S = 30;
export const ORT_MAUSOLEUM_KERZEN = 4;
export const ORT_MAUSOLEUM_LICHT = 1.1;

/** Sechs feste Stellen an vorhandenen Bauten (keine neuen Plaetze). */
export const ORTE: Readonly<Record<OrtId, OrtStelle>> = {
  kapelle: {
    id: "kapelle", name: "Kapelle", cue: "glocke",
    x: 11, z: -20.8, radiusM: 2.0, kerzen: [],
    satz: "Die Glocke ruft.", klang: "bossWarn",
  },
  gruft: {
    id: "gruft", name: "Gruft", cue: "gruft",
    x: 26.2, z: -8, radiusM: 2.2, kerzen: [],
    satz: "Die Gruft öffnet sich.", klang: "chest",
  },
  mausoleum: {
    id: "mausoleum", name: "Mausoleum", cue: "kerzen",
    x: -26.9, z: 15.9, radiusM: 1.6,
    kerzen: [
      { x: -26.9, z: 15.9, radiusM: 1.6 },
      { x: -26.9, z: 20.1, radiusM: 1.6 },
      { x: -33.1, z: 15.9, radiusM: 1.6 },
      { x: -33.1, z: 20.1, radiusM: 1.6 },
    ],
    satz: "Die Kerzen brennen.", klang: "powerup",
  },
  teich: {
    id: "teich", name: "Teich", cue: "wasser",
    x: 24, z: 16.1, radiusM: 2.4, kerzen: [],
    satz: "Das Wasser gibt Leben.", klang: "xp",
  },
  eiche: {
    id: "eiche", name: "Großer Baum", cue: "fluesterer",
    x: 28, z: -25.6, radiusM: 2.2, kerzen: [],
    satz: "Der Gehängte flüstert.", klang: "levelup",
  },
  tor: {
    id: "tor", name: "Tor", cue: "tor",
    x: -6, z: -27.0, radiusM: 2.2, kerzen: [],
    satz: "Der Fluchtweg ist offen.", klang: "bossWarn",
  },
};

/** Abstand der Stelle (Hauptpunkt) zum Start in Metern. */
export function ortAbstandM(id: OrtId): number {
  const o = ORTE[id];
  return Math.hypot(o.x - ORT_START.x, o.z - ORT_START.z);
}

/** Feste Auswahl von drei Orten je Startzahl (deterministisch, ohne Allokation im Aufrufer). */
export function orteFuerSeed(seed: number): OrtId[] {
  const s = Number.isFinite(seed) ? Math.floor(seed) : 1;
  const rng = new SeededRng((s ^ 0x4b353338) >>> 0);
  const pool: OrtId[] = ORT_IDS.slice();
  const out: OrtId[] = [];
  for (let n = 0; n < ORT_ANZAHL; n++) {
    const i = rng.int(n, pool.length);
    const pick = pool[i];
    pool[i] = pool[n];
    pool[n] = pick;
    out.push(pick);
  }
  return out;
}

export type OrtEreignisArt =
  | "ausgeloest"
  | "hinweis"
  | "kerze"
  | "glocke_welle"
  | "teich_angriff"
  | "tor_endkampf";

export interface OrtEreignis {
  art: OrtEreignisArt;
  id: OrtId;
  /** Nur bei "kerze": 0..3. */
  kerze?: number;
  /** Nur bei "hinweis". */
  text?: string;
  klang?: string;
}

/** Reiner, deterministischer Zustand der sechs Orte fuer einen Lauf. */
export class OrteLogik {
  seed: number;
  readonly aktiv: OrtId[] = [];
  private readonly aktivIdx: Uint8Array = new Uint8Array(ORT_IDS.length);
  readonly benutzt: Uint8Array = new Uint8Array(ORT_IDS.length);
  private readonly fortschritt: Float64Array = new Float64Array(ORT_IDS.length);
  private readonly kerzenFortschritt: Float64Array = new Float64Array(ORT_MAUSOLEUM_KERZEN);
  readonly kerzen: Uint8Array = new Uint8Array(ORT_MAUSOLEUM_KERZEN);
  private readonly hinweisGezeigt: Uint8Array = new Uint8Array(ORT_IDS.length);
  /** Verbleibende/absolvierte Zeiten in Sim-Sekunden (-1 = nicht geplant). */
  glockeWelleAt = -1;
  teichAngriffAt = -1;
  revealBis = -1;
  torEndkampfAusgeloest = false;
  laternenLichtFaktor = 1;
  lastElapsed = 0;
  /** Ereignisse seit dem letzten Leeren (nur bei Ausloesungen, kein Hot-Path-Allokat). */
  readonly ereignisse: OrtEreignis[] = [];

  constructor(seed: number) {
    this.seed = seed;
    this.reset(seed);
  }

  reset(seed: number = this.seed): void {
    this.seed = Number.isFinite(seed) ? Math.floor(seed) : 1;
    this.aktiv.length = 0;
    this.aktivIdx.fill(0);
    this.benutzt.fill(0);
    this.fortschritt.fill(0);
    this.kerzenFortschritt.fill(0);
    this.kerzen.fill(0);
    this.hinweisGezeigt.fill(0);
    this.glockeWelleAt = -1;
    this.teichAngriffAt = -1;
    this.revealBis = -1;
    this.torEndkampfAusgeloest = false;
    this.laternenLichtFaktor = 1;
    this.lastElapsed = 0;
    this.ereignisse.length = 0;
    const ids = orteFuerSeed(this.seed);
    for (let i = 0; i < ids.length; i++) {
      this.aktiv.push(ids[i]);
      this.aktivIdx[ORT_IDS.indexOf(ids[i])] = 1;
    }
  }

  istAktiv(id: OrtId): boolean {
    return this.aktivIdx[ORT_IDS.indexOf(id)] === 1;
  }

  istBenutzt(id: OrtId): boolean {
    return this.benutzt[ORT_IDS.indexOf(id)] === 1;
  }

  fortschrittS(id: OrtId): number {
    return this.fortschritt[ORT_IDS.indexOf(id)];
  }

  kerzeAn(i: number): boolean {
    return i >= 0 && i < ORT_MAUSOLEUM_KERZEN && this.kerzen[i] === 1;
  }

  kerzenAnzahl(): number {
    let n = 0;
    for (let i = 0; i < ORT_MAUSOLEUM_KERZEN; i++) n += this.kerzen[i];
    return n;
  }

  /** Sichtbares Locken (kleines Licht/Bewegung) — nach Benutzung aus. */
  lockt(id: OrtId, elapsed: number = this.lastElapsed): boolean {
    if (!this.istAktiv(id) || this.istBenutzt(id)) return false;
    if (id === "tor" && elapsed < ORT_TOR_FREI_S) return false;
    return true;
  }

  /** Fluesterer zeigt 30 s alle Sammelstuecke. */
  revealAktiv(elapsed: number = this.lastElapsed): boolean {
    return this.revealBis >= 0 && elapsed < this.revealBis;
  }

  /**
   * Ein fester Tick. `dt` in Sekunden (0 = Pause, nichts laeuft weiter),
   * `elapsed` = Sim-Zeit in Sekunden, `lx/lz` = Spieler lokal in Metern.
   */
  update(dt: number, elapsed: number, lx: number, lz: number): void {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    if (!(elapsed >= 0)) elapsed = this.lastElapsed;
    this.lastElapsed = elapsed;
    if (step <= 0) return;

    if (this.glockeWelleAt >= 0 && elapsed >= this.glockeWelleAt) {
      this.glockeWelleAt = -1;
      this.ereignisse.push({ art: "glocke_welle", id: "kapelle" });
    }
    if (this.teichAngriffAt >= 0 && elapsed >= this.teichAngriffAt) {
      this.teichAngriffAt = -1;
      this.ereignisse.push({ art: "teich_angriff", id: "teich" });
    }

    for (let ai = 0; ai < this.aktiv.length; ai++) {
      const id = this.aktiv[ai];
      const idx = ORT_IDS.indexOf(id);
      if (this.benutzt[idx]) continue;
      const o = ORTE[id];
      if (id === "mausoleum") {
        let alle = true;
        for (let k = 0; k < ORT_MAUSOLEUM_KERZEN; k++) {
          if (this.kerzen[k]) continue;
          alle = false;
          const p = o.kerzen[k];
          const dx = lx - p.x;
          const dz = lz - p.z;
          if (dx * dx + dz * dz <= p.radiusM * p.radiusM) {
            this.kerzenFortschritt[k] += step;
            if (this.kerzenFortschritt[k] >= ORT_HALT_S - 1e-9) {
              this.kerzenFortschritt[k] = 0;
              this.kerzen[k] = 1;
              this.ereignisse.push({ art: "kerze", id, kerze: k });
              if (!this.hinweisGezeigt[idx]) {
                this.hinweisGezeigt[idx] = 1;
                this.ereignisse.push({ art: "hinweis", id, text: o.satz, klang: o.klang });
              }
              if (this.kerzenAnzahl() >= ORT_MAUSOLEUM_KERZEN) {
                this.benutzt[idx] = 1;
                this.laternenLichtFaktor = ORT_MAUSOLEUM_LICHT;
                this.ereignisse.push({ art: "ausgeloest", id });
              }
            }
          } else {
            this.kerzenFortschritt[k] = 0;
          }
        }
        if (alle) this.benutzt[idx] = 1;
        continue;
      }

      const torGesperrt = id === "tor" && elapsed < ORT_TOR_FREI_S;
      const dx = lx - o.x;
      const dz = lz - o.z;
      if (!torGesperrt && dx * dx + dz * dz <= o.radiusM * o.radiusM) {
        const hold = id === "tor" ? ORT_TOR_HALT_S : ORT_HALT_S;
        this.fortschritt[idx] += step;
        if (this.fortschritt[idx] >= hold - 1e-9) {
          this.fortschritt[idx] = 0;
          this.benutzt[idx] = 1;
          this.ereignisse.push({ art: "ausgeloest", id });
          if (!this.hinweisGezeigt[idx]) {
            this.hinweisGezeigt[idx] = 1;
            this.ereignisse.push({ art: "hinweis", id, text: o.satz, klang: o.klang });
          }
          if (id === "kapelle") this.glockeWelleAt = elapsed + ORT_GLOCKE_WELLE_S;
          else if (id === "teich") this.teichAngriffAt = elapsed + ORT_TEICH_ANGRIFF_S;
          else if (id === "eiche") this.revealBis = elapsed + ORT_EICHE_REVEAL_S;
          else if (id === "tor") {
            this.torEndkampfAusgeloest = true;
            this.ereignisse.push({ art: "tor_endkampf", id });
          }
        }
      } else {
        this.fortschritt[idx] = 0;
      }
    }
  }
}
