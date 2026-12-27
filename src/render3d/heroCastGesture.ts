/**
 * K303 (ANIMATION): Zauber-Gesten-Zustand fuer Mira (rein, ohne three/DOM).
 *
 * Die Ansicht bekommt von der Sim nur lesend, welche Waffe in welcher Zeit
 * feuert und wohin sie zielt. Daraus plant diese Zustandsmaschine die Geste:
 * - Start 0,18 s vor dem Schuss, Hand beim Schuss vorn (volle Wirkung).
 * - Kein Neustart mitten in der Geste; weitere Schusse geben nur einen
 *   0,08-s-Impuls.
 * - Mehr als 2,5 Schuss/s derselben Geste: Arm bleibt erhoben und pulsiert.
 * - Drei Gesten: throw (Feuerball/Dorn/Geschoss), summon (Blitz/Himmel),
 *   circle (Aura/Nova/Ringe).
 * - Glut sammelt sich 0,15 s vor dem Feuerball-Schuss (gather 0..1).
 */
export const GESTURE_LEAD_S = 0.18;
export const GESTURE_IMPULSE_S = 0.08;
export const GATHER_LEAD_S = 0.15;
export const RAPID_RATE_PER_S = 2.5;

export type CastGestureKind = "throw" | "summon" | "circle";

export interface WeaponCastPreview {
  id: string;
  weaponId: string;
  gesture: CastGestureKind;
  /** Sekunden bis zum Schuss (<= 0 = bereit). */
  timer: number;
  hasTarget: boolean;
  targetX: number;
  targetZ: number;
  /** Zaehler echter Schusse dieser Waffe (nur lesend aus der Sim). */
  shotCount: number;
}

export interface GesturePose {
  kind: CastGestureKind | null;
  /** Alter der laufenden Geste in s (0 = Start 0,18 s vor dem Schuss). */
  age: number;
  /** Gewicht der Geste 0..1 (volle Hand beim Schuss). */
  weight: number;
  /** Kurzer Impuls 0..1 (0,08 s) fuer Folgeschusse waehrend der Geste. */
  impulse: number;
  /** Schnellfeuer > 2,5/s: Arm bleibt erhoben, Impuls pulsiert. */
  rapid: boolean;
  /** Glut sammelt sich in der Handflaeche (0..1, letzte 0,15 s vor Ember). */
  gather: number;
  hasAim: boolean;
  aimX: number;
  aimZ: number;
}

export function gestureDuration(kind: CastGestureKind): number {
  if (kind === "summon") return 0.62;
  if (kind === "circle") return 0.60;
  return 0.55;
}

export function gestureHoldEnd(kind: CastGestureKind): number {
  if (kind === "summon") return 0.28;
  if (kind === "circle") return 0.26;
  return 0.24;
}

function smooth01(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)));
  return t * t * (3 - 2 * t);
}

export class HeroCastGestureState {
  private clock = 0;
  private kind: CastGestureKind | null = null;
  private age = 0;
  private duration = 0.55;
  private holdEnd = 0.24;
  private rapid = false;
  private rapidUntil = 0;
  private impulseT = 0;
  private pendingKind: CastGestureKind | null = null;
  private shotTimes: number[] = [];
  private prevShots = new Map<string, number>();
  private armed = new Map<string, boolean>();
  private aimX = 0;
  private aimZ = 0;
  private hasAim = false;
  private pendingAimX = 0;
  private pendingAimZ = 0;
  private pendingHasAim = false;

  reset(): void {
    this.clock = 0;
    this.kind = null;
    this.age = 0;
    this.rapid = false;
    this.rapidUntil = 0;
    this.impulseT = 0;
    this.pendingKind = null;
    this.shotTimes.length = 0;
    this.prevShots.clear();
    this.armed.clear();
    this.hasAim = false;
    this.pendingHasAim = false;
  }

  private start(kind: CastGestureKind): void {
    this.kind = kind;
    this.age = 0;
    this.duration = gestureDuration(kind);
    this.holdEnd = gestureHoldEnd(kind);
  }

  private lockAim(p: WeaponCastPreview): void {
    this.hasAim = p.hasTarget;
    if (p.hasTarget) {
      this.aimX = p.targetX;
      this.aimZ = p.targetZ;
    }
  }

  private requestGesture(kind: CastGestureKind, p: WeaponCastPreview): void {
    if (this.kind === kind) return; // laeuft schon: Ziel bleibt vom Ausholbeginn festgehalten
    if (this.kind === null) {
      // Beginn des Ausholens: Ziel genau hier festhalten.
      this.lockAim(p);
      this.start(kind);
      return;
    }
    // Andere Geste laeuft noch: nach Abschluss beginnen, nicht abbrechen.
    this.pendingKind = kind;
    this.pendingHasAim = p.hasTarget;
    if (p.hasTarget) {
      this.pendingAimX = p.targetX;
      this.pendingAimZ = p.targetZ;
    }
  }

  private registerShot(kind: CastGestureKind, p: WeaponCastPreview): void {
    this.impulseT = GESTURE_IMPULSE_S;
    if (this.kind === null) {
      this.lockAim(p);
    } else if (this.kind !== kind) {
      this.pendingHasAim = p.hasTarget;
      if (p.hasTarget) {
        this.pendingAimX = p.targetX;
        this.pendingAimZ = p.targetZ;
      }
    }
    this.shotTimes.push(this.clock);
    while (this.shotTimes.length > 0 && this.clock - this.shotTimes[0] > 1.0) {
      this.shotTimes.shift();
    }
    const n = this.shotTimes.length;
    // Mehr als 2,5 Schuss je Sekunde: 3 Schusse im rollenden 1-s-Fenster.
    const tooFast = n >= 3;
    if (tooFast) {
      this.rapid = true;
      this.rapidUntil = this.clock + 0.45;
      // Schnellfeuer: Arm bleibt in der laufenden Geste erhoben und pulsiert;
      // nicht zwischen verschiedenen Gesten hin- und herflattern.
      if (this.kind === null) {
        this.kind = kind;
        this.duration = gestureDuration(kind);
        this.holdEnd = gestureHoldEnd(kind);
      }
      this.age = GESTURE_LEAD_S;
      this.pendingKind = null;
      return;
    }
    if (this.kind === kind) return; // gleiche Geste laeuft: nur Impuls
    if (this.kind === null) {
      // Schuss ohne Vorlauf (z. B. erster Schuss bei Timer 0): Hand ist vorn.
      this.start(kind);
      this.age = GESTURE_LEAD_S;
      return;
    }
    this.pendingKind = kind;
  }

  update(
    dtRaw: number,
    previews: readonly WeaponCastPreview[],
    _playerX: number,
    _playerZ: number,
  ): GesturePose {
    const dt = Math.max(0, Math.min(0.1, dtRaw));
    this.clock += dt;

    for (let i = 0; i < previews.length; i++) {
      const p = previews[i];
      const prev = this.prevShots.get(p.id);
      if (prev === undefined) {
        this.prevShots.set(p.id, p.shotCount);
      } else if (p.shotCount !== prev) {
        this.prevShots.set(p.id, p.shotCount);
        this.armed.set(p.id, false);
        this.registerShot(p.gesture, p);
      }
      if (!p.hasTarget) {
        this.armed.set(p.id, false);
        continue;
      }
      if (p.timer <= GESTURE_LEAD_S + 1e-6 && !this.armed.get(p.id)) {
        this.armed.set(p.id, true);
        this.requestGesture(p.gesture, p);
      }
    }

    let gather = 0;
    for (let i = 0; i < previews.length; i++) {
      const p = previews[i];
      if (!p.hasTarget) continue;
      const isEmber = p.weaponId === "ember" || p.id === "ember";
      if (!isEmber) continue;
      if (p.timer >= 0 && p.timer <= GATHER_LEAD_S) {
        const g = 1 - p.timer / GATHER_LEAD_S;
        if (g > gather) gather = g;
      }
    }

    if (this.kind !== null) {
      if (this.rapid) {
        if (this.clock > this.rapidUntil) {
          this.rapid = false;
          this.age = this.holdEnd;
        } else {
          this.age = GESTURE_LEAD_S;
        }
      } else {
        this.age += dt;
        if (this.age >= this.duration) {
          this.kind = null;
          this.age = 0;
          this.impulseT = 0;
          if (this.pendingKind !== null) {
            const k = this.pendingKind;
            this.pendingKind = null;
            this.hasAim = this.pendingHasAim;
            if (this.pendingHasAim) {
              this.aimX = this.pendingAimX;
              this.aimZ = this.pendingAimZ;
            }
            this.start(k);
          }
        }
      }
    } else if (this.pendingKind !== null) {
      const k = this.pendingKind;
      this.pendingKind = null;
      this.hasAim = this.pendingHasAim;
      if (this.pendingHasAim) {
        this.aimX = this.pendingAimX;
        this.aimZ = this.pendingAimZ;
      }
      this.start(k);
    }

    if (this.impulseT > 0) this.impulseT = Math.max(0, this.impulseT - dt);

    let weight = 0;
    if (this.kind !== null) {
      if (this.rapid) weight = 1;
      else if (this.age <= GESTURE_LEAD_S) weight = smooth01(0, GESTURE_LEAD_S, this.age);
      else if (this.age <= this.holdEnd) weight = 1;
      else weight = 1 - smooth01(this.holdEnd, this.duration, this.age);
    }
    const impulse = this.impulseT > 0 ? this.impulseT / GESTURE_IMPULSE_S : 0;
    return {
      kind: this.kind,
      age: this.age,
      weight,
      impulse,
      rapid: this.rapid,
      gather: this.kind === "throw" || this.kind === null ? gather : 0,
      hasAim: this.hasAim && this.kind !== null,
      aimX: this.aimX,
      aimZ: this.aimZ,
    };
  }
}

/**
 * K303: Feuerball startet an der Hand und fliegt vom Koerper weg.
 * Der Startversatz (Hand - Sim-Start) klingt weich auf 0 ab, waehrend die
 * echte Sim-Bahn nach aussen laeuft; kein Rueckweg zur Koerpermitte.
 */
export function emberOffsetDecay(age: number, settleS = 0.25): number {
  const t = Math.max(0, Math.min(1, age / Math.max(1e-6, settleS)));
  const e = t * t * (3 - 2 * t);
  return 1 - e;
}

export function emberFlightPosition(
  hand: { x: number; y: number; z: number },
  simStart: { x: number; y: number; z: number },
  simNow: { x: number; y: number; z: number },
  age: number,
  settleS = 0.25,
): { x: number; y: number; z: number } {
  const k = emberOffsetDecay(age, settleS);
  return {
    x: simNow.x + (hand.x - simStart.x) * k,
    y: simNow.y + (hand.y - simStart.y) * k,
    z: simNow.z + (hand.z - simStart.z) * k,
  };
}
