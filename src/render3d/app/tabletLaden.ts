/**
 * TABLET K553: Ladeplan fuer den Titel am Tablet.
 *
 * 1) Ladebild (sofort sichtbar) zeigt echten Fortschritt: zuerst nur, was
 *    der Titel zeigt (fester Friedhof, Boden-KTX2, Heldin Mira, Titel-Shader).
 * 2) Sobald die Titel-Szene gezeichnet ist, blendet das Ladebild weich aus
 *    und der Titel laeuft. Erst danach werden die Startgegner (Skelette,
 *    Fledermaeuse) samt Restkarten und VAT-Shadern nachgeladen; alle weiteren
 *    Gegner und Bosse kommen ueber den vorhandenen Ladeplan zur Bedarfszeit.
 * 3) Waehrend des Titels wird mit hoechstens 8 ms je Bild gearbeitet.
 */
import * as THREE from "three";
import type { AppContext } from "./context";
import {
  hochladen, hochladenTextur, texturBytes, imSpielZiel, imSpielZielAsync, zeichneObjektVerdeckt,
} from "../../laden/hochladen";
import { shaderSchluessel, istSichtbar, istLeer, type ShaderKandidat } from "../../laden/shader";
import { blendeLeereAus } from "../../laden/leerAusblenden";
import { ladeBildSetze, ladeBildBlendeAus, ladeBildZeige, titelDateiAnteil } from "./ladeBild";
import { makeVatFadeMaterial } from "../effekte/verdeckung";
import { setzeLadePhase } from "../../laden/fetch";
import { gibBilderFreiGestaffelt } from "../../laden/bildAufschub";

const BUDGET_TITEL_MS = 8;
const k553Gehalten: Array<THREE.Object3D | THREE.Material> = [];

function mark(name: string): void {
  try {
    if (typeof performance !== "undefined" && typeof performance.mark === "function") performance.mark(`lf-k553-${name}`);
  } catch {}
}

function raf(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 16);
  });
}

function compilerPlatzhalter(vorlage: THREE.Object3D | undefined, material: THREE.Material): THREE.Object3D {
  const o = vorlage as (THREE.Object3D & {
    isInstancedMesh?: boolean; isMesh?: boolean; isSprite?: boolean; isPoints?: boolean; isLine?: boolean;
    geometry?: THREE.BufferGeometry; instanceColor?: THREE.InstancedBufferAttribute | null;
  }) | undefined;
  if (o?.isInstancedMesh && o.geometry) {
    const p = new THREE.InstancedMesh(o.geometry, material, 1);
    if (o.instanceColor) p.instanceColor = o.instanceColor;
    return p;
  }
  if (o?.isSprite) return new THREE.Sprite(material as THREE.SpriteMaterial);
  if (o?.isPoints && o.geometry) return new THREE.Points(o.geometry, material as THREE.PointsMaterial);
  if (o?.isLine && o.geometry) return new THREE.Line(o.geometry, material as THREE.LineBasicMaterial);
  if (o?.isMesh && o.geometry) return new THREE.Mesh(o.geometry, material);
  return new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), material);
}

function sammleTexturen(ctx: AppContext): Map<THREE.Texture, string> {
  const out = new Map<THREE.Texture, string>();
  const add = (t: unknown, name: string): void => {
    const tex = t as THREE.Texture | null;
    if (!tex || !(tex as unknown as { isTexture?: boolean }).isTexture) return;
    if (!tex.image && !(tex as unknown as { isCompressedTexture?: boolean }).isCompressedTexture) return;
    if (!out.has(tex)) out.set(tex, name);
  };
  ctx.scene.traverse((o) => {
    if (!istSichtbar(o)) return;
    const anyO = o as THREE.Mesh & { material?: unknown; userData?: { vatTexture?: unknown } };
    add(anyO.userData?.vatTexture, `${anyO.name || anyO.type}:vat`);
    const mats = Array.isArray(anyO.material) ? anyO.material : anyO.material ? [anyO.material] : [];
    for (const m of mats) {
      const mm = m as unknown as Record<string, unknown>;
      for (const k of Object.keys(mm)) add(mm[k], `${anyO.name || anyO.type}:${k}`);
      const uniforms = (m as { uniforms?: Record<string, { value?: unknown }> }).uniforms;
      if (uniforms) for (const [k, u] of Object.entries(uniforms)) add(u?.value, `${anyO.name || anyO.type}:u.${k}`);
    }
  });
  return out;
}

function sammleShader(ctx: AppContext): ShaderKandidat[] {
  const seen = new Set<THREE.Material>();
  const out: ShaderKandidat[] = [];
  ctx.scene.traverse((o) => {
    if (!istSichtbar(o) || istLeer(o)) return;
    const anyO = o as THREE.Mesh;
    const mats = Array.isArray(anyO.material) ? anyO.material : anyO.material ? [anyO.material] : [];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      out.push({ material: m, name: anyO.name || anyO.type || "mat", objekt: o });
    }
  });
  return out;
}

/** Kompiliert Materialien in kleinen Paketen; zwischen Paketen wird nach
 *  hoechstens BUDGET_TITEL_MS an das naechste Bild abgegeben. */
async function kompiliereMitBudget(
  ctx: AppContext,
  kandidaten: ShaderKandidat[],
  fortschritt: (anteil: number) => void,
): Promise<void> {
  if (kandidaten.length === 0) { fortschritt(1); return; }
  const { renderer, scene, camera } = ctx;
  // gleiche Shader-Schluessel nur einmal uebersetzen
  const nachKey = new Map<string, ShaderKandidat>();
  for (const k of kandidaten) {
    const key = shaderSchluessel(k.material, k.objekt);
    if (!nachKey.has(key)) nachKey.set(key, k);
  }
  const liste = [...nachKey.values()];
  const pakete: Array<{ root: THREE.Object3D; materialien: THREE.Material[] }> = [];
  const PAKET = 3;
  for (let i = 0; i < liste.length; i += PAKET) {
    const root = new THREE.Object3D();
    const materialien: THREE.Material[] = [];
    for (const e of liste.slice(i, i + PAKET)) {
      root.add(compilerPlatzhalter(e.objekt, e.material));
      materialien.push(e.material);
    }
    pakete.push({ root, materialien });
  }
  const warte: Promise<unknown>[] = [];
  let fertig = 0;
  for (let i = 0; i < pakete.length;) {
    const t0 = performance.now();
    while (i < pakete.length) {
      const paket = pakete[i++];
      try {
        imSpielZiel(renderer, () => { renderer.compile(paket.root, camera, scene); });
        warte.push(imSpielZielAsync(renderer, () => renderer.compileAsync(paket.root, camera, scene)).catch(() => {}));
      } catch { /* defensiv */ }
      fertig++;
      fortschritt(fertig / pakete.length);
      if (performance.now() - t0 >= BUDGET_TITEL_MS) break;
    }
    if (i < pakete.length) await raf();
  }
  try { await Promise.all(warte); } catch { /* defensiv */ }
}

function warteRestBereit(ctx: AppContext): boolean {
  try {
    const f = ctx.figures?.figure3d as unknown as {
      nearClasses?: Map<number, { hochgeladen?: boolean }>;
      variantFar?: Map<number, Array<{ hochgeladen?: boolean }>>;
    };
    if (!f) return false;
    if (hochladen.offen > 0) return false;
    const near = f.nearClasses;
    if (!near || near.size < 2) return false;
    for (const c of near.values()) if (!c.hochgeladen) return false;
    const vf = f.variantFar;
    if (vf) for (const arr of vf.values()) for (const c of arr) if (!c.hochgeladen) return false;
    return true;
  } catch { return false; }
}

export interface TabletLadenHooks {
  clock: AppContext["clock"];
  setzeBalken: (p: number) => void;
  starteFrame: () => void;
}

export async function tabletTitelLaden(ctx: AppContext, hooks: TabletLadenHooks): Promise<void> {
  const { renderer, scene, camera, post, clock } = ctx;
  ladeBildZeige();
  ladeBildSetze(0.02, "Lade Titel …");
  hochladen.setModus("laden");
  hochladen.setBudget(BUDGET_TITEL_MS);
  mark("start");

  // Fortschritt aus echten Titeldaten: Welt (0.02-0.42), Heldin (0.42-0.55),
  // Texturen (0.55-0.75), Shader (0.75-0.95), Waermebild (0.95-1.0).
  const titelMuster = [
    "friedhof.titel.bin", "friedhof-atlas", "friedhof.maske.bin",
    "/v2/textures/ground/moor_color", "/v2/struktur/moor_nrh_leer",
    "/v2/figures3d/mira/model.tablet.glb", "/v2/figures3d/mira/albedo.ktx2",
    "/v2/figures3d/mira/normal.ktx2", "/v2/figures3d/mira/emissive.ktx2", "/v2/figures3d/mira/roughness.ktx2",
    "/v2/figures3d/manifest.json", "/v2/figures3d/anim-meta.json", "/v2/figures3d/tablet-maps.json",
  ];
  let stufe = 0; // 0 Welt+Heldin, 2 Texturen, 3 Shader, 4 Waermebild
  let shaderAnteil = 0;
  let aktiv = true;
  const fortschrittTick = (): void => {
    if (!aktiv) return;
    if (stufe <= 1) {
      const anteil = titelDateiAnteil(titelMuster);
      ladeBildSetze(0.02 + Math.min(0.53, anteil * 0.53), "Lade Titel …");
    } else if (stufe === 2) {
      const s = hochladen.stats();
      const anteil = s.gesamt > 0 ? s.erledigt / Math.max(1, s.gesamt) : 0;
      ladeBildSetze(0.55 + 0.20 * anteil, "Lade Texturen …");
    } else if (stufe === 3) {
      ladeBildSetze(0.75 + 0.20 * shaderAnteil, "Backe Shader …");
    } else if (stufe === 4) {
      ladeBildSetze(0.97, "Waerme Szene …");
    }
    if (aktiv) requestAnimationFrame(fortschrittTick);
  };
  requestAnimationFrame(fortschrittTick);

  // 1) Nur was der Titel zeigt: Friedhof + Boden + Heldin Mira + UI-Schrift.
  try {
    stufe = 0;
    mark("welt-start");
    // K553: Ersten Waerme-Frame (Post + schon vorhandene Szene) SOFORT waehrend
    // der Netzladezeit zeichnen. Auf dem Redmi fehlt KHR_parallel_shader_compile,
    // der erste Frame blockiert ~0.6 s; so laeuft er parallel zu den Downloads.
    try {
      ctx.cameraSetup?.update(0);
      try { ctx.lighting?.update(0); } catch { /* defensiv */ }
      try { ctx.lighting.lights.moon.shadow.needsUpdate = true; } catch { /* defensiv */ }
      blendeLeereAus(scene);
      mark("vorwaermen-start");
      post.render(scene, camera, 0);
      mark("vorwaermen-ende");
    } catch { /* defensiv */ }
    const fonts = (document as unknown as { fonts?: { load?: (f: string) => Promise<unknown> } }).fonts;
    const fontJob = fonts?.load ? Promise.race([fonts.load("900 142px Cinzel"), new Promise((r) => setTimeout(r, 500))]) : Promise.resolve();
    const mitMark = (p: unknown, name: string): Promise<unknown> =>
      Promise.resolve(p).catch(() => {}).then(() => { mark(name); });
    const weltJobs: Promise<unknown>[] = [
      mitMark(ctx.world.world.groundReady, "ground-ende"),
      mitMark(ctx.world.props.ready, "props-ende"),
      mitMark(ctx.world.grassBushes?.ready, "grass-ende"),
      mitMark(fontJob, "font-ende"),
      // Heldin parallel zu Welt/Boden laden (Titel zeigt Mira).
      mitMark(Promise.resolve(ctx.figures.figureHero3d.sicher("mira")).catch(() => {}), "heldin-ende"),
    ];
    await Promise.all(weltJobs);
    mark("welt-ende");
    stufe = 2;

    // 2) Titel-Texturen (Fest-Atlas, Mira-Karten) ueber die Schlange hochladen.
    stufe = 2;
    ctx.cameraSetup?.update(0);
    try { ctx.lighting?.update(0); } catch { /* defensiv */ }
    try { ctx.effects?.updateFx?.(0); } catch { /* defensiv */ }
    const texturen = sammleTexturen(ctx);
    const texJobs: Promise<void>[] = [];
    for (const [tex, name] of texturen) {
      texJobs.push(hochladenTextur(renderer, tex, name, texturBytes(tex)).catch(() => {}));
    }
    await hochladen.warte(BUDGET_TITEL_MS);
    await Promise.all(texJobs);
    mark("texturen-ende");

    // 3) Zweiter Waerme-Frame mit Fest-Friedhof + Heldin: laedt die neuen
    // Materialien/Texturen/Schatten einmal unter dem Ladebild fertig.
    stufe = 3;
    try {
      ctx.cameraSetup?.update(0);
      try { ctx.lighting?.update(0); } catch { /* defensiv */ }
      try { ctx.lighting.lights.moon.shadow.needsUpdate = true; } catch { /* defensiv */ }
      blendeLeereAus(scene);
      post.render(scene, camera, 0);
    } catch { /* defensiv */ }
    mark("shader-ende");
    stufe = 4;
    // 4) Titel-Frame-Loop starten (ohne Startgegner zu laden) und weich blenden.
    const ladeTick = ctx.ladePlanTick;
    ctx.ladePlanTick = undefined;
    try {
      hooks.starteFrame();
      await raf();
      await raf();
    } finally {
      ctx.ladePlanTick = ladeTick;
    }
    mark("titel-frame");
    aktiv = false;
    ladeBildSetze(1, "Fertig");
    await ladeBildBlendeAus(80);
    mark("titel-sichtbar");
    hooks.setzeBalken(0.05);
    // Rest (Ton, fx-bake, FX-Atlasbilder) nach dem Titel gestaffelt anstossen,
    // damit die ersten 30 Spielsekunden nicht von 75 Bilddekodierungen ruckeln.
    try { setzeLadePhase(false); } catch { /* defensiv */ }
    try { gibBilderFreiGestaffelt(1, 40); } catch { /* defensiv */ }
  } catch (e) {
    console.warn("[tabletLaden] Titelphase:", e);
    aktiv = false;
    try { hooks.starteFrame(); } catch { /* defensiv */ }
    await ladeBildBlendeAus(80);
  }

  // 5) Erst NACH dem Titel: Startgegner (Skelette/Fledermaeuse) samt
  //    Restkarten und VAT-Shadern fertig laden (weiter 8 ms je Bild).
  // Frame-Loop und Warte-Schleife pumpen beide: je 4 ms, zusammen <= 8 ms.
  hochladen.setBudget(4);
  try {
    mark("startpaket-start");
    const startIds: string[] = (ctx.ladePlan?.start ?? [])
      .filter((e: { art: string }) => e.art === "gegner")
      .map((e: { id: string }) => e.id);
    const warten = async (fn: () => boolean, maxMs = 20000): Promise<void> => {
      const ende = performance.now() + maxMs;
      while (!fn() && performance.now() < ende) {
        await raf();
        hooks.setzeBalken(0.05 + 0.35 * (1 - Math.max(0, Math.min(1, (ende - performance.now()) / maxMs))));
      }
    };
    // ladePlanTick(0) startet die Starteintraege (Skelette/Fledermaeuse); der
    // Frame-Loop ruft es ebenfalls, hier zusaetzlich sicher angestossen.
    try { ctx.ladePlanTick?.(0); } catch { /* defensiv */ }
    await warten(() => {
      const f3 = ctx.figures.figure3d;
      if (!f3?.bereit) return false;
      const ok = startIds.every((id) => f3.bereit(id));
      return ok && (ctx.figures.figureHero3d?.bereit?.("mira") ?? true);
    });
    // Restkarten/nahe Stufe/Varianten der Startgegner
    try { ctx.figures.figure3d?.ladeNachStart?.(); } catch { /* defensiv */ }
    await warten(() => warteRestBereit(ctx));
    mark("startgegner-fertig");

    // K553: Kein Voll-Vorwaermen aller 9 VAT-Kombis (frueher ~6 s Shader-Bau
    // vor dem Start). Die geladenen Startgegner haben ihre echten Materialien
    // in bereiteVor() schon kompiliert/gezeichnet; spaetere Klassen kommen
    // ueber den Ladeplan zur Bedarfszeit. Nur die Fade-Klone unten sind fuer
    // den ersten Tod noetig.
    mark("vat-ende");

    // K426: K8-Fade-Klone der geladenen VAT-Materialien (erster Tod ~6 s).
    try {
      const gesehen = new Set<string>();
      const fadeRoot = new THREE.Group();
      fadeRoot.name = "k426-fade-warm";
      scene.traverse((o) => {
        const mesh = o as THREE.InstancedMesh;
        if (!mesh.isInstancedMesh || !/^fig3d-.*-(near|far)(-v\d+)?$/.test(mesh.name || "")) return;
        if (!mesh.geometry?.getAttribute?.("aAnim")) return;
        const src = mesh.material as THREE.Material | undefined;
        if (!src || typeof (src as { customProgramCacheKey?: unknown }).customProgramCacheKey !== "function") return;
        const key = String((src as { customProgramCacheKey: () => string }).customProgramCacheKey());
        if (gesehen.has(key)) return;
        gesehen.add(key);
        const geo = mesh.geometry;
        if (!geo.getAttribute("instanceFade")) {
          const attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(mesh.instanceMatrix.count, 1)).fill(1), 1);
          attr.setUsage(THREE.DynamicDrawUsage);
          geo.setAttribute("instanceFade", attr);
        }
        const fade = makeVatFadeMaterial(src);
        k553Gehalten.push(fade);
        const p = new THREE.InstancedMesh(geo, fade, 1);
        if (mesh.instanceColor) p.instanceColor = mesh.instanceColor;
        p.count = 1;
        p.visible = true;
        p.frustumCulled = false;
        p.layers.mask = mesh.layers.mask;
        p.setMatrixAt(0, new THREE.Matrix4().makeTranslation(ctx.sim.playerX, 0, ctx.sim.playerZ));
        p.instanceMatrix.needsUpdate = true;
        fadeRoot.add(p);
      });
      if (fadeRoot.children.length > 0) {
        scene.add(fadeRoot);
        const rtFade = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
        const vorZiel = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(null);
          await renderer.compileAsync(fadeRoot, camera, scene);
          renderer.setRenderTarget(rtFade);
          await renderer.compileAsync(fadeRoot, camera, scene);
        } catch { /* defensiv */ } finally {
          renderer.setRenderTarget(vorZiel);
          rtFade.dispose();
        }
        for (const p of fadeRoot.children) {
          try { zeichneObjektVerdeckt(renderer, scene, camera, p); } catch { /* defensiv */ }
        }
        scene.remove(fadeRoot);
        k553Gehalten.push(fadeRoot);
      }
    } catch { /* defensiv */ }
    mark("fade-ende");

    // Held-GLB (Mira/Kael) verdeckt zeichnen: VAO/Puffer/Shader-Link sicher.
    try {
      for (const id of ["mira", "kael"]) {
        const hero = scene.getObjectByName(`fig3d-${id}`);
        if (!hero) continue;
        hero.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          try { zeichneObjektVerdeckt(renderer, scene, camera, o); } catch { /* defensiv */ }
        });
      }
    } catch { /* defensiv */ }
    mark("startpaket-ende");
    hooks.setzeBalken(1);
  } catch (e) {
    console.warn("[tabletLaden] Startpaket:", e);
  }
}
