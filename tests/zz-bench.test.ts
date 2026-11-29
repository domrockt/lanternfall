import { describe, it } from "vitest";
import { createSimBindSource } from "/home/ai/games/lf-lanes/m11-render3d-boss-sim-bind/src/render3d/simSource";
describe("bench", () => {
  it("18k+36k ticks", () => {
    let t0 = Date.now();
    const s = createSimBindSource();
    for (let i = 0; i < 18000; i++) s.stepTick();
    console.log("18k:", Date.now() - t0, "ms, alive:", s.bossAliveCount(), "enemies:", s.enemyCount(), "boss0:", s.bossSlot(0));
    t0 = Date.now();
    for (let i = 0; i < 18000; i++) s.stepTick();
    console.log("+18k:", Date.now() - t0, "ms, alive:", s.bossAliveCount(), "enemies:", s.enemyCount());
    t0 = Date.now();
    for (let i = 0; i < 72000; i++) s.stepTick();
    console.log("+72k:", Date.now() - t0, "ms, alive:", s.bossAliveCount(), "enemies:", s.enemyCount());
  });
});
