/**
 * K513 (EFFEKTE): Waffenlicht-Verwaltung.
 *
 * Regeln:
 *  - hoechstens 8 Waffenlichter gleichzeitig am Tablet, 16 am PC,
 *    ausgewaehlt nach naechstem Abstand zur Bildmitte;
 *  - Laterne bleibt das hellste ruhige Licht: normale Waffenlichter hoechstens
 *    80 % der Laternenstaerke, Blitz darf heller sein;
 *  - Feuer/Glut/Brand: warm, Radius 1,2-2,0 m, leichtes Flackern;
 *  - Blitz: kalt, Radius 6 m, 0,08 s hell + 0,25 s Nachglimmen;
 *  - Frost: kalter, schwacher Schein; Gift: matt gruen, schwach.
 *
 * Die ausgewaehlten Lichter werden am festen Licht-Vorrat gemeldet (PC:
 * echte Punktlichter auf Boden/Gegner) und zusaetzlich als Uniforms an den
 * Boden-Shader gegeben (Tablet hat keine dynamischen Punktlichter).
 */
import * as THREE from "three";
import { findeVorrat, type LichtVorrat } from "../licht/vorrat";

export const WAFFEN_LICHT = {
  maxTablet: 8,
  maxPc: 16,
  maxAnteilLaterne: 0.8,
  /** Feuer: Radius-Grenzen (m) und Lebensdauern (s). */
  feuerRadiusMinM: 1.2,
  feuerRadiusMaxM: 2.0,
  einschlagHaltS: 0.15,
  einschlagNachS: 0.4,
  einschlagFaktor: 3.0,
  /** Blitz: 0,08 s hell, 0,25 s Nachglimmen, Radius 6 m. */
  blitzHaltS: 0.08,
  blitzNachS: 0.25,
  blitzRadiusM: 6.0,
  maxBlitzSprüngeProS: 3,
  /** K513: Blitz am Boden gedaempft + kaltblau (nicht reinweiss, <= 0,85). */
  blitzBodenFaktor: 0.0042,
  blitzBodenFarbe: 0x4f80ff,
  /** K513: Frost halb so hell, kaltes Blau statt Weiss. */
  frostFarbe: 0x3f7cff,
  frostStaerke: 0.425,
} as const;

export const WAFFEN_LICHT_SLOTS = 8;

/** Geteilte Uniforms fuer den Boden-Shader (Tablet + PC-Zusatzterm). */
export const waffenLichtUniforms = {
  /** K513: Laternen-Glimmen beim Aufsammeln (1,15 fuer 0,2 s). */
  uSpielerLaterneK: { value: 1 },
  uWaffenLichtPos: {
    value: Array.from({ length: WAFFEN_LICHT_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)),
  },
  uWaffenLichtFarbe: {
    value: Array.from({ length: WAFFEN_LICHT_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)),
  },
};

export const WAFFEN_LICHT_GLSL = /* glsl */ `
uniform vec4 uWaffenLichtPos[${WAFFEN_LICHT_SLOTS}];
uniform vec4 uWaffenLichtFarbe[${WAFFEN_LICHT_SLOTS}];
vec3 lfWaffenLicht(vec3 world, vec3 N) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${WAFFEN_LICHT_SLOTS}; i++) {
    vec4 lp = uWaffenLichtPos[i];
    if (lp.w <= 0.001) continue;
    vec4 lc = uWaffenLichtFarbe[i];
    vec3 L = lp.xyz - world;
    float d2 = dot(L, L);
    float d = sqrt(max(d2, 1e-4));
    float range = max(lc.w, 0.1);
    float win = 1.0 - smoothstep(range * 0.72, range, d);
    if (win <= 0.001) continue;
    float ndl = max(dot(N, L / d), 0.0);
    float att = 1.0 / max(0.35, d2);
    sum += lc.rgb * (lp.w * att * (0.18 + 0.82 * ndl) * win);
  }
  return sum;
}
`;

export type WaffenLichtArt = "feuer" | "blitz" | "frost" | "gift";

export interface WaffenLichtMeldung {
  id: string;
  x: number;
  y: number;
  z: number;
  farbe: number;
  staerke: number;
  reichweite: number;
  vorrang: number;
  art: WaffenLichtArt;
}

interface Quelle {
  x: number; y: number; z: number;
  farbe: number;
  staerke: number;
  reichweite: number;
  vorrang: number;
  art: WaffenLichtArt;
  letztesBild: number;
}

/** Blitz-Lichtkurve: 0,08 s voll hell, dann 0,25 s Nachglimmen. */
export function blitzLichtEnvelope(t: number): number {
  if (!(t > 0)) return 0;
  if (t <= WAFFEN_LICHT.blitzHaltS) return 1;
  const u = (t - WAFFEN_LICHT.blitzHaltS) / WAFFEN_LICHT.blitzNachS;
  if (u >= 1) return 0;
  return (1 - u) * (1 - u);
}

/** Feuer-Einschlag: 0,15 s dreifach hell, dann 0,4 s Ausklingen. */
export function feuerEinschlagEnvelope(t: number): number {
  if (!(t >= 0)) return 0;
  if (t <= WAFFEN_LICHT.einschlagHaltS) return WAFFEN_LICHT.einschlagFaktor;
  const u = (t - WAFFEN_LICHT.einschlagHaltS) / WAFFEN_LICHT.einschlagNachS;
  if (u >= 1) return 0;
  return WAFFEN_LICHT.einschlagFaktor * (1 - u) * (1 - u);
}

export class WaffenLicht {
  private readonly quellen = new Map<string, Quelle>();
  private readonly camera: THREE.Camera | null;
  private readonly tablet: boolean;
  private readonly maxLichter: number;
  private vorrat: LichtVorrat | null = null;
  private vorratGeprueft = false;
  private bild = 0;
  private readonly aktiv: Array<{ id: string; q: Quelle; dist: number }> = [];
  private readonly proj = new THREE.Vector3();
  private readonly farbeScratch = new THREE.Color();
  /** Beleg: im letzten Bild ausgewaehlte Lichter (<= maxLichter). */
  letzteAnzahl = 0;

  constructor(scene: THREE.Scene, tablet: boolean, camera?: THREE.Camera | null) {
    this.tablet = tablet;
    this.camera = camera ?? null;
    this.maxLichter = tablet ? WAFFEN_LICHT.maxTablet : WAFFEN_LICHT.maxPc;
    this.vorrat = findeVorrat(scene);
    void this.vorrat;
  }

  melde(m: WaffenLichtMeldung): void {
    let q = this.quellen.get(m.id);
    if (!q) {
      q = {
        x: 0, y: 0, z: 0, farbe: 0xffffff, staerke: 0, reichweite: 1,
        vorrang: 1, art: m.art, letztesBild: this.bild,
      };
      this.quellen.set(m.id, q);
    }
    q.x = m.x; q.y = m.y; q.z = m.z;
    q.farbe = m.farbe;
    q.staerke = Number.isFinite(m.staerke) ? Math.max(0, m.staerke) : 0;
    q.reichweite = Number.isFinite(m.reichweite) ? Math.max(0.1, m.reichweite) : 1;
    q.vorrang = Number.isFinite(m.vorrang) ? Math.max(0, m.vorrang) : 1;
    q.art = m.art;
    q.letztesBild = this.bild;
  }

  /** Nach allen melde()-Aufrufen eines Bildes aufrufen. */
  update(lanternIntensity: number): void {
    this.bild++;
    if (!this.vorratGeprueft) {
      // Vorrat kann erst nach Konstruktor in der Szene liegen.
      this.vorrat = this.vorrat ?? null;
      this.vorratGeprueft = true;
    }
    this.aktiv.length = 0;
    const cam = this.camera;
    const p = this.proj;
    for (const [id, q] of this.quellen) {
      if (q.letztesBild !== this.bild - 1 || q.staerke <= 0) continue;
      let dist = 0;
      if (cam) {
        p.set(q.x, q.y, q.z).project(cam);
        dist = Math.hypot(p.x, p.y);
        if (p.z > 1.2) continue;
      }
      this.aktiv.push({ id, q, dist });
    }
    this.aktiv.sort((a, b) => a.dist - b.dist || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const n = Math.min(this.maxLichter, this.aktiv.length);
    this.letzteAnzahl = n;

    const pos = waffenLichtUniforms.uWaffenLichtPos.value as THREE.Vector4[];
    const col = waffenLichtUniforms.uWaffenLichtFarbe.value as THREE.Vector4[];
    for (let i = 0; i < WAFFEN_LICHT_SLOTS; i++) {
      if (i < n) {
        const q = this.aktiv[i].q;
        const istBlitz = q.art === "blitz";
        // Boden-Shader sieht Blitz gedaempft/kaltblau; Figurenlicht am
        // Vorrat unten behaelt volle Staerke und Schattenwirkung.
        const bodenStaerke = istBlitz ? q.staerke * WAFFEN_LICHT.blitzBodenFaktor : q.staerke;
        pos[i].set(q.x, q.y, q.z, bodenStaerke);
        this.farbeScratch.setHex(istBlitz ? WAFFEN_LICHT.blitzBodenFarbe : q.farbe);
        col[i].set(this.farbeScratch.r, this.farbeScratch.g, this.farbeScratch.b, q.reichweite);
      } else {
        pos[i].set(0, 0, 0, 0);
        col[i].set(0, 0, 0, 0);
      }
    }

    const vorrat = this.vorrat;
    if (!vorrat) return;
    const maxRuhig = Math.max(0, lanternIntensity) * WAFFEN_LICHT.maxAnteilLaterne;
    for (let i = 0; i < n; i++) {
      const { id, q } = this.aktiv[i];
      let staerke = q.staerke;
      if (q.art !== "blitz" && maxRuhig > 0) staerke = Math.min(staerke, maxRuhig);
      vorrat.melde({
        id: `wl-${id}`,
        pos: { x: q.x, y: q.y, z: q.z },
        farbe: q.farbe,
        staerke,
        reichweite: q.reichweite,
        vorrang: q.vorrang,
      });
    }
    // Aufraeumen: Quellen, die laenger als 1 Bild nicht gemeldet wurden.
    for (const [id, q] of this.quellen) {
      if (q.letztesBild < this.bild - 1) this.quellen.delete(id);
    }
  }

  /** Test-/Probe: tatsaechlich ausgewaehlte Quellen im letzten Bild. */
  stand(): Array<{ id: string; art: WaffenLichtArt; staerke: number }> {
    const out: Array<{ id: string; art: WaffenLichtArt; staerke: number }> = [];
    for (let i = 0; i < Math.min(this.letzteAnzahl, this.aktiv.length); i++) {
      const a = this.aktiv[i];
      out.push({ id: a.id, art: a.q.art, staerke: a.q.staerke });
    }
    return out;
  }

  clear(): void {
    this.quellen.clear();
    this.aktiv.length = 0;
    this.letzteAnzahl = 0;
    for (const v of waffenLichtUniforms.uWaffenLichtPos.value as THREE.Vector4[]) v.set(0, 0, 0, 0);
    for (const v of waffenLichtUniforms.uWaffenLichtFarbe.value as THREE.Vector4[]) v.set(0, 0, 0, 0);
  }
}
