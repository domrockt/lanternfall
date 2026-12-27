/**
 * v3 D1: ziehende Hoehennebel-Schwaden (weiche Sprites, sehr dezent).
 * Weltfest um den Spieler verteilt, langsam driftend, blaugrau.
 */
import * as THREE from "three";
import { heightNearest } from "./worldfield";

function makeMistTexture(): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - c) / c, dy = (y - c) / c;
      const r = Math.hypot(dx, dy);
      // Exakt 0 am Rand (kein sichtbarer Rechteckrand der Flaeche).
      const a = r >= 0.98 ? 0 : Math.pow(1 - r / 0.98, 2.0);
      const o = (y * S + x) * 4;
      d[o] = 120; d[o + 1] = 140; d[o + 2] = 165; d[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function hash(n: number, s: number): number {
  let h = Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul(s | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class MistField {
  readonly group = new THREE.Group();
  private readonly sprites: THREE.Mesh[] = [];
  private readonly base: { ox: number; oz: number; phase: number; scale: number; op: number; y: number; rot: number }[] = [];
  private readonly count: number;
  private readonly wrapM: number;

  constructor(scene: THREE.Scene, tablet = false) {
    this.group.name = "mist";
    const tex = makeMistTexture();
    // Liegende, flache Bodenschwaden (keine stehenden Billboards): eine zur
    // Kamera stehende Nebelflaeche wuerde den Boden in einer geraden Linie
    // schneiden (wandernde Lichtkante). Nur wenige weiche Flaechen tief ueber
    // dem Boden; der Hauptnebel kommt als Hoehen-/Entfernungsnebel im Shader.
    this.count = tablet ? 5 : 14;
    this.wrapM = tablet ? 28 : 42;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < this.count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: 0x93a3b2,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        depthTest: true,
        fog: false,
        side: THREE.DoubleSide,
      });
      const sp = new THREE.Mesh(geo, mat);
      sp.renderOrder = 1;
      this.sprites.push(sp);
      this.group.add(sp);
      const ang = hash(i, 11) * Math.PI * 2;
      const rad = 4 + hash(i, 23) * (this.wrapM * 0.42);
      this.base.push({
        ox: Math.cos(ang) * rad,
        oz: Math.sin(ang) * rad,
        phase: hash(i, 37) * 100,
        scale: (tablet ? 8.0 : 7.0) + hash(i, 41) * 5.0,
        op: (tablet ? 0.09 : 0.12) + hash(i, 53) * 0.10,
        y: 0.28 + hash(i, 59) * 0.35,
        rot: hash(i, 61) * Math.PI * 2,
      });
    }
    scene.add(this.group);
  }

  update(px: number, pz: number, t: number): void {
    const half = this.wrapM / 2;
    for (let i = 0; i < this.count; i++) {
      const b = this.base[i];
      const sp = this.sprites[i];
      const drift = Math.sin(t * 0.055 + b.phase) * 2.8;
      const driftZ = Math.cos(t * 0.041 + b.phase * 0.7) * 2.2;
      const wrap = (v: number) => ((v + half) % this.wrapM + this.wrapM) % this.wrapM - half;
      const x = px + wrap(b.ox + drift);
      const z = pz + wrap(b.oz + driftZ);
      const sc = b.scale * (0.92 + 0.14 * Math.sin(t * 0.09 + b.phase));
      // Flach liegend ueber dem HOECHSTEN Terrainpunkt im Fleck (sonst
      // schneidet die Flaeche Huegel und erzeugt eine gerade Kante).
      const rx = sc * 0.5, rz = sc * 0.275;
      const hMax = Math.max(
        heightNearest(x, z), heightNearest(x + rx, z), heightNearest(x - rx, z),
        heightNearest(x, z + rz), heightNearest(x, z - rz),
      );
      sp.position.set(x, hMax + b.y, z);
      sp.scale.set(sc, 1, sc * 0.55);
      sp.rotation.y = b.rot + t * 0.012;
      const mat = sp.material as THREE.MeshBasicMaterial;
      const d = Math.hypot(x - px, z - pz);
      const k = Math.min(1, Math.max(0, (d - 3.0) / 6.5));
      mat.opacity = b.op * (0.45 + 0.55 * k);
      const rec = (this.group.userData as { recede?: { x: number; z: number; r: number; k: number } }).recede;
      if (rec && rec.k > 0.001) {
        const rd = Math.hypot(x - rec.x, z - rec.z);
        mat.opacity *= 1 - rec.k * Math.max(0, 1 - rd / Math.max(0.1, rec.r)) * 0.9;
      }
      mat.color.setRGB(0.60 + (0.54 - 0.60) * k, 0.53 + (0.60 - 0.53) * k, 0.44 + (0.67 - 0.44) * k);
    }
  }
}

/** v3 D3: zusaetzliche gruengelbe Gluehwuermchen rund um den Spieler
 *  (15-25 im Bild, langsam treibend, verschieden tief). */
function makeDotTexture(): THREE.DataTexture {
  const S = 32;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      const a = r >= 1 ? 0 : Math.pow(1 - r, 2.6);
      const o = (y * S + x) * 4;
      d[o] = 225; d[o + 1] = 245; d[o + 2] = 120; d[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class FireflySwarm {
  readonly group = new THREE.Group();
  private readonly sprites: THREE.Sprite[] = [];
  private readonly base: { ox: number; oz: number; y: number; phase: number; size: number }[] = [];
  private readonly count: number;

  constructor(scene: THREE.Scene, tablet = false) {
    this.count = tablet ? 6 : 11;
    this.group.name = "fireflies";
    const tex = makeDotTexture();
    for (let i = 0; i < this.count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: 0xe6f58a,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
        fog: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.renderOrder = 6;
      this.sprites.push(sp);
      this.group.add(sp);
      const ang = hash(i * 7 + 3, 101) * Math.PI * 2;
      const rad = 2.2 + hash(i * 5 + 1, 113) * 8.5;
      this.base.push({
        ox: Math.cos(ang) * rad,
        oz: Math.sin(ang) * rad,
        y: 0.45 + hash(i, 127) * 1.5,
        phase: hash(i, 131) * 100,
        size: 0.11 + hash(i, 137) * 0.11,
      });
    }
    scene.add(this.group);
  }

  update(px: number, pz: number, t: number): void {
    const wrap = (v: number) => ((v + 12) % 24 + 24) % 24 - 12;
    for (let i = 0; i < this.count; i++) {
      const b = this.base[i];
      const sp = this.sprites[i];
      const dx = Math.sin(t * 0.33 + b.phase) * 0.7 + Math.sin(t * 0.12 + b.phase * 1.7) * 0.4;
      const dz = Math.cos(t * 0.27 + b.phase * 0.8) * 0.7;
      const dy = Math.sin(t * 0.45 + b.phase * 1.3) * 0.25;
      sp.position.set(px + wrap(b.ox + dx), b.y + dy, pz + wrap(b.oz + dz));
      const pulse = 0.55 + 0.45 * Math.sin(t * 1.1 + b.phase * 2.3);
      const s = b.size * (0.85 + 0.25 * pulse);
      sp.scale.set(s, s, 1);
      (sp.material as THREE.SpriteMaterial).opacity = 0.35 + 0.55 * pulse;
    }
  }
}
