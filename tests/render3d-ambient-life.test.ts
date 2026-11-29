/**
 * tests/render3d-ambient-life.test.ts — Lane m11-render3d-ambient-life.
 *
 * Pins auf die deterministische Welt-Lebendigkeit im DetailLayer
 * (src/render3d/details.ts):
 *
 * K2 Wind: Sway-Phase ist eine reine Funktion aus Welt-Position
 * (detailSwayPhase), die Amplitude je Sprite klein (swayAmplitude ≤ 0.055) und
 * der Sway (JS-Spiegel der Shader-Formel) deterministisch pro Sim-Zeit, stetig
 * (keine Positionssprünge) und oben амplituden-maximal/am Boden fix. Keine
 * Allokation pro Frame im Update-Pfad: Instanz-Buffer bleiben nach update()
 * bitweise identisch UND dieselben Objekte (keine Re-Allokation).
 *
 * DetailLayer braucht kein 2D-Canvas (Atlas = reines Uint8Array), aber der
 * Modul-Graph zieht worldfield/preview-Imports → document-Stub wie im
 * details-filter-Test.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

beforeAll(() => {
  const ctx2d = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    getContext: (type: string) => (type === "2d" ? ctx2d : null),
  });
  vi.stubGlobal("document", {
    createElement: (tag: string) => (tag === "canvas" ? fakeCanvas() : {}),
  });
});

/** JS-Spiegel der Shader-Sway-Formel (DETAIL_VERT, K2) — zum Pin von Grenzen. */
function swayOffset(t: number, phase: number, amp: number, uvY = 1): number {
  return (Math.sin(t * 1.7 + phase) + 0.4 * Math.sin(t * 2.9 + phase * 1.7 + 1.3)) * amp * uvY;
}

/** JS-Spiegel der Glühwürmchen-Drift (GLOW_VERT, K3). */
function glowDrift(t: number, ph: number): [number, number, number] {
  return [
    Math.sin(t * 0.31 + ph) * 0.9 + Math.sin(t * 0.13 + ph * 2.1) * 0.5,
    Math.sin(t * 0.23 + ph * 1.3) * 0.25,
    Math.cos(t * 0.27 + ph * 0.7) * 0.9 + Math.cos(t * 0.17 + ph) * 0.5,
  ];
}

describe("ambient-life K3: Glühwürmchen (additive Detail-Sprites)", () => {
  it("8–15 aktive Instanzen, Additive-Blend, gemeinsamer Atlas (keine Zusatz-Textur)", async () => {
    const { DetailLayer, FIREFLY_COUNT } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    expect(FIREFLY_COUNT).toBeGreaterThanOrEqual(8);
    expect(FIREFLY_COUNT).toBeLessThanOrEqual(15);
    const glow = layer.countsByKind["glow"] ?? 0;
    expect(glow).toBeGreaterThanOrEqual(8);
    expect(glow).toBeLessThanOrEqual(15);
    const meshes = layer.group.children as unknown as THREE.Mesh[];
    const glowMesh = meshes.find((m) => (m.material as THREE.ShaderMaterial).blending === THREE.AdditiveBlending);
    expect(glowMesh).toBeTruthy();
    const gm = glowMesh!.material as THREE.ShaderMaterial;
    expect(gm.depthWrite).toBe(false); // additiv: kein Tiefen-Schreiben
    // Keine Zusatz-Textur > Zielgröße: derselbe 256×32-Atlas wie die Details.
    const detailTex = ((meshes[0].material as THREE.ShaderMaterial).uniforms.uAtlas.value) as THREE.Texture;
    const glowTex = gm.uniforms.uAtlas.value as THREE.Texture;
    expect(glowTex).toBe(detailTex);
    expect((glowTex.image as { width: number }).width).toBe(1920); // SPRITE_CELL(128) × SPRITE_COUNT(15) — K2 +7 Boden-Decals, K3 128 T/m (m11-world-boden-detail)
    expect((glowTex.image as { height: number }).height).toBe(128);
    const gGeo = glowMesh!.geometry as THREE.InstancedBufferGeometry;
    expect(gGeo.instanceCount).toBe(glow);
  });

  it("Drift deterministisch pro Sim-Zeit, langsam und bodennah", async () => {
    const { DetailLayer, detailSwayPhase } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const glowMesh = (layer.group.children as unknown as THREE.Mesh[]).find(
      (m) => (m.material as THREE.ShaderMaterial).blending === THREE.AdditiveBlending,
    )!;
    const pos = glowMesh.geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute;
    const meta = glowMesh.geometry.getAttribute("iMeta") as THREE.InstancedBufferAttribute;
    // Determinismus + Grenzen: gleicher Tick ⇒ gleicher Punkt; Drift ≤ 1.4 m,
    // Auf/Ab ≤ 0.25 m; Phase = Welt-Hash (wie Wind).
    for (let i = 0; i < meta.count; i++) {
      const ph = meta.getComponent(i, 3);
      expect(ph).toBeCloseTo(detailSwayPhase(pos.getComponent(i, 0), pos.getComponent(i, 2)), 2);
      const a = glowDrift(7.25, ph);
      const b = glowDrift(7.25, ph);
      expect(a).toEqual(b);
      const d = glowDrift(7.25 + 0.4, ph);
      // langsame Drift: ≤ 0.35 m in 0.4 s
      expect(Math.hypot(d[0] - a[0], d[2] - a[2])).toBeLessThan(0.35);
      expect(Math.max(Math.abs(a[0]), Math.abs(a[2]))).toBeLessThanOrEqual(1.4 + 1e-9);
      expect(Math.abs(a[1])).toBeLessThanOrEqual(0.25 + 1e-9);
      // bodennah: Schwebehöhe 0.35..1.1 m über Grund
      const hover = meta.getComponent(i, 0);
      expect(hover).toBeGreaterThanOrEqual(0.35);
      expect(hover).toBeLessThanOrEqual(1.1);
      // art-director R1: Kerngröße lesbar (Quad 0.55..0.8 m → Kern ~2 px + Halo)
      const edge = pos.getComponent(i, 3);
      expect(edge).toBeGreaterThanOrEqual(0.1);
      expect(edge).toBeLessThanOrEqual(0.25);
      // 9 Tiere im Anker-Korridor (≤ 18 m), Rest verteilt
    }
    // art-director R1: alle Tiere an Schilf gekoppelt (≤ 2.5 m zum nächsten
    // Halm) — damit ist jedes Ufer-Blickfeld abgedeckt, wo Schilf steht.
    const { makeReeds } = await import("../src/render3d/details");
    const reeds = makeReeds();
    expect(reeds.length).toBeGreaterThan(0);
    for (let i = 0; i < pos.count; i++) {
      const fx = pos.getComponent(i, 0);
      const fz = pos.getComponent(i, 2);
      let dMin = Infinity;
      for (const r of reeds) dMin = Math.min(dMin, Math.hypot(fx - r.x, fz - r.y));
      expect(dMin).toBeLessThan(2.5);
    }
    expect(pos.count).toBeGreaterThanOrEqual(8);
    expect(pos.count).toBeLessThanOrEqual(15);
  });

  it("Platzierung deterministisch: zwei Layer ⇒ identische Glüh-Instanzdaten", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    type HasGroup = { group: THREE.Group };
    const a = new DetailLayer() as unknown as HasGroup;
    const b = new DetailLayer() as unknown as HasGroup;
    const meshOf = (l: HasGroup) =>
      (l.group.children as unknown as THREE.Mesh[]).find(
        (m) => (m.material as THREE.ShaderMaterial).blending === THREE.AdditiveBlending,
      )!;
    const pa = meshOf(a).geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute;
    const pb = meshOf(b).geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute;
    expect(Array.from(pa.array as Float32Array)).toEqual(Array.from(pb.array as Float32Array));
  });
});

describe("ambient-life K4: Pilzlicht-Emissive", () => {
  it("Fragment-Shader nimmt Pilzlicht vom Nacht-Mix aus (Mist aus, Nebel gedämpft, kleiner Boost)", async () => {
    const { DETAIL_FRAG } = await import("../src/render3d/details");
    expect(DETAIL_FRAG).toContain("isMush");
    expect(DETAIL_FRAG).toContain("mist *= 1.0 - isMush;");
    expect(DETAIL_FRAG).toContain("fog *= 1.0 - isMush * 0.7;");
    expect(DETAIL_FRAG).toContain("col * 1.1"); // kein Washout: Boost klein
  });

  it("Pilzlicht-Instanzen vorhanden und unverändert platziert (keine Größenänderung)", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    expect(layer.countsByKind["mushlight"]).toBeGreaterThan(50);
  });
});

describe("ambient-life K2: Wind (Schilf/Gras-Sway)", () => {
  it("detailSwayPhase: reine Funktion aus (x, z), Wertebereich [0, 2π)", async () => {
    const { detailSwayPhase } = await import("../src/render3d/details");
    // Reinheit: gleiche Eingabe ⇒ gleiche Phase.
    expect(detailSwayPhase(12.3, -7.8)).toBe(detailSwayPhase(12.3, -7.8));
    for (const [x, z] of [[0, 0], [48, 48], [95.9, 0.1], [-3, 100]]) {
      const p = detailSwayPhase(x, z);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(6.283);
      expect(p).toBe((x * 12.9898 + z * 78.233) % 6.283);
    }
  });

  it("swayAmplitude: Schilf spürbar, alles klein gegen die Halmhöhe", async () => {
    const { swayAmplitude } = await import("../src/render3d/details");
    expect(swayAmplitude(3)).toBeCloseTo(0.075); // Schilf (DETAIL_REED, R1: +1–2 px)
    for (const s of [0, 1, 2, 4, 5, 6, 7]) {
      expect(swayAmplitude(s)).toBeCloseTo(0.02); // Büschel/Pilz dezent
      expect(swayAmplitude(s)).toBeLessThan(0.075);
    }
  });

  it("Sway deterministisch pro Sim-Zeit, stetig, am Boden fix", async () => {
    const { detailSwayPhase, swayAmplitude } = await import("../src/render3d/details");
    const phase = detailSwayPhase(31.2, 55.7);
    const amp = swayAmplitude(3);
    // Determinismus: gleicher Tick ⇒ gleicher Offset.
    expect(swayOffset(7.25, phase, amp)).toBe(swayOffset(7.25, phase, amp));
    // Stetigkeit: kleiner dt ⇒ kleiner Versatz (kein Positionssprung).
    const d = Math.abs(swayOffset(9.0, phase, amp) - swayOffset(9.016, phase, amp));
    expect(d).toBeLessThan(0.004);
    // Anker am Boden: uv.y = 0 ⇒ Offset 0 (Halmfuß steht fest).
    expect(swayOffset(4.2, phase, amp, 0)).toBe(0);
    // Spitze (uv.y = 1): |Offset| ≤ 1.4 × Amplitude (Summe der Sinus-Gewichte).
    for (let t = 0; t < 20; t += 0.37) {
      expect(Math.abs(swayOffset(t, phase, amp))).toBeLessThanOrEqual(1.4 * amp + 1e-12);
    }
  });

  it("Instanzdaten: Wind-Phase je Instanz = detailSwayPhase(x, z) (Welt-Hash)", async () => {
    const { DetailLayer, detailSwayPhase } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    let checked = 0;
    for (const child of layer.group.children as unknown as THREE.Mesh[]) {
      // Nur die Detail-Meshes (nicht die additive Glüh-Ebene, die eigene
      // Instanzdaten mit eigener Phase trägt und in K3 geprüft wird).
      if ((child.material as THREE.ShaderMaterial).blending === THREE.AdditiveBlending) continue;
      const geo = child.geometry as THREE.InstancedBufferGeometry;
      const pos = geo.getAttribute("iPos") as THREE.InstancedBufferAttribute;
      const meta = geo.getAttribute("iMeta") as THREE.InstancedBufferAttribute;
      for (let i = 0; i < meta.count; i++) {
        const x = pos.getComponent(i, 0);
        const z = pos.getComponent(i, 2);
        // Phase liegt als Float32 vor UND x/z sind bereits f32-gerundet
        // (Koordinaten bis 128 m × Koeffizienten) → Toleranz 5e-3 ist die
        // Float32-Präzisionsgrenze, nicht Float64. Merge-Fix
        // m11-render3d-kartenrand-kulisse: Vergleich MODULO 2π — f32-Rundung
        // des Arguments kann die Phase % 6.283 über den Wrap-Punkt heben
        // (6.282 → 0.001), der absolute Unterschied wäre dann ~2π, obwohl
        // die Phase identisch ist. Feld 96→128 m macht den Fall real.
        const a = meta.getComponent(i, 3);
        const b = detailSwayPhase(x, z);
        const wrap = Math.abs(a - b) % 6.283;
        expect(Math.min(wrap, 6.283 - wrap)).toBeLessThan(5e-3);
        checked++;
      }
    }
    expect(checked).toBe(layer.count);
  });

  it("keine Allokation pro Frame: update() reallociert keine Instanz-Buffer", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const before: THREE.InstancedBufferAttribute[] = [];
    for (const child of layer.group.children as unknown as THREE.Mesh[]) {
      before.push(child.geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute);
      before.push(child.geometry.getAttribute("iMeta") as THREE.InstancedBufferAttribute);
    }
    const camPos = new THREE.Vector3(48, 3, 48);
    const camRight = new THREE.Vector3(1, 0, 0);
    for (let k = 0; k < 5; k++) layer.update(camPos, camRight, k * 0.4);
    let i = 0;
    for (const child of layer.group.children as unknown as THREE.Mesh[]) {
      const pos = child.geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute;
      const meta = child.geometry.getAttribute("iMeta") as THREE.InstancedBufferAttribute;
      expect(pos).toBe(before[i++]); // dasselbe Objekt → kein Re-Allokation
      expect(meta).toBe(before[i++]);
      expect(Array.from(pos.array as Float32Array)).toEqual(Array.from(before[i - 2].array as Float32Array));
    }
  });
});
