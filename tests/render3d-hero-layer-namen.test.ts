/**
 * tests/render3d-hero-layer-namen.test.ts — Lane m11-render3d-hero-layer-namen (K3).
 *
 * Belegt:
 * 1. K3 Namen: nach attach/activate trägt JEDES Hero-Mesh `name === "hero"` und
 *    jeder Schatten `name === "hero-shadow"` — keine Dublette, kein leerer
 *    Name. Damit kann die Layer-A/B-Attribution (Fix-Empfehlung 3,
 *    scripts/m11-main-attribution-probe.mjs) jedes Top-Level-Szenen-Kind
 *    namentlich adressieren.
 * 2. K2 Accessor: `layer.heroes` liefert GENAU die attached-Instanzen
 *    (ReadonlyMap<HeroId, HeroBillboard>, nur lesend — Schreibpfad bleibt
 *    attach()/setHero()).
 * 3. K3 Negativ-Check: ein Nicht-Hero-Kind (Dummy-Mesh, wie es der Probe-
 *    Harness / die Attribution an der Szene setzen kann) trägt die Namen
 *    NICHT — Naming ist auf HeroBillboard-Meshes beschränkt.
 * 4. Erhalt-Pflicht (Bind-Smoke): attach → update bindet Pose/Visibility
 *    unverändert (Position = Sim-Sicht bitgleich, aktiver Held sichtbar,
 *    inaktiver versteckt) — K1/K2 sind rein Naming/Accessor, kein
 *    Verhaltens-/Render-Change.
 */
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
// HeroBillboard baut die Kontakt-Ellipse über makeShadowTexture (Canvas/DOM) —
// im node-Test gepinnt auf eine leere Textur; der Billboard-Pfad selbst
// (DataTexture, Shader-Material, Pose) bleibt echt (Muster gameentry-Test).
vi.mock(import("../src/render3d/sprites"), async (importOriginal) => ({
  ...(await importOriginal()),
  makeShadowTexture: () => new THREE.Texture(),
}));
import {
  HeroBillboard,
  HeroLayer,
  HERO_RECIPES,
  HERO_SHEET_DIRS,
  HERO_SHEET_FRAMES,
  heroSheetFromRecipe,
  type HeroId,
} from "../src/render3d/hero";

/** Synthetisches 8×8-Sheet (Rezept-Vertrag) → echter HeroBillboard. */
function billboard(id: HeroId, scene: THREE.Scene): HeroBillboard {
  const cell = 8;
  const data = new Uint8ClampedArray(cell * cell * HERO_SHEET_DIRS * HERO_SHEET_FRAMES * 4).fill(200);
  const sheet = heroSheetFromRecipe(id, { ...HERO_RECIPES[id], px: cell }, {
    w: cell * HERO_SHEET_FRAMES,
    h: cell * HERO_SHEET_DIRS,
    data,
  });
  return new HeroBillboard(sheet, scene);
}

/** Szenen-Traversierung: ALLE Meshes (Dubletten mit gleichem Name bleiben erhalten). */
function meshesIn(scene: THREE.Scene): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
  });
  return out;
}

describe("K3 Namen: mesh 'hero' / shadow 'hero-shadow'", () => {
  it("nach attach: jedes Hero-Mesh heißt 'hero', jeder Schatten 'hero-shadow'", () => {
    const scene = new THREE.Scene();
    const layer = new HeroLayer(scene);
    layer.attach("kael", billboard("kael", scene));
    layer.attach("mira", billboard("mira", scene));

    for (const [id, hb] of layer.heroes) {
      expect(hb.mesh.name).toBe("hero");
      expect(hb.shadow.name).toBe("hero-shadow");
      expect(hb.id).toBe(id);
    }
  });

  it("nach activate (update): Namen bleiben, KEINE Dublette und kein leerer Name in der Szene", () => {
    const scene = new THREE.Scene();
    const layer = new HeroLayer(scene);
    layer.attach("kael", billboard("kael", scene));
    layer.attach("mira", billboard("mira", scene));
    layer.update({ playerX: 5.5, playerZ: -3.25, playerDirX: 0, playerDirZ: 1, time: 0 }, new THREE.Vector3());

    const meshes = meshesIn(scene);
    const heroMeshes = meshes.filter((m) => m.name === "hero");
    const shadows = meshes.filter((m) => m.name === "hero-shadow");
    // Genau 2 Instanzen je Name (beide Billboards), keine Dublette.
    expect(heroMeshes).toHaveLength(2);
    expect(shadows).toHaveLength(2);
    // Kein leeres mesh.name in der Hero-Szene.
    expect(meshes.filter((m) => m.name === "")).toHaveLength(0);
    // Die Instanzen in der Szene sind genau die der Layer-Map.
    expect(heroMeshes).toEqual([...layer.heroes.values()].map((hb) => hb.mesh));
    expect(shadows).toEqual([...layer.heroes.values()].map((hb) => hb.shadow));
  });
});

describe("K2 Accessor: layer.heroes liefert genau die attached-Instanzen", () => {
  it("ReadonlyMap-Inhalt == attach-Set, Identität bleibt über update/setHero erhalten", () => {
    const scene = new THREE.Scene();
    const layer = new HeroLayer(scene);
    const kael = billboard("kael", scene);
    const mira = billboard("mira", scene);
    layer.attach("kael", kael);
    layer.attach("mira", mira);

    expect(layer.heroes.size).toBe(2);
    expect(layer.heroes.get("kael")).toBe(kael);
    expect(layer.heroes.get("mira")).toBe(mira);
    expect(layer.heroes.has("gert" as HeroId)).toBe(false);

    layer.update({ playerX: 1, playerZ: 2, playerDirX: 0, playerDirZ: 1, time: 0 }, new THREE.Vector3());
    layer.setHero("mira");
    expect(layer.heroes.get("mira")).toBe(mira);
    expect(layer.heroes.size).toBe(2);
  });

  it("Nur lesend: attach() bleibt der Schreibpfad — neuer attach ersetzt, Accessor spiegelt", () => {
    const scene = new THREE.Scene();
    const layer = new HeroLayer(scene);
    layer.attach("kael", billboard("kael", scene));
    const replacement = billboard("kael", scene);
    layer.attach("kael", replacement);
    expect(layer.heroes.get("kael")).toBe(replacement);
    expect(layer.heroes.size).toBe(1);
  });
});

describe("K3 Negativ-Check: Nicht-Hero-Kind trägt die Namen NICHT", () => {
  it("Dummy-Mesh (Probe-/Attribution-Harness) wird nie 'hero'/'hero-shadow' genannt", () => {
    const scene = new THREE.Scene();
    const layer = new HeroLayer(scene);
    layer.attach("kael", billboard("kael", scene));
    layer.attach("mira", billboard("mira", scene));

    // Was der Probe-Harness/Attributions-Pfad tun würde: eigenes Mesh an die
    // Szene hängen (ohne HeroBillboard) — Naming liegt NICHT in der Szene,
    // sondern ausschließlich im HeroBillboard-Konstruktor.
    const dummyBody = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    dummyBody.name = "attribution-dummy";
    scene.add(dummyBody);
    const dummyUnnamed = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    scene.add(dummyUnnamed);

    expect(dummyBody.name).not.toBe("hero");
    expect(dummyBody.name).not.toBe("hero-shadow");
    expect(dummyUnnamed.name).toBe("");

    const meshes = meshesIn(scene);
    // Genau die Hero-Kinder tragen die Namen — keine Dublette über fremde Kinder.
    expect(meshes.filter((m) => m.name === "hero")).toHaveLength(2);
    expect(meshes.filter((m) => m.name === "hero-shadow")).toHaveLength(2);
  });
});

describe("Erhalt-Pflicht: Bind-Smoke (K1/K2 ändern kein Verhalten)", () => {
  it("attach → update: Pose = Sim-Sicht bitgleich, aktiver Held sichtbar, Wechsel versteckt", () => {
    const scene = new THREE.Scene();
    const layer = new HeroLayer(scene);
    layer.attach("kael", billboard("kael", scene));
    layer.attach("mira", billboard("mira", scene));
    const view = { playerX: 12.5, playerZ: 30.25, playerDirX: 0, playerDirZ: 1, time: 2 };
    layer.update(view, new THREE.Vector3(1, 2, 3));

    const kael = layer.heroes.get("kael")!;
    expect(kael.mesh.visible).toBe(true);
    expect(kael.shadow.visible).toBe(true);
    expect(kael.mesh.position.x).toBe(view.playerX);
    expect(kael.mesh.position.z).toBe(view.playerZ);

    layer.setHero("mira");
    const mira = layer.heroes.get("mira")!;
    layer.update(view, new THREE.Vector3(1, 2, 3));
    expect(mira.mesh.visible).toBe(true);
    expect(kael.mesh.visible).toBe(false);
    expect(kael.shadow.visible).toBe(false);
  });
});
