/**
 * tests/render3d-propsgltf-extras-tint.test.ts — Lane
 * m11-render3d-propsgltf-extras-tint (K2, Grafik-Todo 1.16).
 *
 * Der Extras-Pfad (Atlas-Kachel 4, moor-totholzast/moor-wurzel) bekommt in
 * `propsGltf.ts` einen eigenen Bronze-Tint + Kontaktbogen, weil `propZielTyp`
 * für diese Rezeptnamen `null` liefert (props.ts = fremder Claim, unangetastet).
 * Geprüft wird die reine Backe-Ebene (kein WebGL/Canvas):
 *   1) Bronze-Konstanten (Ziel-Korridor, Boost-Richtung) und „nur die 2 Keys"
 *      — alle anderen Requisiten bleiben bitgleich.
 *   2) Kontaktbogen: unterste frac der Höhe dunkler, Rest exakt Basis-Farbe;
 *      ohne `contactBow` alles bitgleich (Bestands-Typen).
 *   3) Backe-Vertrag unverändert: 6 Atlas-Meshes, 18 Tiles, ≤ 12 Draw-Calls,
 *      Atlas 4 trägt die 2 Extras, Belege-Tris der Extras unverändert.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  PROP_GLB_BINDINGS,
  EXTRA_BRONZE_EMISSIVE_INTENSITY,
  EXTRA_BRONZE_KEYS,
  EXTRA_BRONZE_ZIEL,
  EXTRA_KONTAKTBOGEN,
  PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK,
  atlasTileRect,
  bakePropInstances,
  extraBronzeEmissive,
  isExtrasOnlyGroup,
  propBakeColorLinear,
  propBakeGroups,
  propBakePlan,
} from "../src/render3d/propsGltf";
import { PROP_NIGHT_TINT, PROP_ZIEL_HOLZ } from "../src/render3d/props";

const atlasSizePx = 4096;

/** Schmale Test-Geometrie: Quader-Silhouette 1 m hoch (y 0..1), 8 Vertices. */
function testGeo(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.4, 1.0, 0.4, 1, 4, 1);
  g.translate(0, 0.5, 0); // Fuß bei y = 0 (wie der Backe-Pfad nach translate)
  return g;
}

function identityMatrix(): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(5, 2, 7);
}

describe("Bronze-Tint der 2 Kleindeko-Extras (K2)", () => {
  it("Ziel-Korridor ist die AD-Vorgabe #7a4a2a", () => {
    expect(EXTRA_BRONZE_ZIEL).toBe(0x7a4a2a);
    expect(EXTRA_BRONZE_ZIEL >> 16).toBe(0x7a); // R
    expect((EXTRA_BRONZE_ZIEL >> 8) & 0xff).toBe(0x4a); // G
    expect(EXTRA_BRONZE_ZIEL & 0xff).toBe(0x2a); // B
  });

  it("Ziel ist warm (r > g > b) und der Emissive-Term kompensiert das Exposure-Gate", () => {
    const r = (EXTRA_BRONZE_ZIEL >> 16) & 0xff;
    const g = (EXTRA_BRONZE_ZIEL >> 8) & 0xff;
    const b = EXTRA_BRONZE_ZIEL & 0xff;
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    // NIGHT_EXPOSURE 0,85 im Post-Gate (post.ts) → 1/0,85 ≈ 1,18.
    expect(EXTRA_BRONZE_EMISSIVE_INTENSITY).toBeGreaterThan(1.0);
    expect(EXTRA_BRONZE_EMISSIVE_INTENSITY).toBeLessThan(1.3);
  });

  it("nur die 2 Kleindeko-Extras bekommen den Emissive-Tint", () => {
    expect([...EXTRA_BRONZE_KEYS].sort()).toEqual(["moor-totholzast", "moor-wurzel"]);
    for (const key of EXTRA_BRONZE_KEYS) expect(extraBronzeEmissive(key)).toBe(EXTRA_BRONZE_ZIEL);
    for (const key of ["moor-baum-totholz", "moor-laternenpfahl", "ruinen-obelisk", "geroell-steine", "moor_mushroom", "ruin_wall"]) {
      expect(extraBronzeEmissive(key)).toBe(0x000000);
    }
  });

  it("Vertex-Color der Extras bleibt der Nacht-Tint (kein Callout-Glow im Albedo)", () => {
    // K3-Befund: ein Vertex-Boost erreicht den Bronze-Korridor NICHT (Post-Grade);
    // die Basis-Vertices bleiben unverändert, der Tint ist additiv (Emissive).
    const base = propBakeColorLinear(null, true);
    expect(base.r).toBeCloseTo(0.209, 2);
    expect(base.b).toBeCloseTo(0.319, 2);
    expect(base.b).toBeGreaterThan(base.r); // kühl wie bisher
    // Bestands-Farb-SSOT der Vorlauf-Lane bleibt unverändert.
    expect(PROP_NIGHT_TINT).toBe(0x7e8899);
    expect(PROP_ZIEL_HOLZ).toBe(0xb08868);
  });

  it("Emissive gilt NUR für eine extras-only Gruppe (kein Fremd-Prop leuchtet)", () => {
    expect(isExtrasOnlyGroup(["moor-totholzast", "moor-wurzel"])).toBe(true);
    expect(isExtrasOnlyGroup([])).toBe(false);
    expect(isExtrasOnlyGroup(["ruin_wall", "ruin_well"])).toBe(false);
    expect(isExtrasOnlyGroup(["moor-totholzast", "ruin_wall"])).toBe(false);
    expect(isExtrasOnlyGroup(["geroell-steine", "geroell-platte"])).toBe(false);
  });
});

describe("Kontaktbogen am Fuß (K2)", () => {
  it("ohne contactBow bleibt die Vertex-Color bitgleich (Bestands-Typen)", () => {
    const color = { r: 1.2, g: 0.8, b: 0.4 };
    const out = bakePropInstances({
      geo: testGeo(), matrices: [identityMatrix()], uvRect: atlasTileRect(0), atlasSizePx, color,
    });
    const col = out.getAttribute("color") as THREE.BufferAttribute;
    for (let i = 0; i < col.count; i++) {
      expect(col.getX(i)).toBeCloseTo(color.r, 7);
      expect(col.getY(i)).toBeCloseTo(color.g, 7);
      expect(col.getZ(i)).toBeCloseTo(color.b, 7);
    }
  });

  it("unterste frac der Höhe ist dunkler, Rest exakt Basis", () => {
    const color = { r: 2.0, g: 1.0, b: 0.6 };
    const geo = testGeo();
    geo.computeBoundingBox();
    const maxY = geo.boundingBox!.max.y;
    const out = bakePropInstances({
      geo, matrices: [identityMatrix()], uvRect: atlasTileRect(0), atlasSizePx, color,
      contactBow: EXTRA_KONTAKTBOGEN,
    });
    const pos = out.getAttribute("position") as THREE.BufferAttribute;
    const col = out.getAttribute("color") as THREE.BufferAttribute;
    const baseY = 2; // Instanz-Translation y
    let bowVerts = 0;
    let bodyVerts = 0;
    for (let i = 0; i < col.count; i++) {
      const localY = pos.getY(i) - baseY;
      if (localY <= maxY * EXTRA_KONTAKTBOGEN.frac + 1e-6) {
        bowVerts++;
        expect(col.getX(i)).toBeCloseTo(color.r * EXTRA_KONTAKTBOGEN.factor, 6);
        expect(col.getY(i)).toBeCloseTo(color.g * EXTRA_KONTAKTBOGEN.factor, 6);
        expect(col.getZ(i)).toBeCloseTo(color.b * EXTRA_KONTAKTBOGEN.factor, 6);
      } else {
        bodyVerts++;
        expect(col.getX(i)).toBeCloseTo(color.r, 6);
      }
    }
    expect(bowVerts).toBeGreaterThan(0);
    expect(bodyVerts).toBeGreaterThan(0);
    expect(EXTRA_KONTAKTBOGEN.factor).toBeLessThan(0.75); // sichtbar dunkler
    expect(EXTRA_KONTAKTBOGEN.frac).toBeGreaterThan(0.05);
    expect(EXTRA_KONTAKTBOGEN.frac).toBeLessThan(0.25);
  });
});

/**
 * Reale Backe-Auswahl: alle Bindungen MIT eigenen Worldgen-Instanzen. Die
 * moor_geroell_*-Bindungen haben keine eigenen Instanzen (ihre Instanzen
 * hängen am Wandfuß-Extra-Pfad) und werden vom Browser-Pfad übersprungen
 * (propsGltf K1/w2, `propBakePlan(keysWithInstances)`).
 */
function realKeysWithInstances(): Set<string> {
  return new Set(Object.keys(PROP_GLB_BINDINGS).filter((k) => !k.startsWith("moor_geroell_")));
}

describe("Backe-Vertrag unverändert (kein neuer Draw, kein neues Tile)", () => {
  it("6 Atlas-Meshes, 18 Tiles, ≤ 12 Draw-Calls inkl. Pilz/Fallback/Sil", () => {
    const plan = propBakePlan(realKeysWithInstances());
    const groups = propBakeGroups(plan);
    expect(groups.length).toBe(6);
    expect(plan.length).toBe(18);
    expect(groups.length + 3).toBeLessThanOrEqual(12);
    expect(PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK).toBe(5000);
  });

  it("Atlas 4 trägt die 2 Kleindeko-Extras (Solid-Gruppe)", () => {
    const plan = propBakePlan(realKeysWithInstances());
    const idxAst = plan.findIndex((e) => e.key === "moor-totholzast");
    const idxWurzel = plan.findIndex((e) => e.key === "moor-wurzel");
    expect(idxAst).toBeGreaterThanOrEqual(0);
    expect(idxWurzel).toBeGreaterThanOrEqual(0);
    expect(atlasTileRect(idxAst).atlas).toBe(4);
    expect(atlasTileRect(idxWurzel).atlas).toBe(4);
    expect(plan[idxAst].shadow).toBe(false);
    expect(plan[idxWurzel].shadow).toBe(false);
    const g4 = propBakeGroups(plan).find((g) => g.atlas === 4);
    expect(g4?.shadow).toBe(false);
    expect(g4?.keys.sort()).toEqual(["moor-totholzast", "moor-wurzel"]);
  });
});
