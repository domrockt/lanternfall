/**
 * Prozedurale Mock-Sprite-Texturen für den HD-2D-Spike (K3).
 *
 * 3 Test-Gegner (96×96-Zellen, 4 Lauf-Frames) im 384²-Mock-Atlas,
 * Palettenfarben, 1-px-Kontur (×3 hochskaliert), Lichtkante oben-links
 * (Grafik-Bibel v2 §6.1). Echte 8-Richtungs-Sheets kommen aus der
 * Asset-Schmiede (m11-assets-*) — hier nur Spiegel-Logik.
 *
 * Zellgröße 96 (Lane m11-render3d-atlas-cell96, VRAM-FIX): 128er-Zellen
 * machten den kombinierten Atlas 3072² = 50,33 MB; 96px-Zellen (BASE 32,
 * UPSCALE 3× ganzzahlig) → 2304² = 28,31 MB (−43,7 %). Grenze (b)
 * „Atlas ≤ 2048²" des V2-HD2D-Leitfadens bleibt um 12,5 % überschritten —
 * dokumentierte Lead-Abweichung 2026-11-29T08:47Z (siehe Lane-Doku).
 *
 * Dom-„512px Look“ (21:45Z): 512-px-Atlas, Mipmaps + lineares Verkleinern,
 * Vergrößerung bleibt Nearest (magFilter). Gezeichnet wird weiterhin in 32²
 * pro Sprite und nearest ×4 in die Zelle hochskaliert — echte 512-px-Inhalte
 * liefert die Asset-Schmiede, diese Datei liefert die Atlas-/Sampler-Infra.
 */
import * as THREE from "three";
import { C, PAL } from "../palette";

export const ATLAS_COLS = 4; // Frames
export const ATLAS_ROWS = 4; // 3 Typen + 1 Reserve-Reihe → Mock-Atlas exakt 384²
export const CELL = 96; // 96px-Zellen (VRAM-FIX cell96; UPSCALE 3× ganzzahlig)
const BASE = 32; // Zeichnung in 32², nearest ×3 in die 96er-Zelle
const UPSCALE = CELL / BASE;

/** Legacy-PNG-freie Canvas-Zeichnung: Pixel direkt setzen (32²-Quellzelle). */
function drawSprite(
  img: ImageData,
  ox: number,
  oy: number,
  frame: number,
  kind: number,
): void {
  const put = (x: number, y: number, c: number) => {
    if (x < 0 || y < 0 || x >= BASE || y >= BASE) return;
    const i = ((oy + y) * (BASE * ATLAS_COLS) + (ox + x)) * 4;
    img.data[i] = (c >> 16) & 0xff;
    img.data[i + 1] = (c >> 8) & 0xff;
    img.data[i + 2] = c & 0xff;
    img.data[i + 3] = 255;
  };

  const bob = [0, 1, 2, 1][frame]; // Lauf-Bob 0-1-2-1
  const leg = frame === 1 ? 1 : frame === 3 ? -1 : 0;

  if (kind === 0) {
    // Moorratte: breiter flacher Körper, Stummelbeine (füllt die Zelle aus)
    const body = PAL[30], dark = PAL[29], light = PAL[31];
    for (let y = 8; y <= 27; y++) {
      for (let x = 4; x <= 28; x++) {
        const edge = y === 8 || y === 27 || x === 4 || x === 28;
        const top = y <= 11;
        let c: number = body;
        if (edge) c = PAL[0];
        else if (top) c = light;
        else if (y >= 23 || x <= 7) c = dark;
        put(x, y - bob, c);
      }
    }
    put(23, 12 - bob, PAL[13]); // Auge
    put(8 + leg, 28 - bob, PAL[0]);
    put(23 - leg, 28 - bob, PAL[0]);
  } else if (kind === 1) {
    // Irrlicht: schwebende Flamme (keine Beine, Bob stärker)
    const core = PAL[22], mid = PAL[19], edge = PAL[17];
    const lift = 3 - bob;
    for (let y = 0; y <= 15; y++) {
      const half = 3 + Math.floor((15 - y) / 4);
      for (let x = 13 - half; x <= 18 + half; x++) {
        const c: number = y > 10 ? core : y > 6 ? mid : edge;
        put(x, y + lift, c);
      }
    }
    put(13, 8 + lift, PAL[0]);
    put(18, 8 + lift, PAL[0]);
  } else {
    // Moorleiche: aufrechter Körper, hangende Arme, schleppende Beine
    const body = PAL[16], dark = PAL[14], light = PAL[18];
    for (let y = 8; y <= 24; y++) {
      for (let x = 11; x <= 20; x++) {
        const edge = y === 8 || x === 11 || x === 20;
        let c: number = body;
        if (edge) c = PAL[0];
        else if (y <= 10) c = light;
        else if (y >= 20) c = dark;
        put(x, y - bob, c);
      }
    }
    for (let x = 12; x <= 19; x++) put(x, 7 - bob, PAL[0]); // Kopf-Kontur
    for (let y = 9; y <= 12; y++) { put(11, y - bob, PAL[0]); put(20, y - bob, PAL[0]); }
    put(14, 10 - bob, PAL[13]); // Glutaugen
    put(17, 10 - bob, PAL[13]);
    put(12 + leg, 25 - bob, PAL[0]);
    put(18 - leg, 25 - bob, PAL[0]);
  }
}

/** Atlas-Textur: Mock 384², Zellen 96×96. Mipmaps + trilinear
 *  beim Verkleinern (Dom 21:45Z), Vergrößerung bleibt Nearest (§6.1). */
/** Mock-Atlas-Canvas (384², Zellen 96²): 3 Typen in Reihen, 4 Frames in Spalten. */
export function createMockAtlasCanvas(): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = CELL * ATLAS_COLS; // CELL*4
  cv.height = CELL * ATLAS_ROWS; // CELL*4
  const ctx = cv.getContext("2d")!;
  // Zeichnung in 32²-Quellzellen, nearest ×4 in die 128er-Zellen blitten
  const src = ctx.createImageData(BASE * ATLAS_COLS, BASE * ATLAS_ROWS);
  for (let kind = 0; kind < 3; kind++) { // 3 Typen; Reihe 4 bleibt Reserve
    for (let frame = 0; frame < ATLAS_COLS; frame++) {
      drawSprite(src, frame * BASE, kind * BASE, frame, kind);
    }
  }
  const dst = ctx.createImageData(cv.width, cv.height);
  const srcW = BASE * ATLAS_COLS;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < srcW; x++) {
      const si = (y * srcW + x) * 4;
      if (src.data[si + 3] === 0) continue;
      const c = (src.data[si] << 16) | (src.data[si + 1] << 8) | src.data[si + 2];
      const bx = x * UPSCALE, by = y * UPSCALE; // 32²-Quellpixel → 3×3-Block
      for (let dy = 0; dy < UPSCALE; dy++) {
        for (let dx = 0; dx < UPSCALE; dx++) {
          const px = bx + dx, py = by + dy;
          const di = (py * cv.width + px) * 4;
          dst.data[di] = (c >> 16) & 0xff;
          dst.data[di + 1] = (c >> 8) & 0xff;
          dst.data[di + 2] = c & 0xff;
          dst.data[di + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(dst, 0, 0);
  return cv;
}

export function makeEnemyAtlas(): THREE.Texture {
  const tex = new THREE.CanvasTexture(createMockAtlasCanvas());
  tex.flipY = false; // Zeile 0 im Shader = oberste Canvas-Zeile (Typ 0)
  tex.magFilter = THREE.NearestFilter; // Vergrößerung pixelig (Dom 21:45Z)
  tex.minFilter = THREE.LinearMipmapLinearFilter; // trilinear beim Verkleinern
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace; // Raw-Bytes — Shader macht DIE EINE pow(2.2)-Konversion
  return tex;
}

// ---------------------------------------------------------------------------
// Reale Gegner-Atlanten (m11-render3d-billboard-atlas, K2)
//
// Vertrag (docs/lanes/m11-render3d-billboard-atlas.md, K1): Rezepte aus
// assets/recipes/enemies/<id>-prop.json werden zur Laufzeit in einen
// KOMBINIERTEN Atlas gebacken: Klassen-Block = 384² (4 Spalten Frames ×
// 4 Reihen Richtungen: 0 vorne/S, 1 Seite/W, 2 hinten/N, 3 Seite gespiegelt),
// Zellen 96². Blöcke pro Kante = ceil(sqrt(Klassen + 1 Mock-Block)).
// Sampler wie Mock: mag Nearest, min LinearMipmapLinear, flipY=false.
// ---------------------------------------------------------------------------

/** Richtungen pro Klassen-Block (Reihe 3 ist gespiegelte Reihe 1). */
export const ATLAS_DIRS = 4;

/** Rezept-Subset, das der Bake braucht (aus <class>-prop.json). */
export interface EnemyBakeRecipe {
  id: string;
  heightM: number;
  parts: {
    shape: string;
    sizeM: [number, number, number];
    offsetM: [number, number, number];
    colorRole: string;
    /** Name des Parts (procHover: bobPhaseDeg je Name). */
    name?: string;
    /** Gruppen-Key (procWalkStubby/procSwayStep: legGroups/swayGroups/pulseGroup). */
    group?: string;
  }[];
  animation: { kind: string; frames: number } & Record<string, unknown>;
}

/**
 * Klassen-Eingabe für den kombinierten Atlas: ENTWEDER Rezept (Runtime-Bake
 * aus Parts, m11-render3d-billboard-atlas K2) ODER vorgerendertes Sheet
 * (PNG, 4×4 Zellen à 96px = 384²-Block; Reihen S/W/N/gespiegeltes-W — abgeleitet
 * aus den 8×8-Kontaktbögen der Humanoid-16-Schmiede, Frames 0/2/4/6).
 */
export interface AtlasClassInput {
  classId: string;
  recipe?: EnemyBakeRecipe;
  /** Sheet-Canvas (4×4 Zellen à 96px, Block 384²; loadSheetCanvas liefert
   *  einen oversized 512²-Container → Block wird bereichsgecropt). Reihe 0 = oben = Richtung S. */
  sheet?: HTMLCanvasElement;
  /** Welt-Höhe der Billboard-Plane (Meter). Rezept-Eingaben nehmen
   * recipe.heightM (Fallback), Sheets brauchen heightM explizit. */
  heightM?: number;
}

/** Rein: Block-Plan für N Klassen + M Mock-Blöcke (je Mock-Typ einer, Test K4). */
export interface AtlasBlockPlan {
  /** Blöcke pro Kante (Kante = blocks * CELL * ATLAS_COLS px). */
  blocks: number;
  /** Block-Index der Klasse, Reihenfolge = Eingabe. */
  blockOf: number[];
  /** Erster Mock-Block-Index (= Klassenzahl); Mock t → mockBlock + t. */
  mockBlock: number;
  /** Zahl der Mock-Blöcke. */
  mockBlocks: number;
}

export function planAtlasBlocks(classCount: number, mockBlocks = 3): AtlasBlockPlan {
  const blocks = Math.max(1, Math.ceil(Math.sqrt(classCount + mockBlocks)));
  return {
    blocks,
    blockOf: Array.from({ length: classCount }, (_, i) => i),
    mockBlock: classCount,
    mockBlocks,
  };
}

/** Rein: Pixel-Ursprung einer Atlas-Zelle (Test K4, Frame-Sampling).
 * Block → (blockX, blockY) im Block-Gitter wie im Shader: blockX = block mod
 * blocks, blockY = floor(block / blocks); Spalte = blockX*4 + frame,
 * Reihe = blockY*4 + dir. */
export function atlasCellOrigin(
  block: number,
  frame: number,
  dir: number,
  blocks: number,
): { px: number; py: number } {
  const blockX = block % blocks;
  const blockY = Math.floor(block / blocks);
  const px = (blockX * ATLAS_COLS + frame) * CELL;
  const py = (blockY * ATLAS_ROWS + dir) * CELL;
  return { px, py };
}

/** Status des kombinierten Atlas (Abnahme: ≥3 Klassen real, Rest Mock-Fallback). */
export interface BillboardAtlasStatus {
  /** Klassen mit echtem gebackenem Block. */
  real: string[];
  /** Klassen/Typen, die auf den Mock-Block fallen (kein Rezept/Bake). */
  fallback: string[];
  blocks: number;
  /** false = Bake komplett fehlgeschlagen → alles Mock (kein Crash). */
  baked: boolean;
}

/** Kombinierter Atlas + Abfragen für BillboardLayer. */
export interface BillboardAtlas {
  texture: THREE.Texture;
  status: BillboardAtlasStatus;
  /** Block-Index je Sim-Typ (Index = type); Mock-Block für Typen ohne Klasse. */
  blockForType(type: number): number;
  /** Welt-Höhe der Billboard-Plane je Sim-Typ (Meter). */
  worldHeightForType(type: number): number;
  /** true, wenn der Typ echte Frames zeigt (kein Mock). */
  isRealType(type: number): boolean;
}

/** Palettenrolle ("blueGrey (Fell, Ruecken)") → Hexwert aus src/palette.ts. */
function roleColorHex(colorRole: string): number {
  const name = colorRole.split(/[\s(]/)[0];
  const idx = (C as Record<string, number | undefined>)[name];
  return PAL[idx ?? 0] ?? PAL[0];
}

const DEG = Math.PI / 180;

/** 3-Stufen-Toon-Gradient (Grafik-Bibel v2: Toon-Licht 3 Stufen). */
function toonGradientMap(): THREE.DataTexture {
  const data = new Uint8Array([115, 115, 115, 255, 179, 179, 179, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Baut die Part-Bäume je Animationskind (Muster der Probe-Skripte m11-proc-anim-*). */
interface BakedClass {
  root: THREE.Object3D;
  applyPose: (frame: number) => void;
  heightM: number;
}

function buildBakedClass(recipe: EnemyBakeRecipe): BakedClass {
  const anim = recipe.animation as {
    kind: string;
    frames: number;
    pivotsM?: Record<string, number[]>;
    legAnglesDeg?: Record<string, number>[];
    swingDeg?: number;
    bodyBobM?: number[];
    tailPivotM?: number[];
    tailRestTiltDeg?: number;
    tailYawDeg?: number[];
    scalePivotM?: number[];
    scalePulse?: { x: number; y: number }[];
    wingAnglesDeg?: Record<string, number>[];
    // Group-basierte Specs (m11-proc-anim-sonderformen/quadrupede-w2):
    legGroups?: Record<string, string>; // legKey → part.group
    legPhase?: Record<string, number>[]; // [frame][legKey] Grad (x-Achse)
    legPivotsM?: Record<string, number[]>;
    swayGroups?: Record<string, string>; // swayKey → part.group
    swayM?: Record<string, number>[]; // [frame][swayKey] Grad (z-Achse)
    swayPivotsM?: Record<string, number[]>;
    pulseGroup?: string;
    pulseM?: number[];
    pulsePivotM?: number[];
    bodyRollDeg?: number[]; // Ganzer-Körper-Wank um z am Boden-Punkt
    // Schweber (m11-proc-anim-schweber): Phase je NAMED Part, 90er-Schritte.
    bobPhaseDeg?: Record<string, number>;
    hoverM?: number;
  };
  const root = new THREE.Object3D();
  const pivotNodes: { node: THREE.Object3D; kind: "leg" | "tail" | "wing" | "sway" | "pulse"; name: string }[] = [];
  const bobNodes: { node: THREE.Object3D; phaseSteps: number }[] = []; // procHover
  const gradient = toonGradientMap();

  const legNames = new Set(Object.keys(anim.pivotsM ?? {}));
  const wingNames = [...legNames].filter((n) => n.startsWith("wing"));
  const isTail = (p: { offsetM: number[] }) => {
    const t = anim.tailPivotM;
    return !!t && Math.abs(t[0] - p.offsetM[0]) < 1e-6 && Math.abs(t[2] - p.offsetM[2]) < 1e-6;
  };
  /** Art des Parts (Pivot-Match über Offset, Flieger über Pivot-Namen, Gruppe
   * über p.group — Reihenfolge: Gruppe, Flieger-Pivot, Bein, Schweif). */
  const kindOf = (p: EnemyBakeRecipe["parts"][number]): { kind: "leg" | "tail" | "wing"; name: string } | null => {
    for (const w of wingNames) {
      const pv = anim.pivotsM![w];
      if (Math.abs(pv[0] - p.offsetM[0]) < 1e-6 && Math.abs(pv[2] - p.offsetM[2]) < 1e-6) {
        return { kind: "wing", name: w };
      }
    }
    for (const leg of legNames) {
      if (leg.startsWith("wing")) continue; // Flügel oben behandelt
      const pv = anim.pivotsM![leg];
      if (Math.abs(pv[0] - p.offsetM[0]) < 1e-6 && Math.abs(pv[2] - p.offsetM[2]) < 1e-6) {
        return { kind: "leg", name: leg };
      }
    }
    if (isTail(p)) return { kind: "tail", name: "tail" };
    const role = p.colorRole.toLowerCase();
    for (const w of wingNames) {
      const side = w === "wingLeft" ? "links" : "rechts";
      if (role.includes("fluegel") && role.includes(side)) return { kind: "wing", name: w };
    }
    return null;
  };
  /** Group-basierte Specs (bomber/treant): Part.group → Pivot-Node. */
  const groupOf = (p: EnemyBakeRecipe["parts"][number]):
    | { kind: "leg" | "sway" | "pulse"; name: string; pivotPos: number[] | undefined }
    | null => {
    for (const [legKey, g] of Object.entries(anim.legGroups ?? {})) {
      if (p.group === g) return { kind: "leg", name: legKey, pivotPos: anim.legPivotsM?.[legKey] };
    }
    for (const [swayKey, g] of Object.entries(anim.swayGroups ?? {})) {
      if (p.group === g) return { kind: "sway", name: swayKey, pivotPos: anim.swayPivotsM?.[swayKey] };
    }
    if (anim.pulseGroup && p.group === anim.pulseGroup) {
      return { kind: "pulse", name: "pulse", pivotPos: anim.pulsePivotM };
    }
    return null;
  };
  const isHover = anim.kind === "procHover";

  for (const p of recipe.parts) {
    const hex = roleColorHex(p.colorRole);
    const emissive = p.colorRole.startsWith("glow");
    const mesh = new THREE.Mesh(
      p.shape === "box"
        ? new THREE.BoxGeometry(p.sizeM[0], p.sizeM[1], p.sizeM[2])
        : p.shape === "cone"
          ? new THREE.ConeGeometry(p.sizeM[0] / 2, p.sizeM[1], 6)
          : new THREE.CylinderGeometry(p.sizeM[0] / 2, p.sizeM[0] / 2, p.sizeM[1], 6),
      emissive
        ? new THREE.MeshBasicMaterial({ color: hex })
        : new THREE.MeshToonMaterial({ color: hex, gradientMap: gradient }),
    );
    // Box zentriert, Kegel/Zylinder mit Basis auf offsetM (Probe-Muster)
    mesh.position.set(
      p.offsetM[0],
      p.offsetM[1] + (p.shape === "box" ? 0 : p.sizeM[1] / 2),
      p.offsetM[2],
    );

    // Group-basierte Specs zuerst (bomber/treant haben keine pivotsM)
    const grp = groupOf(p);
    if (grp && grp.pivotPos) {
      const pv = grp.pivotPos;
      const pivot = new THREE.Object3D();
      pivot.position.set(pv[0], pv[1], pv[2]);
      mesh.position.set(p.offsetM[0] - pv[0], p.offsetM[1] - pv[1], p.offsetM[2] - pv[2]);
      pivot.add(mesh);
      root.add(pivot);
      pivotNodes.push({ node: pivot, kind: grp.kind, name: grp.name });
    } else if (isHover) {
      // procHover: JEDES Part bobbt mit eigener Phase (90er-Schritte = 1 Frame
      // zeitversetzt, Muster m11-proc-anim-schweber-Probe partBob()).
      const deg = anim.bobPhaseDeg?.[p.name ?? ""] ?? 0;
      const bob = new THREE.Object3D();
      bob.position.copy(mesh.position);
      mesh.position.set(0, 0, 0);
      bob.add(mesh);
      root.add(bob);
      bobNodes.push({ node: bob, phaseSteps: Math.round(deg / 90) % 4 });
    } else {
      const kind = kindOf(p);
      if (kind) {
        const pv = kind.kind === "tail" ? anim.tailPivotM! : anim.pivotsM![kind.name];
        const pivot = new THREE.Object3D();
        if (kind.kind === "tail") pivot.rotation.order = "YXZ"; // rotY(rotX(v)) wie Probe
        pivot.position.set(pv[0], pv[1], pv[2]);
        mesh.position.set(p.offsetM[0] - pv[0], p.offsetM[1] - pv[1], p.offsetM[2] - pv[2]);
        pivot.add(mesh);
        root.add(pivot);
        pivotNodes.push({ node: pivot, kind: kind.kind, name: kind.name });
      } else {
        root.add(mesh);
      }
    }
  }

  const bob = (f: number) => anim.bodyBobM?.[f] ?? 0;
  const applyPose = (frame: number) => {
    root.position.y = isHover ? 0 : bob(frame); // Hover: Bob über Part-Phasen
    root.scale.set(1, 1, 1);
    root.rotation.z = ((anim.bodyRollDeg?.[frame] ?? 0) * DEG); // procSwayStep: Wank
    if (anim.kind === "procSquashStretch") {
      const pulse = anim.scalePulse?.[frame] ?? { x: 1, y: 1 };
      root.scale.set(pulse.x, pulse.y, pulse.x); // scalePivotM = Bodenbasis [0,0,0]
    }
    for (const { node, kind, name } of pivotNodes) {
      if (kind === "leg") {
        node.rotation.x =
          (anim.legAnglesDeg?.[frame]?.[name] ?? anim.legPhase?.[frame]?.[name] ?? 0) * DEG;
      } else if (kind === "tail") {
        node.rotation.x = -(anim.tailRestTiltDeg ?? 0) * DEG;
        node.rotation.y = (anim.tailYawDeg?.[frame] ?? 0) * DEG;
      } else if (kind === "sway") {
        node.rotation.z = (anim.swayM?.[frame]?.[name] ?? 0) * DEG;
      } else if (kind === "pulse") {
        const s = anim.pulseM?.[frame] ?? 1;
        node.scale.set(s, s, s); // Zünder-Puls: gleichmäßige Skalierung um Pivot
      } else {
        node.rotation.z = -(anim.wingAnglesDeg?.[frame]?.[name] ?? 0) * DEG; // Renderer negiert (Probe-Muster)
      }
    }
    for (const { node, phaseSteps } of bobNodes) {
      node.position.y = bob((frame + phaseSteps) % 4);
    }
  };
  return { root, applyPose, heightM: recipe.heightM };
}

interface ViewPixels {
  dir: number;
  frame: number;
  img: ImageData; // CELL² RGBA, Reihe 0 = oben (flipY=false-Vertrag)
}

const BAKE_DIRS = [0, 1, 2]; // Reihe 3 = gespiegelte Reihe 1

/**
 * Bake-Cache: classId → 384²-Canvas (4×4 Zellen à 96px). Der Atlas-Rebuild
 * nach dem Sheet-Load (K2) komponiert daraus, ohne die Rezept-Klassen ein
 * zweites Mal durch den Offscreen-Renderer zu schicken.
 */
const bakeCache = new Map<string, HTMLCanvasElement>();

/** Backt eine Rezept-Klasse in ein 384²-Canvas (Spalten = Frames, Reihen = dirs). */
function bakeClassCanvas(recipe: EnemyBakeRecipe, renderer: THREE.WebGLRenderer): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = CELL * ATLAS_COLS;
  cv.height = CELL * ATLAS_ROWS;
  const ctx = cv.getContext("2d")!;
  for (const view of bakeClassCells(recipe, renderer)) {
    ctx.putImageData(view.img, view.frame * CELL, view.dir * CELL);
    if (view.dir === 1) {
      // Reihe 3 = gespiegelte Seite: Zelle horizontal flippen
      const tmp = document.createElement("canvas");
      tmp.width = CELL;
      tmp.height = CELL;
      const tctx = tmp.getContext("2d")!;
      tctx.translate(CELL, 0);
      tctx.scale(-1, 1);
      tctx.drawImage(cv, view.frame * CELL, view.dir * CELL, CELL, CELL, 0, 0, CELL, CELL);
      ctx.drawImage(tmp, view.frame * CELL, 3 * CELL);
    }
  }
  return cv;
}

/** Rendert eine Klasse aus dem Rezept in Zell-Pixel (offscreen WebGL2). */
function bakeClassCells(recipe: EnemyBakeRecipe, renderer: THREE.WebGLRenderer): ViewPixels[] {
  const baked = buildBakedClass(recipe);
  const scene = new THREE.Scene();
  scene.add(baked.root);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const sun = new THREE.DirectionalLight(0xffffff, 1.0);
  sun.position.set(-0.5, 1.0, 0.7);
  scene.add(sun);

  // Framing aus der REALEN Part-Bounding-Box (alle Frames vereint), nicht aus
  // einem heightM-Quadrat ab Boden (art-director FAIL K5, 4 Typen < 4/5):
  // Flieger (Spannweite > heightM, z. B. reaper_bat 1,64 m) wurden an den
  // Zellrand abgeschnitten (Flügel = 1-px-Linien), Hover-Modelle (wisp/
  // horror, Höhe = hoverM) klebten am oberen Zellrand und wirkten wie
  // Planken. Ortho-Fenster = größte BBox-Ausdehnung + 12 % Luft, zentriert
  // auf den BBox-Mittelpunkt.
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  for (let f = 0; f < recipe.animation.frames; f++) {
    baked.applyPose(f);
    tmp.setFromObject(baked.root);
    box.union(tmp);
  }
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const half = Math.max(size.x, size.y, size.z) * 0.5 * 1.12;
  const azim = [0, Math.PI / 2, Math.PI]; // 0: von +z (vorne), 1: von +x (Seite), 2: von -z (hinten)
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 50);
  const target = center.clone();

  const buf = new Uint8Array(CELL * CELL * 4);
  const out: ViewPixels[] = [];
  for (let frame = 0; frame < recipe.animation.frames; frame++) {
    baked.applyPose(frame);
    for (let d = 0; d < BAKE_DIRS.length; d++) {
      const a = azim[d];
      cam.position.set(target.x + Math.sin(a) * 10, target.y, target.z + Math.cos(a) * 10);
      cam.lookAt(target);
      renderer.render(scene, cam);
      // three r187-Konstanten sind nicht mehr GL-Enums → rohe GL-Werte nehmen
      const gl = renderer.getContext();
      gl.readPixels(0, 0, CELL, CELL, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      // GL liest bottom-up → Vertrag: Reihe 0 = oben
      const img = new ImageData(CELL, CELL);
      for (let y = 0; y < CELL; y++) {
        img.data.set(buf.subarray(y * CELL * 4, (y + 1) * CELL * 4), (CELL - 1 - y) * CELL * 4);
      }
      out.push({ dir: d, frame, img });
    }
  }
  return out;
}

/**
 * Kombinierter Gegner-Atlas: echte Klassenblöcke (Runtime-Bake aus Rezepten)
 * + Mock-Blöcke als Fallback. `typeClassIds[type]` = Klassen-Id des Sim-Typs
 * (oder null → Mock-Fallback-Block). Wirft bei fehlendem WebGL → Aufrufer
 * fängt und fällt komplett auf Mock zurück (Status-Flag, kein Crash).
 */
export function buildBillboardAtlas(
  inputs: AtlasClassInput[],
  typeClassIds: (string | null)[],
): BillboardAtlas {
  // Mock-Blöcke decken NUR die ungebundenen Typen ab — auf 3 gekappt
  // (MOCK_TYPE_HEIGHT hat 3 Ausprägungen; blockForType klemmt an).
  const fallbackTypeCount = Math.min(
    3,
    Math.max(1, typeClassIds.filter((c) => c === null).length),
  );
  const plan = planAtlasBlocks(inputs.length, fallbackTypeCount);
  const edge = plan.blocks * CELL * ATLAS_COLS; // px pro Atlas-Kante
  const cv = document.createElement("canvas");
  cv.width = edge;
  cv.height = edge;
  const ctx = cv.getContext("2d")!;

  // Mock-Blöcke einzeichnen (Fallback je Mock-Typ: dessen Frames in ALLEN
  // 4 Richtungs-Reihen wiederholt — der Shader liest Reihen als Richtungen).
  const mock = createMockAtlasCanvas();
  for (let t = 0; t < plan.mockBlocks; t++) {
    const srcY = Math.min(t, ATLAS_ROWS - 1) * CELL;
    for (let dir = 0; dir < ATLAS_DIRS; dir++) {
      const o = atlasCellOrigin(plan.mockBlock + t, 0, dir, plan.blocks);
      ctx.drawImage(mock, 0, srcY, CELL * ATLAS_COLS, CELL, o.px, o.py, CELL * ATLAS_COLS, CELL);
    }
  }

  // Offscreen-Renderer nur nötig, wenn Rezept-Klassen UNCACHED sind — der
  // Sheet-Rebuild trifft dann nur den Cache (kein zweiter Bake-Durchlauf).
  const missing = inputs.filter((i) => i.recipe && !bakeCache.has(i.classId));
  let renderer: THREE.WebGLRenderer | null = null;
  if (missing.length > 0) {
    renderer = new THREE.WebGLRenderer({
      canvas: document.createElement("canvas"),
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(CELL, CELL, false);
  }
  try {
    for (let b = 0; b < inputs.length; b++) {
      const input = inputs[b];
      const o = atlasCellOrigin(b, 0, 0, plan.blocks);
      if (input.sheet) {
        // Vorgerendertes Sheet (Humanoid-16-Schmiede): Block aus dem Sheet-
        // Canvas BEREICHSGECROPT übernehmen (Reihenfolge S/W/N/W* =
        // Shader-Vertrag, Reihe 0 oben). Crop mit Blockgröße (CELL×ATLAS_COLS):
        // loadSheetCanvas (billboards.ts) legt den Canvas OVERSIZED an (512²)
        // und zeichnet das Sheet (384² bei 96px-Zellen) natural-size oben
        // links — drawImage ohne Source-Rect würde in Nachbarblöcke übermalen.
        const blockPx = CELL * ATLAS_COLS;
        ctx.drawImage(input.sheet, 0, 0, blockPx, blockPx, o.px, o.py, blockPx, blockPx);
        continue;
      }
      let baked = bakeCache.get(input.classId);
      if (!baked) {
        baked = bakeClassCanvas(input.recipe!, renderer!);
        bakeCache.set(input.classId, baked);
      }
      ctx.drawImage(baked, o.px, o.py);
    }
  } finally {
    renderer?.dispose();
    renderer?.forceContextLoss();
  }

  // GPU-Upload via DataTexture (nicht CanvasTexture): der Canvas-Upload mit
  // Mipmaps + premultiplied-Alpha-Quirks hat in der App zu Block-Sampling-
  // Ausfällen geführt (nur Block 0 sichtbar); getImageData → RGBA-Bytes ist
  // deterministisch. Reihe 0 = oben (flipY=false-Vertrag, Bake flippt schon).
  const data = new Uint8Array(ctx.getImageData(0, 0, cv.width, cv.height).data);
  const tex = new THREE.DataTexture(data, cv.width, cv.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  // KEIN SRGBColorSpace: WebGL2 lädt SRGB-Texturen als SRGB8_ALPHA8 → Sampling
  // dekodiert bereits nach linear; der Fragment-Shader pow(c,2.2) würde ZWEIMAL
  // konvertieren → Billboard kollabiert zu Schwarz (art-director FAIL 3/5,
  // Beleg Szene A vs. atlas-block-wolf). Raw-Bytes + eine pow(2.2) im Shader.
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  const lookup = createAtlasLookup(inputs, typeClassIds, plan);
  // KTX2/ASTC-Upgrade (Lane m11-render3d-atlas-compress K2): Capability-Gate,
  // Stale-Schutz über Manifest-Checksumme; Fallback = diese RGBA8-DataTexture.
  if (typeof window !== "undefined" && typeof fetch === "function") {
    // ?noastc=1: RGBA8-Pfad erzwingen (Bake-Extraktion + A/B-Probe).
    const noastc = new URLSearchParams(window.location.search).get("noastc") === "1";
    if (!noastc) void upgradeAtlasToAstc(tex, data, plan);
  }
  return { texture: tex, ...lookup };
}

// ---------------------------------------------------------------------------
// KTX2/ASTC-Kompression des kombinierten Atlas (Lane m11-render3d-atlas-compress, K2)
//
// Der Runtime-Bake (buildBillboardAtlas) bleibt QUELLE DER WAHRHEIT und
// Fallback. Vor dem Commit gebackener ASTC-Atlas (public/v2/enemies/
// atlas-combined.ktx2 + -json, Bake: scripts/m11-atlas-ktx2-bake.mjs) ersetzt
// die RGBA8-DataTexture nach dem Bind — nur wenn:
//   1. der Kontext WEBGL_compressed_texture_astc anbietet (K1b: RPL-S-iGPU
//      real, Android GLES 3.2 Kern-Garantie),
//   2. Manifest + KTX2 ladbar sind und edge/blocks zur Laufzeit-Planung
//      passen, und
//   3. die Manifest-Checksumme (FNV-1a-32 über die gebackenen RGBA-Bytes)
//      den AKTUELLEN Bake bestätigt — sonst Rezept/Sheet-Drift → RGBA8 bleibt.
//
// Wird ASTC gebunden, ist der Atlas-VRAM von 28,31 MB (RGBA8 + Mipmaps) auf
// die komprimierte Größe gefallen (ASTC 4×4: 7,08 MB / 6×6: 3,15 MB) — der
// Stale-Fallback ist der unkomprimierte Pfad (kein Fake-Gewinn). Der Tausch
// nutzt dieselben Publish-Hooks wie bindSheets (billboards.ts, fremd-claimt):
// uniforms.uAtlas.value + window.__lf3dBillboardAtlas.texture (Probe-Vertrag).
// ---------------------------------------------------------------------------

/** KTX2-Assets (gebacken, im Repo; Bake: scripts/m11-atlas-ktx2-bake.mjs). */
export const ATLAS_KTX2_MANIFEST_URL = "/v2/enemies/atlas-combined.json";
export const ATLAS_KTX2_URL = "/v2/enemies/atlas-combined.ktx2";

/** Vulkan-VkFormat-Werte (KTX2-vkFormat-Feld) der gebackenen ASTC-Varianten. */
export const VK_FORMAT_ASTC_4X4_UNORM_BLOCK = 158;
export const VK_FORMAT_ASTC_6X6_UNORM_BLOCK = 162;

/** VkFormat → three-Formatkonstante (GL-Enum 0x93B0/0x93B4). */
const THREE_ASTC_FORMAT: Record<
  number,
  typeof THREE.RGBA_ASTC_4x4_Format | typeof THREE.RGBA_ASTC_6x6_Format
> = {
  [VK_FORMAT_ASTC_4X4_UNORM_BLOCK]: THREE.RGBA_ASTC_4x4_Format,
  [VK_FORMAT_ASTC_6X6_UNORM_BLOCK]: THREE.RGBA_ASTC_6x6_Format,
};

/** Manifest des gebackenen ASTC-Atlas (public/v2/enemies/atlas-combined.json). */
export interface AtlasKtx2Manifest {
  vkFormat: number;
  /** ASTC-Block-Dimensionen (Qualitätswahl des Bakes). */
  blockW: number;
  blockH: number;
  /** Atlas-Kante px + Blockzahl (Kanten = blocks × 384). */
  edge: number;
  blocks: number;
  levelCount: number;
  /** Summe der Level-ByteLengths (tatsächlicher komprimierter VRAM). */
  compressedBytes: number;
  /** FNV-1a-32 über die gebackenen RGBA-Bytes (Basis-Mip) — Stale-Schutz. */
  checksum: number;
  bakedAt: string;
  /** Qualitätsbericht des Bakes (astcenc-Rückdekodierung, level 0). */
  quality: { maxDiff: number; pctDiffOver8: number; psnrDb: number; candidates: Record<string, { maxDiff: number; pctDiffOver8: number; psnrDb: number }> };
}

/** Rein: FNV-1a 32-Bit über Bytes (Test-Pin: Stale-Schutz-Checksumme). */
export function fnv1a32(data: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Ein KTX2-Level (komprimierte Blöcke + Mip-Dimensionen). */
export interface AtlasKtx2Level {
  data: Uint8Array;
  width: number;
  height: number;
}

/** Rein: minimaler KTX2-v20-Container-Parser (supercompressionScheme 0, kein
 *  DFD-Parsen nötig — vkFormat + Level-Indizes reichen für den Direct-Upload).
 *  Test-Pin: Header-Magic + Level-Geometrie. */
export function parseKtx2Astc(
  buf: ArrayBuffer,
): { vkFormat: number; width: number; height: number; levels: AtlasKtx2Level[] } | null {
  const b = new Uint8Array(buf);
  const magic = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb]; // «KTX 20»
  for (let i = 0; i < 8; i++) if (b[i] !== magic[i]) return null;
  const dv = new DataView(buf);
  const vkFormat = dv.getUint32(8, true);
  const width = dv.getUint32(16, true);
  const height = dv.getUint32(20, true);
  const levelCount = dv.getUint32(36, true);
  if (dv.getUint32(40, true) !== 0) return null; // supercompressionScheme 0
  const levels: AtlasKtx2Level[] = [];
  for (let l = 0; l < levelCount; l++) {
    const off = 68 + l * 32; // 68-Byte-Header, dann 32 B je Level (4×u64)
    const byteOffset = Number(dv.getBigUint64(off, true));
    const byteLength = Number(dv.getBigUint64(off + 8, true));
    let w = width;
    let h = height;
    for (let s = 0; s < l; s++) {
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
    }
    levels.push({ data: b.slice(byteOffset, byteOffset + byteLength), width: w, height: h });
  }
  return { vkFormat, width, height, levels };
}

/** ASTC-Upload-Capability (frischer webgl2-Kontext = gleiche GPU/Treiber-
 *  Realität im selben Browser; K1b funktional belegt). Modul-gecacht. */
let astcUploadSupport: boolean | null = null;
function astcUploadSupported(): boolean {
  if (astcUploadSupport !== null) return astcUploadSupport;
  try {
    const cv = document.createElement("canvas");
    const gl = cv.getContext("webgl2");
    astcUploadSupport = !!gl?.getExtension("WEBGL_compressed_texture_astc");
  } catch {
    astcUploadSupport = false;
  }
  return astcUploadSupport;
}

let astcPrefetch: Promise<{ manifest: AtlasKtx2Manifest; buf: ArrayBuffer } | null> | null = null;
function prefetchAstcAtlas(): Promise<{ manifest: AtlasKtx2Manifest; buf: ArrayBuffer } | null> {
  if (!astcPrefetch) {
    astcPrefetch = (async () => {
      try {
        const mRes = await fetch(ATLAS_KTX2_MANIFEST_URL);
        if (!mRes.ok) return null;
        const manifest = (await mRes.json()) as AtlasKtx2Manifest;
        const tRes = await fetch(ATLAS_KTX2_URL);
        if (!tRes.ok) return null;
        return { manifest, buf: await tRes.arrayBuffer() };
      } catch {
        return null;
      }
    })();
  }
  return astcPrefetch;
}

/**
 * Ersetzt die gebaute RGBA8-Atlas-DataTexture durch den gebackenen ASTC-KTX2-
 * Atlas (Capability-Gate + Stale-Schutz, siehe Abschnittskommentar). Schlägt
 * irgendein Schritt fehl, bleibt der unkomprimierte Pfad aktiv (console.info,
 * KEIN console.error — JS-Fehler-Budget der Probe).
 */
async function upgradeAtlasToAstc(
  tex: THREE.Texture,
  data: Uint8Array,
  plan: AtlasBlockPlan,
): Promise<void> {
  const w = window as unknown as {
    __lf3dBillboards?: { mesh?: THREE.InstancedMesh };
    __lf3dBillboardAtlas?: { texture?: THREE.Texture; sheetsReady?: boolean } & Record<string, unknown>;
  };
  // Auf den FINALEN Atlas warten (Sheet-Bind → Rebuild); Identity-Guard:
  // nur das Texture-Objekt wird ersetzt, das dieser Bake gebaut hat.
  for (let i = 0; i < 40; i++) {
    const hook = w.__lf3dBillboardAtlas;
    if (hook?.sheetsReady === true && hook?.texture === tex) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const hook = w.__lf3dBillboardAtlas;
  if (!hook || hook.texture !== tex) return; // Rebuild-Zwischenstand veraltet

  const pack = await prefetchAstcAtlas();
  if (!pack) {
    console.info("[sprites] ASTC-Atlas nicht verfügbar (Manifest/KTX2 fehlt) — RGBA8-Fallback bleibt.");
    return;
  }
  const { manifest, buf } = pack;
  const edge = plan.blocks * CELL * ATLAS_COLS;
  if (
    manifest.edge !== edge ||
    manifest.blocks !== plan.blocks ||
    manifest.checksum !== fnv1a32(data)
  ) {
    console.info(
      "[sprites] ASTC-Atlas veraltet (edge/blocks/checksum ≠ Runtime-Bake) — RGBA8-Fallback bleibt; Re-Bake: scripts/m11-atlas-ktx2-bake.mjs",
    );
    return;
  }
  if (!astcUploadSupported()) {
    console.info("[sprites] WEBGL_compressed_texture_astc nicht angeboten — RGBA8-Fallback bleibt.");
    return;
  }
  const threeFormat = THREE_ASTC_FORMAT[manifest.vkFormat];
  if (!threeFormat) {
    console.info("[sprites] ASTC-vkFormat unbekannt — RGBA8-Fallback bleibt.");
    return;
  }
  const parsed = parseKtx2Astc(buf);
  if (!parsed || parsed.width !== edge || parsed.height !== edge) {
    console.info("[sprites] KTX2-Container passt nicht — RGBA8-Fallback bleibt.");
    return;
  }
  const astcTex = new THREE.CompressedTexture(
    parsed.levels as unknown as { data: Uint8Array; width: number; height: number }[],
    edge,
    edge,
    threeFormat,
    THREE.UnsignedByteType,
  );
  astcTex.magFilter = THREE.NearestFilter; // Vertrag wie RGBA8-Pfad
  astcTex.minFilter = THREE.LinearMipmapLinearFilter;
  astcTex.generateMipmaps = false; // Mip-Kette gebacken (12 Level bis 1×1)
  astcTex.colorSpace = THREE.NoColorSpace;
  astcTex.needsUpdate = true;

  const mat = w.__lf3dBillboards?.mesh?.material as THREE.ShaderMaterial | undefined;
  if (!mat || mat.uniforms.uAtlas.value !== tex) {
    astcTex.dispose(); // Rebuild-Rennen verloren — der aktive Bake ruft erneut
    return;
  }
  tex.dispose();
  mat.uniforms.uAtlas.value = astcTex;
  hook.texture = astcTex;
  hook.compressed = {
    format: "ASTC",
    block: `${manifest.blockW}x${manifest.blockH}`,
    bytes: manifest.compressedBytes,
    levels: manifest.levelCount,
    rgba8Bytes: data.length + Math.floor(data.length / 3),
  };
  console.info(
    `[sprites] ASTC-Atlas gebunden (${manifest.blockW}x${manifest.blockH}): ${manifest.compressedBytes} B komprimiert statt ${data.length + Math.floor(data.length / 3)} B RGBA8+Mipmaps`,
  );
}

/** Mock-Atlas-Textur (Fallback-Pfad) — gleiche Sampling-Regeln wie kombiniert. */

/** Rein: UV einer Billboard-Zelle — SPIEGEL von BILLBOARD_FRAG in billboards.ts
 * (dort GLSL; beide müssen synchron gehalten werden, Test K4). */
export function billboardCellUv(
  block: number,
  frame: number,
  facing: number,
  blocks: number,
  uv: { x: number; y: number },
): { u: number; v: number } {
  const dir = facing % ATLAS_DIRS;
  const blockX = block % blocks;
  const blockY = Math.floor(block / blocks);
  const edge = blocks * ATLAS_COLS;
  const mx = facing >= 4 ? 1 - uv.x : uv.x;
  return {
    u: (blockX * ATLAS_COLS + frame) / edge + mx / edge,
    v: (blockY * ATLAS_ROWS + dir) / edge + (1 - uv.y) / edge,
  };
}

/** Reiner Typ→Block/-Höhe-Lookup (testbar ohne WebGL, Vertrag K2/K4). */
export function createAtlasLookup(
  inputs: AtlasClassInput[],
  typeClassIds: (string | null)[],
  plan: AtlasBlockPlan,
): {
  status: BillboardAtlasStatus;
  blockForType(type: number): number;
  worldHeightForType(type: number): number;
  isRealType(type: number): boolean;
} {
  const blockOfClass = new Map(inputs.map((inp, i) => [inp.classId, plan.blockOf[i]]));
  const heightOfClass = new Map(
    inputs.map((inp) => [inp.classId, inp.heightM ?? inp.recipe?.heightM ?? 1]),
  );
  const status: BillboardAtlasStatus = {
    real: inputs.map((i) => i.classId),
    fallback: typeClassIds
      .map((c, t) => (c === null || !blockOfClass.has(c) ? `type${t}` : ""))
      .filter(Boolean),
    blocks: plan.blocks,
    baked: true,
  };
  const MOCK_HEIGHT = [0.75, 1.1, 1.7]; // TYPE_HEIGHT der Mock-Sprites

  return {
    status,
    blockForType(type) {
      const cls = typeClassIds[type];
      if (cls && blockOfClass.has(cls)) return blockOfClass.get(cls)!;
      // Mock-Fallback: pro Fallback-Typ ein eigener Block (andere Fallback-
      // Typen zeigen verschiedene Mock-Sprites, wie vor der Verdrahtung).
      let fb = 0;
      for (let t = 0; t < type; t++) {
        const c = typeClassIds[t];
        if (!c || !blockOfClass.has(c)) fb++;
      }
      return plan.mockBlock + Math.min(fb, plan.mockBlocks - 1);
    },
    worldHeightForType(type) {
      const cls = typeClassIds[type];
      const h = cls ? heightOfClass.get(cls) : undefined;
      return h ?? MOCK_HEIGHT[type] ?? 1;
    },
    isRealType(type) {
      const cls = typeClassIds[type];
      return !!cls && blockOfClass.has(cls);
    },
  };
}

/** Weiche Kontakt-Ellipse (Bodenschatten der Billboards, §6.3).
 *
 * Lane m11-render3d-sprites-shadow-fix (K2): Zentral-Alpha 0.55 → 0.9 und
 * Mid-Alpha 0.3 → 0.5 (bei t = 0.6) — auf near-schwarzem Moorgrund war das
 * sichtbare Schattenband nur 7,5–9,5/255 absolut (Boden-Luma 16–25, Vorher-
 * Messung K1) und damit unlesbar. Erste Stufe (0.75/0.4) brach nach
 * Post-Pipeline-Kompression nur 9,3–10,9/255 (Nachmessung); zweite Stufe
 * (dieselbe Messung, 1 Wiederholung laut Lane-Regel) skaliert das effektive
 * Band-Alpha ×1,3 auf die Zielkorridor-Grenze. Weicher Falloff bleibt
 * (monoton, Rand == 0). Rein (Test K3): lineare Interpolation wie der
 * Canvas-Gradient.
 */
export const SHADOW_ALPHA_CENTER = 0.9;
export const SHADOW_ALPHA_MID = 0.5;
export const SHADOW_ALPHA_MID_T = 0.6;

export function shadowAlphaCurve(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  if (x <= SHADOW_ALPHA_MID_T) {
    return SHADOW_ALPHA_CENTER + ((SHADOW_ALPHA_MID - SHADOW_ALPHA_CENTER) * x) / SHADOW_ALPHA_MID_T;
  }
  return (SHADOW_ALPHA_MID * (1 - x)) / (1 - SHADOW_ALPHA_MID_T);
}

export function makeShadowTexture(): THREE.Texture {
  const s = 32;
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d")!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, `rgba(0,0,0,${SHADOW_ALPHA_CENTER})`);
  g.addColorStop(SHADOW_ALPHA_MID_T, `rgba(0,0,0,${SHADOW_ALPHA_MID})`);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.LinearFilter; // Schatten darf weich sein
  tex.minFilter = THREE.LinearFilter;
  return tex;
}
