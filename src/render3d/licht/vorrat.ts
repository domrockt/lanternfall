/**
 * K335: fester Licht-Vorrat statt vieler einzelner PointLights.
 *
 * Es gibt genau n PointLights in der Szene (Tablet 6, PC 10). Alle bleiben
 * IMMER visible=true; unbenutzte Plaetze stehen auf intensity 0. Quellen
 * melden sich je Bild (oder einmal fest) per melde() an, der Vorrat waehlt
 * die sichtbaren mit der groessten Wirkung (staerke * vorrang) und laesst
 * sie nur mit 25 % Vorsprung und 0,15 s Aus-/Einblenden auf einen Platz.
 *
 * Weil die Zahl sichtbarer Lichter nie wechselt, uebersetzt three.js keine
 * Shader neu (renderer.info.programs bleibt stabil).
 */
import * as THREE from "three";

export const VORRAT_TABLET = 6;
export const VORRAT_PC = 10;
/** Ein Platz wechselt erst, wenn die neue Quelle 25 % staerker wirkt. */
export const VORRAT_VORSPRUNG = 1.25;
/** Aus- und Einblendzeit eines Platzwechsels (Sekunden). */
export const VORRAT_BLEND_S = 0.15;
/** Platz 1 ist fest fuer die Laterne der Heldin reserviert. */
export const VORRAT_LATERNE_ID = "laterne";

const USER_DATA_KEY = "__lichtVorrat";

export interface LichtMeldung {
  id: string;
  pos: THREE.Vector3 | { x: number; y: number; z: number };
  farbe: number;
  staerke: number;
  reichweite: number;
  vorrang: number;
  /** Abfall (Standard 2; Laterne behaelt ihren eigenen Wert). */
  decay?: number;
  /** true = bleibt gemeldet, bis id erneut/anders gemeldet wird. */
  fest?: boolean;
}

export interface LichtQuelle {
  id: string;
  pos: THREE.Vector3;
  farbe: number;
  staerke: number;
  reichweite: number;
  vorrang: number;
  decay: number;
  fest: boolean;
  letztesBild: number;
  aktiv: boolean;
  wirkung: number;
}

type PlatzPhase = "ruhe" | "aus" | "ein";

interface Platz {
  aktuell: string | null;
  ziel: string | null;
  phase: PlatzPhase;
  fade: number;
}

export interface VorratPlatzInfo {
  platz: number;
  quelle: string | null;
  ziel: string | null;
  phase: PlatzPhase;
  fade: number;
  intensity: number;
  visible: boolean;
}

export class LichtVorrat {
  readonly n: number;
  readonly lights: THREE.PointLight[] = [];
  private readonly quellen = new Map<string, LichtQuelle>();
  private readonly plaetze: Platz[] = [];
  private readonly aktiv: LichtQuelle[] = [];
  private readonly benutzt = new Set<string>();
  private bild = 0;

  // Frustum-/Kugel-Scratch (0 Allokationen im Bildpfad).
  private readonly frustum = new THREE.Frustum();
  private readonly projScreen = new THREE.Matrix4();
  private readonly kugel = new THREE.Sphere();

  constructor(scene: THREE.Scene, n: number) {
    const anzahl = Math.max(1, Math.floor(n));
    this.n = anzahl;
    for (let i = 0; i < anzahl; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 1, 2);
      light.name = `licht-vorrat-${i}`;
      light.visible = true;
      light.castShadow = false;
      light.intensity = 0;
      light.userData.vorratPlatz = i;
      scene.add(light);
      this.lights.push(light);
      this.plaetze.push({ aktuell: null, ziel: null, phase: "ruhe", fade: 0 });
    }
    scene.userData[USER_DATA_KEY] = this;
  }

  /** Meldet eine Quelle fuer das aktuelle Bild (oder dauerhaft mit fest=true). */
  melde(m: LichtMeldung): void {
    let q = this.quellen.get(m.id);
    if (!q) {
      q = {
        id: m.id,
        pos: new THREE.Vector3(),
        farbe: m.farbe,
        staerke: 0,
        reichweite: 1,
        vorrang: 1,
        decay: 2,
        fest: false,
        letztesBild: this.bild,
        aktiv: false,
        wirkung: 0,
      };
      this.quellen.set(m.id, q);
    }
    q.pos.set(m.pos.x, m.pos.y, m.pos.z);
    q.farbe = m.farbe;
    q.staerke = Number.isFinite(m.staerke) ? Math.max(0, m.staerke) : 0;
    q.reichweite = Number.isFinite(m.reichweite) ? Math.max(0, m.reichweite) : 0;
    q.vorrang = Number.isFinite(m.vorrang) ? Math.max(0, m.vorrang) : 0;
    q.decay = m.decay !== undefined && Number.isFinite(m.decay) ? Math.max(0, m.decay) : 2;
    q.fest = m.fest === true;
    q.letztesBild = this.bild;
  }

  /** Alle Plaetze anwenden; einmal pro Bild nach dem Melden aller Quellen. */
  update(dt: number, camera?: THREE.Camera | null): void {
    const schritt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    const hatKamera = !!camera;
    if (camera) {
      camera.updateMatrixWorld();
      this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.projScreen);
    }

    // Aktive Quellen dieses Bildes einsammeln und Wirkung berechnen.
    this.aktiv.length = 0;
    for (const q of this.quellen.values()) {
      q.aktiv = q.fest || q.letztesBild === this.bild;
      if (!q.aktiv) {
        q.wirkung = 0;
        continue;
      }
      let sichtbar = true;
      if (hatKamera && q.reichweite > 0) {
        this.kugel.center.copy(q.pos);
        this.kugel.radius = q.reichweite;
        sichtbar = this.frustum.intersectsSphere(this.kugel);
      }
      q.wirkung = sichtbar && q.staerke > 0 ? q.staerke * q.vorrang : 0;
      this.aktiv.push(q);
    }
    // Beste Wirkung zuerst; stabile Reihenfolge ueber id als Tiebreak.
    this.aktiv.sort((a, b) => {
      if (b.wirkung !== a.wirkung) return b.wirkung - a.wirkung;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    this.benutzt.clear();

    // Platz 0 gehoert fest der Laterne, sobald sie gemeldet ist.
    const laterne = this.quellen.get(VORRAT_LATERNE_ID);
    const laterneAktiv = !!laterne && laterne.aktiv && laterne.wirkung > 0;
    if (laterneAktiv) {
      const p0 = this.plaetze[0];
      p0.aktuell = VORRAT_LATERNE_ID;
      p0.ziel = null;
      p0.phase = "ruhe";
      p0.fade = 1;
      this.benutzt.add(VORRAT_LATERNE_ID);
    }
    const startPlatz = laterneAktiv ? 1 : 0;

    // Laufende Besitzer reservieren, damit eine Quelle nicht doppelt landet.
    for (let i = startPlatz; i < this.n; i++) {
      const p = this.plaetze[i];
      if (p.aktuell && this.quellen.get(p.aktuell)?.aktiv) this.benutzt.add(p.aktuell);
      if (p.ziel) this.benutzt.add(p.ziel);
    }

    const bestFrei = (ausser: string | null): LichtQuelle | null => {
      for (let k = 0; k < this.aktiv.length; k++) {
        const q = this.aktiv[k];
        if (q.id === VORRAT_LATERNE_ID && laterneAktiv) continue;
        if (q.id === ausser) continue;
        if (q.wirkung <= 0) continue;
        if (this.benutzt.has(q.id)) continue;
        return q;
      }
      return null;
    };

    for (let i = startPlatz; i < this.n; i++) {
      const p = this.plaetze[i];
      const cur = p.aktuell ? this.quellen.get(p.aktuell) : undefined;
      const curAktiv = !!cur && cur.aktiv;
      const curW = curAktiv ? cur.wirkung : 0;

      if (p.phase === "aus") {
        p.fade -= schritt / VORRAT_BLEND_S;
        if (p.fade <= 1e-6) {
          const ziel = p.ziel ? this.quellen.get(p.ziel) : undefined;
          p.aktuell = ziel && ziel.aktiv && ziel.wirkung > 0 ? ziel.id : null;
          p.ziel = null;
          if (p.aktuell) {
            this.benutzt.add(p.aktuell);
            p.phase = "ein";
            p.fade = 0;
          } else {
            p.phase = "ruhe";
            p.fade = 0;
          }
        }
        continue;
      }

      if (p.phase === "ein") {
        p.fade = Math.min(1, p.fade + schritt / VORRAT_BLEND_S);
        if (p.fade >= 1) p.phase = "ruhe";
        if (curW <= 0) {
          const kandidat = bestFrei(p.aktuell);
          p.phase = "aus";
          p.ziel = kandidat ? kandidat.id : null;
          if (kandidat) this.benutzt.add(kandidat.id);
        }
        continue;
      }

      // phase "ruhe"
      if (!cur || curW <= 0) {
        const kandidat = bestFrei(p.aktuell);
        if (p.aktuell && cur) {
          // Vorhandene Quelle ausblenden, dann umsetzen.
          p.phase = "aus";
          p.fade = 1;
          p.ziel = kandidat ? kandidat.id : null;
          if (kandidat) this.benutzt.add(kandidat.id);
        } else {
          // Leerer Platz: neue Quelle sofort einblenden.
          if (kandidat) {
            p.aktuell = kandidat.id;
            p.ziel = null;
            p.phase = "ein";
            p.fade = Math.min(1, schritt / VORRAT_BLEND_S);
            if (p.fade >= 1) p.phase = "ruhe";
            this.benutzt.add(kandidat.id);
          } else {
            p.aktuell = null;
            p.ziel = null;
            p.phase = "ruhe";
            p.fade = 0;
          }
        }
        continue;
      }

      const kandidat = bestFrei(p.aktuell);
      if (kandidat && kandidat.wirkung > curW * VORRAT_VORSPRUNG) {
        p.phase = "aus";
        p.fade = 1;
        p.ziel = kandidat.id;
        this.benutzt.add(kandidat.id);
      } else {
        p.fade = 1;
      }
    }

    // Werte auf die festen PointLights schreiben; visible bleibt IMMER true.
    for (let i = 0; i < this.n; i++) {
      const light = this.lights[i];
      const p = this.plaetze[i];
      light.visible = true;
      const q = p.aktuell ? this.quellen.get(p.aktuell) : undefined;
      if (!q) {
        light.intensity = 0;
        continue;
      }
      light.position.copy(q.pos);
      light.color.setHex(q.farbe);
      light.distance = q.reichweite;
      light.decay = q.decay;
      light.intensity = q.staerke * p.fade;
    }

    // Nicht mehr benoetigte Quellen aufraeumen (fest bleibt, laufende Fades bleiben).
    const referenziert = new Set<string>();
    for (const p of this.plaetze) {
      if (p.aktuell) referenziert.add(p.aktuell);
      if (p.ziel) referenziert.add(p.ziel);
    }
    for (const [id, q] of this.quellen) {
      if (q.fest || q.letztesBild === this.bild || referenziert.has(id)) continue;
      this.quellen.delete(id);
    }

    this.bild++;
  }

  /** Beleg-/Testansicht der Plaetze. */
  stand(): VorratPlatzInfo[] {
    const out: VorratPlatzInfo[] = [];
    for (let i = 0; i < this.n; i++) {
      const p = this.plaetze[i];
      const l = this.lights[i];
      out.push({
        platz: i,
        quelle: p.aktuell,
        ziel: p.ziel,
        phase: p.phase,
        fade: p.fade,
        intensity: l.intensity,
        visible: l.visible,
      });
    }
    return out;
  }
}

/** Findet den Vorrat einer Szene (fuer Quellen, die nur ihren Szenen-Knoten kennen). */
export function findeVorrat(obj: THREE.Object3D | THREE.Scene | null | undefined): LichtVorrat | null {
  let o: THREE.Object3D | null = obj as THREE.Object3D | null;
  while (o) {
    const v = (o.userData as Record<string, unknown> | undefined)?.[USER_DATA_KEY];
    if (v instanceof LichtVorrat) return v;
    o = o.parent;
  }
  return null;
}
