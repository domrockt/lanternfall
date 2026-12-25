/**
 * Tests für die Prop-Rezepte der Quadrupeden-Folgelane W2: spider (Grabspinne)
 * + centipede (Knochenläufer) — Abschluss der Quadrupeden-Klasse der Nicht-
 * Humanoide (m11-proc-anim-quadrupede-w2). 8-Bein-Silhouette als 4 gegenphasige
 * Beinpaare bzw. Segment-Kette mit gegenphasigem Segment-Bob, jeweils OHNE Rig.
 * Rezepte: assets/recipes/enemies/{spider,centipede}-prop.json
 * Muster/Konstanten (nur gelesen): assets/world/prop-set.ts, tests/wolf-proc.test.ts
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_PROP_TRIANGLES, MAX_TREE_TRIANGLES, SHADOW_HEIGHT_M } from "../assets/world/prop-set";
import { C, PAL } from "../src/palette";

/** Dreiecksschätzung wie in prop-set/forgeNotes: Box 12, Kegel 6-Seg 12, Zylinder 6-Seg 24. */
const TRI_PER_SHAPE: Record<string, number> = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 };

interface PropPart {
  shape: string;
  sizeM: [number, number, number];
  offsetM: [number, number, number];
  colorRole: string;
  tiltZDeg?: number;
  bobScale?: number;
}
interface PropRecipe {
  id: string;
  class: string;
  rig: string;
  triangleBudget: number;
  heightM: number;
  castsShadow: boolean;
  texelDensity: number;
  parts: PropPart[];
  animation: {
    kind: string;
    note: string;
    frames: number;
    walkM: {
      fps: number;
      swingDeg: number;
      passingDeg: number;
      bodyBobM: number[];
      legAnglesDeg: Record<string, number>[];
    };
    legPhase: Record<string, number>;
    pivotsM: Record<string, [number, number, number]>;
    segmentBobScale?: number[];
  };
}

function loadRecipe(file: string): PropRecipe {
  // @ts-ignore — s. o.
  return JSON.parse(readFileSync(new URL(`../assets/recipes/enemies/${file}`, import.meta.url), "utf8")) as PropRecipe;
}

const spider = loadRecipe("spider-prop.json");
const centipede = loadRecipe("centipede-prop.json");

function expectPropRules(r: PropRecipe) {
  it(`${r.id}: lädt und beschreibt ein Quadruped als Prop-Rezept ohne Rig`, () => {
    expect(r.class).toBe("quadruped");
    expect(r.rig).toContain("none");
    expect(r.parts.length).toBeGreaterThanOrEqual(10);
    // Klassenkennung: Glow-Augen + Kopf/Kopf-Region
    expect(r.parts.filter((p) => /glow \(Auge/.test(p.colorRole)).length).toBeGreaterThanOrEqual(2);
    expect(r.parts.some((p) => /Kopf/.test(p.colorRole))).toBe(true);
  });

  it(`${r.id}: hält das Dreiecksbudget (≤ 1500, Schätzung aus den Parts)`, () => {
    expect(r.triangleBudget).toBeLessThanOrEqual(1500);
    expect(r.triangleBudget).toBeLessThanOrEqual(MAX_PROP_TRIANGLES);
    expect(r.triangleBudget).toBeLessThanOrEqual(MAX_TREE_TRIANGLES);
    const triSum = r.parts.reduce((sum, p) => sum + (TRI_PER_SHAPE[p.shape] ?? 0), 0);
    expect(triSum).toBeLessThanOrEqual(r.triangleBudget);
  });

  it(`${r.id}: erfüllt die prop-set-Regeln (Schatten passend zur Höhe, 32 Texel/m, Palettenrollen)`, () => {
    expect(r.texelDensity).toBe(32);
    // castsShadow passend: genau dann, wenn heightM über der Schatten-Schwelle.
    expect(r.castsShadow).toBe(r.heightM > SHADOW_HEIGHT_M);
    for (const p of r.parts) {
      const role = p.colorRole.split(/[\s(]/)[0] as keyof typeof C;
      expect(C[role]).toBeDefined(); // Rolle muss in src/palette.ts existieren
      expect(PAL[C[role]]).toBeDefined();
    }
  });

  it(`${r.id}: hat 4 Frames mit gültigen Winkeln für alle Pivots (walkM/legPhase)`, () => {
    const anim = r.animation;
    expect(anim.kind).toBe("procWalkQuadruped");
    expect(anim.frames).toBe(4);
    expect(anim.walkM.fps).toBeGreaterThan(0);
    const legs = Object.keys(anim.pivotsM);
    expect(legs.length).toBeGreaterThanOrEqual(4);
    expect(anim.walkM.legAnglesDeg).toHaveLength(4);
    expect(anim.walkM.bodyBobM).toHaveLength(4);
    for (const frame of anim.walkM.legAnglesDeg) {
      for (const leg of legs) {
        expect(typeof frame[leg]).toBe("number");
        expect(Math.abs(frame[leg]!)).toBeLessThanOrEqual(anim.walkM.swingDeg);
      }
    }
    // legPhase deckt dieselben Beine ab wie pivotsM
    expect(Object.keys(anim.legPhase).sort()).toEqual([...legs].sort());
  });

  it(`${r.id}: volle Schwinge auf Frame 0/2, Passing-Pose (0, Schwinge) auf Frame 1/3`, () => {
    const walk = r.animation.walkM;
    const first = Object.keys(r.animation.pivotsM)[0]!;
    for (const f of [0, 2]) expect(Math.abs(walk.legAnglesDeg[f]![first]!)).toBe(walk.swingDeg);
    for (const f of [1, 3]) {
      expect(Math.abs(walk.legAnglesDeg[f]![first]!)).toBeLessThan(walk.swingDeg);
      expect(Math.abs(walk.legAnglesDeg[f]![first]!)).toBeGreaterThan(0);
    }
  });

  it(`${r.id}: Bob auf den Stance-Frames (alternier über den Zyklus)`, () => {
    const bob = r.animation.walkM.bodyBobM;
    expect(bob[0]).toBe(bob[2]);
    expect(bob[0]).not.toBe(bob[1]);
    expect(bob[0]!).toBeGreaterThan(0);
  });

  it(`${r.id}: Bein-Pivots sitzen an den Bein-Parts (x/z-Versatz je Bein)`, () => {
    for (const [leg, pivot] of Object.entries(r.animation.pivotsM)) {
      const match = r.parts.find(
        (p) => Math.abs(p.offsetM[0] - pivot[0]) < 1e-6 && Math.abs(p.offsetM[2] - pivot[2]) < 1e-6,
      );
      expect(match, `Pivot ${leg}`).toBeDefined(); // Renderer matcht Beine über den Pivot-Versatz
    }
  });
}

describe("spider-prop Rezept (Quadruped 5: Grabspinne, swarm/tier 2 — 8 Beine)", () => {
  it("ist die Grabspinne aus src/data/enemies.ts", () => {
    expect(spider.id).toBe("spider");
  });
  expectPropRules(spider);

  it("hat 8 Bein-Parts als 4 Beinpaare mit Rest-Splay nach außen", () => {
    const legs = spider.parts.filter((p) => /Beinpaar/.test(p.colorRole));
    expect(legs.length).toBe(8);
    expect(Object.keys(spider.animation.pivotsM).length).toBe(8);
    for (const leg of legs) {
      expect(leg.tiltZDeg).toBeDefined();
      // Splay zeigt nach außen: links negativ (x < 0), rechts positiv (x > 0)
      expect(leg.tiltZDeg! * Math.sign(leg.offsetM[0])).toBeGreaterThan(0);
    }
  });

  it("hat 4 Glow-Augen in zwei Reihen, frei von der Cheliceren-Box (bog_rat-Lehre)", () => {
    const eyes = spider.parts.filter((p) => /glow \(Auge/.test(p.colorRole));
    expect(eyes.length).toBe(4);
    const jaw = spider.parts.find((p) => /Cheliceren/.test(p.colorRole))!;
    for (const eye of eyes) {
      // kein Schnitt: Auge komplett über dem Kiefer-Top oder davor/dahinter
      const above = eye.offsetM[1] - eye.sizeM[1] / 2 >= jaw.offsetM[1] + jaw.sizeM[1] / 2;
      const inFront = eye.offsetM[2] - eye.sizeM[2] / 2 >= jaw.offsetM[2] + jaw.sizeM[2] / 2;
      const behind = eye.offsetM[2] + eye.sizeM[2] / 2 <= jaw.offsetM[2] - jaw.sizeM[2] / 2;
      expect(above || inFront || behind, `Auge ${eye.colorRole} schneidet Cheliceren`).toBe(true);
    }
  });

  it("fährt den Tetrupod-Gang: Beinpaare gegenphasig, Segmente alternierend", () => {
    const walk = spider.animation.walkM;
    for (let f = 0; f < 4; f++) {
      const a = walk.legAnglesDeg[f]!;
      for (const seg of [1, 2, 3, 4]) {
        // Beinpaar = links+rechts eines Segments: gegenphasig
        expect(a[`legSeg${seg}Left`]).toBeCloseTo(-a[`legSeg${seg}Right`]!);
      }
      // Alternierende Tetrapod-Phasen entlang des Körpers: 1+3 gegen 2+4 (je Seite)
      expect(a.legSeg1Left).toBe(a.legSeg3Left);
      expect(a.legSeg2Left).toBe(a.legSeg4Left);
      expect(a.legSeg1Left).toBeCloseTo(-a.legSeg2Left!);
    }
    // legPhase kodiert dieselben zwei Phasengruppen
    for (const seg of [1, 2, 3, 4]) {
      expect(spider.animation.legPhase[`legSeg${seg}Left`]).not.toBe(spider.animation.legPhase[`legSeg${seg}Right`]);
      expect(spider.animation.legPhase[`legSeg1Left`]).toBe(spider.animation.legPhase[`legSeg3Left`]);
    }
  });
});

describe("centipede-prop Rezept (Quadruped 6: Knochenläufer, charger/tier 4 — Segment-Kette)", () => {
  it("ist der Knochenläufer aus src/data/enemies.ts", () => {
    expect(centipede.id).toBe("centipede");
  });
  expectPropRules(centipede);

  it("hat eine Segment-Kette aus 5-7 Segmenten + Kopf, lang/niedrig", () => {
    const segments = centipede.parts.filter((p) => /Segment \d/.test(p.colorRole) && !/Stummelfuss/.test(p.colorRole));
    expect(segments.length).toBeGreaterThanOrEqual(5);
    expect(segments.length).toBeLessThanOrEqual(7);
    expect(centipede.parts.some((p) => /Kopf/.test(p.colorRole))).toBe(true);
    // lang/niedrig: Kette deutlich länger als hoch (Gegenentwurf zur Grabspinne)
    const zs = centipede.parts.map((p) => p.offsetM[2] + Math.sign(p.offsetM[2] || 1) * p.sizeM[2] / 2);
    const length = Math.max(...zs) - Math.min(...zs);
    expect(length).toBeGreaterThan(4 * centipede.heightM);
  });

  it("hat 4 echte Bein-Parts im Diagonal-Gang wie die Klasse", () => {
    const legs = centipede.parts.filter((p) => /^bone \(Bein /.test(p.colorRole));
    expect(legs.length).toBe(4);
    const walk = centipede.animation.walkM;
    for (let f = 0; f < 4; f++) {
      const a = walk.legAnglesDeg[f]!;
      // Diagonalpaare FL+HR gegen FR+HL (Klassen-Gang wie wolf/bog_rat/toad)
      expect(a.frontLeft).toBe(a.hindRight);
      expect(a.frontRight).toBe(a.hindLeft);
      expect(a.frontLeft).toBeCloseTo(-a.frontRight!);
    }
  });

  it("wellt die Kette: Segment-Bob gegenphasig zur Kopf-Phase und gedempft", () => {
    const scales = centipede.animation.segmentBobScale!;
    const segCount = centipede.parts.filter((p) => /Segment \d/.test(p.colorRole) && !/Stummelfuss/.test(p.colorRole)).length;
    expect(scales).toHaveLength(segCount + 1); // Kopf + Segmente
    expect(scales[0]).toBe(1); // Kopf führt
    for (let i = 1; i < scales.length; i++) {
      expect(Math.sign(scales[i]!)).not.toBe(Math.sign(scales[i - 1]!)); // gegenphasig
      expect(Math.abs(scales[i]!)).toBeLessThan(Math.abs(scales[i - 1]!)); // zur Schwanzspitze gedempft
    }
    // Parts tragen die Kopf-Phase über bobScale (Auge/Fuehler folgen dem Kopf)
    expect(centipede.parts.find((p) => /glow \(Auge/.test(p.colorRole))!.bobScale).toBe(1);
  });
});

describe("spider ≠ centipede (erkennbar unterschiedliche Typen)", () => {
  it("unterscheiden sich in Proportionen, Rhythmus und Farbrollen", () => {
    expect(spider.heightM).not.toBe(centipede.heightM);
    expect(spider.animation.walkM.fps).not.toBe(centipede.animation.walkM.fps); // 9 vs 11
    expect(spider.animation.walkM.swingDeg).not.toBe(centipede.animation.walkM.swingDeg); // 20 vs 24
    expect(spider.triangleBudget).not.toBe(centipede.triangleBudget);
    const roles = (r: PropRecipe) => new Set(r.parts.map((p) => p.colorRole.split(/[\s(]/)[0]));
    const spiderRoles = roles(spider);
    const centRoles = roles(centipede);
    expect([...spiderRoles].filter((x) => centRoles.has(x)).length).toBeLessThanOrEqual(1); // nur glow geteilt
  });
});
