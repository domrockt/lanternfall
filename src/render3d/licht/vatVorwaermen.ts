/**
 * K347: VAT-Shader-Varianten und Renderziel-Varianten schon im Ladebild backen.
 *
 * Ursache des 75-s-Sprungs (K337/K347): spaet geladene Gegnerklassen mit
 * Emissive-Map (wisp/crow) und der erste K8-Fade-Klon erzeugen neue
 * Material-Schluessel (z. B. ...111 statt ...101 und ...|k8fade). Dazu kommt
 * fuer jedes Material die Renderziel-Variante (toneMapping 0, srgb-linear),
 * die erst beim ersten sichtbaren Bild im Post-Pfad gebaut wird. Beides
 * uebersetzt mitten im Spiel Shader (Longtasks) und aendert
 * renderer.info.programs.
 *
 * Hier werden die Schluessel einmal vor dem ersten Spielbild angelegt:
 *  - alle fuer Gegnerklassen moeglichen VAT-Varianten (inkl. Fade-Klon)
 *  - fuer beide Renderziele (Leinwand + Renderziel) der Hauptszene
 * Die Lichtzahl bleibt unberuehrt (fester Vorrat 6/10).
 */
import * as THREE from "three";
import { hochladen } from "../../laden/hochladen";
import { HERO_LIGHT } from "../heroLight";

const BASE = "/v2/figures3d";
const INSTANCED_VERT_PARS = /* glsl */ `
attribute float instanceFade;
varying float vInstanceFade;
`;
const INSTANCED_FRAG_PARS = /* glsl */ `
varying float vInstanceFade;
`;

interface VorwaermCtx {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  startBereit?: boolean;
  figures?: {
    figure3d?: { sicher?: (id: string) => Promise<void> };
    figureBoss3d?: { sicher?: (id: string) => Promise<void> };
  };
  ladePlan?: { eintraege?: Array<{ id: string; art: string; ersteS: number; bereitAbS?: number }> };
  lighting?: { lights?: { lantern?: { position?: THREE.Vector3 } } };
  /** K426 R2: Klassenliste der ersten 5 Minuten, nach startBereit laden. */
  vorwaermKlassen?: Array<{ id: string; art: string }>;
}

/** K347: Klassen, die in den ersten 5 Minuten geladen wuerden (Ladeplan:
 *  bereitAbS = ersteS - 45 s). Sie muessen samt Texturen im Ladebild hoch,
 *  weil eine 2048er-PNG-Textur auf dem PC allein 37-48 ms hochlaedt und im
 *  Spiel als Longtask >50 ms ankommt. */
export const VORWAERM_FENSTER_S = 300;
export function vorzuwaermendeEintraege(plan: {
  eintraege?: Array<{ id: string; art: string; ersteS: number; bereitAbS?: number }>;
} | undefined): Array<{ id: string; art: string }> {
  const out: Array<{ id: string; art: string }> = [];
  for (const e of plan?.eintraege ?? []) {
    if (e.art !== "gegner" && e.art !== "boss") continue;
    const bereit = e.bereitAbS ?? Math.max(0, e.ersteS - 45);
    if (bereit <= VORWAERM_FENSTER_S) out.push({ id: e.id, art: e.art });
  }
  return out;
}

interface VatVorlage {
  mesh: THREE.InstancedMesh;
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  key: string;
}

/** Haelt die Dummy-Materialien am Leben, damit die Programme im Cache bleiben. */
const gehalten: Array<THREE.Object3D | THREE.Material> = [];
const erledigt = new WeakSet<THREE.WebGLRenderer>();
let pumpWacheInstalliert = false;

/** K347: mehrere Pump-Aufrufe im selben Bild (Frame-Schleife + Ladeplan)
 *  duerfen das 3-ms-Budget nicht stapeln (sonst 12 ms + 43 ms = Longtask). */
function installierePumpWache(ctx: VorwaermCtx): void {
  if (pumpWacheInstalliert) return;
  pumpWacheInstalliert = true;
  const schlange = hochladen as unknown as { pump: (maxMs?: number) => number };
  const orig = schlange.pump.bind(schlange);
  let fensterZu = false;
  schlange.pump = (maxMs?: number): number => {
    if (ctx.startBereit === true) {
      if (fensterZu) return 0;
      fensterZu = true;
      const raf = typeof requestAnimationFrame === "function"
        ? requestAnimationFrame
        : (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16) as unknown as number;
      raf(() => { fensterZu = false; });
    }
    return orig(maxMs);
  };
}

function istVatMesh(o: THREE.Object3D): o is THREE.InstancedMesh {
  const m = o as THREE.InstancedMesh;
  if (!m.isInstancedMesh || !m.name.startsWith("fig3d-")) return false;
  if (!m.geometry?.getAttribute?.("aAnim")) return false;
  const mat = m.material as THREE.Material | undefined;
  return !!mat && typeof (mat as { customProgramCacheKey?: unknown }).customProgramCacheKey === "function";
}

function vatKey(mesh: THREE.InstancedMesh): string {
  const mat = mesh.material as THREE.Material & { customProgramCacheKey: () => string };
  try { return String(mat.customProgramCacheKey()); } catch { return ""; }
}

function findeVorlagen(scene: THREE.Scene): { near: VatVorlage | null; far: VatVorlage | null } {
  let near: VatVorlage | null = null;
  let far: VatVorlage | null = null;
  scene.traverse((o) => {
    if (!istVatMesh(o)) return;
    const key = vatKey(o);
    // K465: figures3d nutzt in v3 v7 (v5 war der Stand vor K406-neu/K436);
    // beide Versionsprefixe erkennen, damit der Vorwaermen nicht still ausfaellt.
    if (!/^lf-vat-figure-v\d+-/.test(key)) return;
    const teile = key.split("-");
    if (teile.length < 8) return;
    const material = o.material as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
    // K416: Auf dem PC tragen Nah- und Fernstufe denselben Schluessel (art n);
    // die Fernstufe ist nur am Mesh-Namen und am customDepthMaterial zu erkennen.
    const istFern = teile[5] === "f" || /-far(?:-|$)/.test(o.name || "");
    if (!istFern && !near) near = { mesh: o, material, key };
    if (istFern && !far && (o as THREE.Mesh).customDepthMaterial) far = { mesh: o, material, key };
    if (istFern && !far) far = { mesh: o, material, key };
  });
  return { near, far };
}

/** Moegliche Feature-Saetze (near/far + normal/emissive/roughness) aus dem Manifest. */
async function moeglicheKombis(tablet: boolean): Promise<Set<string>> {
  const out = new Set<string>();
  try {
    const [mr, tr] = await Promise.all([
      fetch(`${BASE}/manifest.json`),
      fetch(`${BASE}/tablet-maps.json`).catch(() => null),
    ]);
    if (mr.ok) {
      const manifest = (await mr.json()) as Record<string, {
        hero?: boolean; boss?: boolean; near?: unknown; emissive?: boolean; roughness?: boolean;
      }>;
      const tmaps = tr && tr.ok ? ((await tr.json()) as Record<string, {
        normal?: boolean; emissive?: boolean; roughness?: boolean;
      }>) : {};
      for (const [id, e] of Object.entries(manifest)) {
        if (!e || e.hero || e.boss || !e.near) continue;
        const em = e.emissive === true ? 1 : 0;
        const ro = e.roughness === false ? 0 : 1;
        if (!tablet) {
          out.add(`n1${em}${ro}`);
          out.add(`f1${em}${ro}`);
        } else {
          const tm = tmaps[id] ?? {};
          const aEm = tm.emissive ? 1 : 0;
          const aRo = tm.roughness && ro ? 1 : 0;
          const aNo = tm.normal === false ? 0 : 1;
          out.add(`n${aNo}${aEm}${aRo}`);
          out.add(`f0${aEm}${aRo}`);
          // PNG-Rueckfallpfad (falls ASTC nicht verfuegbar): normale Karte immer.
          out.add(`n1${em}${ro}`);
          out.add(`f1${em}${ro}`);
        }
      }
    }
  } catch { /* Manifest fehlt: unten Vorlagen abdecken */ }
  if (out.size === 0) {
    for (const art of ["n", "f"]) {
      for (const no of ["0", "1"]) {
        for (const em of ["0", "1"]) {
          for (const ro of ["0", "1"]) out.add(`${art}${no}${em}${ro}`);
        }
      }
    }
  }
  // Fehlende Roughness-Karten im PNG-Rueckfall aendern nur das letzte Bit;
  // beide Varianten sicher mitnehmen (z. B. wisp-far 110).
  for (const k of [...out]) {
    const basis = k.slice(0, -1);
    out.add(`${basis}0`);
    out.add(`${basis}1`);
  }
  // K465: Tablet kann Klassen ohne Karten (Bits 000) oder andere Kombis
  // laden, die im Manifest nicht als Pflicht stehen; alle 8 Bitmuster je
  // Nah/Fern backen, damit kein Programm erst im Spiel entsteht.
  for (const art of ["n", "f"]) {
    for (let b = 0; b < 8; b++) out.add(`${art}${b.toString(2).padStart(3, "0")}`);
  }
  return out;
}

function dummyTextur(colorSpace: THREE.ColorSpace): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  return t;
}

function baueMaterial(
  vorlage: VatVorlage,
  key: string,
  bits: string,
  tablet: boolean,
  dummies: { normal: THREE.DataTexture; emissive: THREE.DataTexture; roughness: THREE.DataTexture },
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  const m = vorlage.material.clone() as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  m.onBeforeCompile = vorlage.material.onBeforeCompile;
  const no = bits[0] === "1";
  const em = bits[1] === "1";
  const ro = bits[2] === "1";
  m.normalMap = no ? (vorlage.material.normalMap ?? dummies.normal) : null;
  if (em) {
    m.emissiveMap = vorlage.material.emissiveMap ?? dummies.emissive;
    m.emissive.setHex(0xffffff);
  } else {
    m.emissiveMap = null;
    m.emissive.setHex(0x000000);
  }
  const std = m as THREE.MeshStandardMaterial;
  if ("roughnessMap" in std) {
    std.roughnessMap = ro ? (vorlage.material as THREE.MeshStandardMaterial).roughnessMap ?? dummies.roughness : null;
  }
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
  void tablet;
  return m;
}

/** K465: v3 heroLight.patchEnemies haengt allen Gegner-Materialien den
 *  Schluessel-Zusatz "-lf-hero-dim" an und patcht den Fragment-Shader. Ohne
 *  diese Varianten im Ladebild entstehen neue Programme beim ersten Gegner
 *  (2,1 s) und beim ersten Emissive-Gegner (124,7 s). Hier dieselbe Huelle
 *  wie in heroLight.patchEnemies, nur fuer den Vorwaerm-Platzhalter. */
const heroDimUniforms = {
  uHeroDimPos: { value: new THREE.Vector3() },
  uHeroDimStrength: { value: 0 },
};
function macheHeroDimMaterial(src: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial, key: string): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  const m = src.clone() as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  m.onBeforeCompile = src.onBeforeCompile;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(m, shader, renderer);
    // K551: Vorlagen koennen bereits mit dem Held-Licht gepatcht sein; dann
    // nicht ein zweites Mal deklarieren (uHeroDimPos redefinition).
    if (shader.fragmentShader.includes("uHeroDimPos")) return;
    shader.uniforms.uHeroDimPos = heroDimUniforms.uHeroDimPos;
    shader.uniforms.uHeroDimStrength = heroDimUniforms.uHeroDimStrength;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uHeroDimPos;\nuniform float uHeroDimStrength;")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
{
  float heroDimD = distance(vFigWorld.xz, uHeroDimPos.xz);
  float heroDimK = 1.0 - smoothstep(${HERO_LIGHT.enemyDimInner.toFixed(2)}, ${HERO_LIGHT.enemyDimOuter.toFixed(2)}, heroDimD);
  gl_FragColor.rgb *= mix(1.0, ${HERO_LIGHT.enemyDimMin.toFixed(2)}, heroDimK * uHeroDimStrength);
}`);
  };
  m.customProgramCacheKey = () => `${key}-lf-hero-dim`;
  m.needsUpdate = true;
  return m;
}

/** Gleicher Fade-Klon wie in verdeckung.ts (K8/K359): nur beim Ausblenden aktiv. */
function macheFadeMaterial(src: THREE.Material): THREE.Material {
  const m = src.clone();
  m.onBeforeCompile = src.onBeforeCompile;
  m.customProgramCacheKey = src.customProgramCacheKey;
  const origCompile = m.onBeforeCompile;
  const origKey = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    origCompile?.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${INSTANCED_VERT_PARS}`)
      .replace("void main() {", "void main() {\n  vInstanceFade = instanceFade;")
      .replace("vec3 transformed = vatPos;", "vec3 transformed = vatPos;\n  vPosition = transformed;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${INSTANCED_FRAG_PARS}`)
      .replace("#include <alphahash_fragment>", "diffuseColor.a *= vInstanceFade;\n#include <alphahash_fragment>");
  };
  m.customProgramCacheKey = () => `${origKey ? origKey.call(m) : ""}|k8fade`;
  m.alphaHash = true;
  m.transparent = false;
  m.depthWrite = true;
  m.needsUpdate = true;
  return m;
}

function platzhalter(vorlage: VatVorlage, mat: THREE.Material): THREE.InstancedMesh {
  const p = new THREE.InstancedMesh(vorlage.mesh.geometry, mat, 1);
  if (vorlage.mesh.instanceColor) p.instanceColor = vorlage.mesh.instanceColor;
  p.visible = false;
  return p;
}

/** K456: der erste Tod eines Fliegers berechnet `deathMinLocalY` erst dann
 *  (alle Vertices x ~3*Clip-Bilder Halbfloat-Dekodierung, 43-90 ms je Klasse
 *  und Modus) und reisst im Spiel die 50-ms-Longtask-Grenze. Beide
 *  Todesmodi (3/4) der geladenen Fliegerklassen im Ladebild vorberechnen;
 *  das Ergebnis ist ein reiner Cache, am Bild aendert sich nichts. */
export function todMinVorwaermen(figur: unknown): number {
  const f = figur as {
    allClasses?: () => Array<{ meta?: { style?: string } }>;
    deathMinLocalY?: (c: unknown, mode: number, progress: number) => number;
  } | undefined;
  if (!f || typeof f.allClasses !== "function" || typeof f.deathMinLocalY !== "function") return 0;
  let n = 0;
  try {
    for (const c of f.allClasses()) {
      if (c?.meta?.style !== "flyer") continue;
      f.deathMinLocalY(c, 3, 0);
      f.deathMinLocalY(c, 4, 0);
      n++;
    }
  } catch {
    /* Vorwaermen darf den Start nie verhindern */
  }
  return n;
}

export async function vatVariantenVorwaermen(ctx: VorwaermCtx): Promise<void> {
  const { scene, renderer, camera } = ctx;
  if (erledigt.has(renderer)) return;
  erledigt.add(renderer);
  installierePumpWache(ctx);
  // K426 R2: Klassen der ersten 5 Minuten NICHT mehr vor startBereit laden
  // (K416-Preload brachte 96 Dateien/106 MB/7243 ms ins Startpaket). Die
  // Liste wird nur bestimmt und nach startBereit ueber die 3-ms-Schlange
  // geladen (klassenNachStart); die Shader-Arten selbst sind vorher
  // synthetisch vorgewaermt.
  ctx.vorwaermKlassen = vorzuwaermendeEintraege(ctx.ladePlan);
  const { near, far } = findeVorlagen(scene);
  if (!near && !far) return;
  const vorlage = (near ?? far)!;
  const teile = vorlage.key.split("-");
  const tablet = vorlage.material instanceof THREE.MeshLambertMaterial || teile[4] === "tl";
  const quant = teile[6] ?? "q";
  // PC nutzt fuer Nah und Fern denselben Schluessel (farMode nur auf dem Tablet).
  const artFuer = (istFern: boolean, vor: VatVorlage | null): string => {
    // K426 R2: Nur wenn die Vorlage wirklich zur gesuchten Stufe gehoert,
    // ihren Art-Buchstaben uebernehmen. Auf dem Tablet fehlt die Nahstufe vor
    // startBereit (nur Startpaket-Fernstufe), dann waere aus f faelschlich f
    // fuer die Nahkombis geworden und alle n-Programme fehlten.
    if (vor && vor === (istFern ? far : near)) return vor.key.split("-")[5] ?? (istFern ? "f" : "n");
    return istFern ? (tablet ? "f" : "n") : "n";
  };
  const prefix = (istFern: boolean, vor: VatVorlage, bits: string): string =>
    [teile[0], teile[1], teile[2], teile[3], teile[4], artFuer(istFern, vor), quant, bits].join("-");

  const dummies = {
    normal: dummyTextur(THREE.NoColorSpace),
    emissive: dummyTextur(tablet ? THREE.NoColorSpace : THREE.SRGBColorSpace),
    roughness: dummyTextur(THREE.NoColorSpace),
  };
  const kombis = await moeglicheKombis(tablet);
  // Die vorhandenen Vorlagen selbst immer mitnehmen.
  for (const v of [near, far]) {
    if (!v) continue;
    const k = v.key.split("-");
    if (k.length >= 8) kombis.add(`${k[5]}${k[7]}`);
  }

  const root = new THREE.Group();
  root.name = "k347-vat-vorwaermen";
  const materialien: THREE.Material[] = [];
  const gesehen = new Set<string>();
  for (const kombi of kombis) {
    const istFern = kombi[0] === "f";
    const bits = kombi.slice(1);
    const vor = (istFern ? far : near) ?? near ?? far;
    if (!vor) continue;
    const key = prefix(istFern, vor, bits);
    if (gesehen.has(key)) continue;
    gesehen.add(key);
    const mat = baueMaterial(vor, key, bits, tablet, dummies);
    root.add(platzhalter(vor, mat));
    materialien.push(mat);
    const fade = macheFadeMaterial(mat);
    root.add(platzhalter(vor, fade));
    materialien.push(fade);
    // K426 R2: Held-Licht-Patch (-lf-hero-dim) und sein Fade-Klon ebenfalls
    // in beiden Renderzielen backen; die Klassen laden erst nach startBereit.
    const dim = macheHeroDimMaterial(mat, key);
    root.add(platzhalter(vor, dim));
    materialien.push(dim);
    const dimFade = macheFadeMaterial(dim);
    root.add(platzhalter(vor, dimFade));
    materialien.push(dimFade);
  }
  // K475: Tablet-Prop mit Alpha-Test + Normalenmap (Schilf am Teichufer,
  // pondShore/schilf.glb -> toTabletLambert: map+normalMap+alphaTest 0.42,
  // DoubleSide, alphaToCoverage, instanziert ohne instanceColor). Das Modell
  // laedt asynchron nach startBereit und linkte sonst bei ~4,3 s neu
  // (Tablet-Block 167->168, 61 ms). Platzhalter gleiche Schluesselmerkmale.
  if (tablet) {
    try {
      const sg = new THREE.BufferGeometry();
      sg.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 1, 0, 0], 3));
      sg.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
      sg.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0], 2));
      sg.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
      const sm = new THREE.MeshLambertMaterial({
        map: dummies.normal, normalMap: dummies.normal, alphaTest: 0.42,
        side: THREE.DoubleSide, alphaToCoverage: true, fog: true,
      });
      sm.name = "k475-schilf-lambert-warm";
      const sh = new THREE.InstancedMesh(sg, sm, 1);
      sh.name = "k475-schilf-warm";
      sh.setMatrixAt(0, new THREE.Matrix4());
      sh.instanceMatrix.needsUpdate = true;
      sh.frustumCulled = false;
      root.add(sh);
      gehalten.push(sh, sm);
      materialien.push(sm);
    } catch { /* defensiv */ }
  }
  gehalten.push(root, ...materialien);

  // three r187 entfernt PCFSoftShadowMap beim ersten Schattenlauf und stellt
  // auf PCFShadowMap um; fuer den Cache-Schluessel gleich jetzt angleichen.
  if (renderer.shadowMap.type === THREE.PCFSoftShadowMap) {
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const vorherZiel = renderer.getRenderTarget();
  const rt = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  try {
    // K475: Startpaket <=1969 ms. renderer.compile legt alle Programme
    // synchron an (KHR_parallel_shader_compile laesst den Treiber-Link im
    // Hintergrund laufen); auf die Fertigstellung aller Varianten zu warten
    // kostete ~3,6 s. Die Start-Szene wartet in loop.ts (hochladenShaderArten)
    // auf ihre sichtbaren Materialien, die uebrigen Varianten linken im
    // Hintergrund fertig (erster Einsatz erst nach Sekunden).
    const parallelerLink = (() => {
      try {
        const ext = (renderer as unknown as { extensions?: { get?: (n: string) => unknown } }).extensions;
        return !!ext?.get?.("KHR_parallel_shader_compile");
      } catch { return false; }
    })();
    if (parallelerLink) {
      if (typeof performance !== "undefined") performance.mark("lf-k475-vat-root-null");
      renderer.setRenderTarget(null);
      renderer.compile(root, camera, scene);
      if (typeof performance !== "undefined") performance.mark("lf-k475-vat-root-null-ende");
      renderer.setRenderTarget(rt);
      renderer.compile(root, camera, scene);
      if (typeof performance !== "undefined") performance.mark("lf-k475-vat-root-rt-ende");
      // K416: Szene in BEIDEN Renderzielen anlegen (Programme registrieren).
      renderer.setRenderTarget(null);
      renderer.compile(scene, camera);
      if (typeof performance !== "undefined") performance.mark("lf-k475-vat-scene-null-ende");
      renderer.setRenderTarget(rt);
      renderer.compile(scene, camera);
      if (typeof performance !== "undefined") performance.mark("lf-k475-vat-scene-rt-ende");
    } else {
      renderer.setRenderTarget(null);
      await renderer.compileAsync(root, camera, scene);
      renderer.setRenderTarget(rt);
      await renderer.compileAsync(root, camera, scene);
      renderer.setRenderTarget(null);
      await renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(rt);
      await renderer.compileAsync(scene, camera);
    }
    // K440: compileAsync traversiert nur sichtbare Objekte. Die Wasserringe
    // (OrtField K376) stehen im Ladebild auf visible=false/count=0 und
    // bekommen ihr MeshBasicMaterial-Programm erst beim ersten Waten (~37 s).
    // Sie kurz mit count=1 und instanceColor sichtbar backen, danach zurueck.
    const versteckt: Array<{ o: THREE.InstancedMesh; count: number; vis: boolean }> = [];
    scene.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      const mat = im.material as THREE.Material | undefined;
      if (!im.isInstancedMesh || !mat || mat.type !== "MeshBasicMaterial") return;
      if (im.visible && im.count > 0) return;
      versteckt.push({ o: im, count: im.count, vis: im.visible });
      if (!im.instanceColor && im.setColorAt) im.setColorAt(0, new THREE.Color(1, 1, 1));
      if (im.count === 0) im.count = 1;
      im.visible = true;
    });
    if (versteckt.length > 0) {
      try {
        renderer.setRenderTarget(null);
        renderer.compile(scene, camera);
        renderer.setRenderTarget(rt);
        renderer.compile(scene, camera);
      } finally {
        for (const v of versteckt) { v.o.count = v.count; v.o.visible = v.vis; }
      }
    }
    // K416: Schatten-Tiefenprogramm der Fernstufe mit echtem Lichtsatz.
    schattenDurchlauf(scene, renderer, camera, far, rt, ctx.lighting?.lights?.lantern?.position);
  } catch {
    /* Vorwaermen darf den Start nie verhindern. */
  } finally {
    renderer.setRenderTarget(vorherZiel);
    rt.dispose();
  }
}

/** K426 R2: laedt die Klassen der ersten 5 Minuten nach startBereit ueber
 *  die 3-ms-Upload-Schlange (nicht mehr im Startpaket). */
export async function klassenNachStart(ctx: VorwaermCtx): Promise<void> {
  try {
    const figur = ctx.figures?.figure3d;
    const boss = ctx.figures?.figureBoss3d;
    for (const e of ctx.vorwaermKlassen ?? vorzuwaermendeEintraege(ctx.ladePlan)) {
      try {
        if (e.art === "gegner" && figur?.sicher) await figur.sicher(e.id);
        else if (e.art === "boss" && boss?.sicher) await boss.sicher(e.id);
      } catch {
        /* eine Klasse darf das Vorwaermen nicht abbrechen */
      }
    }
    await hochladen.warte();
    // K456: Flieger-Todeshoehen auch nach dem Klassennachladen vorberechnen.
    todMinVorwaermen(figur);
  } catch {
    /* optional: Vorwaermen darf den Start nie verhindern. */
  }
}

/** K416: Schatten-Durchlauf mit Fern-VAT-Platzhalter. Das Tiefenmaterial
 *  `vat-far-shadow-cast` (K350, customDepthMaterial der Fernstufe) wird von
 *  compileAsync nicht uebersetzt, weil es erst im Schatten-Pass benutzt wird;
 *  auf dem PC erschien es deshalb erst beim ersten Fern-Schatten (~297.7 s).
 *  Der Platzhalter liegt auf Layer 2 (Laternen-Schattenkamera) und wird mit
 *  den echten Szenenlichtern (1/10/2) in beide Renderziele gezeichnet. */
export function schattenDurchlauf(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  far: VatVorlage | null,
  rt: THREE.WebGLRenderTarget,
  lanternPos?: THREE.Vector3,
): void {
  if (!far || !far.mesh.customDepthMaterial) return;
  const m4 = new THREE.Matrix4();
  if (lanternPos) m4.makeTranslation(lanternPos.x, lanternPos.y, lanternPos.z);
  const ph = new THREE.InstancedMesh(far.mesh.geometry, far.mesh.material, 1);
  ph.count = 1;
  ph.visible = true;
  ph.castShadow = true;
  ph.receiveShadow = false;
  ph.frustumCulled = false;
  ph.layers.mask = far.mesh.layers.mask;
  ph.customDepthMaterial = far.mesh.customDepthMaterial;
  // K456: die echte Fernstufe bekommt in finalisiereVatMesh() eine
  // instanceColor (Helligkeitsvariation). Der Platzhalter muss dieselbe
  // Programmlage (instancingColor) backen, sonst entsteht der Schluessel
  // `...srgb,vat-far-shadow-cast` erst beim ersten Fern-Schatten im Spiel.
  if (far.mesh.instanceColor) {
    ph.instanceColor = far.mesh.instanceColor;
  } else if (ph.setColorAt) {
    ph.setColorAt(0, new THREE.Color(1, 1, 1));
  }
  ph.setMatrixAt(0, m4);
  ph.instanceMatrix.needsUpdate = true;
  // K416: zweiter Platzhalter mit dem Standard-Tiefenmaterial von three
  // (onBeforeCompile(){}): K350 legt in lights.ts `k350Depth` als
  // MeshDepthMaterial an; es wurde erst beim ersten sichtbaren Schattenwerfer
  // bei 300 s (Boss) uebersetzt. Gleiche Layer/Lichtzahl wie die Fernstufe.
  const dm = new THREE.MeshDepthMaterial();
  const ph2 = new THREE.InstancedMesh(far.mesh.geometry, far.mesh.material, 1);
  ph2.count = 1;
  ph2.visible = true;
  ph2.castShadow = true;
  ph2.receiveShadow = false;
  ph2.frustumCulled = false;
  ph2.layers.mask = far.mesh.layers.mask;
  ph2.customDepthMaterial = dm;
  if (far.mesh.instanceColor) {
    ph2.instanceColor = far.mesh.instanceColor;
  } else if (ph2.setColorAt) {
    ph2.setColorAt(0, new THREE.Color(1, 1, 1));
  }
  ph2.setMatrixAt(0, m4);
  ph2.instanceMatrix.needsUpdate = true;
  gehalten.push(dm);
  // K440: der letzte neue Key bei 300 s (`depth,...skinning,...,onBeforeCompile(){}`)
  // ist das Standard-Tiefenmaterial eines SKINNED Boss-Meshes (moor_queen, GLB,
  // nicht instanziert). Die beiden InstancedMesh-Platzhalter oben decken nur
  // den instanzierten Schluessel (k350Depth der Nah-VATs) ab. Darum zusaetzlich
  // ein nicht-instanziertes SkinnedMesh mit Geometrie/Material/Skelett des
  // vorgeladenen Bosses (Layer 2 Laternenkarte + Layer 3 Mondkarte).
  let skinned: THREE.SkinnedMesh | null = null;
  scene.traverse((o) => {
    if (skinned) return;
    const sm = o as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.castShadow || !sm.geometry || !sm.skeleton) return;
    const mat = sm.material as THREE.Material | undefined;
    if (!mat || Array.isArray(sm.material)) return;
    skinned = sm;
  });
  let ph3: THREE.SkinnedMesh | null = null;
  if (skinned) {
    const sm = skinned as THREE.SkinnedMesh;
    const src = sm as THREE.SkinnedMesh;
    ph3 = new THREE.SkinnedMesh(src.geometry, src.material as THREE.Material);
    ph3.name = "k440-boss-depth-platzhalter";
    ph3.skeleton = src.skeleton;
    ph3.bindMode = src.bindMode;
    ph3.bindMatrix.copy(src.bindMatrix);
    ph3.bindMatrixInverse.copy(src.bindMatrixInverse);
    ph3.visible = true;
    ph3.castShadow = true;
    ph3.receiveShadow = false;
    ph3.frustumCulled = false;
    ph3.layers.mask = src.layers.mask;
    ph3.layers.enable(2);
    ph3.layers.enable(3);
    ph3.position.setFromMatrixPosition(m4);
    ph3.updateMatrixWorld(true);
    scene.add(ph3);
  }
  const schattenAn = (): void => {
    scene.traverse((o) => {
      const l = o as THREE.Light & { shadow?: { needsUpdate?: boolean } };
      if (l.isLight && l.castShadow && l.shadow) l.shadow.needsUpdate = true;
    });
  };
  scene.add(ph, ph2);
  // K475: nur die drei Tiefen-Platzhalter zeichnen. Vorher lief renderer.render
  // ueber die ganze Szene und blockierte auf den noch im Hintergrund linkenden
  // Shadern (~2,1 s im Startpaket); Lichter bleiben fuer die Schattenkarten an.
  const kette = new Set<THREE.Object3D>();
  for (const o of [ph, ph2, ph3]) {
    if (!o) continue;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) kette.add(p);
  }
  const versteckt: Array<[THREE.Object3D, boolean]> = [];
  scene.traverse((o) => {
    if (kette.has(o)) return;
    const anyO = o as unknown as { isMesh?: boolean; isSprite?: boolean; isLine?: boolean; isPoints?: boolean };
    if ((anyO.isMesh || anyO.isSprite || anyO.isLine || anyO.isPoints) && o.visible) {
      versteckt.push([o, o.visible]);
      o.visible = false;
    }
  });
  try {
    if (typeof performance !== "undefined") performance.mark("lf-k475-schatten-start");
    schattenAn();
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    schattenAn();
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    if (typeof performance !== "undefined") performance.mark("lf-k475-schatten-ende");
    // Die Schattenkarten nicht mit Platzhaltern stehen lassen: naechstes Bild
    // zeichnet Mond- und Laternenkarte wieder mit der echten Szene.
    schattenAn();
  } catch {
    /* Vorwaermen darf den Start nie verhindern. */
  } finally {
    for (const [o, vis] of versteckt) o.visible = vis;
    scene.remove(ph, ph2);
    if (ph3) scene.remove(ph3);
  }
}
