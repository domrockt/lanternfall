/**
 * Boden-Decals für Waffen-Effekte (Lane m11-render3d-vfx-bind-frost-flegel K1/K2).
 *
 * WARUM EIGENE EBENE: Frostnova (Ring) und Kettenflegel (Sichel) sind laut
 * Waffen-VFX-Styleguide §5 Ebene 2 — „Boden-Decals: Füllungen von Sichel und
 * Ring …". Der bisherige Pfad (`WEAPON_VFX_SPRITES` → additiver Quad an der
 * Mündung, `src/render3d/fx.ts` spawnWeaponFx) legte die Form als Billboard auf
 * Brusthöhe ÜBER die Gegner und ohne Rotation — K0-Befund dieser Lane.
 *
 * AUFBAU (ein Draw-Call, damit das Budget „Draw-Calls +≤2" hält):
 *  - EIN Mesh mit GROUND_FX_CAPACITY Slots, je Slot ein 32×32-Gitter
 *    ((SEG+1)² Vertices). Ein Slot = eine Decal-Instanz.
 *  - Die Vertices werden beim SPAWN in Weltkoordinaten geschrieben und tragen
 *    die Terrainhöhe: `y = heightNearest(x, z) + GROUND_FX_LIFT_M` (Nachtrag
 *    Team, Lookdev Stufe 7 — eine flache Ebene versinkt im Relief und ist
 *    unsichtbar). Kein Schreiben pro Frame: nur der Frame-Index wandert über
 *    Uniforms.
 *  - Flipbook exakt nach `hold`-Ticks aus dem Rezept-JSON (kein Interpolieren),
 *    Dither der Zerfalls-Frames ist in den PNGs gebacken (Alpha binär →
 *    alphaTest 0.5).
 *  - Material: Alpha-Test, depthWrite aus, polygonOffset (Z-Fighting mit dem
 *    Boden), `renderOrder` VOR den transparenten Billboards (Gegner/Held
 *    zeichnen darüber).
 *  - Textur = der BESTEHENDE FX-Sprite-Atlas (fx.ts, 8×10 Tiles à 128 px,
 *    Nearest magFilter) — kein zweiter Atlas, kein zusätzlicher Upload
 *    (Atlas-Budget 80 Slots, Belegung nach dem Bind 75).
 *
 * Koordinaten: Bild-x zeigt nach +x, Bild-y nach +z (Bodenlage). Der Flegel
 * ist +x-orientiert (Bogen −110…+100°, Rezept-Notiz) — die Rotation kommt beim
 * Spawn aus der Blickrichtung, `mirror` spiegelt die Sichel für den
 * L5-Rückschwung.
 */
import * as THREE from "three";
import { mToPx, pxToM } from "../sim/units";
import { heightNearest } from "./worldfield";

/** Decal-Slots (Reihenfolge: ältester wird ersetzt — Styleguide §5: 48 global). */
export const GROUND_FX_CAPACITY = 8;
/** Gitter-Unterteilung je Kante (Nachtrag Lookdev: 32×32). */
export const GROUND_FX_SEGMENTS = 32;
/** Höhe über dem Terrain (m) — 0,03 wie `FX_RING.groundOffset`. */
export const GROUND_FX_LIFT_M = 0.03;
/** Kick des Flegel-Decals: 1 px entgegen der Schlagrichtung, 33 ms (Styleguide §2). */
export const GROUND_FX_KICK_M = 1 / 32;
export const GROUND_FX_KICK_S = 1 / 30;
/** L5-Rückschwung: gespiegelt, 100 ms versetzt (Briefing / Styleguide §4.2). */
export const GROUND_FX_BACKSWING_DELAY_S = 0.1;
/** Max. Mündungs-Abstand, bis der Spieleranker als Decal-Zentrum gilt (m). */
export const GROUND_FX_ANCHOR_MAX_M = 2.5;
/** Tile-Kante im FX-Atlas (fx.ts, FX_SPRITE_TILE_PX). */
export const GROUND_FX_TILE_PX = 128;

/** Ein gebackenes Decal-Flipbook (Werte 1:1 aus dem Rezept-JSON). */
export interface GroundFxSet {
  /** Datei-Basisname in `public/v2/fx/` (ohne `-f<N>.png`). */
  readonly id: string;
  readonly frames: number;
  /** Ticks je Frame (aus `hold`); Summe × 1/fps = Gesamtdauer. */
  readonly hold: readonly number[];
  readonly fps: number;
  /** Gezeichneter Radius im 128-px-Tile (Rezept `world_radius_px`). */
  readonly worldRadiusPx: number;
}

/**
 * Decal-Sets der gebundenen Waffen. Quelle: `(interner Beleg)*.json`
 * (frost-nova: 7 Frames/20 fps/hold 1×7/world_radius_px 60; flail-swing:
 * 4 Frames/20 fps/hold [1,3,1,1]/world_radius_px 57). Reihenfolge =
 * Atlas-Tiles (stabil, nie umsortieren).
 */
export const GROUND_FX_SETS: Readonly<Record<string, GroundFxSet>> = {
  "frost-nova": { id: "frost-nova", frames: 7, hold: [1, 1, 1, 1, 1, 1, 1], fps: 20, worldRadiusPx: 60 },
  "flail-swing": { id: "flail-swing", frames: 4, hold: [1, 3, 1, 1], fps: 20, worldRadiusPx: 57 },
  // K2: additives Funkenband derselben Sichel (nur F1 trägt Pixel, Rezept-Notiz
  // „führende Kante boneLight + Funkenband flameBright additiv nur hier").
  "flail-swing-light": { id: "flail-swing-light", frames: 4, hold: [1, 3, 1, 1], fps: 20, worldRadiusPx: 57 },
};

/** Darstellungs-Stil einer Decal-Ebene (Decal = Alpha-Test, Licht = additiv). */
export interface GroundFxStyle {
  /** true = additive Licht-Ebene (Styleguide §5 Ebene 3) statt Alpha-Test-Decals. */
  readonly additive?: boolean;
  /** renderOrder der Ebene (Default -10 = unter den Billboards). */
  readonly renderOrder?: number;
  /** Gitter-Unterteilung (Default 32; Tablet 8). */
  readonly segments?: number;
}

/** Gesamtdauer eines Decal-Sets (s) — Summe der hold-Ticks / fps. */
export function groundFxDurationS(set: GroundFxSet): number {
  let ticks = 0;
  for (let i = 0; i < set.frames; i++) ticks += Math.max(1, set.hold[i] ?? 1);
  return ticks / set.fps;
}

/**
 * Frame-Index bei Alter `ageS` — läuft die `hold`-Ticks ab (kein Interpolieren).
 * Rückgabe -1 = Flipbook beendet (Slot wird frei).
 */
export function groundFxFrameAt(set: GroundFxSet, ageS: number): number {
  if (!(ageS >= 0)) return 0;
  let tick = Math.floor(ageS * set.fps);
  for (let f = 0; f < set.frames; f++) {
    const h = Math.max(1, set.hold[f] ?? 1);
    if (tick < h) return f;
    tick -= h;
  }
  return -1;
}

/**
 * Halbe Kantenlänge des Decals in Metern: der gezeichnete Radius
 * (`worldRadiusPx` im 128-px-Pivot 64/64) soll dem Hitbox-Radius der Stufe
 * entsprechen (SSOT `src/data/weapons.ts`). pxToM ist die einzige
 * Pixel→Meter-Stelle (src/sim/units.ts).
 */
export function groundFxHalfExtentM(worldRadiusPx: number, weaponRadiusPx: number): number {
  const half = GROUND_FX_TILE_PX / 2; // Pivot 64/64
  if (!(worldRadiusPx > 0) || !(weaponRadiusPx > 0)) return 0;
  return pxToM(weaponRadiusPx * (half / worldRadiusPx));
}

/** Sichtbarer Radius eines Decals in v1-Pixeln (Probe-Gate gegen den Hitbox-SSOT). */
export function groundFxVisibleRadiusPx(halfExtentM: number, worldRadiusPx: number): number {
  return mToPx(halfExtentM * 2) * (worldRadiusPx / GROUND_FX_TILE_PX);
}

/** Spawn-Beschreibung eines Decals (Spawn-Zeit, kein Frame-Alloc). */
export interface GroundFxSpawn {
  /** Zentrum in Metern. */
  x: number;
  z: number;
  /** Sichtbarer Radius in Metern (halbe Kantenlänge des Quads). */
  halfExtentM: number;
  /** Blickrichtung (rad), Bild-x zeigt dorthin. */
  rotationRad: number;
  /** L5-Rückschwung: gespiegelt. */
  mirror?: boolean;
  /** Startverzögerung (s) — Rückschwung 0,1 s. */
  delayS?: number;
  /** Kick 1 px entgegen der Blickrichtung, 33 ms (nur Flegel). */
  kick?: boolean;
  /** Helligkeit (1 = Sprite-Farbe unverändert). */
  gain?: number;
  set: GroundFxSet;
}

/** Atlas-Anschluss: Tile-Lookup + Raster des BESTEHENDEN FX-Atlas. */
export interface GroundFxAtlas {
  /** Frame-Name → Atlas-Tile-Index (-1 = fehlt). */
  tileOf(name: string): number;
  /** Spalten/Zeilen des Atlas (fx.ts: 8 × 10). */
  cols: number;
  rows: number;
}

interface GroundSlot {
  active: boolean;
  set: GroundFxSet | null;
  /** Startzeitpunkt (s, Uhr der Ebene); in der Zukunft = verzögert. */
  start: number;
  /** Laufzeit des Flipbooks (s). */
  ttl: number;
  x: number;
  z: number;
  half: number;
  rot: number;
  mirror: boolean;
  /** Kick angefordert (nur Flegel, einmal je Schwung). */
  kick: boolean;
  /** Kick ist noch in der Geometrie geschrieben (Rücknahme nach 33 ms). */
  kickApplied: boolean;
  gain: number;
  frame: number;
}

let groundFxDefaultSegments = GROUND_FX_SEGMENTS;

/** Tablet: groeberes Decal-Gitter (weniger Dreiecke, gleiche Optik bei 0,5 res). */
export function setGroundFxDefaultSegments(n: number): void {
  groundFxDefaultSegments = Math.max(4, Math.min(GROUND_FX_SEGMENTS, Math.floor(n)));
}

export class GroundFxLayer {
  readonly group = new THREE.Group();
  /** Telemetrie (Probe/Test; `metrics` teilt main.ts als Objekt). */
  readonly metrics = {
    live: 0,
    dropped: 0,
    /** Zuletzt gespawntes Set (1 = frost-nova, 2 = flail-swing, 0 = keins). */
    kind: 0,
    /** Sichtbarer Radius des letzten Spawns in px (Gate gegen Hitbox-SSOT). */
    radiusPx: 0,
    /** Frame des zuletzt gespawnten Decals. */
    frame: 0,
    /** Abstand Spawn-Punkt → Decal-Zentrum (m; 0 = kein Spieleranker). */
    centreDist: 0,
    /** Zuletzt geschriebener Atlas-Tile-Index (Beleg: richtige Zeile/Spalte). */
    tile: -1,
  };

  private readonly slots: GroundSlot[] = [];
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly slotAttr: Float32Array;
  private readonly frameData: Float32Array;
  private readonly alphaData: Float32Array;
  private readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly atlas: GroundFxAtlas;
  /** Additive Licht-Ebene (K2) statt Alpha-Test-Decall (K1). */
  private readonly additive: boolean;
  private readonly seg: number;
  private readonly vertsPerSlot: number;
  /** Erster Atlas-Tile je Set-Id (Konstruktor-Zeit, kein Hot-Path-Scan). */
  private readonly tileBase: Record<string, number> = {};
  private time = 0;
  private cursor = 0;
  private textureReady = false;

  constructor(atlas: GroundFxAtlas, style: GroundFxStyle = {}) {
    this.atlas = atlas;
    this.additive = style.additive === true;
    this.seg = Math.max(4, Math.min(GROUND_FX_SEGMENTS, Math.floor(style.segments ?? groundFxDefaultSegments)));
    this.vertsPerSlot = (this.seg + 1) * (this.seg + 1);
    this.group.name = this.additive ? "ground-fx-light" : "ground-fx";
    for (const set of Object.values(GROUND_FX_SETS)) {
      this.tileBase[set.id] = atlas.tileOf(`${set.id}-f0`);
    }
    const geo = new THREE.BufferGeometry();
    const SEG = this.seg;
    const total = GROUND_FX_CAPACITY * this.vertsPerSlot;
    this.pos = new Float32Array(total * 3);
    this.uv = new Float32Array(total * 2);
    this.slotAttr = new Float32Array(total);
    this.frameData = new Float32Array(GROUND_FX_CAPACITY * 2);
    this.alphaData = new Float32Array(GROUND_FX_CAPACITY);
    const index = new Uint16Array(GROUND_FX_CAPACITY * SEG * SEG * 6);
    let ii = 0;
    for (let s = 0; s < GROUND_FX_CAPACITY; s++) {
      const base = s * this.vertsPerSlot;
      for (let iy = 0; iy <= SEG; iy++) {
        for (let ix = 0; ix <= SEG; ix++) {
          const v = base + iy * (SEG + 1) + ix;
          this.uv[v * 2] = ix / SEG;
          this.uv[v * 2 + 1] = iy / SEG;
          this.slotAttr[v] = s;
        }
      }
      for (let iy = 0; iy < SEG; iy++) {
        for (let ix = 0; ix < SEG; ix++) {
          const a = base + iy * (SEG + 1) + ix;
          const b = a + 1;
          const c = a + (SEG + 1);
          const d = c + 1;
          index[ii++] = a; index[ii++] = c; index[ii++] = b;
          index[ii++] = b; index[ii++] = c; index[ii++] = d;
        }
      }
      this.slots.push({
        active: false, set: null, start: 0, ttl: 0, x: 0, z: 0, half: 0,
        rot: 0, mirror: false, kick: false, kickApplied: false, gain: 1, frame: -1,
      });
    }
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("aUv", new THREE.BufferAttribute(this.uv, 2));
    geo.setAttribute("aSlot", new THREE.BufferAttribute(this.slotAttr, 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    // Bounding-Sphere groß setzen: die Vertices werden erst beim Spawn
    // geschrieben (sonst cullt Three die Ebene am Ursprung weg).
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: GroundFxLayer.placeholder() },
        uFrame: { value: this.frameData },
        uAlpha: { value: this.alphaData },
        uGain: { value: new THREE.Vector3(1, 1, 1) },
      },
      vertexShader: GroundFxLayer.vertexShader(atlas.cols, atlas.rows),
      fragmentShader: GroundFxLayer.FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      // Additive Licht-Ebene (K2) oder Alpha-Test-Decall (K1).
      blending: this.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      // Alpha-Test + flache Lage: keine Sortierung nötig, kein Z-Fighting.
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    });
    this.material.name = this.additive ? "ground-fx-light-material" : "ground-fx-material";
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = this.additive ? "ground-fx-light" : "ground-fx";
    // Vor den transparenten Billboards zeichnen (Gegner/Held liegen darüber);
    // das Lichtband liegt eine Stufe über dem Decal, unter den Billboards.
    this.mesh.renderOrder = style.renderOrder ?? -10;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  private static vertexShader(cols: number, rows: number): string {
    return /* glsl */ `
attribute vec2 aUv;
attribute float aSlot;
uniform vec2 uFrame[${GROUND_FX_CAPACITY}];
uniform float uAlpha[${GROUND_FX_CAPACITY}];
varying vec2 vUv;
varying float vAlpha;
void main() {
  int s = int(aSlot + 0.5);
  vec2 tile = uFrame[s];
  // uFrame = (Spalte, Zeile) row-major. Der Canvas-Atlas wird mit flipY
  // hochgeladen (v=0 = unterste Bildzeile) — deshalb MUSS die Zeile
  // gespiegelt werden: v = (aUv.y + (rows-1-row)) / rows. Ohne Spiegelung
  // sampelt jede Karte eine falsche Zeile (Muster: Quad-Shader
  // fx.ts "1.0 - (row + 1.0 - lo.y) * tv"; K4-Befund: Decal war unsichtbar,
  // im Bild stand nur die fremde Evo-Signatur).
  vec2 tileCell = vec2(tile.x, ${(rows - 1).toFixed(1)} - tile.y);
  vUv = (aUv + tileCell) / vec2(${cols}.0, ${rows}.0);
  vAlpha = uAlpha[s];
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
  }

  private static readonly FRAGMENT = /* glsl */ `
uniform sampler2D uTex;
uniform vec3 uGain;
varying vec2 vUv;
varying float vAlpha;
void main() {
  if (vAlpha <= 0.0) discard;
  vec4 c = texture2D(uTex, vUv);
  // Weiche Kante ueber fwidth statt harter Stanzung (Deckung skaliert vAlpha).
  float fxCov = smoothstep(0.5, 0.5 + max(fwidth(c.a), 1e-4), c.a);
  if (fxCov <= 0.0) discard;
  gl_FragColor = vec4(c.rgb * uGain, vAlpha * fxCov);
}
`;

  /** 1×1-Platzhalter bis der Atlas hochgeladen ist (Shader kompiliert trotzdem). */
  private static placeholder(): THREE.Texture {
    if (!GroundFxLayer.PLACEHOLDER) {
      const px = new Uint8Array([0, 0, 0, 128]);
      const tex = new THREE.DataTexture(px, 1, 1);
      tex.needsUpdate = true;
      GroundFxLayer.PLACEHOLDER = tex;
    }
    return GroundFxLayer.PLACEHOLDER;
  }
  private static PLACEHOLDER: THREE.DataTexture | null = null;

  /**
   * Atlas-Textur anschließen (fx.ts ruft das, sobald `loadFxSpriteAtlas`
   * fertig ist). Erst danach rendert die Ebene — vorher bleibt sie leer
   * (kein Platzhalter-Pop-in, Muster spriteReady in fx.ts).
   */
  setAtlasTexture(texture: THREE.Texture | null): void {
    if (!texture) return;
    this.material.uniforms.uTex.value = texture;
    this.textureReady = true;
  }

  /** Atlas bereit? (Probe/Test). */
  get atlasReady(): boolean { return this.textureReady; }
  /** Mesh der Ebene (Test: renderOrder + Gruppe unter den Billboards). */
  get groundMesh(): THREE.Mesh { return this.mesh; }

  /**
   * Decal spawnen. Ist der Cursor-Slot belegt, wird er ersetzt („das älteste
   * wird zuerst ersetzt", Styleguide §5) und als `dropped` gezählt.
   */
  spawn(req: GroundFxSpawn): boolean {
    if (!(req.halfExtentM > 0)) return false;
    const s = this.cursor;
    const slot = this.slots[s];
    if (slot.active) this.metrics.dropped++;
    this.cursor = (this.cursor + 1) % GROUND_FX_CAPACITY;
    slot.active = true;
    slot.set = req.set;
    slot.start = this.time + (req.delayS ?? 0);
    slot.ttl = groundFxDurationS(req.set);
    slot.x = req.x;
    slot.z = req.z;
    slot.half = req.halfExtentM;
    slot.rot = req.rotationRad;
    slot.mirror = req.mirror === true;
    slot.kick = req.kick === true;
    slot.kickApplied = req.kick === true;
    slot.gain = req.gain ?? 1;
    slot.frame = -1;
    this.writeSlotVertices(s, slot, slot.kickApplied ? 1 : 0);
    this.frameData[s * 2] = 0;
    this.frameData[s * 2 + 1] = 0;
    this.alphaData[s] = 0;
    this.metrics.kind = req.set.id === "frost-nova" ? 1
      : req.set.id === "flail-swing" ? 2
      : req.set.id === "flail-swing-light" ? 3 : 0;
    this.metrics.radiusPx = +groundFxVisibleRadiusPx(req.halfExtentM, req.set.worldRadiusPx).toFixed(2);
    this.metrics.frame = 0;
    return true;
  }

  /** Gitter eines Slots in Weltkoordinaten schreiben (Terrain + Lift). */
  private writeSlotVertices(s: number, slot: GroundSlot, kickPx: number): void {
    const SEG = this.seg;
    const base = s * this.vertsPerSlot;
    const ca = Math.cos(slot.rot);
    const sa = Math.sin(slot.rot);
    const kx = kickPx ? -ca * GROUND_FX_KICK_M * kickPx : 0;
    const kz = kickPx ? -sa * GROUND_FX_KICK_M * kickPx : 0;
    const half = slot.half;
    for (let iy = 0; iy <= SEG; iy++) {
      const lz = (iy / SEG - 0.5) * 2 * half;
      for (let ix = 0; ix <= SEG; ix++) {
        const lxRaw = (ix / SEG - 0.5) * 2 * half;
        const lx = slot.mirror ? -lxRaw : lxRaw;
        const wx = slot.x + kx + lx * ca - lz * sa;
        const wz = slot.z + kz + lx * sa + lz * ca;
        const v = base + iy * (SEG + 1) + ix;
        this.pos[v * 3] = wx;
        this.pos[v * 3 + 1] = heightNearest(wx, wz) + GROUND_FX_LIFT_M;
        this.pos[v * 3 + 2] = wz;
      }
    }
    const attr = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  /** Zeit vorrücken: Frame-Index/Alpha aus `hold`, abgelaufene Slots freigeben. */
  update(dt: number): void {
    this.time += Math.max(0, dt);
    let live = 0;
    for (let s = 0; s < GROUND_FX_CAPACITY; s++) {
      const slot = this.slots[s];
      if (!slot.active) { this.alphaData[s] = 0; continue; }
      const set = slot.set;
      if (!set) { slot.active = false; this.alphaData[s] = 0; continue; }
      const age = this.time - slot.start;
      // Kick nach 33 ms zurücknehmen (einmal je Schwung, 1 px Ruckeln).
      if (slot.kickApplied && age >= GROUND_FX_KICK_S) {
        slot.kickApplied = false;
        this.writeSlotVertices(s, slot, 0);
      }
      const frame = age < 0 ? -1 : groundFxFrameAt(set, age);
      // Noch nicht gestartet (L5-Rückschwung, delayS): Slot BLEIBT stehen —
      // sonst würde der 100-ms-Versatz im nächsten Frame gelöscht und die
      // zweite Sichel nie sichtbar (K4-Test).
      if (age < 0) {
        this.alphaData[s] = 0;
        continue;
      }
      if (frame < 0) {
        slot.active = false;
        slot.frame = -1;
        this.alphaData[s] = 0;
        continue;
      }
      live++;
      if (frame !== slot.frame) {
        slot.frame = frame;
        const tile = (this.tileBase[set.id] ?? 0) + frame;
        this.frameData[s * 2] = tile % this.atlas.cols;
        this.frameData[s * 2 + 1] = (tile / this.atlas.cols) | 0;
        this.metrics.frame = frame;
        this.metrics.tile = tile;
      }
      // Vor Atlas-Bereitschaft nicht rendern (Textur wäre der Platzhalter).
      this.alphaData[s] = this.textureReady ? slot.gain : 0;
    }
    this.metrics.live = live;
    // Leere Ebene kostet keinen Draw-Call (Gateregel K0: Draw-Calls/Frame
    // höchstens +2; das additive Lichtband lebt nur 300 ms je Schwung, das
    // Frost-Decal 350 ms je Salve — dazwischen wäre der Call reine Leerarbeit).
    this.mesh.visible = live > 0;
  }
}
