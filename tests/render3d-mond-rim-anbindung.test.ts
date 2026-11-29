/**
 * tests/render3d-mond-rim-anbindung.test.ts — Lane m11-render3d-mond-rim-anbindung.
 *
 * Anschluss-Wächter (K3): die Mond-Rim-Bindung an Requisiten
 * (PropFieldGltf.moonRim / updateMoonRim,Claims m11-render3d-mond-rim-bind)
 * wirkt nur, wenn main.ts sie je Frame aufruft. main.ts bootet einen echten
 * WebGL-Renderer (kein Test-Kontext), daher Wächter im Raw-Source-Muster der
 * Anschluss-Tests (tests/render3d-fx-layer.test.ts K5, tests/render3d-sim-bind.test.ts).
 *
 * Gepinnt:
 * 1. Aufruf: `props.updateMoonRim(camera);` im Frame-Update.
 * 2. Reihenfolge: NACH dem Kamera-Block (letztes lookAt), VOR fx.update und
 *    VOR dem Render (post.render/renderer.render) — Vertrag propsGltf.ts
 *    ("NACH dem Kamera-Update rufen", Lane-Doku m11-render3d-mond-rim-bind).
 * 3. Vorher-Befund bleibt dokumentiert: ohne den Aufruf weicht der Rim bei
 *    Kamerabewegung messbar ab (Probe K1: abweichungStale 0.191, Belege in
 *    ~/games/.evidence/m11-render3d-mond-rim-anbindung/).
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — dito
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

describe("m11-render3d-mond-rim-anbindung: updateMoonRim am Game-Entry gepinnt", () => {
  it("K2 Aufruf: main.ts ruft props.updateMoonRim(camera) im Frame-Update", () => {
    expect(MAIN_SOURCE).toContain("props.updateMoonRim(camera);");
    expect(MAIN_SOURCE.match(/props\.updateMoonRim\(camera\);/g)?.length).toBe(1);
  });

  it("K2 Reihenfolge: NACH dem Kamera-Block (lookAt), VOR fx.update", () => {
    const call = MAIN_SOURCE.indexOf("props.updateMoonRim(camera);");
    // Letztes lookAt des Kamera-Blocks (Sight-Kamera-Zweig) muss VOR dem
    // Aufruf liegen — der Rim liest die Kameraposition des AKTUELLEN Frames.
    const lastLookAt = MAIN_SOURCE.lastIndexOf("camera.lookAt(");
    expect(call).toBeGreaterThan(-1);
    expect(lastLookAt).toBeGreaterThan(-1);
    expect(call).toBeGreaterThan(lastLookAt);
    // Und VOR fx.update (Efekt-Ebene folgt ebenfalls der Kamera, deren
    // Uniforms nach dem Kamera-Update stimmen müssen — Anschluss fx-layer).
    const fxUpdate = MAIN_SOURCE.indexOf("fx.update(dt, camera);");
    expect(fxUpdate).toBeGreaterThan(call);
  });

  it("K2 Reihenfolge: VOR dem Render (post.render / renderer.render)", () => {
    const call = MAIN_SOURCE.indexOf("props.updateMoonRim(camera);");
    const render = MAIN_SOURCE.indexOf("renderer.render(scene, camera);");
    const postRender = MAIN_SOURCE.indexOf("post.render(scene, camera);");
    expect(render).toBeGreaterThan(call);
    expect(postRender).toBeGreaterThan(call);
  });

  it("K1 Vorher-Befund dokumentiert (abweichungStale in der Lane-Doku)", () => {
    const doku = readFileSync(
      fileURLToPath(new URL("../docs/lanes/m11-render3d-mond-rim-anbindung.md", import.meta.url)),
      "utf8",
    );
    expect(doku).toContain("0.191");
    expect(doku).toContain("abweichungStale");
  });
});
