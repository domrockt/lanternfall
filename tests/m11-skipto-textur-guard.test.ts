// Lane m11-gfx-skipto-textur-guard (K3): Der Befund aus
// docs/qa/v10-final-2026-11-28.md (22x "Texture key already in use: chunk_*"
// im skipTo/Fast-Forward-Fenster) liess sich auf dem aktuellen Stand NICHT
// reproduzieren (3 Laeufe, 0 Meldungen — siehe Lane-Doku). Dieser Test pinnt
// deshalb den Vertrag, der den Befund dauerhaft ausschliesst:
//   1. Im Chunk-Textur-Pfad (GroundRenderer) gibt es KEINE ungeschuetzte
//      createCanvas/addCanvas-Stelle mit chunk_-Key — jede Anlage laeuft ueber
//      acquireChunkCanvas mit exists()-Guard.
//   2. Der skipTo-Pfad (src/scenes/Run.ts) legt selbst keine chunk_-Texturen an.
//   3. Wiederholtes Anfordern derselben Chunk-Keys (Streaming/Eviction-Churn,
//      wie beim Fast-Forward) erzeugt kein Duplikat: Registry-Zahl bleibt
//      gleich der Zahl eindeutiger Keys, 0 Warnungen, Textur wird wiederverwendet.
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("phaser", () => ({ default: {} }));
import {
  acquireChunkCanvas,
  type ChunkCanvasLike,
  type ChunkCanvasRegistryLike,
} from "../src/gfx/GroundRenderer";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

/** Phaser-Mimik: createCanvas auf belegtem Key → console.error + null. */
class FakeRegistry implements ChunkCanvasRegistryLike {
  readonly warnings: string[] = [];
  created = 0;
  removed = 0;
  private readonly map = new Map<string, ChunkCanvasLike & { id: number }>();
  private nextId = 1;

  exists(key: string): boolean {
    return this.map.has(key);
  }

  get(key: string): (ChunkCanvasLike & { id: number }) | null {
    return this.map.get(key) ?? null;
  }

  createCanvas(key: string, frames: number): unknown {
    if (this.map.has(key)) {
      this.warnings.push(`Texture key already in use: ${key}`);
      return null;
    }
    const texture: ChunkCanvasLike & { id: number } = { isCanvas: true, frames, id: this.nextId++, ref: null };
    texture.ref = texture;
    this.map.set(key, texture);
    this.created++;
    return texture;
  }

  remove(key: string): void {
    this.map.delete(key);
    this.removed++;
  }

  get size(): number {
    return this.map.size;
  }
}

describe("skipTo/Fast-Forward-Pfad: keine ungeschuetzte chunk_-Add-Stelle", () => {
  it("GroundRenderer legt chunk_-Texturen nur ueber acquireChunkCanvas an (kein nacktes createCanvas/addCanvas mit chunk_-Key)", () => {
    const src = read("../src/gfx/GroundRenderer.ts");
    const calls = [...src.matchAll(/(?:textures|tex)\.(?:createCanvas|addCanvas)\(([^\n]*)/g)];
    const chunkCalls = calls.filter((m) => m[1].includes("chunk_"));
    expect(chunkCalls.map((m) => m[0])).toEqual([]);
    // Die eine erlaubte Anlage-Stelle ist der testbare Guard-Adapter.
    expect(src).toContain("createCanvas: (key, f) => textures.createCanvas(key, CHUNK_SIZE, CHUNK_SIZE * f)");
    expect(src).toContain("acquireChunkTexture(");
  });

  it("exists()-Guard steht VOR createCanvas (sonst warnt Phaser und liefert null)", () => {
    const src = read("../src/gfx/GroundRenderer.ts");
    const guard = src.indexOf("if (registry.exists(key))");
    const create = src.indexOf("registry.createCanvas(key, frames)");
    expect(guard).toBeGreaterThan(-1);
    expect(create).toBeGreaterThan(guard);
  });

  it("Run.ts (skipTo) legt selbst keine chunk_-Texturen an", () => {
    const src = read("../src/scenes/Run.ts");
    expect(src.includes("chunk_")).toBe(false);
    const calls = [...src.matchAll(/textures\.(?:createCanvas|addCanvas)\(([^\n]*)/g)];
    expect(calls.filter((m) => m[1].includes("chunk_"))).toEqual([]);
  });
});

describe("Chunk-Textur-Churn wie beim Fast-Forward: idempotent, kein Duplikat", () => {
  it("600 s Streaming-Churn (Eviction/Wiederaufbau): Registry-Zahl == eindeutige Keys, 0 Warnungen", () => {
    const reg = new FakeRegistry();
    const pooled: string[] = [];
    // Deterministischer LCG statt Zufall: reproduzierbarer Churn.
    let seed = 1490;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const keys = ["chunk_10_9", "chunk_10_5", "chunk_7_5", "chunk_9_9", "chunk_8_12"];
    const framesOf = (k: string) => (k === "chunk_10_5" ? 3 : 1); // ein Wasser-Chunk
    for (let i = 0; i < 600; i++) {
      const key = keys[Math.floor(next() * keys.length)];
      const res = acquireChunkCanvas(reg, key, framesOf(key), (k) => pooled.push(k));
      expect(res.texture).not.toBeNull();
    }
    expect(reg.warnings).toEqual([]);
    expect(reg.size).toBe(keys.length);
    // Kein Key wurde doppelt angelegt: eine Neuanlage je Key (Klassen-Wechsel hier nie).
    expect(reg.created).toBe(keys.length);
    expect(reg.removed).toBe(0);
    // poolDrop nur bei bereits belegtem Key: jede Anfrage nach dem Erstkontakt.
    expect(pooled.length).toBe(600 - keys.length);
  });

  it("Klassen-Wechsel am selben Key bleibt bei genau einer Registry-Textur", () => {
    const reg = new FakeRegistry();
    for (let i = 0; i < 20; i++) {
      acquireChunkCanvas(reg, "chunk_10_5", i % 2 === 0 ? 1 : 3);
      expect(reg.size).toBe(1);
    }
    expect(reg.warnings).toEqual([]);
    expect(reg.removed).toBe(19); // jede Neuanlage gibt den alten Key frei
  });
});
