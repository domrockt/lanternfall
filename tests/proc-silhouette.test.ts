// Tests für die Lane m11-assets-proc-silhouettes (K5): Rezept-Schema der 3
// korrigierten Prop-Rezepte (wolf/slime/crow) + Atlas-Zuschnitt bitgleich zum
// Muster der proc-anim-Lanes (Block-Gitter/Zell-Ursprünge exakt wie
// planAtlasBlocks/atlasCellOrigin in src/render3d/sprites.ts — die Quelle,
// die auch der Billboard-Bake und der Lane-Probe schneidet).
//
// Befund-Bezug (art-director Runde 1, m11-render3d-billboard-atlas):
// - wolf: Front/Back-Beinzuordnung (Front-Beine an Front-Position)
// - slime: Blob statt gerahmter Paneele (Schmiede-Prompt)
// - crow: Seitenreihen/Links-Rechts-Flügel (Flügel-Konvention)
import { describe, expect, it } from "vitest";
import {
  ATLAS_COLS,
  ATLAS_ROWS,
  CELL,
  atlasCellOrigin,
  planAtlasBlocks,
} from "../src/render3d/sprites";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
// @ts-ignore — dito
import { join, resolve } from "node:path";

const WORKDIR = resolve(new URL("..", import.meta.url).pathname);
const recipeOf = (typ: string) =>
  JSON.parse(
    readFileSync(join(WORKDIR, `assets/recipes/enemies/${typ}-prop.json`), "utf8"),
  ) as Record<string, unknown>;

const TYPES = ["wolf", "slime", "crow"] as const;
const recipes = Object.fromEntries(TYPES.map((t) => [t, recipeOf(t)]));

// --- Rezept-Schema (Schmiede-Vertrag, Muster m11-enemies-humanoid-16) --------

describe("Rezept-Schema wolf/slime/crow", () => {
  it("id/class/rig vorhanden, Schmiede-Felder px 512 / 8 dirs / frames / elev 35", () => {
    for (const t of TYPES) {
      const r = recipes[t];
      expect(r.id).toBe(t);
      expect(typeof r.class).toBe("string");
      expect(r.rig).toContain("none");
      expect(r.name).toBe(t); // Schmiede-Submit braucht name
      expect(typeof r.description).toBe("string");
      expect((r.description as string).length).toBeGreaterThan(80);
      expect(r.move).toBe("walk");
      expect(r.px).toBe(512);
      expect(r.dirs).toBe(8);
      expect(r.frames).toBe(8);
      expect(r.elev).toBe(35);
    }
  });

  it("triangleBudget gesetzt und Part-Schätzung innerhalb", () => {
    const TRI: Record<string, number> = { box: 12, cone: 12, cylinder: 24 };
    for (const t of TYPES) {
      const r = recipes[t] as { parts: { shape: string }[]; triangleBudget: number };
      const tri = r.parts.reduce((s, p) => s + (TRI[p.shape] ?? 0), 0);
      expect(tri).toBeLessThanOrEqual(r.triangleBudget);
      expect(r.triangleBudget).toBeLessThanOrEqual(1500); // MAX_PROP_TRIANGLES
    }
  });

  it("jeder Pivot trifft EXAKT einen Part — Beine/Schwanz per offset x/z bitgleich, Flügel per name+colorRole (Bake-Vertrag kindOf)", () => {
    for (const t of TYPES) {
      const r = recipes[t] as {
        parts: { offsetM: number[]; name?: string; colorRole: string }[];
        animation: { pivotsM?: Record<string, number[]> };
      };
      const pivots = r.animation.pivotsM ?? {};
      if (t === "slime") {
        expect(Object.keys(pivots).length).toBe(0); // Blob: prop-weites Squash/Stretch, keine Gelenke
        continue;
      }
      for (const [name, pv] of Object.entries(pivots)) {
        if (name.startsWith("wing")) {
          // Flügel sind bewusst vom Pivot nach AUßEN versetzt — Match über
          // name + colorRole ("Fluegel links/rechts"), wie in sprites.ts kindOf.
          const wing = r.parts.find((p) => p.name === name);
          expect(wing, `${t}: kein Part mit name ${name}`).toBeDefined();
          expect(wing!.colorRole.toLowerCase()).toContain("fluegel");
          expect(Math.abs(wing!.offsetM[0])).toBeGreaterThan(Math.abs(pv[0]));
        } else {
          const hits = r.parts.filter(
            (p) =>
              Math.abs(p.offsetM[0] - pv[0]) < 1e-6 &&
              Math.abs(p.offsetM[2] - pv[2]) < 1e-6,
          );
          expect(hits.length, `${t}: Pivot ${name} muss genau einen Part treffen`).toBe(1);
        }
      }
    }
  });

  it("animation: 4 Frames, Winkelspec deckt alle Pivots ab (slime: scalePulse je Frame)", () => {
    for (const t of TYPES) {
      const anim = (recipes[t] as { animation: Record<string, unknown> }).animation;
      expect(anim.frames).toBe(4);
      const pivots = Object.keys((anim.pivotsM as Record<string, number[]>) ?? {});
      if (pivots.length === 0) {
        const pulse = anim.scalePulse as { x: number; y: number }[] | undefined;
        expect(pulse, `${t}: weder Pivots noch scalePulse`).toBeDefined();
        expect(pulse!.length).toBe(4);
        continue;
      }
      const angleTables = (anim.legAnglesDeg ?? anim.wingAnglesDeg) as
        | Record<string, number>[]
        | undefined;
      expect(angleTables, `${t}: Winkelspec fehlt`).toBeDefined();
      expect(angleTables!.length).toBe(4);
      for (const frame of angleTables!) {
        for (const p of pivots) {
          expect(frame[p], `${t}: Frame-Winkel für ${p} fehlt`).toBeDefined();
        }
      }
    }
  });
});

// --- Befund-Korrekturen (art-director Runde 1) -------------------------------

describe("K1 wolf: Front/Back-Beinzuordnung", () => {
  const r = recipes.wolf as {
    parts: { offsetM: number[]; colorRole: string }[];
    animation: { pivotsM: Record<string, number[]> };
  };
  const legPart = (pivot: string) =>
    r.parts.find(
      (p) =>
        Math.abs(p.offsetM[0] - r.animation.pivotsM[pivot][0]) < 1e-6 &&
        Math.abs(p.offsetM[2] - r.animation.pivotsM[pivot][2]) < 1e-6,
    )!;

  it("Front-Beine an klarer Front-Position (z ≥ 0.28, vor Korpus-Mitte), Hint-Beine hinten (z ≤ -0.30)", () => {
    for (const front of ["frontLeft", "frontRight"]) {
      const z = r.animation.pivotsM[front][2];
      expect(z).toBeGreaterThanOrEqual(0.28);
      expect(legPart(front).colorRole).toContain("vor");
    }
    for (const hind of ["hindLeft", "hindRight"]) {
      const z = r.animation.pivotsM[hind][2];
      expect(z).toBeLessThanOrEqual(-0.3);
      expect(legPart(hind).colorRole).toContain("hinten");
    }
  });

  it("Diagonal-Gang: frontLeft+hindRight gegenphasig zu frontRight+hindLeft, Passing-Pose differenziert", () => {
    const frames = (r.animation as unknown as { legAnglesDeg: Record<string, number>[] }).legAnglesDeg;
    for (const f of frames) {
      expect(f.frontLeft).toBeCloseTo(f.hindRight);
      expect(f.frontRight).toBeCloseTo(f.hindLeft);
      expect(f.frontLeft).toBeCloseTo(-f.frontRight);
    }
    // Frames 0/2 volle Schwinge, Frames 1/3 Passing (±6°) — kein 2-Pose-Zyklus
    expect(Math.abs(frames[0].frontLeft)).toBeGreaterThan(Math.abs(frames[1].frontLeft));
    expect(frames[1].frontLeft).toBeCloseTo(-frames[3].frontLeft);
  });
});

describe("K2 slime: Blob-Lesbarkeit, kein Panel-Rahmen", () => {
  const r = recipes.slime as {
    parts: { colorRole: string; offsetM: number[]; sizeM: number[] }[];
    description: string;
    animation: { kind: string; scalePulse: { x: number; y: number }[] };
  };

  it("Schmiede-Prompt formuliert den Blob positiv und verbietet Panels/Rahmen explizit", () => {
    expect(r.description).toContain("blob");
    expect(r.description).toContain("no rectangular panels");
    expect(r.description).toContain("no framed or bordered shapes");
  });

  it("Gestufte Kuppel (3 Körper-Stufen, breiter als hoch) + 2 Glow-Augen, keine Box-/Kisten-Parts", () => {
    const eyes = r.parts.filter((p) => p.colorRole.startsWith("glow"));
    expect(eyes.length).toBe(2);
    const tiers = r.parts.filter((p) => !p.colorRole.startsWith("glow"));
    expect(tiers.length).toBe(3);
    // Sockel breiter als Kuppe (Stufen-Silhouette), Basis am Boden
    expect(tiers[0].sizeM[0]).toBeGreaterThan(tiers[2].sizeM[0]);
    for (const p of tiers) {
      expect(p.offsetM[0]).toBe(0); // zentriert — kein Paneel-Verbund
      expect(p.offsetM[1]).toBeGreaterThanOrEqual(0);
    }
  });

  it("Squash/Stretch prop-weit, Volumen approx. erhalten (x*y ≈ 1)", () => {
    expect(r.animation.kind).toBe("procSquashStretch");
    for (const pulse of r.animation.scalePulse) {
      expect(pulse.x * pulse.y).toBeGreaterThan(0.9);
      expect(pulse.x * pulse.y).toBeLessThan(1.1);
    }
  });
});

describe("K3 crow: Seitenreihen / Links-Rechts-Flügel", () => {
  const r = recipes.crow as {
    parts: { name?: string; colorRole: string }[];
    animation: {
      pivotsM: Record<string, number[]>;
      wingAnglesDeg: Record<string, number>[];
    };
  };

  it("Flügel-Pivots gespiegelt (links x<0, rechts x>0), Parts benannt", () => {
    expect(r.animation.pivotsM.wingLeft[0]).toBeLessThan(0);
    expect(r.animation.pivotsM.wingRight[0]).toBeGreaterThan(0);
    const named = r.parts.filter((p) => p.name === "wingLeft" || p.name === "wingRight");
    expect(named.length).toBe(2);
    expect(named.find((p) => p.name === "wingLeft")!.colorRole).toContain("links");
    expect(named.find((p) => p.name === "wingRight")!.colorRole).toContain("rechts");
  });

  it("SPIEGEL-Convention bitgleich je Frame (wingLeft = -wingRight) — Renderer negiert beide Seiten GLEICH", () => {
    for (const f of r.animation.wingAnglesDeg) {
      expect(f.wingLeft).toBeCloseTo(-f.wingRight);
    }
    // Volle Schwinge frame 0/2, Passing 1/3 — kein 2-Pose-Zyklus
    expect(Math.abs(r.animation.wingAnglesDeg[0].wingLeft)).toBeGreaterThan(
      Math.abs(r.animation.wingAnglesDeg[1].wingLeft),
    );
  });

  it("Rezept dokumentiert die Seitenreihen-Ordnung (Reihe 1 rechte Seite, Reihe 3 gespiegelt)", () => {
    const note = (r.animation as unknown as { note: string }).note;
    expect(note).toContain("beide Seiten GLEICH");
    expect(note).toContain("Reihe 3 ist die gespiegelte Reihe 1");
  });
});

// --- Atlas-Zuschnitt bitgleich zum Muster der proc-anim-Lanes ----------------

describe("Atlas-Zuschnitt (Block-Gitter + Zell-Ursprünge, 3 Klassen + 1 Mock)", () => {
  const plan = planAtlasBlocks(3, 1); // wolf/slime/crow real + 1 Mock-Fallback

  it("2 Blöcke pro Kante, Kante 768² (cell96-FIX, war 1024²), Mock-Block 3", () => {
    expect(plan.blocks).toBe(2);
    expect(plan.blockOf).toEqual([0, 1, 2]);
    expect(plan.mockBlock).toBe(3);
    expect(plan.blocks * CELL * ATLAS_COLS).toBe(768);
  });

  it("Zell-Ursprünge bitgleich: px = (blockX*4+frame)*96, py = (blockY*4+dir)*96 (cell96-FIX, war *128)", () => {
    // Exakte Erwartungswerte (bitgleich zum Muster der proc-anim-Lane-Bögen):
    expect(atlasCellOrigin(0, 0, 0, 2)).toEqual({ px: 0, py: 0 });
    expect(atlasCellOrigin(0, 3, 0, 2)).toEqual({ px: 288, py: 0 });
    expect(atlasCellOrigin(1, 0, 1, 2)).toEqual({ px: 384, py: 96 });
    expect(atlasCellOrigin(2, 2, 2, 2)).toEqual({ px: 192, py: 576 });
    expect(atlasCellOrigin(3, 3, 3, 2)).toEqual({ px: 672, py: 672 });
  });

  it("Kontakt-Bogen-Zuschnitt: 4 dirs × 4 frames je Block, alle Ursprünge im 768²-Atlas", () => {
    for (let block = 0; block < 4; block++) {
      for (let dir = 0; dir < ATLAS_ROWS; dir++) {
        for (let frame = 0; frame < ATLAS_COLS; frame++) {
          const o = atlasCellOrigin(block, frame, dir, plan.blocks);
          expect(o.px).toBeGreaterThanOrEqual(0);
          expect(o.px).toBeLessThan(768);
          expect(o.py).toBeGreaterThanOrEqual(0);
          expect(o.py).toBeLessThan(768);
        }
      }
    }
  });
});
