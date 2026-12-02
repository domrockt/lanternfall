import { createRequire } from "node:module";
import { join, resolve } from "node:path";
const REPO = resolve(import.meta.dirname, "..");
const require = createRequire(join(REPO, "package.json"));
const vite = await import(require.resolve("vite"));
const srv = await vite.createServer({ root: REPO, configFile: join(REPO, "vite.config.ts"), logLevel: "silent", server: { middlewareMode: true } });
const { createSimBindSource } = await srv.ssrLoadModule("/src/render3d/simSource.ts");
const { setGameView } = await srv.ssrLoadModule("/src/config.ts");
setGameView(1280, 720, 1);
for (const id of ["ember", "flail", "frost", "thorn", "storm", "lantern"]) {
  const src = createSimBindSource(90210, { combat: "player" });
  src.chestRewardTarget = { getBuild: () => ({ weapons: [{ id, level: 8, timer: 0 }], passives: [] }), setBuild: () => {} };
  src.stepTick();
  // pinned ring of 8 enemies at 45 px
  const cells = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    src.spawnAt("bogzombie", src.px + Math.cos(a) * 45, src.py + Math.sin(a) * 45);
    const e = src.entities[src.entities.length - 1];
    e.hp = 1e9; e.speed = 0; cells.push({ e, a });
  }
  const p = src.projectiles;
  const prev = new Uint8Array(600), prevLife = new Float32Array(600);
  const vis = {}, det = {};
  let base = false;
  for (let t = 0; t < 600; t++) {
    src.stepTick();
    for (const c of cells) { c.e.x = src.px + Math.cos(c.a) * 45; c.e.y = src.py + Math.sin(c.a) * 45; c.e.hp = 1e9; c.e.speed = 0; }
    // tracker logic per "frame" = 1 tick
    if (!base) { for (let i = 0; i < p.length; i++) { prev[i] = p[i].active ? 1 : 0; prevLife[i] = p[i].life; } base = true; }
    else {
      for (let i = 0; i < p.length; i++) {
        const q = p[i], was = prev[i] === 1;
        const reused = was && q.active && q.life > prevLife[i] + 0.5;
        if (q.active && (!was || reused)) { det[q.weaponId] = (det[q.weaponId] ?? 0) + 1; }
        prev[i] = q.active ? 1 : 0; prevLife[i] = q.life;
      }
    }
    // count visual bursts by watching
    for (let i = 0; i < p.length; i++) if (p[i].active && p[i].visual && p[i].life > 0.09) vis[p[i].weaponId] = (vis[p[i].weaponId] ?? 0) + 1;
  }
  console.log(id, "visualTicks", vis, "tracked", det);
}
await srv.close();
