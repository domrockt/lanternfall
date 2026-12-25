/** Ultra: Bodenrelief. Seit dem Scanboden (v3 K61) liefert das Bodenmaterial
 *  Relief, Normalen und Naehe selbst; das fruehere 0,5-m-Ersatzgitter kollidierte
 *  mit GTAO + Nebel (dunkles Rechteck). Deshalb bleibt das Ort-Gitter intakt. */
import type { AppContext } from "../app/context";

export function applyUltraTerrain(_ctx: AppContext): boolean {
  return false;
}
