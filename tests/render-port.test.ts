import { describe, expect, it, vi } from "vitest";

// m11-split K2 (#14650): Render-Port-Verträge. Der Port ist phaser-frei; der
// Adapter übersetzt auf Phaser (hier per Stub gemockt). Siehe
// src/gfx/render-port.ts (Verträge) und src/gfx/phaser-render-adapter.ts.
// (Der phaser-frei-Quelltext-Nachweis für render-port.ts liegt im
// Import-Guard-Test tests/sim-render-guard.test.ts, K3.)

vi.mock("phaser", () => ({ default: { BlendModes: { ADD: 1, NORMAL: 0 } } }));
vi.mock("../src/gfx/atlas", () => ({
  makeImage: (_scene: unknown, x: number, y: number, key: string) => ({
    __stub: true, x, y, key,
  }),
}));

import type { RenderPort, SpritePort } from "../src/gfx/render-port";
import { PhaserRenderPort } from "../src/gfx/phaser-render-adapter";
// @ts-expect-error – Vite-Raw-Import (nur String, Run.ts wird nicht ausgefuehrt)
import runSrc from "../src/scenes/Run.ts?raw";

/** In-Memory-Sprite: zeichnet alle Port-Operationen auf (Referenz-Adapter). */
class MemorySprite implements SpritePort {
  ops: string[] = [];
  x = 0;
  y = 0;
  frame = { name: "idle_0" };
  texture = { key: "unset" };
  visible = true;
  alpha = 1;
  tintTopLeft = 0xffffff;
  private self(): this {
    this.ops.push("chain");
    return this;
  }
  setPosition(x: number, y: number) { this.x = x; this.y = y; this.ops.push(`pos:${x},${y}`); return this.self(); }
  setY(y: number) { this.y = y; this.ops.push(`y:${y}`); return this.self(); }
  setDepth(d: number) { this.ops.push(`depth:${d}`); return this.self(); }
  setScale(s: number, _sy?: number) { this.ops.push(`scale:${s}`); return this.self(); }
  setRotation(_r: number) { this.ops.push("rot"); return this.self(); }
  setAlpha(a?: number) { this.ops.push(`alpha:${a ?? 1}`); return this.self(); }
  setVisible(v: boolean) { this.ops.push(`visible:${v}`); return this.self(); }
  setActive(a: boolean) { this.ops.push(`active:${a}`); return this.self(); }
  setTexture(k: string) { this.texture = { key: k }; this.ops.push(`tex:${k}`); return this.self(); }
  setBlendMode(m: number | "add" | "normal") { this.ops.push(`blend:${m}`); return this.self(); }
  setTint(_t?: number, _t2?: number) { this.ops.push("tint"); return this.self(); }
  setTintFill(_t?: number, _t2?: number) { this.ops.push("tintFill"); return this.self(); }
  clearTint() { this.ops.push("clearTint"); return this.self(); }
  setFlipX(_f: boolean) { this.ops.push("flipX"); return this.self(); }
  destroy() { this.ops.push("destroy"); }
}

/** In-Memory-RenderPort:Referenz für Sim-Seite (Tests, künftig Mock-SimView). */
class MemoryRenderPort implements RenderPort {
  readonly created: { key: string; x: number; y: number }[] = [];
  readonly sprites: MemorySprite[] = [];
  image(key: string, x: number, y: number): SpritePort {
    this.created.push({ key, x, y });
    const s = new MemorySprite();
    s.texture = { key };
    this.sprites.push(s);
    return s;
  }
}

describe("render-port K2 (#14650)", () => {
  it("RenderPort.image erzeugt SpritePort; Ops sind auf dem Port ausdrückbar", () => {
    const port = new MemoryRenderPort();
    const s = port.image("fx_spark", 10, 20);
    expect(port.created).toEqual([{ key: "fx_spark", x: 10, y: 20 }]);
    s.setPosition(11, 21).setDepth(6).setVisible(false).setAlpha(0.5)
      .setScale(2).setRotation(1).setBlendMode("add")
      .setTint(0xffffff).clearTint().setFlipX(true);
    expect(s.x).toBe(11);
    expect(s.y).toBe(21);
    expect(port.sprites[0].ops).toContain("pos:11,21");
    expect(port.sprites[0].ops).toContain("depth:6");
    expect(port.sprites[0].ops).toContain("blend:add");
  });

  it("Phaser-Adapter delegiert image() an die makeImage-Semantik (Atlas-Auflösung)", () => {
    const fakeScene = { add: {} };
    const port = new PhaserRenderPort(fakeScene as never);
    const s = port.image("gem_small", 3, 4) as unknown as { __stub: boolean; x: number; y: number; key: string };
    expect(s).toEqual({ __stub: true, x: 3, y: 4, key: "gem_small" });
  });

  it("K4 (#14652): Run.ts ist an die Port-Grenze verdrahtet", () => {
    // Adaptergrenze in create(): Sprites entstehen nur über den Port.
    expect(runSrc).toContain("new PhaserRenderPort(this)");
    // Sim-Entity-Sprites tragen Port-Typen, nicht Phaser-Typen.
    expect(runSrc).toContain("private playerBody!: SpritePort");
    expect(runSrc).toContain("private shadow!: SpritePort");
    expect(runSrc).toContain("private light!: SpritePort");
    // Konsument nutzt den Port für Sprite-Erzeugung.
    expect(runSrc).toContain("this.renderPort.image(");
  });
});
