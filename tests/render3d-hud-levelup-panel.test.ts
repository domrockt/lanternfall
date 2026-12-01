import { describe, expect, it } from "vitest";
// UI.ts (v1-Panel, nur gelesen) importiert Phaser und wird hier NICHT importiert.
// @ts-ignore — Node-Typen (Muster tests/main-bossmirror-live.test.ts)
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import {
  GLYPH_ADVANCE,
  GLYPH_H,
  LEVELUP_PANEL_CARD_GAP,
  LEVELUP_PANEL_CARD_H,
  LEVELUP_PANEL_DEMO_VISIBLE_S,
  LEVELUP_PANEL_TIMEOUT_S,
  LEVELUP_PANEL_TITLE_SCALE,
  LevelupPanelFeed,
  auditHudOps,
  demoLevelupPanelFields,
  levelupOfferSeed,
  levelupPanelViewModel,
  parseHudTopLevel,
  parseHudTimerSeconds,
  planHudOverlay,
  planLevelupPanelOps,
  renderLevelupPanel,
} from "../src/render3d/hud";
import { hudViewModel, type HudViewModel } from "../src/ui/hud";
import { hudAnchorBoxes } from "../src/ui/hud-core";
import { C } from "../src/palette";
import { SIM_LEVELUP_EVENT_CAPACITY, createSimBindSource } from "../src/render3d/simSource";
import { SIM_EVENT, SimEventRing } from "../src/sim/events";
import { generateOffers } from "../src/logic/levelup";
import { SeededRng } from "../src/logic/rng";

// Lane m11-render3d-hud-levelup-panel K3: gepinnter Vertrag des Level-up-
// Panels (Grafik-Todo v2 3.6 🟡). Muster render3d-hud-boss-banner.test.ts.

const W = 640;
const H = 360;
/** demoHudCoreState-Besitz (Spiegel LEVELUP_DEMO_WEAPONS/PASSIVES). */
const DEMO_WEAPONS = [
  { id: "ember", level: 2 },
  { id: "frost", level: 1 },
];
const DEMO_PASSIVES = [
  { id: "boots", level: 1 },
  { id: "tome", level: 3 },
];

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Kern-HUD-Rechtecke (rect-Ops alpha 1 + Text-Bounds) aus dem Kern-Plan. */
function coreRects(vm: HudViewModel, cache = createCache()): { x: number; y: number; w: number; h: number }[] {
  const ops = planHudOverlay(vm, cache);
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  for (const op of ops) {
    if (op.kind === "rect" && op.alpha === 1) {
      rects.push({ x: op.x, y: op.y, w: op.w, h: op.h });
    } else if (op.kind === "text") {
      rects.push({ x: op.x, y: op.y, w: op.text.length * GLYPH_ADVANCE, h: GLYPH_H });
    } else if (op.kind === "icon") {
      rects.push({ x: op.x, y: op.y, w: op.w, h: op.h });
    }
  }
  return rects;
}

function createCache() {
  // Echtes Raster wäre document-gebunden — der Key-Only-Cache genügt: der
  // Plan-Pfad braucht nur cache.key(), das Raster zählt mit.
  return {
    key: (c: number, t: string) => `hudtxt_${c}_${t}`,
    canvas: () => null,
    rasterCount: () => 0,
  };
}

/** Panel-Rechtecke (alpha 1, Dim-Scrim ausgenommen — v1-Vertrag). */
function panelRects(vm: ReturnType<typeof levelupPanelViewModel>): { x: number; y: number; w: number; h: number }[] {
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  rects.push(vm.frame);
  rects.push({ x: vm.title.x, y: vm.title.y, w: vm.title.text.length * GLYPH_ADVANCE * vm.title.scale, h: GLYPH_H * vm.title.scale });
  rects.push({ x: vm.subtitle.x, y: vm.subtitle.y, w: vm.subtitle.text.length * GLYPH_ADVANCE, h: GLYPH_H });
  rects.push({ x: vm.foot.x, y: vm.foot.y, w: vm.foot.text.length * GLYPH_ADVANCE, h: GLYPH_H });
  for (const c of vm.cards) {
    rects.push(c.card, c.slot, c.icon, c.divider);
    rects.push({ x: c.number.x, y: c.number.y, w: c.number.text.length * GLYPH_ADVANCE, h: GLYPH_H });
    rects.push({ x: c.name.x, y: c.name.y, w: c.name.text.length * GLYPH_ADVANCE, h: GLYPH_H });
    rects.push({ x: c.level.x, y: c.level.y, w: c.level.text.length * GLYPH_ADVANCE, h: GLYPH_H });
    for (const d of c.desc) rects.push({ x: d.x, y: d.y, w: d.text.length * GLYPH_ADVANCE, h: GLYPH_H });
  }
  return rects;
}

describe("render3d-hud-levelup-panel: Angebots-Feed deterministisch (K3)", () => {
  it("gleicher Seed → gleiche 3 Optionen (levelupOfferSeed → SeededRng → generateOffers)", () => {
    for (const level of [2, 3, 7, 21]) {
      const a = generateOffers(DEMO_WEAPONS, DEMO_PASSIVES, new SeededRng(levelupOfferSeed(level)));
      const b = generateOffers(DEMO_WEAPONS, DEMO_PASSIVES, new SeededRng(levelupOfferSeed(level)));
      expect(a.length).toBe(3);
      expect(b.length).toBe(3);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it("LevelupPanelFeed: zwei Feeds mit identischen Ring-Ereignissen → identische Angebote", () => {
    const run = (feed: LevelupPanelFeed): string => {
      const ring = new SimEventRing(SIM_LEVELUP_EVENT_CAPACITY);
      ring.pushLevelUp(1200, 5); // Vertrag pushLevelUp: aux = neues Level
      ring.drain(feed);
      const fields = feed.fields(30, DEMO_WEAPONS, DEMO_PASSIVES);
      return JSON.stringify(fields);
    };
    expect(run(new LevelupPanelFeed())).toBe(run(new LevelupPanelFeed()));
  });

  it("Ring der SimBindSource-Kapazität (SIM_LEVELUP_EVENT_CAPACITY) speist den Feed", () => {
    const ring = new SimEventRing(SIM_LEVELUP_EVENT_CAPACITY);
    const feed = new LevelupPanelFeed();
    ring.pushHit(0, 1, 0, 0, 3); // fremde Events werden ignoriert
    ring.pushLevelUp(60, 2);
    ring.drain(feed);
    const fields = feed.fields(1, DEMO_WEAPONS, DEMO_PASSIVES);
    expect(fields).not.toBeNull();
    expect(fields!.level).toBe(2);
    expect(fields!.offers.length).toBe(3);
  });

  it("Demo-Fenster: deterministisch aus Level + Timer (gleicher Input → gleiche Felder)", () => {
    const a = demoLevelupPanelFields(5, 20);
    const b = demoLevelupPanelFields(5, 20);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a!.level).toBe(5);
  });

  it("Demo-Angebote memoisiert: gleiche Level-Stufe → dasselbe Array (keine Frame-Allokation)", () => {
    const a = demoLevelupPanelFields(3, 25);
    const b = demoLevelupPanelFields(3, 26);
    expect(a!.offers).toBe(b!.offers);
  });
});

describe("render3d-hud-levelup-panel: Auswahl/Timeout-Vertrag (K3)", () => {
  it("Panel verschwindet sofort nach Auswahl (pick)", () => {
    const feed = new LevelupPanelFeed();
    const ring = new SimEventRing(SIM_LEVELUP_EVENT_CAPACITY);
    ring.pushLevelUp(10, 2);
    ring.drain(feed);
    feed.fields(0, DEMO_WEAPONS, DEMO_PASSIVES);
    expect(feed.open).toBe(true);
    feed.pick(1);
    expect(feed.open).toBe(false);
    expect(feed.fields(1, DEMO_WEAPONS, DEMO_PASSIVES)).toBeNull();
  });

  it("Panel verschwindet nach LEVELUP_PANEL_TIMEOUT_S ohne Auswahl", () => {
    const feed = new LevelupPanelFeed();
    const ring = new SimEventRing(SIM_LEVELUP_EVENT_CAPACITY);
    ring.pushLevelUp(10, 2);
    ring.drain(feed);
    feed.fields(0, DEMO_WEAPONS, DEMO_PASSIVES);
    expect(feed.fields(LEVELUP_PANEL_TIMEOUT_S - 1, DEMO_WEAPONS, DEMO_PASSIVES)).not.toBeNull();
    expect(feed.fields(LEVELUP_PANEL_TIMEOUT_S, DEMO_WEAPONS, DEMO_PASSIVES)).toBeNull();
    expect(feed.fields(LEVELUP_PANEL_TIMEOUT_S + 5, DEMO_WEAPONS, DEMO_PASSIVES)).toBeNull();
  });

  it("Feed hält das Angebot im Slot: wiederholte fields-Aufrufe liefern dasselbe Array", () => {
    const feed = new LevelupPanelFeed();
    const ring = new SimEventRing(SIM_LEVELUP_EVENT_CAPACITY);
    ring.pushLevelUp(10, 2);
    ring.drain(feed);
    const f1 = feed.fields(0, DEMO_WEAPONS, DEMO_PASSIVES);
    const f2 = feed.fields(1, DEMO_WEAPONS, DEMO_PASSIVES);
    expect(f1!.offers).toBe(f2!.offers);
  });

  it("Demo-Fenster schließt innerhalb des Timeout-Vertrags (Fenster < Timeout)", () => {
    expect(LEVELUP_PANEL_DEMO_VISIBLE_S).toBeLessThan(LEVELUP_PANEL_TIMEOUT_S);
    expect(demoLevelupPanelFields(5, LEVELUP_PANEL_DEMO_VISIBLE_S)).toBeNull();
    expect(demoLevelupPanelFields(5, 0)).not.toBeNull();
    expect(demoLevelupPanelFields(1, 0)).toBeNull(); // Level 1: kein Level-Up
  });
});

describe("render3d-hud-levelup-panel: Glyphen ganzzahlig + crisp (K3)", () => {
  const FORMATS = [
    { name: "640x360", w: 640, h: 360 },
    { name: "1280x720", w: 1280, h: 720 },
    { name: "2560x1600", w: 2560, h: 1600 },
  ];

  it("Titel-Skala ganzzahlig (Mixel-Regel)", () => {
    expect(Number.isInteger(LEVELUP_PANEL_TITLE_SCALE)).toBe(true);
    expect(LEVELUP_PANEL_TITLE_SCALE).toBeGreaterThanOrEqual(1);
  });

  it("auditHudOps über Kern+Panel: [] in allen Formaten (0 fraktionale Kanten, alles im Buffer)", () => {
    for (const f of FORMATS) {
      const state = demoHudState();
      const vm = hudViewModel(f.w, f.h, state);
      const fields = demoLevelupPanelFields(5, 25)!;
      const panel = levelupPanelViewModel(f.w, f.h, fields);
      const cache = createCache();
      const ops = [...planHudOverlay(vm, cache), ...planLevelupPanelOps(panel, cache)];
      expect(auditHudOps(ops as never, f.w, f.h), f.name).toEqual([]);
    }
  });

  it("Panel-Boxen liegen ganzzahlig auf Spielpixeln", () => {
    const vm = levelupPanelViewModel(1280, 720, demoLevelupPanelFields(5, 25)!);
    for (const [name, b] of Object.entries(vm.boxes)) {
      expect(Number.isInteger(b.x), name).toBe(true);
      expect(Number.isInteger(b.y), name).toBe(true);
      expect(Number.isInteger(b.w), name).toBe(true);
      expect(Number.isInteger(b.h), name).toBe(true);
    }
  });

  it("Kartenabstand entspricht LEVELUP_PANEL_CARD_GAP (Spiegel v1 LEVELUP_CARD_GAP)", () => {
    const vm = levelupPanelViewModel(1280, 720, demoLevelupPanelFields(5, 25)!);
    expect(vm.cards.length).toBe(3);
    expect(vm.cards[1].card.x - (vm.cards[0].card.x + vm.cards[0].card.w)).toBe(LEVELUP_PANEL_CARD_GAP);
    expect(vm.cards[2].card.x - (vm.cards[1].card.x + vm.cards[1].card.w)).toBe(LEVELUP_PANEL_CARD_GAP);
  });

  it("Selektionszustand (v1 highlight): Fokus startet auf Karte 0, goldene Fassung (amber)", () => {
    const vm = levelupPanelViewModel(640, 360, demoLevelupPanelFields(5, 25)!);
    expect(vm.cards[0].focused).toBe(true);
    expect(vm.cards[1].focused).toBe(false);
    expect(vm.cards[2].focused).toBe(false);
    // focusIndex honorieren
    const vm1 = levelupPanelViewModel(640, 360, { ...demoLevelupPanelFields(5, 25)!, focusIndex: 1 });
    expect(vm1.cards[1].focused).toBe(true);
    expect(vm1.cards[0].focused).toBe(false);
    // Op: fokussierte Karte amber, unfokussierte nightSlate
    const cache = createCache();
    const ops = planLevelupPanelOps(vm1, cache);
    const cardOps = ops.filter((o): o is Extract<typeof o, { kind: "rect" }> =>
      o.kind === "rect" && o.h === LEVELUP_PANEL_CARD_H);
    expect(cardOps[0].colorIndex).toBe(C.nightSlate);
    expect(cardOps[1].colorIndex).toBe(C.amber);
    expect(cardOps[2].colorIndex).toBe(C.nightSlate);
  });
});

describe("render3d-hud-levelup-panel: 0 Überlappungen Panel vs. HUD-Block (K3)", () => {
  const FORMATS = [
    { name: "640x360", w: 640, h: 360 },
    { name: "1280x720", w: 1280, h: 720 },
    { name: "2560x1600", w: 2560, h: 1600 },
  ];

  it("Panel-Rechtecke (alpha 1, ohne Dim) überlappen das Kern-HUD nie", () => {
    for (const f of FORMATS) {
      const vm = hudViewModel(f.w, f.h, demoHudState());
      const panel = levelupPanelViewModel(f.w, f.h, demoLevelupPanelFields(5, 25)!);
      const core = coreRects(vm);
      for (const [name, p] of Object.entries(panelRects(panel))) {
        for (const c of core) {
          expect(overlaps(p, c), `${f.name} ${name}`).toBe(false);
        }
      }
    }
  });

  it("Panel-Rechtecke überlappen die hud-core Anker-Zonen nie (worst case)", () => {
    for (const f of FORMATS) {
      const panel = levelupPanelViewModel(f.w, f.h, demoLevelupPanelFields(5, 25)!);
      const anchors = hudAnchorBoxes(f.w, f.h);
      for (const [name, p] of Object.entries(panelRects(panel))) {
        for (const [aname, a] of Object.entries(anchors)) {
          if (a.w === 0 || a.h === 0) continue;
          expect(overlaps(p, a), `${f.name} ${name} vs ${aname}`).toBe(false);
        }
      }
    }
  });
});

describe("render3d-hud-levelup-panel: keine Alloc im Frame-Pfad (Muster hud.ts, K3)", () => {
  it("stehendes Panel: rasterCount konstant über wiederholte Plan-Läufe", () => {
    // Cache-Vertrag: keys sind stabil → im Browser kein erneutes Raster.
    const cache = createCache();
    const panel = levelupPanelViewModel(640, 360, demoLevelupPanelFields(5, 25)!);
    const a = planLevelupPanelOps(panel, cache);
    const b = planLevelupPanelOps(panel, cache);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("Demo-Angebote je Level genau EINMAL berechnet (Memo, gleiche Referenz)", () => {
    const l3a = demoLevelupPanelFields(3, 60);
    const l3b = demoLevelupPanelFields(3, 61);
    const l4 = demoLevelupPanelFields(4, 60);
    expect(l3a!.offers).toBe(l3b!.offers);
    expect(l3a!.offers).not.toBe(l4!.offers);
  });

  it("renderLevelupPanel zeichnet Ops in einen Buffer (Fake-2D-Kontext) und zählt sie", () => {
    const calls: string[] = [];
    const fake = {
      imageSmoothingEnabled: false,
      globalAlpha: 1,
      fillStyle: "",
      fillRect(x: number, y: number, w: number, h: number) {
        calls.push(`rect ${x},${y},${w},${h}`);
      },
      drawImage(...args: unknown[]) {
        calls.push(`img ${args.length}`);
      },
    };
    const cache = createCache();
    const n = renderLevelupPanel(
      fake as unknown as CanvasRenderingContext2D, 640, 360,
      demoLevelupPanelFields(5, 25)!, cache as never,
    );
    expect(n).toBeGreaterThan(10);
    // Text-Ops überspringt der Fake (canvas → null), Icon-Ops ohne Atlas —
    // gezeichnet werden genau die rect-Ops (Kontext ohne Raster/Atlas).
    const rectOps = planLevelupPanelOps(
      levelupPanelViewModel(640, 360, demoLevelupPanelFields(5, 25)!), cache as never,
    ).filter((o) => o.kind === "rect").length;
    expect(calls.length).toBe(rectOps);
    // Dim zuerst (Scrim), dann Rahmen — v1-Reihenfolge.
    expect(calls[0]).toContain(`rect 0,0,640,360`);
  });
});

describe("render3d-hud-levelup-panel: Legacy-Plan unverändert (Pins)", () => {
  it("planHudOverlay ohne 4. Arg bleibt op-identisch zum Kern-Plan", () => {
    const cache = createCache();
    const vm = hudViewModel(W, H, demoHudState());
    expect(JSON.stringify(planHudOverlay(vm, cache))).toBe(
      JSON.stringify(planHudOverlay(vm, cache, undefined, null)),
    );
  });

  it("Top-Zeilen-Parser (Demo-Quelle) deterministisch", () => {
    expect(parseHudTopLevel("LV 5")).toBe(5);
    expect(parseHudTopLevel("LV 40")).toBe(40);
    expect(parseHudTimerSeconds("00:00")).toBe(0);
    expect(parseHudTimerSeconds("01:23")).toBe(83);
    expect(parseHudTimerSeconds("12:05")).toBe(725);
  });
});

/** Demo-Kernzustand (wie demoHudCoreState, lokal ohne Seam-Import). */
function demoHudState() {
  return {
    time: 100,
    level: 6,
    kills: 370,
    xpRatio: 0.5,
    hp: 200,
    maxHp: 270,
    weapons: DEMO_WEAPONS.map((w) => ({ ...w, cooldownRatio: 1 })),
    passives: DEMO_PASSIVES.map((p) => ({ ...p, cooldownRatio: 1 })),
    bossPhase: "none" as const,
  };
}

// K1 (m11-render3d-hud-levelup-verkabelung): Verkabelung des Panels an den
// ECHTEN Sim-Event-Ring — main.ts ersetzt die Demo-Quelle durch
// setLevelupPanelSource(feed.fields) + bindSource.events.drain(levelupFeed)
// im Frame-Update; Demo-Pfad bleibt nur ohne Bindung (?mock=1).
const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

describe("render3d-hud-levelup-panel: Verkabelung an den echten Sim-Event-Ring (K1 verkabelung)", () => {
  it("Echte Kette grantXp → Ring → drain → Feed: Panel-Offers der Run-Logik, 2 Läufe bitgleich", () => {
    const run = () => {
      const src = createSimBindSource();
      const feed = new LevelupPanelFeed();
      src.grantXp(9); // xpToNext(1) = 8 + round(1.1) = 9 → genau Level 2
      src.events.drain(feed);
      const fields = feed.fields(src.animTime(), [], []);
      return {
        level: fields!.level,
        offers: JSON.stringify(fields!.offers),
        emitted: src.levelUpsEmitted,
      };
    };
    const a = run();
    const b = run();
    expect(a.level).toBe(2);
    expect(a.emitted).toBe(1); // GENAU EIN LEVEL_UP-Ereignis je Stufe
    expect(a.offers).toBe(b.offers); // deterministisch, bitgleich
  });

  it("Offers == generateOffers der Run-Logik (leere Besitz-Arrays, Seed levelupOfferSeed) — kein Demo-Muster", () => {
    const src = createSimBindSource();
    const feed = new LevelupPanelFeed();
    src.grantXp(9);
    src.events.drain(feed);
    const fields = feed.fields(src.animTime(), [], []);
    const runLogic = generateOffers([], [], new SeededRng(levelupOfferSeed(2)));
    expect(JSON.stringify(fields!.offers)).toBe(JSON.stringify(runLogic));
    const demo = demoLevelupPanelFields(2, 0);
    expect(JSON.stringify(fields!.offers)).not.toBe(JSON.stringify(demo!.offers));
  });

  it("main.ts-Rohtext: Quelle aus dem Feed, drain je Frame im Frame-Pfad", () => {
    // K1 (m11-render3d-main-levelup-anschluss): Ownership-Anschluss — die
    // Panel-Quelle liest die Besitz-Arrays aus der Build-SSOT des PowerupsLayer
    // (ersetzt die leeren LEVELUP_BIND_*-Konstanten der Verkabelungs-Lane);
    // der Drain läuft über den Fan-out (Layer zieht den Grant, Feed das Panel).
    expect(MAIN_SOURCE).toContain("const levelupFeed = new LevelupPanelFeed();");
    // Vertragsänderung (Lane m11-render3d-levelup-wahl-echt, K3): die Quelle
    // liest die PANEL-Uhr (panelClockS), nicht mehr sim.time — im Spielermodus
    // steht die Sim, solange das Panel offen ist; mit sim.time würde der
    // 20-s-Timeout mit einfrieren. Alte Assertion pinnte sim.time (Commit
    // a4996e0eb-Befund: Welt lief im Panel weiter, Timeout also nie gehalten).
    expect(MAIN_SOURCE).toContain(
      "levelupFeed.fields(panelClockS, powerupsLayer.build.weapons, powerupsLayer.build.passives)",
    );
    expect(MAIN_SOURCE).toContain("bindSource?.events.drain(levelupFanout)");
  });

  it("main.ts-Rohtext: echtes Panel nur MIT Bindung — Demo-Fallback bleibt ?mock=1 vorbehalten", () => {
    // Gatter: setLevelupPanelSource nur im if (bindSource)-Zweig
    const gate = MAIN_SOURCE.indexOf("if (bindSource) {");
    const wire = MAIN_SOURCE.indexOf("setLevelupPanelSource(() => {");
    expect(gate).toBeGreaterThan(0);
    expect(wire).toBeGreaterThan(gate);
    // Drain im Frame-Loop vor dem HUD-Update (Vertrag: kein Push während des Drains)
    expect(MAIN_SOURCE.indexOf("bindSource?.events.drain(levelupFanout)"))
      .toBeLessThan(MAIN_SOURCE.indexOf("lastHudState = hudSource();"));
  });

  it("main.ts-Rohtext: Probe-Hook für den echten Level-Up-Moment (__lf3d.grantXp/level)", () => {
    expect(MAIN_SOURCE).toContain("grantXp: (amount: number) => {");
    expect(MAIN_SOURCE).toContain("level: () => bindSource?.level ?? null");
  });
});
