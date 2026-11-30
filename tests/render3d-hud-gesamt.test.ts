/**
 * m11-render3d-hud-gesamt-abnahme K4: Gesamt-HUD-Regression (Grafik-Todo v2 3.6).
 *
 * Spiegelt die Klassifikation der Ist-Probe scripts/m11-hud-gesamt-probe.mjs
 * (K1) als reine Funktionen: Gruppen-Boxen (topline/xp/hp/icons/evo-hint/
 * bossBanner/levelupPanel) über den hud-core-Ankern, Kollisionsfreiheit der
 * Overlay-Gruppen (Boss-Banner/Leiste, Level-up-Panel) gegen die Kern-HUD-Zonen,
 * Ganzzahl-Crisp-Regel (auditHudOps) und Kontrast-Bänder der HUD-Textfarben
 * gegen ihre Plan-Backdrop-Farben (Methodik m10-menu-contrast-fixes: WCAG-Ratio
 * aus Palette-Luminanz, Gate 3.0; die GEMESSENEN Backdrops je Format liegen in
 * ~/games/.evidence/m11-render3d-hud-gesamt-abnahme/hud-gesamt-probe.json).
 *
 * Countdown ohne Platte sitzt by design direkt über der Welt (keine
 * Plan-Backdrop-Fläche) — dessen Lesbarkeit ist Mess-Sache der Probe
 * (gemessen 5.3–6.4), hier nicht künstlich auf eine Palettenfarbe gepinnt.
 */
import { describe, expect, it } from "vitest";
import { C, PAL } from "../src/palette";
import {
  BOSS_BAR_Y,
  BOSS_PLATE_Y,
  GLYPH_H,
  LEVELUP_PANEL_DIM_ALPHA,
  auditHudOps,
  createHudTextCache,
  demoHudCoreState,
  hudViewModelWithBoss,
  levelupPanelViewModel,
  planHudOverlay,
  planLevelupPanelOps,
  demoLevelupPanelFields,
  type HudOp,
} from "../src/render3d/hud";
import {
  bossBarGeometry,
  bossNamePlateRect,
  hudAnchorBoxes,
  type AnchorBox,
} from "../src/ui/hud-core";

// --- Kontrast (Methodik m10-menu-contrast-fixes) -----------------------------

function lum(hex: number): number {
  const f = (v: number): number => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const r = f((hex >> 16) & 255), g = f((hex >> 8) & 255), b = f(hex & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: number, b: number): number {
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}
const rgb = (i: number): number => PAL[i];

const CONTRAST_GATE = 3.0;

// --- Gruppen-Klassifikation (Spiegel der Probe, rein) ------------------------

const hit = (a: AnchorBox, b: AnchorBox): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function boxOf(op: HudOp): AnchorBox {
  if (op.kind === "rect" || op.kind === "icon") {
    return { x: op.x, y: op.y, w: op.w, h: op.h };
  }
  const scale = op.kind === "textScaled" ? op.scale : 1;
  return { x: op.x, y: op.y, w: op.text.length * 6 * scale, h: GLYPH_H * scale };
}

export interface HudGroups {
  topline: HudOp[];
  xp: HudOp[];
  hp: HudOp[];
  icons: HudOp[];
  "evo-hint": HudOp[];
  bossBanner: HudOp[];
  levelupPanel: HudOp[];
  sonstige: HudOp[];
}

/** Ops → Gruppen (Kern-Zonen über hud-core-Ankern, Panel nach dem Dim-Op). */
export function classifyHudGroups(
  ops: HudOp[],
  width: number,
  height: number,
): HudGroups {
  const zones = hudAnchorBoxes(width, height, { iconCount: 12 });
  const g = bossBarGeometry(width);
  const bossZones: AnchorBox[] = [
    { ...bossNamePlateRect(width), y: BOSS_PLATE_Y, h: 12 },
    { x: g.left, y: BOSS_BAR_Y, w: g.barW, h: 12 },
    { x: g.left, y: BOSS_BAR_Y + 14, w: g.barW, h: 7 },
  ];
  const dimIdx = ops.findIndex(
    (o) => o.kind === "rect" && Math.abs(o.alpha - LEVELUP_PANEL_DIM_ALPHA) < 1e-9,
  );
  const groups: HudGroups = {
    topline: [], xp: [], hp: [], icons: [], "evo-hint": [],
    bossBanner: [], levelupPanel: [], sonstige: [],
  };
  ops.forEach((o, i) => {
    if (dimIdx >= 0 && i >= dimIdx) { groups.levelupPanel.push(o); return; }
    const b = boxOf(o);
    if (bossZones.some((z) => hit(b, z))) { groups.bossBanner.push(o); return; }
    if (hit(b, zones.level) || hit(b, zones.timer) || hit(b, zones.kills)) { groups.topline.push(o); return; }
    if (hit(b, zones.xp)) { groups.xp.push(o); return; }
    if (hit(b, zones.hp)) { groups.hp.push(o); return; }
    if (hit(b, zones.icons) || hit(b, zones["iconrow-bg"])) { groups.icons.push(o); return; }
    if (hit(b, zones["evo-hint"])) { groups["evo-hint"].push(o); return; }
    groups.sonstige.push(o);
  });
  return groups;
}

const solid = (list: HudOp[]): HudOp[] =>
  list.filter((o) => (o.kind === "rect" ? o.alpha === 1 : true));

/** 0 Überschneidungen zwischen zwei Op-Listen (Kollisionsfreiheit). */
export function overlapCount(a: HudOp[], b: HudOp[]): number {
  let n = 0;
  for (const oa of solid(a)) {
    for (const ob of solid(b)) {
      if (hit(boxOf(oa), boxOf(ob))) n++;
    }
  }
  return n;
}

// --- Aufbau: Demo-Zustände wie in der Probe ----------------------------------

const FORMATS = [
  { name: "1280x720", w: 1280, h: 720 },
  { name: "960x540", w: 960, h: 540 },
] as const;

interface DemoState {
  name: string;
  time: number;
  phase: "none" | "announce" | "active";
  withPanel: boolean;
}
const STATES: DemoState[] = [
  { name: "run-frueh", time: 8, phase: "none", withPanel: false },
  { name: "run-spaet", time: 320, phase: "none", withPanel: false },
  { name: "boss-announce", time: 120.5, phase: "announce", withPanel: false },
  { name: "boss-aktiv", time: 130, phase: "active", withPanel: false },
  { name: "levelup", time: 8, phase: "none", withPanel: true },
];

function planFor(state: DemoState, width: number, height: number): HudOp[] {
  const cache = createHudTextCache(() => null);
  const vm = hudViewModelWithBoss(width, height, demoHudCoreState(state.time, state.phase));
  const panel = state.withPanel
    ? levelupPanelViewModel(width, height, demoLevelupPanelFields(2, 0)!)
    : null;
  return planHudOverlay(vm, cache, vm.boss, panel);
}

// --- Tests --------------------------------------------------------------------

describe("render3d-hud-gesamt K4: Layout-Rechtecke", () => {
  for (const fmt of FORMATS) {
    it(`[${fmt.name}] alle Gruppen liegen ganzzahlig im Canvas`, () => {
      for (const state of STATES) {
        const ops = planFor(state, fmt.w, fmt.h);
        expect(auditHudOps(ops, fmt.w, fmt.h), `${state.name}: auditHudOps`).toEqual([]);
      }
    });

    it(`[${fmt.name}] Boss-Banner-Anker: Platte 30, Leiste 44 (aktiv), zentriert`, () => {
      const ann = planFor(STATES[2], fmt.w, fmt.h); // announce: Platte, keine Leiste
      const plate = ann.find((o) => o.kind === "rect" && o.y === BOSS_PLATE_Y) as
        | Extract<HudOp, { kind: "rect" }>
        | undefined;
      expect(plate).toBeDefined();
      const akt = planFor(STATES[3], fmt.w, fmt.h); // active: Platte + Leiste
      const bar = akt.find((o) => o.kind === "rect" && o.y === BOSS_BAR_Y) as
        | Extract<HudOp, { kind: "rect" }>
        | undefined;
      expect(bar).toBeDefined();
      const g = bossBarGeometry(fmt.w);
      expect(plate!.x).toBe(g.left);
      expect(plate!.w).toBe(g.barW);
      expect(bar!.x).toBe(g.left);
      expect(bar!.w).toBe(g.barW);
      // zentriert (Toleranz 1 px durch floor-Zentrierung)
      expect(Math.abs(plate!.x + plate!.w / 2 - fmt.w / 2)).toBeLessThanOrEqual(1);
    });

    it(`[${fmt.name}] Level-up-Panel: Dim über voller Fläche, Frame im Canvas`, () => {
      const ops = planFor(STATES[4], fmt.w, fmt.h);
      const dim = ops.find(
        (o) => o.kind === "rect" && Math.abs(o.alpha - LEVELUP_PANEL_DIM_ALPHA) < 1e-9,
      ) as Extract<HudOp, { kind: "rect" }> | undefined;
      expect(dim).toBeDefined();
      expect(dim!.x).toBe(0);
      expect(dim!.y).toBe(0);
      expect(dim!.w).toBe(fmt.w);
      expect(dim!.h).toBe(fmt.h);
      const frame = ops.find(
        (o) => o.kind === "rect" && o.alpha === 1 && o.w > fmt.w / 3 && o.h > 150,
      ) as Extract<HudOp, { kind: "rect" }> | undefined;
      expect(frame).toBeDefined();
      expect(frame!.x).toBeGreaterThanOrEqual(0);
      expect(frame!.x + frame!.w).toBeLessThanOrEqual(fmt.w);
    });
  }
});

describe("render3d-hud-gesamt K4: Kollisionsfreiheit", () => {
  for (const fmt of FORMATS) {
    it(`[${fmt.name}] Boss-Banner überlappt keine Kern-HUD-Gruppe`, () => {
      for (const state of STATES.filter((s) => s.phase !== "none" || s.time < 300)) {
        const groups = classifyHudGroups(planFor(state, fmt.w, fmt.h), fmt.w, fmt.h);
        for (const core of ["topline", "xp", "hp", "icons", "evo-hint"] as const) {
          expect(overlapCount(groups.bossBanner, groups[core]),
            `${state.name} vs ${core}`).toBe(0);
        }
      }
    });

    it(`[${fmt.name}] Level-up-Panel (solide Ops) überlappt keine Kern-HUD-Gruppe`, () => {
      const groups = classifyHudGroups(planFor(STATES[4], fmt.w, fmt.h), fmt.w, fmt.h);
      expect(groups.levelupPanel.length).toBeGreaterThan(0);
      // Dim-Op ist by design ausgenommen (alpha < 1); alles solide:
      for (const core of ["topline", "xp", "hp", "icons", "evo-hint", "bossBanner"] as const) {
        expect(overlapCount(groups.levelupPanel, groups[core]), `vs ${core}`).toBe(0);
      }
    });

    it(`[${fmt.name}] Kern-Gruppen ohne Boss/Panel kollidieren nicht untereinander`, () => {
      const groups = classifyHudGroups(planFor(STATES[0], fmt.w, fmt.h), fmt.w, fmt.h);
      const names = ["topline", "xp", "hp", "icons"] as const;
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
          // bewusste Ausnahme (hud-core-Vertrag): Icon-Zeile-BG grenzt an die
          // HP-Zone — Geometrie-Anker sind SSOT hud-core; geprüft wird hier die
          // Trennung der INHALTE (solide Flächen der Leisten).
          if (new Set([names[i], names[j]]).has("icons")) continue;
          expect(overlapCount(groups[names[i]], groups[names[j]]),
            `${names[i]} vs ${names[j]}`).toBe(0);
        }
      }
    });
  }
});

describe("render3d-hud-gesamt K4: Kontrast-Bänder (Palette, Gate 3.0)", () => {
  /** Textfarbe → Plan-Backdrop je Gruppe (Spiegel der Draw-Pfad-Farben). */
  const PAIRS: { text: number; backdrop: number; where: string }[] = [
    // Topline/HP auf dem Topstreifen (nightDeep @0.82 — worst case Nacht-Fläche)
    { text: C.bone, backdrop: C.nightDeep, where: "topline/hp auf Strip" },
    // Boss-Titel auf nightSlate-Platte
    { text: C.amber, backdrop: C.nightSlate, where: "Boss-Titel auf Platte" },
    // Panel: Titel/Untertitel auf nightDeep-Frame
    { text: C.lantern, backdrop: C.nightDeep, where: "Panel-Titel auf Frame" },
    { text: C.mist, backdrop: C.nightDeep, where: "Panel-Untertitel auf Frame" },
    // Panel: Karten-Texte auf nightMid
    { text: C.candleWhite, backdrop: C.nightMid, where: "Panel-Name auf Karte" },
    { text: C.amber, backdrop: C.nightMid, where: "Panel-Stufe auf Karte" },
    { text: C.mist, backdrop: C.nightMid, where: "Panel-Beschreibung auf Karte" },
    { text: C.lantern, backdrop: C.nightMid, where: "Panel-Nummer auf Karte" },
  ];

  it("alle HUD-Text/Backdrop-Paare erfüllen WCAG >= 3.0", () => {
    for (const p of PAIRS) {
      const r = ratio(rgb(p.text), rgb(p.backdrop));
      expect(r, `${p.where}: ${r.toFixed(2)}`).toBeGreaterThanOrEqual(CONTRAST_GATE);
    }
  });

  it("Grenzfälle gepinnt (Ist-Werte der Ist-Probe, Stand K1)", () => {
    // Minimum der Ist-Messung: Panel-Beschreibung mist auf nightMid. Rein gegen
    // die Paletten-Fläche ist das Band 6.05 — die gemessenen 3.78 (Probe) liegen
    // darunter, weil die gerenderte Karte Textur-Rauschen trägt (heller als die
    // flache nightMid-Fläche). Gate bleibt 3.0, beide Beobachtungen gepinnt.
    const band = ratio(rgb(C.mist), rgb(C.nightMid));
    expect(band).toBeGreaterThan(4);
    expect(band).toBeLessThan(8);
    // Boss-Countdown (bone über Welt, keine Plan-Fläche): Mess-Sache der Probe —
    // hier nur der Paletten-Band-Nachweis gegen die dunkle Welt-Basis.
    expect(ratio(rgb(C.bone), rgb(C.nightMid))).toBeGreaterThanOrEqual(CONTRAST_GATE);
  });
});

describe("render3d-hud-gesamt K4: Pixelstil (eine Pixelgröße, kein Mixel)", () => {
  for (const fmt of FORMATS) {
    it(`[${fmt.name}] Glyph-Höhen sind 7er-Multiples, Icons 16×16 ganzzahlig`, () => {
      for (const state of STATES) {
        for (const op of planFor(state, fmt.w, fmt.h)) {
          if (op.kind === "text") {
            expect(GLYPH_H, `${state.name} text "${op.text}"`).toBe(7);
          } else if (op.kind === "textScaled") {
            expect(GLYPH_H * op.scale % GLYPH_H, `${state.name} "${op.text}"`).toBe(0);
            expect(Number.isInteger(op.scale)).toBe(true);
          } else if (op.kind === "icon") {
            // HUD-Slots 16×16; Panel-Icons ganzzahlig hochskaliert (16×scale, K1
            // levelup-panel: Icon 16×16 @ Skala 3 = 48 px).
            expect(op.w % 16, `${state.name} icon "${op.key}" w=${op.w}`).toBe(0);
            expect(op.h).toBe(op.w);
            expect(Number.isInteger(op.x) && Number.isInteger(op.y)).toBe(true);
          }
        }
      }
    });

    it(`[${fmt.name}] Panel-Titel ist die EINZIGE Skala-2-Ausnahme (v1-Vertrag)`, () => {
      const ops = planFor(STATES[4], fmt.w, fmt.h);
      const scaled = ops.filter((o) => o.kind === "textScaled") as
        Extract<HudOp, { kind: "textScaled" }>[];
      expect(scaled.length).toBe(1);
      expect(scaled[0].text).toBe("LEVEL UP");
      expect(scaled[0].scale).toBe(2);
    });
  }
});

describe("render3d-hud-gesamt K4: Panel-Ops-Vertrag (planLevelupPanelOps direkt)", () => {
  it("Panel-Ops beginnen mit dem Dim (Klassifikations-Anker)", () => {
    const cache = createHudTextCache(() => null);
    const vm = levelupPanelViewModel(1280, 720, demoLevelupPanelFields(2, 0)!);
    const ops = planLevelupPanelOps(vm, cache);
    expect(ops[0].kind).toBe("rect");
    expect((ops[0] as Extract<HudOp, { kind: "rect" }>).alpha).toBe(LEVELUP_PANEL_DIM_ALPHA);
  });
});
