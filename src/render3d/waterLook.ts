/**
 * v3: Stehendes Wasser (C2) — fast schwarz, spiegelt Himmel/Aeste, schmaler
 * heller Uferrand (Geometrie in landmarks.ts). Die Spiegelkarte wird einmal
 * prozedural gezeichnet (dunkler Nachthimmel, Mondstreifen, gespiegelte
 * Aeste, wenige tuerkise Pilzreflexe).
 */
import * as THREE from "three";

let cached: THREE.Texture | null = null;

function drawReflectionCanvas(): HTMLCanvasElement {
  const S = 512;
  const cv = document.createElement("canvas");
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext("2d")!;
  // Himmel oben heller (blaugrau), Tiefe fast schwarz
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, "#17242e");
  g.addColorStop(0.35, "#0d161d");
  g.addColorStop(0.7, "#070c11");
  g.addColorStop(1, "#030507");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  // Mondreflex: weicher senkrechter Streifen + Glitzer
  const mg = ctx.createRadialGradient(S * 0.34, S * 0.22, 2, S * 0.34, S * 0.28, S * 0.52);
  mg.addColorStop(0, "rgba(200,218,235,0.55)");
  mg.addColorStop(0.28, "rgba(120,148,176,0.28)");
  mg.addColorStop(0.6, "rgba(45,64,84,0.10)");
  mg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = mg;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = "rgba(200,225,250,0.14)";
  for (let i = 0; i < 26; i++) {
    const y = S * 0.14 + i * (S * 0.024);
    const w = 10 + Math.sin(i * 1.7) * 8 + i * 0.6;
    ctx.fillRect(S * 0.34 - w * 0.5 + Math.sin(i * 2.3) * 6, y, w, 2);
  }

  // Gespiegelte kahle Aeste (dunkle Silhouetten mit kuehler Kante)
  const drawBranch = (x0: number, y0: number, x1: number, y1: number, w: number, depth: number) => {
    ctx.strokeStyle = "rgba(2,3,5,0.98)";
    ctx.lineWidth = w;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5 + (y1 - y0) * 0.12, (y0 + y1) * 0.5, x1, y1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(80,105,130,0.18)";
    ctx.lineWidth = Math.max(1, w * 0.25);
    ctx.stroke();
    if (depth <= 0) return;
    const n = 2;
    for (let i = 0; i < n; i++) {
      const t = 0.4 + i * 0.3;
      const bx = x0 + (x1 - x0) * t, by = y0 + (y1 - y0) * t;
      const ang = Math.atan2(y1 - y0, x1 - x0) + (i === 0 ? -0.75 : 0.7);
      const len = Math.hypot(x1 - x0, y1 - y0) * (0.42 + 0.08 * i);
      drawBranch(bx, by, bx + Math.cos(ang) * len, by + Math.sin(ang) * len, w * 0.55, depth - 1);
    }
  };
  drawBranch(S * 0.72, S * 0.06, S * 0.50, S * 0.56, 12, 3);
  drawBranch(S * 0.14, S * 0.10, S * 0.30, S * 0.52, 9, 3);
  drawBranch(S * 0.90, S * 0.34, S * 0.66, S * 0.76, 8, 2);

  // Dezente kuehle Mond-/Pilzreflexe (kein Neon)
  for (const [fx, fy, fr] of [[0.14, 0.82, 26], [0.84, 0.74, 22], [0.55, 0.9, 18]]) {
    const tg = ctx.createRadialGradient(fx * S, fy * S, 1, fx * S, fy * S, fr * 2.2);
    tg.addColorStop(0, "rgba(80,170,155,0.55)");
    tg.addColorStop(0.5, "rgba(40,105,98,0.25)");
    tg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = tg;
    ctx.fillRect(0, 0, S, S);
  }

  // Feine Wellenlinien
  ctx.strokeStyle = "rgba(120,150,180,0.08)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    const y = (i + 0.5) * (S / 24);
    ctx.beginPath();
    for (let x = 0; x <= S; x += 16) {
      const yy = y + Math.sin(x * 0.03 + i * 1.9) * 2.2;
      if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  return cv;
}

export function makeWaterReflectionTexture(): THREE.Texture {
  if (cached) return cached;
  if (typeof document === "undefined") {
    const data = new Uint8Array([4, 8, 12, 255, 6, 10, 14, 255, 3, 6, 9, 255, 8, 14, 20, 255]);
    const t = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
    t.needsUpdate = true;
    cached = t;
    return t;
  }
  const tex = new THREE.CanvasTexture(drawReflectionCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cached = tex;
  return tex;
}

export function makePondWaterMaterial(): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    map: makeWaterReflectionTexture(),
    color: 0x666c72,
    // Freigegebener Mondglanz auf dem Teich (Vorgabe 18:30Z) — HDR-Kappe gegen
    // ausgebrannte Weissflaechen haelt Glanz und lange Schatten.
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 0.5,
    transparent: true,
    opacity: 0.97,
    // OrtField-Wasserflaeche ist von oben im Uhrzeigersinn gewickelt; ohne
    // DoubleSide war der Teich im Friedhof unsichtbar (K96).
    side: THREE.DoubleSide,
  });
  // Ausgebrannte Weissflaechen vermeiden (HDR-Kappe vor ACES), Glanz bleibt.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      "#include <opaque_fragment>\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.55));",
    );
  };
  mat.customProgramCacheKey = () => "pond-water-clamp";
  mat.name = "pond-water";
  return mat;
}
