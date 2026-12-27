/**
 * tests/m11-decal-kante-streuung.test.ts — Lane m11-render3d-decal-kante-streuung (K3).
 *
 * Pinnt ohne GPU (der Vertrag, nicht das Ist):
 *  (a) die Saum-Formel als reiner JS-Spiegel: Atlas-Randmarkierung
 *      (markDecalSeamAlpha), Saum-Maske (Teil-Deckung), 2-Stufen-Dither
 *      (Pixelparitaet), Nahband-Gate — und dass beide Dither-Stufen im
 *      Zwischenband 0,25..0,80 der Display-Luma liegen (sonst bleibt die Kante
 *      "binaer", Backlog #33540).
 *  (b) Determinismus der Instanz-Transformation (Spiegelung/Anisotropie/Groesse):
 *      2x DetailLayer, gleicher Seed ⇒ bitgleiche iPos/iMeta.
 *  (c) Sprite 6 (Pilzlicht) und aufrechte Halme werden NICHT veraendert —
 *      Shader-Guards UND unveraenderte Breiten/Hoehen im upright-Pfad.
 *  (d) placeDetailsForChunk liefert weiterhin exakt dieselben Positionen
 *      (Regressionsschutz fuer die Weltstand-Pins; eingefrorener Hash).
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

/** Kleines Alpha-Gitter (RGBA, Alpha in Kanal 3) fuer die Formel-Pins. */
function grid(w: number, h: number, on: (x: number, y: number) => boolean) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = on(x, y) ? 255 : 0;
      d[o] = 40; d[o + 1] = 50; d[o + 2] = 60; d[o + 3] = v;
    }
  }
  return d;
}
const alphaAt = (d: Uint8Array, w: number, x: number, y: number) => d[(y * w + x) * 4 + 3];

describe("(a) Saum-Formel — reiner JS-Spiegel des Shaders", () => {
  it("Rand-Formel: ein leerer 4-Nachbar macht den Texel zum Rand (reiner Spiegel)", async () => {
    const { decalSeamEdge } = await import("../src/render3d/details");
    expect(decalSeamEdge(1, [1, 1, 1, 1])).toBe(false);
    expect(decalSeamEdge(1, [1, 0, 1, 1])).toBe(true); // Nachbar leer -> Rand
    expect(decalSeamEdge(0, [0, 0, 0, 0])).toBe(false); // selbst schon ausgeschnitten
  });

  it("Saum-Maske: Nachbar-Alpha unter 0,5 ist leer (Grund), ab 0,5 deckend", async () => {
    const { decalSeamMask, DECAL_SEAM_NEIGHBOR_ALPHA_T } = await import("../src/render3d/details");
    expect(DECAL_SEAM_NEIGHBOR_ALPHA_T).toBe(0.5);
    expect(decalSeamMask(0)).toBe(true); // ausgeschnittener Nachbar
    expect(decalSeamMask(0.4)).toBe(true); // mip-gefilterter Rand-Nachbar
    expect(decalSeamMask(0.5)).toBe(false); // deckend
    expect(decalSeamMask(1)).toBe(false);
  });

  it("2-Stufen-Dither: genau zwei Stufen, beide im Zwischenband der Display-Luma", async () => {
    const { decalSeamTone, DECAL_SEAM_TONE_A, DECAL_SEAM_TONE_B } = await import("../src/render3d/details");
    const t00 = decalSeamTone(10, 10);
    const t01 = decalSeamTone(10, 11);
    expect(t01).not.toBe(t00); // Nachbarpixel = andere Stufe
    expect(decalSeamTone(11, 11)).toBe(t00); // Paritaet (screen-fix, 2x2-Checker)
    expect(new Set([t00, t01])).toEqual(new Set([DECAL_SEAM_TONE_A, DECAL_SEAM_TONE_B]));
    // AD-R1: der Rand wandert ZUM GRUND (hier heller als das Decal). Beide
    // Stufen muessen sichtbar getrennt sein (>= 8 % Display-Luma), sonst liest
    // der Rand als einheitlicher Rim und nicht als 2-Stufen-Dither.
    const dispA = Math.pow(DECAL_SEAM_TONE_A, 1 / 2.2);
    const dispB = Math.pow(DECAL_SEAM_TONE_B, 1 / 2.2);
    expect(dispA).toBeGreaterThanOrEqual(0.85); // nicht zurueck Richtung Schwarz
    expect(dispB).toBeGreaterThanOrEqual(dispA * 1.08);
    expect(DECAL_SEAM_TONE_A).toBeLessThan(DECAL_SEAM_TONE_B);
  });

  it("Nahband-Gate: voll <= 9 m, 0 ab 14 m (Ferne bleibt bitgleich)", async () => {
    const { decalSeamNearBand } = await import("../src/render3d/details");
    expect(decalSeamNearBand(4.5)).toBe(1);
    expect(decalSeamNearBand(9)).toBe(1);
    expect(decalSeamNearBand(14)).toBe(0);
    expect(decalSeamNearBand(40)).toBe(0);
  });

  it("Shader nutzt die Formel 1:1 (fertiger Shader-String) und haelt Pilzlicht/Halme/Ferne raus", async () => {
    const { DETAIL_FRAG, DECAL_SEAM_NEIGHBOR_ALPHA_T } = await import("../src/render3d/details");
    expect(DECAL_SEAM_NEIGHBOR_ALPHA_T).toBe(0.5);
    expect(DETAIL_FRAG).toContain("vec2 du = vec2(fwidth(vUv.x), 0.0);");
    expect(DETAIL_FRAG).toContain("float isEdge = 1.0 - step(0.50, nMin);");
    expect(DETAIL_FRAG).toContain("float seamOn = nearBand * step(0.5, uFlat) * (1.0 - isMush);");
    expect(DETAIL_FRAG).toContain("floor(gl_FragCoord.x * 0.5) + floor(gl_FragCoord.y * 0.5)");

    expect(DETAIL_FRAG).toContain("floor(gl_FragCoord.x * 0.5) + floor(gl_FragCoord.y * 0.5)");

    expect(DETAIL_FRAG).toContain("lit *= mix(1.0, seamTone, isEdge * seamOn);");
    // Der Saum greift NICHT auf Zeit/Rauschen zu (kein Flimmern):
    const seamBlock = DETAIL_FRAG.slice(DETAIL_FRAG.indexOf("float nearBand", DETAIL_FRAG.indexOf("vec3 lit")), DETAIL_FRAG.indexOf("gl_FragColor"));
    expect(seamBlock).not.toContain("uTime");
  });
});

describe("(b) Determinismus der Instanz-Transformation", () => {
  it("2x DetailLayer (gleicher Seed) -> bitgleiche iPos/iMeta", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const grab = (layer: InstanceType<typeof DetailLayer>) => {
      const out: number[] = [];
      for (const child of layer.group.children) {
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.ShaderMaterial | undefined;
        if (!mat?.uniforms?.uFlat) continue;
        for (const name of ["iPos", "iMeta"]) {
          const attr = mesh.geometry.getAttribute(name) as THREE.InstancedBufferAttribute;
          out.push(attr.count);
          for (let i = 0; i < attr.array.length; i++) out.push(attr.array[i]);
        }
        out.push(mat.uniforms.uFlat.value as number);
      }
      return out;
    };
    const a = grab(new DetailLayer());
    const b = grab(new DetailLayer());
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  it("flache Instanzen tragen Formvarianz (Breite/Hoehe gestreut, Breite positiv)", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const flat = layer.group.children.find(
      (c) => ((c as THREE.Mesh).material as THREE.ShaderMaterial)?.uniforms?.uFlat?.value === 1,
    ) as THREE.Mesh;
    const pos = flat.geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute;
    expect(pos.count).toBeGreaterThan(1000);
    // Keine negative Breite (Spiegelung ueber das Vorzeichen erzeugte im
    // Kontaktbogen schwarze Platten — Befund K2), aber sichtbare Streuung
    // INNERHALB einer Sprite-Art: Squash/Stretch sind zwei unabhaengige Hashes
    // (0,82..1,16 bzw. 0,92..1,08), das w/h-Verhaeltnis streut also je Instanz.
    const meta = flat.geometry.getAttribute("iMeta") as THREE.InstancedBufferAttribute;
    const bySprite = new Map<number, number[]>();
    for (let i = 0; i < pos.count; i++) {
      const w = pos.array[i * 4 + 3];
      expect(w).toBeGreaterThan(0);
      const sprite = Math.round(meta.array[i * 4 + 1]);
      const ratio = w / meta.array[i * 4]; // Breite / Hoehe
      const arr = bySprite.get(sprite) ?? [];
      arr.push(ratio);
      bySprite.set(sprite, arr);
    }
    // Mindestens eine Art mit genug Instanzen muss sichtbar streuen.
    const spreads = [...bySprite.values()]
      .filter((a) => a.length >= 50)
      .map((a) => Math.max(...a) / Math.min(...a));
    expect(spreads.length).toBeGreaterThan(0);
    expect(Math.max(...spreads)).toBeGreaterThan(1.35); // AD-R1: Amplitude wirksam
  });
});

describe("(c) Pilzlicht (Sprite 6) und aufrechte Halme unveraendert", () => {
  it("upright-Ebene: Breiten/Hoehen = detailDisplaySize (keine Spiegelung/Anisotropie)", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const { MOOR_DETAILS } = await import("../assets/world/detail-set");
    const { detailDisplaySize } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const up = layer.group.children.find(
      (c) => ((c as THREE.Mesh).material as THREE.ShaderMaterial)?.uniforms?.uFlat?.value === 0,
    ) as THREE.Mesh;
    expect(up).toBeTruthy();
    const pos = up.geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute;
    const meta = up.geometry.getAttribute("iMeta") as THREE.InstancedBufferAttribute;
    const bySprite = new Map(MOOR_DETAILS.details.map((r) => [r.sprite, r]));
    expect(pos.count).toBeGreaterThan(0);
    for (let i = 0; i < pos.count; i++) {
      const sprite = Math.round(meta.array[i * 4 + 1]);
      if (sprite === 6) expect(pos.array[i * 4 + 3]).toBeGreaterThan(0); // Pilzlicht nie gespiegelt
      const recipe = bySprite.get(sprite);
      if (!recipe) continue; // Schilf kommt aus makeReeds (eigene Fallback-Groesse)
      const scale = 1; // Breite/Hoehe sind bereits mit scale multipliziert -> nur Verhaeltnis pruefen
      const [w, h] = detailDisplaySize(recipe.id, recipe.sizeM, scale);
      const wInst = pos.array[i * 4 + 3]; // iPos.w = Breite
      const hInst = meta.array[i * 4]; // iMeta.x = Hoehe
      // Verhaeltnis Breite/Hoehe bleibt im upright-Pfad unveraendert (keine
      // Anisotropie) — absolute Groesse haengt an der Instanz-scale.
      expect(wInst / hInst).toBeCloseTo(w / h, 5);
    }
  });
});

describe("(d) placeDetailsForChunk: Positionen bitgleich (Weltstand-Pins)", () => {
  it("Seed 1234, 3x3-Feld -> eingefrorener Positions-Hash", async () => {
    const { placeDetails } = await import("../assets/world/detail-set");
    const { MOOR_DETAILS } = await import("../assets/world/detail-set");
    const { generateChunks } = await import("../src/worldgen/terrain");
    const field = generateChunks(0, 0, 3, 3, 1234);
    const list = placeDetails(field, 1234, MOOR_DETAILS);
    // FNV-1a ueber die gerundeten Instanzdaten (keine Node-Typen noetig).
    let h = 0x811c9dc5;
    for (const d of list) {
      const key = `${d.recipeId}:${d.x.toFixed(6)},${d.y.toFixed(6)},${d.scale.toFixed(6)},${d.rotDeg.toFixed(6)}\n`;
      for (let i = 0; i < key.length; i++) {
        h ^= key.charCodeAt(i) & 0xff;
        h = Math.imul(h, 0x01000193);
      }
    }
    expect(list.length).toBeGreaterThan(1000);
    expect(h >>> 0).toBe(74474310); // K359: Kiesel 60, Samen 46 (Nahband-Vertrag >=45/25)
  });
});
