/**
 * Lane m11-render3d-grasebene-einbau — K1-Verdrahtungstest.
 *
 * Befund (Briefing): grass.ts ist seit Merge 8abb836eb fertig, aber im
 * Default-Pfad fehlte jede Referenz (`grep -c createGrassField main.ts` = 0) —
 * das Gras war nur ueber die Probe-Route sichtbar.
 *
 * Diese Tests pinnen NUR die Verdrahtung (Mesh/Shader/Placement in grass.ts
 * unveraendert):
 * 1. main.ts erzeugt die Ebene mit den Prop-Ring-Ankern (props.status.samples)
 *    NACH dem Props-Aufbau, haengt sie als eigene Szene-Ebene ein und kennt
 *    ?dbg=nograss als Gegenprobe.
 * 2. Der Frame-Block ruft grass.update(camera.position, tSec, grassLamp); das
 *    lamp-Objekt wird EINMAL alloziert und pro Frame mutiert (kein Literal).
 * 3. Funktional: die Fabrik liefert 1 InstancedMesh ("grass-mesh"), und
 *    update() platziert deterministisch Bueschel (count > 0, mesh.count = count).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen (Muster tests/render3d-pickups-wiring.test.ts)
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { createGrassField, GRASS_MAX_INSTANCES } from "../src/render3d/grass";

const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

describe("main.ts Verdrahtung der Gras-Ebene", () => {
  it("konstruiert die Ebene mit propSamples NACH scene.add(props.group)", () => {
    const propsIdx = MAIN_SOURCE.indexOf("scene.add(props.group);");
    const grassIdx = MAIN_SOURCE.indexOf("const grass = createGrassField({");
    expect(propsIdx).toBeGreaterThan(0);
    expect(grassIdx).toBeGreaterThan(propsIdx);
    expect(MAIN_SOURCE).toMatch(/props:\s*props\.status\.samples/);
  });

  it("haengt die Ebene als eigene Szene-Ebene ein und kennt ?dbg=nograss", () => {
    expect(MAIN_SOURCE).toMatch(/const grass = createGrassField\(\{/);
    expect(MAIN_SOURCE).toMatch(/scene\.add\(grass\.group\)/);
    expect(MAIN_SOURCE).toMatch(/dbg === "nograss"/);
    expect(MAIN_SOURCE).toMatch(/grass\.group\.visible = false/);
  });

  it("aktualisiert die Ebene je Frame mit EINEM vorab allozierten lamp-Objekt", () => {
    // lamp GENAU EINMAL deklariert, im Frame nur mutiert.
    expect(MAIN_SOURCE.match(/const grassLamp: GrassLantern = \{/g)?.length).toBe(1);
    expect(MAIN_SOURCE).toMatch(/grass\.update\(camera\.position, tSec, grassLamp\)/);
    const updateIdx = MAIN_SOURCE.indexOf("grass.update(camera.position, tSec, grassLamp);");
    const detailsIdx = MAIN_SOURCE.indexOf("details.update(camera.position, camRightVector(camRight), tSec);");
    expect(detailsIdx).toBeGreaterThan(0);
    // Frame-Block: Gras-Update steht beim Details-Update.
    expect(Math.abs(updateIdx - detailsIdx)).toBeLessThan(1200);
  });
});

describe("GrassField-Fabrik (funktional, ohne Renderer)", () => {
  it("liefert 1 InstancedMesh mit Budget und platziert Bueschel deterministisch", () => {
    const field = createGrassField({ clearing: { x: 48, z: 48 } });
    expect(field.group.name).toBe("grass");
    expect(field.mesh.name).toBe("grass-mesh");
    expect(field.mesh.isInstancedMesh).toBe(true);
    expect(field.mesh.instanceMatrix.count).toBe(GRASS_MAX_INSTANCES);

    field.update({ x: 48, z: 48 }, 0.5, { x: 48, y: 1.1, z: 48, gain: 1, radius: 5.6 }, true);
    expect(field.count).toBeGreaterThan(0);
    expect(field.count).toBeLessThanOrEqual(GRASS_MAX_INSTANCES);
    expect(field.mesh.count).toBe(field.count);
    expect(field.material.uniforms.uTime.value).toBe(0.5);

    // Zweiter Aufruf mit denselben Eingaben: gleiche Platzierung (Determinismus).
    const first = field.count;
    field.update({ x: 48, z: 48 }, 0.6, { x: 48, y: 1.1, z: 48, gain: 1, radius: 5.6 }, true);
    expect(field.count).toBe(first);
  });

  it("baut gecachte Chunks neu, wenn Prop-Anker nachtraeglich dazukommen", () => {
    // Vertrag: props.status.samples waechst im GLB-Ladepfad NACH dem ersten
    // Frame — die schon gebauten Zellen muessen die Ringe/Blockflaechen sehen.
    const samples: { name: string; x: number; z: number }[] = [];
    const field = createGrassField({ props: samples, clearing: { x: 48, z: 48 } });
    field.update({ x: 48, z: 48 }, 0, { x: 48, y: 1.7, z: 48, gain: 1, radius: 5.6 }, true);
    const withoutProps = field.count;
    expect(withoutProps).toBeGreaterThan(100);

    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r = 5 + (i % 3) * 5;
      samples.push({ name: "stein", x: 48 + Math.cos(a) * r, z: 48 + Math.sin(a) * r });
    }
    // KEIN force: nur der Ankerzahl-Wechsel darf den Rebuild ausloesen.
    field.update({ x: 48, z: 48 }, 0.1, { x: 48, y: 1.7, z: 48, gain: 1, radius: 5.6 });
    expect(field.count).toBeLessThan(withoutProps);
    expect(field.mesh.count).toBe(field.count);
  });
});
