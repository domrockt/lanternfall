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
  it("markDecalSeamAlpha markiert genau den 1-Texel-Ring, Alpha 128, ohne Kaskade", async () => {
    const { markDecalSeamAlpha } = await import("../src/render3d/details");
    // 4x4-Block bei (2,2)..(5,5) in einer 8x8-Zelle (Zellrand 0/7 ist leer).
    const d = grid(8, 8, (x, y) => x >= 2 && x <= 5 && y >= 2 && y <= 5);
    const n = markDecalSeamAlpha(d, 8, 8, 8, [0]);
    // Umfang des 4x4-Blocks = 12 (kein Kaskadieren in den 2x2-Kern)
    expect(n).toBe(12);
    expect(alphaAt(d, 8, 2, 2)).toBe(128); // Ecke = Rand
    expect(alphaAt(d, 8, 3, 2)).toBe(128); // Kante = Rand
    expect(alphaAt(d, 8, 3, 3)).toBe(255); // Kern bleibt deckend
    expect(alphaAt(d, 8, 4, 4)).toBe(255);
    expect(alphaAt(d, 8, 0, 0)).toBe(0); // leer bleibt leer
    // Idempotent gegen Doppelaufruf (Snapshot, kein Kaskadieren)
    const d2 = grid(8, 8, (x, y) => x >= 2 && x <= 5 && y >= 2 && y <= 5);
    markDecalSeamAlpha(d2, 8, 8, 8, [0]);
    const d3 = Uint8Array.from(d2);
    markDecalSeamAlpha(d2, 8, 8, 8, [0]);
    expect(Array.from(d2)).toEqual(Array.from(d3));
  });

  it("Saum-Maske = Teil-Deckung (<0,98); Rand-Texel (0,502) und Grund (0) in, Vollton nicht", async () => {
    const { decalSeamMask, DECAL_SEAM_COV_T } = await import("../src/render3d/details");
    expect(DECAL_SEAM_COV_T).toBe(0.98);
    expect(decalSeamMask(128 / 255)).toBe(true); // markierter Rand-Texel
    expect(decalSeamMask(0.5)).toBe(true); // mip-gefiltertes Silhouettenband
    expect(decalSeamMask(1)).toBe(false); // deckendes Inneres
  });

  it("2-Stufen-Dither: genau zwei Stufen, beide im Zwischenband der Display-Luma", async () => {
    const { decalSeamTone, DECAL_SEAM_TONE_A, DECAL_SEAM_TONE_B } = await import("../src/render3d/details");
    const t00 = decalSeamTone(10, 10);
    const t01 = decalSeamTone(10, 11);
    expect(t01).not.toBe(t00); // Nachbarpixel = andere Stufe
    expect(decalSeamTone(11, 11)).toBe(t00); // Paritaet (screen-fix, 2x2-Checker)
    expect(new Set([t00, t01])).toEqual(new Set([DECAL_SEAM_TONE_A, DECAL_SEAM_TONE_B]));
    // Display-Luma = linear^(1/2,2) (Post-Encode): beide Stufen MUESSEN zwischen
    // Decal-Ton und Grund liegen, sonst zaehlt die Kante weiter als "binaer".
    for (const tone of [DECAL_SEAM_TONE_A, DECAL_SEAM_TONE_B]) {
      const display = Math.pow(tone, 1 / 2.2);
      expect(display).toBeGreaterThanOrEqual(0.25);
      expect(display).toBeLessThanOrEqual(0.8);
    }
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
    const { DETAIL_FRAG, DECAL_SEAM_COV_T } = await import("../src/render3d/details");
    expect(DETAIL_FRAG).toContain(`1.0 - step(${DECAL_SEAM_COV_T.toFixed(2)}, c.a)`);
    expect(DETAIL_FRAG).toContain("mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0)");
    expect(DETAIL_FRAG).toContain("float seamOn = seamMask * nearBand * step(0.5, uFlat) * (1.0 - isMush);");
    expect(DETAIL_FRAG).toContain("lit *= mix(1.0, seamTone, seamOn);");
    // Der Saum greift NICHT auf Zeit/Rauschen zu (kein Flimmern):
    const seamBlock = DETAIL_FRAG.slice(DETAIL_FRAG.indexOf("float seamMask"), DETAIL_FRAG.indexOf("gl_FragColor"));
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

  it("flache Instanzen tragen Formvarianz (Breite kann gespiegelt sein, Hoehe gestreut)", async () => {
    const { DetailLayer } = await import("../src/render3d/details");
    const layer = new DetailLayer();
    const flat = layer.group.children.find(
      (c) => ((c as THREE.Mesh).material as THREE.ShaderMaterial)?.uniforms?.uFlat?.value === 1,
    ) as THREE.Mesh;
    const pos = flat.geometry.getAttribute("iPos") as THREE.InstancedBufferAttribute;
    let mirrored = 0;
    for (let i = 0; i < pos.count; i++) if (pos.array[i * 4 + 3] < 0) mirrored++;
    expect(pos.count).toBeGreaterThan(1000);
    expect(mirrored).toBeGreaterThan(pos.count * 0.3); // ~50 % gespiegelt
    expect(mirrored).toBeLessThan(pos.count * 0.7);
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
    expect(h >>> 0).toBe(2762315645); // eingefroren 2026-12-02, Platzierung unveraendert
  });
});
