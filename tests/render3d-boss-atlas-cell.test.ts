/**
 * Tests: Boss-Atlas-Zellmaß 128 px (Lane m11-render3d-boss-atlas-rerender, K4).
 *
 * Bedarf 13:05Z (~/games/.dispatch/requests.md, Lane m11-render3d-boss-hoehen K4):
 * Boss-Quads messen 97–138 px Höhe im 1280x720-Framebuffer vs. Atlas-Zelle 96 px
 * → nicht-ganzzahlige Vergrößerung 1,0–1,4×; mit der verbindlichen Render-Entscheidung
 * „native Bildschirmauflösung" (Wünsche 21:45Z, Redmi Pad 2560x1600) wächst der Faktor
 * auf 2,55–3,19× (Beleg ~/games/.evidence/m11-render3d-boss-atlas-rerender/k1-faktoren.json)
 * → Forge-Re-Render der Boss-Sheets in 128 px/8×8 + CELL_PX 96 → 128.
 *
 * Gepinnt: Zell-Maß 128, Zell-Ursprünge (f·128, d·128), nearest-ganzzahlige
 * Anzeige-Mathe bei 720p/1600p, VRAM vorher/nachher, unangetastete Brücken.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync, existsSync } from "node:fs";
import {
  BOSS_IDS,
  CELL_PX,
  FORGE_JOBS,
  forgeManifest,
  imgGet,
  imgSet,
  makeImg,
  pullIdentityColors,
  validateManifest,
  WORLD_HEIGHT_M,
} from "../src/render3d/bosses";

const BOSSES_DIR = new URL("../public/v2/bosses/", import.meta.url);
const COVEN_DIR = new URL("../public/v2/bosses/coven/", import.meta.url);
const FORGE_BOSSES = ["bone_lord", "pale_shepherd", "hollow_king"] as const;
const COVEN_PARTS = ["coven_priesterin", "coven_akolyth1", "coven_akolyth2"] as const;

/** Registry-Ausnahme (OPEN, Lane m11-assets-moor-queen-bruecke, `.dispatch/requests.md`
 *  2026-12-02T09:07Z): moor_queen forge (8×8×128) braucht noch die additive Zeile
 *  `moor_queen: "<job>",` in FORGE_JOBS; `src/render3d/bosses.ts` ist von
 *  m11-render3d-boss-kopf-r2 beansprucht. Genau dieser eine Fehler ist erlaubt. */
function onlyForgeJobsRegistryError(id: string, m: { job?: string }, errs: string[]): boolean {
  return id === "moor_queen" && errs.length === 1 && errs[0] === `job fehlt/unbekannt: ${m.job}`;
}

/** K1-Messung (soll.json, 1280x720, dist ~21–25 m): Bildhöhe-% der Boss-Quads.
 *  Quelle: ~/games/.evidence/m11-render3d-boss-hoehen/soll.json (medPct). */
const QUAD_PCT = {
  moor_queen: 16.37,
  bone_lord: 19.14,
  bell_golem: 16.41,
  coven: 15.71,
  pale_shepherd: 18.44,
  hollow_king: 15.32,
} as const;

/** PNG-IHDR-Kurzleser (Breite/Höhe ohne Voll-Decodierung). */
function pngSize(p: string): { w: number; h: number } {
  const b = readFileSync(p);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error(`${p} ist kein PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe("Zell-Maß 128 (K3)", () => {
  it("CELL_PX = 128 (96 → 128, Bedarf 13:05Z + native Auflösung 21:45Z)", () => {
    expect(CELL_PX).toBe(128);
  });

  it("forgeManifest: Zelle 128, 8×8, 64 Frames, Atlas 1024² (= Grenze), Manifest valide", () => {
    for (const id of FORGE_BOSSES) {
      const m = forgeManifest(id);
      expect(m.source).toBe("forge");
      expect(m.cellPx).toBe(128);
      expect(m.cols).toBe(8);
      expect(m.rows).toBe(8);
      expect(m.framesPerDir).toBe(8);
      expect(m.cols * m.cellPx).toBe(1024);
      expect(m.rows * m.cellPx).toBe(1024);
      expect(m.job).toBe(FORGE_JOBS[id]); // neuer 512-Pipeline-Job (K2)
      expect(validateManifest(m)).toEqual([]);
      expect(WORLD_HEIGHT_M[id]).toBeGreaterThanOrEqual(2.4); // Band-Regel unangetastet
      expect(WORLD_HEIGHT_M[id]).toBeLessThanOrEqual(3.0);
    }
  });

  it("Zell-Ursprünge: Zelle (dir d, frame f) liegt bei (f·128, d·128) im 1024²-Atlas", () => {
    // Loader-Mathe (bosses.ts, place/uv): atlasW = cols·cellPx, Zellursprung = f·cellPx, d·cellPx.
    const atlasW = 8 * CELL_PX;
    expect(atlasW).toBe(1024);
    const atlas = makeImg(atlasW, atlasW);
    for (let d = 0; d < 8; d++) {
      for (let f = 0; f < 8; f++) {
        const ox = f * CELL_PX;
        const oy = d * CELL_PX;
        expect(ox).toBeLessThan(atlasW);
        expect(oy).toBeLessThan(atlasW);
        const color = d * 8 + f + 1;
        imgSet(atlas, ox, oy, color, color, color, 255);
        const [r] = imgGet(atlas, ox, oy);
        expect(r).toBe(color); // Ursprung exakt treffer — kein Sub-Pixel-Offset
      }
    }
    // uvCell des Loaders: 1/8 je Achse → nearest-Zellgriff ohne Blend über die Zellgrenze
    const uvCell = 1 / 8;
    expect(uvCell * atlasW).toBe(CELL_PX);
  });

  it("Anzeige-Mathe: Faktor quad/cell bei 720p UND 2560x1600 — 720p nahezu varianzfrei, 1600p nearest", () => {
    // quadPx = pct/100 · FramebufferH (K1-Formel, Abgleich an pixelScan hollow_king 111,9 px ± 1,6).
    for (const [id, pct] of Object.entries(QUAD_PCT)) {
      const f720 = ((pct / 100) * 720) / CELL_PX;
      const f1600 = ((pct / 100) * 1600) / CELL_PX;
      // 720p: 0,85–1,10 (vorher 1,15–1,44) — Zelle ≈ Quad, Pixelgrößenvarianz ≈ 0
      expect(f720).toBeGreaterThanOrEqual(0.85);
      expect(f720).toBeLessThanOrEqual(1.1);
      // 1600p: ≤ 2,4 (vorher 2,55–3,19) — doppelte Texeldichte; der Bruchteil bleibt
      // (nicht-ganzzahliger Faktor ist bei nativer Auflösung quellenbedingt), Anzeige
      // bleibt nearest ohne Sub-Pixel-Blending (eigener Pin unten).
      expect(f1600).toBeGreaterThan(1.5);
      expect(f1600).toBeLessThanOrEqual(2.4);
      // 720p-Varianz (Abstand zur Ganzzahl) ist mit 128 kleiner als mit 96:
      const var96 = Math.abs(((pct / 100) * 720) / 96 - Math.round(((pct / 100) * 720) / 96));
      const var128 = Math.abs(f720 - Math.round(f720));
      expect(var128).toBeLessThan(var96);
    }
  });

  it("Nearest-Vergrößerung gepinnt: magFilter NearestFilter im Ladepfad (keine Interpolation)", async () => {
    const src = readFileSync(new URL("../src/render3d/bosses.ts", import.meta.url), "utf8");
    expect(src).toContain("tex.magFilter = THREE.NearestFilter");
  });
});

describe("Atlas-Dateien 128 px (public/v2, nach Build)", () => {
  it("Forge-Bosse: atlas 1024², normal 512², Manifest cellPx 128 + neuer Job", () => {
    for (const id of FORGE_BOSSES) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      expect(m.cellPx).toBe(128);
      expect(m.cols).toBe(8);
      expect(m.rows).toBe(8);
      expect(m.framesPerDir).toBe(8);
      expect(m.job).toBe(FORGE_JOBS[id as keyof typeof FORGE_JOBS]);
      expect(validateManifest(m)).toEqual([]);
      const a = pngSize(new URL(`${id}/atlas.png`, BOSSES_DIR).pathname);
      expect(a.w).toBe(8 * 128);
      expect(a.h).toBe(8 * 128);
      const n = pngSize(new URL(`${id}/atlas_normal.png`, BOSSES_DIR).pathname);
      expect(n.w).toBe(8 * 64);
      expect(n.h).toBe(8 * 64);
    }
  });

  it("coven-ForgeParts: atlas 1024², normal 512², cellPx 128, rect [0,0,1024,1024]", () => {
    const comp = JSON.parse(readFileSync(new URL("composition.json", COVEN_DIR).pathname, "utf8"));
    expect(comp.forgeParts).toHaveLength(3);
    for (const p of comp.forgeParts) {
      expect(COVEN_PARTS).toContain(p.id);
      expect(p.cellPx).toBe(128);
      expect(p.rect).toEqual([0, 0, 1024, 1024]);
      expect(existsSync(new URL(p.atlas as string, COVEN_DIR).pathname)).toBe(true);
      const m = JSON.parse(readFileSync(new URL(p.atlas.replace(/atlas\.png$/, "boss.json"), COVEN_DIR).pathname, "utf8"));
      expect(m.cellPx).toBe(128);
      expect(m.hasNormal).toBe(true);
      const a = pngSize(new URL(p.atlas as string, COVEN_DIR).pathname);
      expect(a.w).toBe(1024);
      expect(a.h).toBe(1024);
    }
  });

  it("Wechsel: moor_queen forge 128 (seit 2026-12-02), bell_golem bleibt Brücke 160 (B3)", () => {
    const bell = JSON.parse(readFileSync(new URL("bell_golem/boss.json", BOSSES_DIR).pathname, "utf8"));
    expect(bell.source).toBe("v1-sprite");
    expect(bell.cellPx).toBe(160);
    expect(validateManifest(bell)).toEqual([]);
    // moor_queen: Forge-Atlas statt ×2-Brücke (Lane m11-assets-moor-queen-bruecke K2 —
    // löst das alte Soll "moor_queen bleibt B1" ab; Austausch-Mechanismus unverändert).
    const moor = JSON.parse(readFileSync(new URL("moor_queen/boss.json", BOSSES_DIR).pathname, "utf8"));
    expect(moor.source).toBe("forge");
    expect(moor.cellPx).toBe(128);
    expect(moor.cols).toBe(8);
    expect(moor.rows).toBe(8);
    const moorErrs = validateManifest(moor);
    if (!onlyForgeJobsRegistryError("moor_queen", moor, moorErrs)) {
      expect(moorErrs, moorErrs.join("; ")).toEqual([]);
    }
  });
});

describe("VRAM vorher/nachher (K3-Dokumentation, Budget 512 MB)", () => {
  it("Forge-Pfad: je Boss 5,0 MB (vorher 2,81 MB), Summe ≤ 512-MB-Budget", () => {
    const perBossAfter = 1024 * 1024 * 4 + 512 * 512 * 4; // Albedo + Normal (halbe Kante)
    const perBossBefore = 768 * 768 * 4 + 384 * 384 * 4;
    expect(+(perBossBefore / 1048576).toFixed(2)).toBe(2.81);
    expect(+(perBossAfter / 1048576).toFixed(2)).toBe(5.0);
    // 3 Forge-Bosse + 3 coven-ForgeParts (gleiche Texturklasse), Brücken vernachlässigbar (< 1 MB)
    const forgePathBytes = 6 * perBossAfter;
    expect(+(forgePathBytes / 1048576).toFixed(2)).toBe(30.0);
    expect(forgePathBytes).toBeLessThanOrEqual(512 * 1024 * 1024); // Leitfaden-Gesamtbudget
    expect(existsSync(new URL("bone_lord/boss.json", BOSSES_DIR).pathname)).toBe(true);
  });

  it("alle 6 Boss-Root-Manifeste bleiben valide (K1 der Vorher-Lane unverändert)", () => {
    for (const id of BOSS_IDS) {
      const m = JSON.parse(readFileSync(new URL(`${id}/boss.json`, BOSSES_DIR).pathname, "utf8"));
      const errs = validateManifest(m);
      if (onlyForgeJobsRegistryError(id, m, errs)) continue;
      expect(errs, `${id}: ${errs.join("; ")}`).toEqual([]);
    }
  });
});

describe("Identitätsfarben-Pull (K2c, Fallback Re-Post — deterministisch)", () => {
  const hex = (h: number): [number, number, number, number] => [(h >> 16) & 255, (h >> 8) & 255, h & 255, 255];

  it("gedeckte Marron-Töne (#72464c/#965e62) → Karmesin-Rampe (Luminanzstufe erhalten)", () => {
    const img = makeImg(2, 1);
    imgSet(img, 0, 0, ...hex(0x72464c)); // L 87 → idx24 Karmesin #7a1f2e
    imgSet(img, 1, 0, ...hex(0x965e62)); // L 114 → idx25 hell #b8303f
    const n = pullIdentityColors("bone_lord", img);
    expect(n).toBe(2);
    expect([img.data[0], img.data[1], img.data[2]]).toEqual([0x7a, 0x1f, 0x2e]);
    expect([img.data[4], img.data[5], img.data[6]]).toEqual([0xb8, 0x30, 0x3f]);
  });

  it("schon gesättigte Farben, Haut, Wolle, Gold und transparente Texel bleiben unverändert (Re-Post → No-Op)", () => {
    const img = makeImg(5, 1);
    imgSet(img, 0, 0, ...hex(0x8a2436)); // sattes Rot (g/r ≈ 0,26 < 0,55 → kein Pull)
    imgSet(img, 1, 0, ...hex(0xd8a8a0)); // helle Haut (r 216 > 200)
    imgSet(img, 2, 0, ...hex(0x9aa0a6)); // Wolle/Grau
    imgSet(img, 3, 0, ...hex(0xf8c667)); // Gold (|g-b| > 30)
    imgSet(img, 4, 0, 0x72, 0x46, 0x4c, 100); // transparent
    const before = img.data.slice();
    expect(pullIdentityColors("hollow_king", img)).toBe(0);
    expect([...img.data]).toEqual([...before]);
  });

  it("pale_shepherd und Brücken sind ausgeschlossen (Pull = 0)", () => {
    const img = makeImg(1, 1);
    imgSet(img, 0, 0, ...hex(0x72464c));
    expect(pullIdentityColors("pale_shepherd", img)).toBe(0);
    expect(pullIdentityColors("moor_queen", img)).toBe(0);
    expect(pullIdentityColors("bell_golem", img)).toBe(0);
  });

  it("Pull ist idempotent (zweimal anwenden ändert nichts mehr)", () => {
    const img = makeImg(1, 1);
    imgSet(img, 0, 0, ...hex(0x72464c));
    pullIdentityColors("coven_priesterin", img);
    const after1 = img.data.slice();
    // Kontrolle mit zweitem Pull-Boss aus demselben Set — das gezogene Karmesin
    // liegt außerhalb der Familie, also zweiter Lauf = No-Op, Bild unverändert.
    expect(pullIdentityColors("coven_akolyth1", img)).toBe(0);
    expect([...img.data]).toEqual([...after1]);
  });
});
