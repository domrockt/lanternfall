/**
 * STRUKTUR K355: Leere InstancedMeshes (z. B. noch nicht benutzte Effekt-Layer
 * mit count=0) nicht an den Renderer geben. three ruft sonst setProgram/
 * getUniforms auf und uebersetzt schwere Shader (spell-rings/-decals), obwohl
 * nichts gezeichnet wird. Sobald count > 0 ist, wird das Objekt wieder
 * sichtbar (nur Objekte, die wir selbst ausgeblendet haben).
 */
export function blendeLeereAus(szene: { traverse: (cb: (o: any) => void) => void }): void {
  szene.traverse((o) => {
    if (!o || !o.isInstancedMesh) return;
    const ud = o.userData as { lfLeer?: boolean } | undefined;
    if ((o.count ?? 0) === 0) {
      if (o.visible) {
        if (ud) ud.lfLeer = true;
        o.visible = false;
      }
    } else if (ud?.lfLeer) {
      ud.lfLeer = false;
      o.visible = true;
    }
  });
}
