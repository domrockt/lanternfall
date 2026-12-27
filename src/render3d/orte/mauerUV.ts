/**
 * K308: UV-Massstab der Bruchsteinmauer auf 512 Texel je Meter vereinheitlichen
 * (gleich in beide Richtungen). Die Quell-GLBs projizieren ihre UVs mit
 * tile=1.4 (PC, ~731 Texel/m, je Stein versetzt) bzw. als gebackene Atlas-Box
 * (Tablet, 504x673 Texel/m). Hier wird nach dem Laden einmal in Modellkoordinaten
 * box-projiziert: 1024er Textur -> 0.5 UV je Meter = 512 Texel/m.
 */
import * as THREE from "three";

export const WALL_TEXEL_PER_M = 512;

export interface TexelDensity {
  /** Median der Flaechen-Texeldichte (Texel je Meter). */
  median: number;
  /** Median max/min Hauptachse je Dreieck (1 = isotrop). */
  anisotropy: number;
  faces: number;
}

/**
 * Box-Projektion in Modellkoordinaten. `vOffset` rueckt den V-Bereich in den
 * Steinbereich des Tablet-Atlasses (dort liegt oben 25 % schwarz).
 */
export function remapBoxUV(
  geo: THREE.BufferGeometry,
  texPx: number,
  texelPerM = WALL_TEXEL_PER_M,
  vOffset = 0,
): void {
  const pos = geo.getAttribute("position");
  let uv = geo.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!pos) return;
  if (!uv || uv.count !== pos.count) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute("uv", uv);
  }
  const scale = texelPerM / Math.max(1, texPx);
  const ax = new THREE.Vector3();
  const ay = new THREE.Vector3();
  const az = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tri = (i: number) => {
    ax.fromBufferAttribute(pos, i);
    ay.fromBufferAttribute(pos, i + 1);
    az.fromBufferAttribute(pos, i + 2);
    n.crossVectors(ay.clone().sub(ax), az.clone().sub(ax));
  };
  for (let i = 0; i + 2 < pos.count; i += 3) {
    tri(i);
    const axd = Math.abs(n.x), ayd = Math.abs(n.y), azd = Math.abs(n.z);
    const axis = axd >= ayd && axd >= azd ? 0 : ayd >= azd ? 1 : 2;
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const x = pos.getX(idx), y = pos.getY(idx), z = pos.getZ(idx);
      let u: number, v: number;
      if (axis === 0) { u = z; v = y; }
      else if (axis === 1) { u = x; v = z; }
      else { u = x; v = y; }
      uv.setXY(idx, u * scale, vOffset + v * scale);
    }
  }
  uv.needsUpdate = true;
}

/** Misst die Flaechen-Texeldichte der aktuellen UVs (fuer Messung/Tests). */
export function measureTexelDensity(geo: THREE.BufferGeometry, texPx: number): TexelDensity {
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!pos || !uv) return { median: 0, anisotropy: 0, faces: 0 };
  const dens: number[] = [];
  const aniso: number[] = [];
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const u = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      p[k].fromBufferAttribute(pos, i + k);
      u[k].fromBufferAttribute(uv, i + k);
    }
    const e1 = p[1].clone().sub(p[0]);
    const e2 = p[2].clone().sub(p[0]);
    const area3 = e1.clone().cross(e2).length() * 0.5;
    if (area3 < 1e-7) continue;
    const du1 = u[1].clone().sub(u[0]);
    const du2 = u[2].clone().sub(u[0]);
    const areaUv = Math.abs(du1.x * du2.y - du1.y * du2.x) * 0.5;
    if (areaUv < 1e-12) continue;
    dens.push(Math.sqrt((areaUv * texPx * texPx) / area3));
    // Anisotropie ueber Kantenverhaeltnisse UV/3D (grob, fuer Gleichmass).
    const r: number[] = [];
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const l3 = p[a].distanceTo(p[b]);
      const l2 = u[a].distanceTo(u[b]);
      if (l3 > 1e-4 && l2 > 1e-5) r.push(l2 / l3);
    }
    if (r.length) aniso.push(Math.max(...r) / Math.max(1e-6, Math.min(...r)));
  }
  dens.sort((a, b) => a - b);
  aniso.sort((a, b) => a - b);
  return {
    median: dens.length ? dens[Math.floor(dens.length / 2)] : 0,
    anisotropy: aniso.length ? aniso[Math.floor(aniso.length / 2)] : 0,
    faces: dens.length,
  };
}
