/**
 * Gepinnter Vertrag der Lane m11-render3d-billboards-ublocks-fix (P9-Blocker):
 * BILLBOARD_FRAG deklariert `uniform float uBlocks;` genau EINMAL. Ein
 * Duplikat (82ff74a2, Zeilen ~370/371) ließ den Fragment-Shader nicht
 * kompilieren ("redefinition") → alle Billboards unsichtbar. Der Test pinnt
 * die Uniform-Einzigartigkeit als Regex-Count und prüft den Shader-Quelltext
 * per GLSL-Smoke-Check (Deklarationen/Version/klammerbalance), damit ein
 * künftiges Re-Installieren des Bugs hier sofort rot schlägt.
 */
import { describe, expect, it } from "vitest";
import { BILLBOARD_FRAG } from "../src/render3d/billboards";

describe("billboards-compile: uBlocks-Duplikat-Blocker (m11-render3d-billboards-ublocks-fix)", () => {
  it("deklariert `uniform float uBlocks;` genau EINMAL im Fragment-Shader", () => {
    const matches = BILLBOARD_FRAG.match(/uniform\s+float\s+uBlocks\s*;/g) ?? [];
    expect(matches.length).toBe(1);
  });

  it("deklariert JEDE Uniform im Fragment-Shader höchstens einmal (kein redefinition möglich)", () => {
    const names = [...BILLBOARD_FRAG.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (const n of names) {
      expect(seen, `Uniform ${n} mehrfach deklariert`).not.toContain(n);
      seen.add(n);
    }
  });

  it("GLSL-Smoke: main() vorhanden, Klammern balanciert, keine doppelten varyings", () => {
    expect(BILLBOARD_FRAG).toContain("void main()");
    const open = (BILLBOARD_FRAG.match(/{/g) ?? []).length;
    const close = (BILLBOARD_FRAG.match(/}/g) ?? []).length;
    expect(open).toBe(close);
    const varyings = [...BILLBOARD_FRAG.matchAll(/varying\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]);
    expect(new Set(varyings).size).toBe(varyings.length);
  });
});
