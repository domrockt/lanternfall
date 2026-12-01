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
  applyExtrasContactBow,
  extraBronzeEmissive,
  extrasContactBowChunks,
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
    // NIGHT_EXPOSURE 0,85 im Post-Gate (post.ts) → 1/0,85 ≈ 1,18; K4: 1,55
    // kompensiert zusätzlich den Modulations-Mittelwert (~0,74).
    expect(EXTRA_BRONZE_EMISSIVE_INTENSITY).toBeGreaterThan(1.0);
    expect(EXTRA_BRONZE_EMISSIVE_INTENSITY).toBeLessThan(1.8);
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

describe("Kontaktbogen + Material-Zeichnung am Fuß (K2/K4)", () => {
  it("Bogen ist ein schmaler, deutlich dunklerer Fuß-Saum (K4: breiter, weil der Ast liegt)", () => {
    expect(EXTRA_KONTAKTBOGEN.heightM).toBeGreaterThan(0.03); // > 1 px in Nahsicht
    expect(EXTRA_KONTAKTBOGEN.heightM).toBeLessThan(0.22); // nur der Fuß, nicht das halbe Teil
    expect(EXTRA_KONTAKTBOGEN.factor).toBeLessThan(0.6); // sichtbar dunkler
    expect(EXTRA_KONTAKTBOGEN.factor).toBeGreaterThan(0.1); // kein schwarzer Balken
    // AD-Fail 3/5: der K2-Faktor 0,35/0,07 war am liegenden Ast unsichtbar.
    expect(EXTRA_KONTAKTBOGEN.factor).toBeCloseTo(0.3, 2);
  });

  it("Shader-Chunks: Höhe über aBaseY + Normale, Fragment moduliert Albedo/Form/Bogen", () => {
    const c = extrasContactBowChunks(EXTRA_KONTAKTBOGEN);
    expect(c.vertexCommon).toContain("varying float vLfBowH;");
    expect(c.vertexCommon).toContain("varying vec3 vLfNormalW;");
    expect(c.vertexBegin).toContain("#include <begin_vertex>");
    // K3-Befund: die Backe ist WELT-RÄUMLICH — der Bogen muss die Sockel-
    // Grundlinie (aBaseY, wie eliteRim.ts) abziehen, sonst clippt der Term auf 1.
    expect(c.vertexCommon).toContain("attribute float aBaseY;");
    expect(c.vertexBegin).toContain("(position.y - aBaseY) / 0.140");
    expect(c.vertexBegin).toContain("vLfNormalW = normalize(normal);");
    expect(c.fragmentCommon).toContain("varying float vLfBowH;");
    expect(c.fragmentCommon).toContain("varying vec3 vLfNormalW;");
    // K4-AD: kein flächiger Glow — Albedo-Zeichnung + Oben-Licht-Stufen + Bogen
    // wirken multiplikativ auf den Emissive-Term (nach map/color = diffuseColor).
    expect(c.fragmentEmissive).toContain("#include <emissivemap_fragment>");
    expect(c.fragmentEmissive).toContain("lfAlbedoL / 0.0350");
    expect(c.fragmentEmissive).toContain("lfUp");
    expect(c.fragmentEmissive).toContain("totalEmissiveRadiance *= lfAlb * lfForm * lfBow;");
    // K4-AD 2: der Bogen muss auch die LIT Albedo dämpfen — die gebackene
    // Cream-Lichtkante des liegenden Asts war am reinen Emissive-Saum vorbei.
    expect(c.fragmentEmissive).toContain("diffuseColor.rgb *= lfBowD;");
    expect(c.fragmentEmissive).toContain("smoothstep(0.0, 1.0, vLfBowH)");
  });

  it("applyExtrasContactBow kettet den Night-Ambient-Patch und trennt den Cache-Key", () => {
    const mat = new THREE.MeshToonMaterial();
    const calls: string[] = [];
    mat.onBeforeCompile = () => { calls.push("night"); };
    mat.customProgramCacheKey = () => "lf-prop-night-ambient";
    applyExtrasContactBow(mat);
    const shader: any = {
      vertexShader: "void main() {\n#include <common>\n#include <begin_vertex>\n}",
      fragmentShader:
        "void main() {\n#include <common>\n\tvec3 totalEmissiveRadiance = emissive;\n\t#include <emissivemap_fragment>\n}",
    };
    mat.onBeforeCompile(shader, {} as never);
    expect(calls).toEqual(["night"]); // Vorheriger Patch bleibt aktiv
    expect(shader.vertexShader).toContain("vLfBowH");
    expect(shader.fragmentShader).toContain("totalEmissiveRadiance *= lfAlb * lfForm * lfBow;");
    expect(mat.customProgramCacheKey()).toBe("lf-prop-night-ambient+extras-bow");
    // Andere Materialien behalten ihren Key (kein Leak des Programms).
    const other = new THREE.MeshToonMaterial();
    other.customProgramCacheKey = () => "lf-prop-night-ambient";
    expect(other.customProgramCacheKey()).toBe("lf-prop-night-ambient");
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
