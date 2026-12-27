/**
 * STRUKTUR K354: Pruefung gehoert INS SPIEL.
 * __lf3d.maengel() liefert sichtbare/echte Maengel des laufenden Spiels:
 * Figur oder Waffe ohne Oberflaeche, Ersatzform, fehlende Datei,
 * Gegner nicht bereit, Boden ohne Textur. __lf3d.beweis() enthaelt die Liste.
 */
import * as THREE from "three";

export interface MaengelQuellen {
  scene: THREE.Scene;
  figure3d?: any;
  figureBoss3d?: any;
  figureHero3d?: any;
  sim?: any;
  sourceKind?: string | null;
  propsStatus?: any;
  tablet?: boolean;
  lowRes?: { w: number; h: number } | null;
}

export function sammleMaengel(q: MaengelQuellen): string[] {
  const out = new Set<string>();
  const add = (s: string) => { if (s) out.add(s); };

  // 1) Figur oder Waffe ohne Oberflaeche (weisse/fehlende Farbkarte).
  try {
    q.scene?.traverse?.((o: any) => {
      if (!o?.isMesh || !o.visible || (o.isInstancedMesh && o.count === 0)) return;
      let p = o;
      let fig = "";
      while (p) {
        if (/^figures3d|^fig3d/.test(p.name || "")) { fig = p.name; break; }
        p = p.parent;
      }
      const name = String(o.name || "");
      if (!fig && !/weapon|waffe|sword|schwert|stab|held-|boss-/i.test(name)) return;
      const waffe = /weapon|waffe|sword|schwert|stab/i.test(name);
      const label = fig || (waffe ? "waffe" : "figur");
      for (const m of ([] as any[]).concat(o.material || [])) {
        if (!m || !("map" in m)) continue; // Shader/VAT-Materialien haben andere Karten
        if (m.map || !m.color) continue;
        if (m.transparent || /lantern|glas|licht|shadow|sprite/i.test(m.name || "")) continue;
        if (m.color.r + m.color.g + m.color.b > 1.8) {
          add(`OHNE OBERFLAECHE (weiss): ${label}/${name || m.name || "mesh"}`);
        }
      }
    });
  } catch (e) {
    add("Oberflaechen-Pruefung kaputt: " + String((e as Error)?.message || e));
  }

  // 2) Ersatzformen / fehlende Dateien (Props).
  const ps = q.propsStatus;
  if (ps && typeof ps === "object") {
    for (const f of Array.isArray(ps.failed) ? ps.failed : []) add(`Ersatzform/fehlende Datei: props ${f}`);
    if ((ps.failedLoads ?? 0) > 0) add(`Ersatzform: props ${ps.failedLoads} fehlgeschlagene Modelle`);
    if ((ps.glbInstances ?? 0) === 0 && (ps.fallbackInstances ?? 0) > 0) {
      add(`Ersatzform: props ${ps.fallbackInstances} Ersatzformen, 0 GLB`);
    }
  }
  try {
    const perf = (globalThis as any).performance?.getEntriesByType?.("resource") || [];
    for (const e of perf) {
      if (typeof e?.responseStatus === "number" && e.responseStatus >= 400) {
        add(`fehlende Datei: ${e.responseStatus} ${String(e.name || "").slice(0, 120)}`);
      }
    }
  } catch { /* performance nicht lesbar */ }

  // 3) Gegner nicht bereit (Ersatzklasse wurde im Renderpfad gemeldet).
  const f3 = q.figure3d;
  const b3 = q.figureBoss3d;
  if ((f3?.unbereitFehler ?? 0) > 0) add(`Gegner nicht bereit: ${f3.unbereitFehler} Ersatzklasse(n)`);
  if ((b3?.unbereitFehler ?? 0) > 0) add(`Gegner nicht bereit: Boss ${b3.unbereitFehler} Ersatzklasse(n)`);
  const h3 = q.figureHero3d;
  if (h3?.enabled && typeof h3.bereit === "function" && h3.id && !h3.bereit(h3.id)) {
    add(`Held nicht bereit: ${h3.id}`);
  }

  // 4) Boden ohne Textur (nur Terrain-Materialien, nicht Boden-FX).
  let bodenGesehen = false;
  try {
    q.scene?.traverse?.((o: any) => {
      if (!o?.isMesh) return;
      const mats = ([] as any[]).concat(o.material || []);
      for (const m of mats) {
        const u = m?.userData?.groundUniforms;
        const istBoden = !!u || o.name === "ort-terrain" || /^(ground-scan|tablet-ground)$/.test(m?.name || "");
        if (!istBoden) continue;
        bodenGesehen = true;
        if (u) {
          const tex = u.uGroundColor?.value;
          if (!tex) add(`Boden ohne Textur: ${o.name || m.name || "boden"}`);
        } else if (!m?.map) {
          add(`Boden ohne Textur: ${o.name || m?.name || "boden"}`);
        }
      }
    });
  } catch (e) {
    add("Boden-Pruefung kaputt: " + String((e as Error)?.message || e));
  }
  if (!bodenGesehen) add("Boden ohne Textur: kein Bodenmaterial gefunden");

  // 5) Tablet-Profil muss mit Geraetefaktor 2 laufen (Redmi: 2560x1600, res 0.5
  //    = 1280x800). Ohne DPR 2 rechnet das Spiel nur 640x360 und der Beleg ist
  //    halb aufgeloest (FUND 26.12.).
  if (q.tablet) {
    const w = Math.round(Number(q.lowRes?.w ?? 0));
    const h = Math.round(Number(q.lowRes?.h ?? 0));
    if (h < 700) {
      add(`TABLET ZU GROB: ${w}x${h} statt mindestens 1280x700 (deviceScaleFactor 2 fehlt)`);
    }
  }

  // 6) K341-FUND: lebender Gegner laenger als 0,3 s zu nah am Helden gezeichnet.
  try {
    const liste = q.figure3d?.gegnerInHeldMeldungen?.();
    if (Array.isArray(liste)) for (const m of liste) add(String(m));
  } catch (e) {
    add("Gegner-in-Held-Pruefung kaputt: " + String((e as Error)?.message || e));
  }

  return [...out];
}
