/**
 * K357: Teichufer gehoert zum Boden (kein eigenes Band, keine Scheibe, keine
 * erhabene Kante). Der Uferstreifen ist 1,5 m breit, faellt flach zum Wasser
 * ab und wird im Boden-Shader als nasse dunkle Erde auf den Boden aufgetragen.
 * Hier liegen nur die gemeinsamen Werte und die reine Probenfunktion (Tests).
 */
import type { OrtDef } from "./types";
import { worldToLocal } from "./ortGeometry";

/** Breite des nassen Uferstreifens ausserhalb der Wasserellipse (m). */
export const TEICH_UFER_BREITE_M = 1.5;

/** 0 = trocken, 1 = nasse dunkle Erde direkt an der Wasserlinie. */
export function pondShoreK(ort: OrtDef, wx: number, wz: number): number {
  const l = worldToLocal(ort, wx, wz);
  let best = 0;
  for (const w of ort.water) {
    if (w.shape !== "ellipse") continue;
    const rx = Math.max(1e-4, w.w * 0.5), rz = Math.max(1e-4, w.d * 0.5);
    const q = Math.hypot((l.x - w.x) / rx, (l.z - w.z) / rz);
    const band = TEICH_UFER_BREITE_M / ((rx + rz) * 0.5);
    const k = 1 - Math.min(1, Math.max(0, (q - 0.94) / (0.06 + band)));
    if (k > best) best = k;
  }
  return best;
}

/** GLSL-Einschub fuer den Boden-Shader: faerbt den 1,5-m-Uferstreifen als
 * nasse dunkle Erde (dieselbe Bodentextur, nur dunkler/matter). */
export function pondShoreGlsl(ort: OrtDef, vec2Name: string, pc: boolean): string {
  let code = "";
  for (const w of ort.water) {
    if (w.shape !== "ellipse") continue;
    const c = worldToLocal(ort, w.x, w.z);
    const rx = w.w * 0.5, rz = w.d * 0.5;
    const cx = c.x.toFixed(4), cz = c.z.toFixed(4);
    const band = (TEICH_UFER_BREITE_M / ((rx + rz) * 0.5)).toFixed(4);
    const rxs = rx.toFixed(4), rzs = rz.toFixed(4);
    code += `
    {
      vec2 shP = ${vec2Name};
      float shQ = length((shP - vec2(${cx}, ${cz})) / vec2(${rxs}, ${rzs}));
      float shN = 0.5 + 0.5 * sin(shP.x * 0.9 + sin(shP.y * 0.7) * 2.1) * sin(shP.y * 0.8 + 1.3 + sin(shP.x * 0.6));
      float shW = ${band} * (0.82 + 0.36 * shN);
      float shK = 1.0 - smoothstep(0.94, 1.0 + shW, shQ);
      col = mix(col, col * vec3(0.34, 0.31, 0.27), shK);
      ${pc ? "gGroundRough = mix(gGroundRough, 0.94, shK);\n      gGroundMatte = max(gGroundMatte, shK * 0.65);" : ""}
    }
`;
  }
  return code;
}
