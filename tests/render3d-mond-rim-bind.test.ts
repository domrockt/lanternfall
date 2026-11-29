/**
 * tests/render3d-mond-rim-bind.test.ts — Lane m11-render3d-mond-rim-bind.
 *
 * Gepinnter Vertrag der Mond-Rim-BINDUNG an die Requisiten (props.ts +
 * propsGltf.ts, Modul createMoonRim/MoonRimLayer aus eliteRim.ts):
 * 1. Befüllung (K1): fillMoonRimFromGroup liest je InstancedMesh-Instanz die
 *    Welt-Achsen-BBox (inkl. Y-Drehung → x/z-Tausch), sortiert anker-nah
 *    zuerst und klemmt auf die Kapazität (> capacity = anker-nah zuerst —
 *    dokumentiertes Verhalten).
 * 2. Feld-Bindung (K1): PropFieldGltf erzeugt im Build ein MoonRimLayer,
 *    befüllt es aus Fallback- UND GLB-Meshes (node: GLBs 404 → Fallback-Pfad)
 *    und nutzt die kalibrierte Distanz-Gewichtung (K2-Sweep, gepinnt).
 * 3. Dirty-Flag (K4): Instanz-Buffer-Upload (needsUpdate/version) nur bei
 *    tatsächlicher Änderung — kein ~6 KB/Frame-Upload ohne Änderung.
 * 4. Probe-Vertrag (K4/K5): der Bindungs-Probe misst die Richtungsbelegung
 *    unter dem korrigierten Schlüssel `mondseitigerAnteil` (kein „Cos“).
 * Kein WebGL: Layer-/Feld-Konstruktion baut nur three-Objekte (Muster
 * tests/render3d-mond-rim.test.ts und tests/render3d-ruinen-props.test.ts).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — dito
import { fileURLToPath } from "node:url";
import { createMoonRim, createMoonRimSil, moonRimBandWeight, moonRimSilBiasNdc, MOON_RIM_EDGE_BAND_M, MOON_RIM_GAIN, MOON_RIM_SIL_BAND_M, MOON_RIM_SIL_BIAS_M, MOON_RIM_SIL_GROUND_FADE_M } from "../src/render3d/eliteRim";
import {
  MOON_RIM_BIND_DISTANCE_FADE,
  MOON_RIM_BIND_CAPACITY,
  PropFieldGltf,
} from "../src/render3d/propsGltf";
import {
  collectPropBoxesFromInstancedMesh,
  collectPropSlabsFromInstancedMesh,
  fillMoonRimFromGroup,
  moonRimBindSlabSizeM,
  MOON_RIM_BIND_BAND_M,
  MOON_RIM_BIND_SLABS_Y,
  type MoonRimPropBox,
} from "../src/render3d/props";

/** InstancedMesh-Helfer: Geo + n Instanzen an (x, y, z) mit Y-Drehung. */
function instancedBox(
  size: [number, number, number],
  at: { x: number; y: number; z: number; rotY?: number }[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshBasicMaterial(),
    at.length,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  at.forEach((a, i) => {
    q.setFromAxisAngle(up, a.rotY ?? 0);
    m.compose(new THREE.Vector3(a.x, a.y, a.z), q, new THREE.Vector3(1, 1, 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

describe("mond-rim-bind: AABB-Befüllung (K1-Vertrag — eine Welt-Box je Requisit)", () => {
  it("collectPropBoxesFromInstancedMesh: Welt-Achsen-BBox je Instanz, Y-Drehung tauscht x/z", () => {
    const boxes: MoonRimPropBox[] = [];
    const mesh = instancedBox([1, 2, 1], [
      { x: 10, y: 1, z: 0 },                    // ungedreht: 1×2×1
      { x: 0, y: 0.5, z: -5, rotY: Math.PI / 2 }, // 90°
    ]);
    const n = collectPropBoxesFromInstancedMesh(mesh, boxes);
    expect(n).toBe(2);
    expect(boxes[0]).toEqual({ cx: 10, cy: 1, cz: 0, sx: 1, sy: 2, sz: 1 });
    expect(boxes[1].cx).toBeCloseTo(0, 5);
    expect(boxes[1].cz).toBeCloseTo(-5, 5);
    expect(boxes[1].sy).toBeCloseTo(2, 5);
    // Nicht-Quadrat-Box gedreht: x/z wirklich getauscht
    const boxes2: MoonRimPropBox[] = [];
    const mesh2 = instancedBox([2, 1, 1], [{ x: 0, y: 0.5, z: 0, rotY: Math.PI / 2 }]);
    collectPropBoxesFromInstancedMesh(mesh2, boxes2);
    expect(boxes2[0].sx).toBeCloseTo(1, 5);
    expect(boxes2[0].sz).toBeCloseTo(2, 5);
  });

  it("fillMoonRimFromGroup: anker-nah zuerst (je REQUISIT), Kapazität klemmt, feste Welt-Bande aufgeschlagen (K7: Slab-Boxen)", () => {
    const group = new THREE.Group();
    group.add(instancedBox([1, 1, 1], [
      { x: 20, y: 0.5, z: 0 },  // weit
      { x: 1, y: 0.5, z: 0 },   // nah
    ]));
    group.add(instancedBox([1, 1, 1], [{ x: 0, y: 0.5, z: 3 }])); // mittelnah
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 2 });
    const { total, bound, props } = fillMoonRimFromGroup(rim, group, 0, 0);
    expect(props).toBe(3);
    // K7-Vertrag: JE Requisit mehrere Y-Slab-Boxen (BoxGeometry: 4 Schichten,
    // alle gefüllt — Seitendreiecke spannen die volle Höhe).
    expect(total).toBe(3 * MOON_RIM_BIND_SLABS_Y);
    expect(bound).toBe(2); // Kapazität: Slabs des ANKER-NÄCHSTEN Requisits zuerst
    // Slot 0 = UNTERSTE Schicht des nächsten Requisits (1, 0.5, 0): Würfel
    // 1³ bei y=0.5 → Schichten [0,0.25]…[0.75,1], Zentrum der untersten 0.125.
    expect(rim.box[0]).toBeCloseTo(1, 5);
    expect(rim.box[1]).toBeCloseTo(0.125, 5);
    expect(rim.boxSize[0]).toBeCloseTo(moonRimBindSlabSizeM(1), 5);
    scene.clear();
  });

  it("fillMoonRimFromGroup: ignoriert Nicht-InstancedMeshes, zählt alle Gruppen-Ebenen", () => {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    inner.add(instancedBox([1, 1, 1], [{ x: 0, y: 0.5, z: 0 }]));
    group.add(inner);
    group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))); // kein InstancedMesh
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 8 });
    const { total, bound } = fillMoonRimFromGroup(rim, group, 0, 0);
    expect(total).toBe(MOON_RIM_BIND_SLABS_Y);
    expect(bound).toBe(MOON_RIM_BIND_SLABS_Y);
    scene.clear();
  });
});

describe("mond-rim-bind: Silhouetten-Proxy (K7/#21217 — Y-Slabs + Kanten-Falloff)", () => {
  /** Trunk (dünn, unten) + Krone (breit, oben) als ein nicht-indiziertes Mesh. */
  function trunkCrownGeometry(): THREE.BufferGeometry {
    const trunk = new THREE.BoxGeometry(0.1, 1, 0.1).translate(0, -0.5, 0).toNonIndexed();
    const crown = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
    const a = trunk.getAttribute("position") as THREE.BufferAttribute;
    const b = crown.getAttribute("position") as THREE.BufferAttribute;
    const arr = new Float32Array(a.count * 3 + b.count * 3);
    arr.set(a.array as Float32Array, 0);
    arr.set(b.array as Float32Array, a.count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  it("collectPropSlabsFromInstancedMesh: untere Schichten = Stamm (schmal), obere = Krone (breit)", () => {
    const mesh = new THREE.InstancedMesh(trunkCrownGeometry(), new THREE.MeshBasicMaterial(), 1);
    const out: MoonRimPropBox[] = [];
    const n = collectPropSlabsFromInstancedMesh(mesh, out);
    // 4 Schichten, alle mit Inhalt (kein leerer Zwischenraum in dieser Geometrie).
    expect(n).toBe(MOON_RIM_BIND_SLABS_Y);
    expect(out.length).toBe(MOON_RIM_BIND_SLABS_Y);
    // Schicht 0 (unten): nur Stamm → schmal; Schicht 3 (oben): nur Krone → breit.
    const sorted = [...out].sort((p, q) => p.cy - q.cy);
    expect(sorted[0].sx).toBeCloseTo(0.1, 5);
    expect(sorted[3].sx).toBeCloseTo(1.0, 5);
    // Schicht-Höhe = Geometrie-Höhe / Schicht-Zahl (2.0 / 4 = 0.5).
    expect(sorted[0].sy).toBeCloseTo(0.5, 5);
    // Zentren: unterste Schicht sitzt auf dem Stamm (cy ≈ -0.75).
    expect(sorted[0].cy).toBeCloseTo(-0.75, 5);
    expect(sorted[3].cy).toBeCloseTo(0.75, 5);
  });

  it("collectPropSlabsFromInstancedMesh: Y-Drehung tauscht x/z je Schicht (volle Matrix)", () => {
    const mesh = new THREE.InstancedMesh(trunkCrownGeometry(), new THREE.MeshBasicMaterial(), 1);
    const m = new THREE.Matrix4();
    m.compose(
      new THREE.Vector3(5, 0, -3),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
      new THREE.Vector3(1, 1, 1),
    );
    mesh.setMatrixAt(0, m);
    const out: MoonRimPropBox[] = [];
    collectPropSlabsFromInstancedMesh(mesh, out);
    const sorted = [...out].sort((p, q) => p.cy - q.cy);
    // Krone 1×1 (x/z symmetrisch) sitzt bei (5, ·, -3); Stamm 0.1×0.1 ebenfalls.
    expect(sorted[3].cx).toBeCloseTo(5, 5);
    expect(sorted[3].cz).toBeCloseTo(-3, 5);
    expect(sorted[0].sx).toBeCloseTo(0.1, 5);
    expect(sorted[0].sz).toBeCloseTo(0.1, 5);
  });

  it("moonRimBindSlabSizeM: explizite Meter-Bande — zeichnerisch wirksam size + 2·BAND_M je Seite (Gain neutralisiert, K7-Kennzahl 2–4 px)", () => {
    // Der Modul-Gain skaliert die geschriebene Box; die Schreibweise kompensiert
    // ihn exakt → zeichnerische Expansion je Seite = MOON_RIM_BIND_BAND_M.
    for (const s of [0.1, 0.75, 3.0]) {
      expect(moonRimBindSlabSizeM(s) * MOON_RIM_GAIN - s).toBeCloseTo(2 * MOON_RIM_BIND_BAND_M, 10);
    }
  });

  it("moonRimBandWeight: volle Kante an der Slab-Grenze, 0 im Inneren (Falloff ≤ bandM)", () => {
    // halbe Ausdehnung hx=0.5, hy=1.0, hz=0.5
    // An der Grenze entlang -x (R = hx = 0.5): voll.
    expect(moonRimBandWeight(-0.5, 0, 0, 0.5, 1.0, 0.5)).toBe(1);
    // Im Inneren (len ≤ r − bandM): 0 — „NUR Kante, kein Fill“.
    expect(moonRimBandWeight(-0.3, 0, 0, 0.5, 1.0, 0.5)).toBe(0);
    // Im Falloff-Band: linear zwischen 0 und 1.
    const mid = moonRimBandWeight(-0.5 + MOON_RIM_EDGE_BAND_M / 2, 0, 0, 0.5, 1.0, 0.5);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
    // Ecke: Grenzradius entlang der Diagonale (stützender Radius).
    expect(moonRimBandWeight(-0.5, 1.0, 0, 0.5, 1.0, 0.5)).toBe(1);
    // Degenerate: Null-Offset → 0 (kein NaN).
    expect(moonRimBandWeight(0, 0, 0, 0.5, 1.0, 0.5)).toBe(0);
  });

  it("Modul setzt den Kanten-Falloff als Uniform (Default = MOON_RIM_EDGE_BAND_M, Override via Option band)", () => {
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, {});
    const rim2 = createMoonRim(new THREE.Scene(), { band: 0.08 });
    const u = (r: unknown) => (r as { uniforms: Record<string, { value: unknown }> }).uniforms;
    expect(u(rim).uBand.value).toBe(MOON_RIM_EDGE_BAND_M);
    expect(u(rim2).uBand.value).toBe(0.08);
    scene.clear();
  });
});

describe("mond-rim-bind: Feld-Bindung PropFieldGltf (K1/K2)", () => {
  it("Build erzeugt + befüllt das Mond-Rim (node: GLBs 404 → Fallback-Pfad, Requisiten verschwinden nie)", async () => {
    const field = new PropFieldGltf(48, 48);
    const status = await field.ready;
    expect(status.ready).toBe(true);
    expect(field.moonRim).not.toBeNull();
    // Fallback-Requisiten existieren (GLB-Ladung scheitert in node ohne Server)
    expect(status.fallbackInstances).toBeGreaterThan(0);
    // Befüllung (K7-Vertrag): je Requisit Slab-Boxen (anker-nah zuerst),
    // Kapazität MOON_RIM_BIND_CAPACITY wird im Ist-Feld NICHT erreicht.
    expect(field.moonRimBind.props).toBe(status.fallbackInstances);
    expect(field.moonRimBind.total).toBeGreaterThanOrEqual(field.moonRimBind.props);
    expect(field.moonRimBind.bound).toBe(field.moonRimBind.total);
    expect(field.moonRimBind.bound).toBeLessThanOrEqual(MOON_RIM_BIND_CAPACITY);
    expect(field.moonRim!.instanceCount).toBe(field.moonRimBind.bound);
    // Rim hängt an der Feld-Gruppe (rendert mit dem Feld)
    expect(field.group.children).toContain(field.moonRim!.group);
    // K7: Registry rendert NICHT (visual:false — nur Daten), die Kante zeichnet
    // der Sil-Layer an ALLEN Requisiten-Meshes (Fallback-Pfad in node).
    expect(field.moonRim!.group.children).toHaveLength(0); // Box-Layer: keine Box-Meshes in der Szene
    expect(field.moonRimSil).not.toBeNull();
    expect(field.moonRimSil!.metrics.meshes).toBe(status.fallback.length);
    expect(field.moonRimSil!.metrics.instances).toBe(status.fallbackInstances);
    expect(field.group.children).toContain(field.moonRimSil!.group);
  });

  it("Distanz-Gewichtung = kalibrierte K2-Werte (gepinnt, aus dem Sweep)", async () => {
    // Reviewer-Nit: buchstabengetreue Pins (nicht Uniform-vs-eigene-Konstante).
    expect(MOON_RIM_BIND_DISTANCE_FADE!.near).toBe(14);
    expect(MOON_RIM_BIND_DISTANCE_FADE!.far).toBe(80);
    const field = new PropFieldGltf(48, 48);
    await field.ready;
    const rim = field.moonRim!;
    const u = (rim as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
    expect(u.uFadeNear.value).toBe(MOON_RIM_BIND_DISTANCE_FADE!.near);
    expect(u.uFadeFar.value).toBe(MOON_RIM_BIND_DISTANCE_FADE!.far);
  });

  it("updateMoonRim: allokationsfrei, ohne Rim (Build-Fehler-Pfad) kein Wurf", async () => {
    const field = new PropFieldGltf(48, 48);
    await field.ready;
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(3, 4, 5);
    cam.updateMatrixWorld();
    expect(() => field.updateMoonRim(cam)).not.toThrow();
    const u = (field.moonRim! as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
    expect((u.uCamPos.value as THREE.Vector3).toArray()).toEqual([3, 4, 5]);
  });
});

describe("mond-rim-bind: Dirty-Flag (K4 — kein ~6 KB/Frame-Upload ohne Änderung)", () => {
  it("update ohne Änderung: Instanz-Buffer-Version unverändert; writeInstance → genau ein Upload", () => {
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 4 });
    rim.writeInstance(0, 1, 2, 3, 1, 1, 1);
    rim.instanceCount = 1;
    rim.update(); // erste Übertragung (dirty aus dem Konstruktor/Schreiben)
    const mesh = rim.group.children[0] as THREE.Mesh;
    const geo = mesh.geometry as THREE.InstancedBufferGeometry;
    const vBox = (geo.getAttribute("iBox") as THREE.BufferAttribute).version;
    const vSize = (geo.getAttribute("iBoxSize") as THREE.BufferAttribute).version;
    rim.update(); // KEIN Upload
    rim.update();
    expect((geo.getAttribute("iBox") as THREE.BufferAttribute).version).toBe(vBox);
    expect((geo.getAttribute("iBoxSize") as THREE.BufferAttribute).version).toBe(vSize);
    rim.writeInstance(1, 4, 5, 6, 1, 1, 1); // Änderung → genau ein Upload
    rim.update();
    expect((geo.getAttribute("iBox") as THREE.BufferAttribute).version).toBe(vBox + 1);
    rim.update(); // und wieder kein Upload
    expect((geo.getAttribute("iBox") as THREE.BufferAttribute).version).toBe(vBox + 1);
    // Roh-Schreibvertrag: direkte Array-Writes brauchen markInstancesDirty()
    rim.markInstancesDirty();
    rim.update();
    expect((geo.getAttribute("iBox") as THREE.BufferAttribute).version).toBe(vBox + 2);
    scene.clear();
  });
});

describe("mond-rim-bind: Silhouetten-Layer (K7/#21217 — Inverted-Hull an der echten Silhouette)", () => {
  it("MOON_RIM_SIL_BAND_M gepinnt: 0.035 m ≈ 2–4 px Kante + Falloff ≤ 4 px @ 14 m (FOV 25°, 720 p)", () => {
    expect(MOON_RIM_SIL_BAND_M).toBe(0.035);
  });

  it("Tiefen-Bias (K7-Abnahme Runde 2/3 — Hull-Übergriff an vertieften Parts, art-director Note 3): Bias > worst-case Excursion, NDC-Konvertierung, update(camera) liest echtes near/far", () => {
    expect(MOON_RIM_SIL_BIAS_M).toBe(0.5);
    expect(MOON_RIM_SIL_BIAS_M).toBeGreaterThan(5 * MOON_RIM_SIL_BAND_M); // streifende Flächen: Excursion ≈ Bande/cos θ
    expect(MOON_RIM_SIL_GROUND_FADE_M).toBe(0.12);
    expect(moonRimSilBiasNdc(MOON_RIM_SIL_BIAS_M)).toBeCloseTo((2 * 0.5) / 299.5, 12);
    const scene = new THREE.Scene();
    const sil = createMoonRimSil(scene);
    const cam = new THREE.PerspectiveCamera(25, 1, 0.5, 300);
    sil.update(cam);
    expect(sil.material.uniforms.uDepthBias.value).toBe(moonRimSilBiasNdc(MOON_RIM_SIL_BIAS_M, 0.5, 300));
    scene.clear();
  });

  it("attach: Rim-Zwilling teilt Geometrie UND instanceMatrix-Referenz (kein Doppel-Upload), BackSide-Hull, renderOrder 1.5", () => {
    const scene = new THREE.Scene();
    const sil = createMoonRimSil(scene);
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 3);
    sil.attach(mesh);
    expect(sil.metrics.meshes).toBe(1);
    expect(sil.metrics.instances).toBe(3);
    const rim = sil.group.children[0] as THREE.InstancedMesh;
    expect(rim.geometry).toBe(mesh.geometry);
    expect(rim.instanceMatrix).toBe(mesh.instanceMatrix); // REFERENZ, nicht Kopie
    expect(rim.count).toBe(3);
    expect(rim.frustumCulled).toBe(false);
    expect(rim.renderOrder).toBe(1.5); // NACH den opaken Requisiten (verdecken den Hull-Innenraum)
    const mat = rim.material as THREE.ShaderMaterial;
    expect(mat.side).toBe(THREE.BackSide);
    expect(mat.blending).toBe(THREE.AdditiveBlending);
    expect(mat.depthWrite).toBe(false);
    expect(mat.depthTest).toBe(true);
    expect(mat.uniforms.uBand.value).toBe(MOON_RIM_SIL_BAND_M);
    scene.clear();
  });

  it("attach mehrerer Meshes: Instanzen akkumulieren; update(camera) schreibt uCamPos allokationsfrei, ohne Kamera → Ursprung", () => {
    const scene = new THREE.Scene();
    const sil = createMoonRimSil(scene);
    sil.attach(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2));
    sil.attach(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 5));
    expect(sil.metrics).toEqual({ meshes: 2, instances: 7 });
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(1, 2, 3);
    cam.updateMatrixWorld();
    sil.update(cam);
    expect((sil.material.uniforms.uCamPos.value as THREE.Vector3).toArray()).toEqual([1, 2, 3]);
    sil.update();
    expect((sil.material.uniforms.uCamPos.value as THREE.Vector3).toArray()).toEqual([0, 0, 0]);
    scene.clear();
  });

  it("createMoonRim visual:false: Registry ohne GPU-Mesh (K7 — Slab rendert nicht mehr), Datenvertrag unverändert", () => {
    const scene = new THREE.Scene();
    const rim = createMoonRim(scene, { capacity: 4, visual: false });
    expect(rim.group.children).toHaveLength(0);
    rim.writeInstance(0, 1, 2, 3, 1, 1, 1);
    rim.instanceCount = 1;
    expect(rim.instanceCount).toBe(1);
    expect(rim.box[2]).toBe(3);
    expect(rim.boxSize[2]).toBe(1);
    expect(() => rim.update()).not.toThrow();
    scene.clear();
  });
});

describe("mond-rim-bind: Probe-Vertrag (K4-Umbenennung + K5-Tore im Skript fixiert)", () => {
  const probe = readFileSync(
    fileURLToPath(new URL("../scripts/m11-mond-rim-bind-probe.mjs", import.meta.url)),
    "utf8",
  );

  it("Richtungsbelegung heißt mondseitigerAnteil (Kontrolleur-Nit Modul-Lane, kein 'directionalityCos')", () => {
    expect(probe).toContain("mondseitigerAnteil");
    expect(probe).not.toContain("directionalityCos");
  });

  it("Tore VOR der Messung fixiert (Skript enthält die Grenzen)", () => {
    expect(probe).toContain("rimPx >= 150");
    expect(probe).toContain("coolnessMean >= 8");
    expect(probe).toContain("mondseitigerAnteil >= 0.30");
    expect(probe).toContain("nearWhiteDelta <= 0.005");
  });

  it("K7-Tore VOR der Messung fixiert (Bandbreite + Flächenanteil statt rimPx gesamt)", () => {
    expect(probe).toContain("bandWidthMaxPx <= 8");
    expect(probe).toContain("areaFractionMax <= 0.10");
  });

  it("K7: Vorher-Shot versteckt auch die Sil-Ebene (Registry + Hull gerendert nur im After)", () => {
    expect(probe).toContain("props.moonRimSil.group.visible = false");
  });
});
