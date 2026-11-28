/**
 * HD-2D-Renderer-Spike — Dev-Entry (M11-proto).
 *
 * Eigenständiger Entry NEBEN dem Phaser-Spiel (kein Umbau der Phaser-Szenen):
 * - Vite dev:  http://<host>:<port>/src/render3d/index.html
 * - Das echte Szenen-Schalten (?r=three) kommt in der Anbindungs-Karte NACH m11-split.
 *
 * Leitfaden §5.3/§10: WebGLRenderer (antialias:false, high-performance), Low-Res
 * 640×360, ganzzahlige Hochskalierung (nearest), nie darunter.
 */
import { WebGLRenderer } from "three";
import { createMockEnemies, advanceMockSim } from "./mockSim";

const LOW_RES_W = 640;
const LOW_RES_H = 360;

function boot(): void {
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);

  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
  });
  renderer.setSize(LOW_RES_W, LOW_RES_H, false);
  renderer.setPixelRatio(1);

  /** Ganzzahlige Hochskalierung: kurze Seite füllen, Rest als Rand (Leitfaden §5.3). */
  function resize(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.max(1, Math.floor(Math.min(vw / LOW_RES_W, vh / LOW_RES_H)));
    canvas.style.width = `${LOW_RES_W * scale}px`;
    canvas.style.height = `${LOW_RES_H * scale}px`;
  }
  window.addEventListener("resize", resize);
  resize();

  // Mock-SimView: feste Testdaten, echte Simulation kommt nach m11-split.
  const sim = createMockEnemies();

  const status = document.getElementById("lf3d-status");

  let last = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    advanceMockSim(sim, dt);
    // K1: noch keine Szene — Clear-Loop belegt Renderer-Grundlage + Budget-Hook.
    renderer.clear();
    if (status) {
      const info = renderer.info;
      status.textContent =
        `render3d spike | sim ${sim.count} enemies | calls ${info.render.calls} tris ${info.render.triangles}`;
    }
    window.requestAnimationFrame(frame);
  }
  window.requestAnimationFrame(frame);

  // Beleg-Hook für scripts/verify-3d.mjs (K4).
  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString: (() => {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
      } catch {
        return "unknown";
      }
    })(),
    info: renderer.info,
    lowRes: { w: LOW_RES_W, h: LOW_RES_H },
  };
}

boot();
