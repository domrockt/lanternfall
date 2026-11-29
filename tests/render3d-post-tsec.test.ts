/**
 * tests/render3d-post-tsec.test.ts — Lane m11-render3d-post-tsec (K3).
 *
 * uTime-Zeit-Signatur des Composite (src/render3d/post.ts):
 *   (a) gleiche tSec → gleicher uTime-Wert (deterministisch, Sim-Zeit);
 *   (b) fehlendes Argument ohne main-Lane-Messwert → Wanduhr-Fallback
 *       (bitgleich zum Stand ohne diese Lane, innerhalb der Messgrenze);
 *   (c) tSec = 0 bleibt 0 (??-Semantik, kein Fallback);
 *   (d) Uniform-Feed: ohne Argument gewinnt der main-Lane-Messwert
 *       `__lf3d.post.tSec` (K3 #18843 — Funktion ODER Zahl), NaN/∞ dort →
 *       Fallback.
 * Reine Resolver-Logik — kein WebGL/Renderer nötig (Muster daynight-Test).
 */
import { describe, expect, it } from "vitest";
import {
  readPostTSecFromHost,
  resolvePostTimeSeconds,
} from "../src/render3d/post";

/** Stabile "Wanduhr" für Fallback-Tests (erkennbarer Fixwert). */
const WALL = () => 1234.5678;

describe("resolvePostTimeSeconds — tSec-Signatur (K1)", () => {
  it("gleiche tSec → gleiche uTime (deterministisch, 0/10/600)", () => {
    for (const t of [0, 10, 600]) {
      expect(resolvePostTimeSeconds(t, undefined, WALL)).toBe(t);
      expect(resolvePostTimeSeconds(t, undefined, WALL)).toBe(
        resolvePostTimeSeconds(t, undefined, WALL),
      );
    }
  });

  it("tSec = 0 bleibt 0 — kein Wanduhr-Fallback (??-Semantik)", () => {
    expect(resolvePostTimeSeconds(0, undefined, WALL)).toBe(0);
    expect(resolvePostTimeSeconds(0, 999, WALL)).toBe(0);
  });

  it("NaN als Argument schlägt nur die eigene Stufe aus — gültiger Host-Messwert gewinnt", () => {
    expect(resolvePostTimeSeconds(Number.NaN, 600, WALL)).toBe(600);
    expect(resolvePostTimeSeconds(10, Number.NaN, WALL)).toBe(10);
  });

  it("fehlendes Argument ohne Messwert → Wanduhr-Fallback", () => {
    expect(resolvePostTimeSeconds(undefined, undefined, WALL)).toBe(1234.5678);
  });

  it("NaN/∞ als Argument → Wanduhr-Fallback (keine Infektion des Uniforms)", () => {
    expect(resolvePostTimeSeconds(Number.NaN, undefined, WALL)).toBe(1234.5678);
    expect(resolvePostTimeSeconds(Number.POSITIVE_INFINITY, undefined, WALL)).toBe(1234.5678);
  });

  it("Default-Wanduhr ist performance.now()/1000 (innerhalb der Messgrenze)", () => {
    const before = performance.now() / 1000;
    const t = resolvePostTimeSeconds(undefined, undefined);
    const after = performance.now() / 1000;
    expect(t).toBeGreaterThanOrEqual(before);
    expect(t).toBeLessThanOrEqual(after);
  });
});

describe("readPostTSecFromHost — main-Lane-Messwert (K2, nur lesen)", () => {
  it("Funktion (Hauptform der main-Lane, K3 #18843: () => postTSec)", () => {
    expect(readPostTSecFromHost({ post: { tSec: () => 600 } })).toBe(600);
  });

  it("schlichte Zahl wird ebenfalls akzeptiert", () => {
    expect(readPostTSecFromHost({ post: { tSec: 42 } })).toBe(42);
  });

  it("0 im Host bleibt 0 — kein Fallback", () => {
    expect(readPostTSecFromHost({ post: { tSec: () => 0 } })).toBe(0);
  });

  it("fehlender/leerer Host → undefined (Fallback-Weg)", () => {
    expect(readPostTSecFromHost(undefined)).toBeUndefined();
    expect(readPostTSecFromHost({})).toBeUndefined();
    expect(readPostTSecFromHost({ post: {} })).toBeUndefined();
  });

  it("nicht-finite Messwerte → undefined (Fallback-Weg)", () => {
    expect(readPostTSecFromHost({ post: { tSec: () => Number.NaN } })).toBeUndefined();
    expect(readPostTSecFromHost({ post: { tSec: Number.POSITIVE_INFINITY } })).toBeUndefined();
  });
});

describe("Uniform-Feed (K1×K2): Argument > Messwert > Wanduhr", () => {
  it("ohne Argument gewinnt der Host-Messwert", () => {
    expect(resolvePostTimeSeconds(undefined, readPostTSecFromHost({ post: { tSec: () => 10 } }), WALL)).toBe(10);
  });

  it("explizites Argument schlägt den Host-Messwert", () => {
    expect(resolvePostTimeSeconds(600, readPostTSecFromHost({ post: { tSec: () => 10 } }), WALL)).toBe(600);
  });

  it("Host 0 + kein Argument → 0 (Feed, nicht Fallback)", () => {
    expect(resolvePostTimeSeconds(undefined, readPostTSecFromHost({ post: { tSec: 0 } }), WALL)).toBe(0);
  });
});
