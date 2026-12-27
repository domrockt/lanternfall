/**
 * K157: Heldinnen-Licht + Laternenzeichen fuer Mira (KAMERA).
 *
 * Mira liegt auf Layer 1 und bekommt eigenes warmes Laternenlicht. Punktlichter
 * der Szene werden fuer Figurenmaterialien auf 1,6 m Mindestabstand begrenzt
 * (K56/K109), darum bringt Materiallicht allein bei ~18 px im 400-px-Panel
 * wenig. K157 baut deshalb zusaetzlich Silhouette/Kontext:
 *  - KEINE Silhouetten-Unterlage/Outline mehr (K293): weder Mira noch Kael
 *    bekommen ein vergroessertes Netz; Mira hebt sich durch Laternenlicht,
 *    warmen Rim, Ring und Glueh ab (kein schwarzer Ring um die Figur);
 *  - warmes Laternenzeichen von oben: groesserer Glueh-Hof an der Handlaterne
 *    (auch ueber Deckung sichtbar) + eigener goldener Lichtkreis am Boden um
 *    Mira, klar verschieden von der Mauerlaterne;
 *  - warmes Key/Fill-Licht + schmaler goldener Rim auf dem Mira-Material.
 * Albedo/Textur/K109/K121/K150 bleiben unberuehrt, Boden/Welt/Gegner sehen
 * keinen zusaetzlichen Lichtwert (K102 bleibt gleich), Kamera/K178/K140 bleiben.
 */
import * as THREE from "three";
import type { AppContext } from "./app/context";

/** Abgestimmt auf PC (MeshStandard) und Tablet (MeshLambert, model_mid). */
export const HERO_LIGHT = {
  keyIntensity: 1.55,
  att: 1.1,
  fillIntensity: 0.12,
  // K406-neu: schmale kalte Kante an Kapuze/Schultern (VORBILDER: #9fc4ff,
  // Staerke 0,6, (1-N.V)^4, gewichtet mit max(N oben, 0)); nur Mira.
  rimIntensity: 1.0,
  rimPow: 4.0,
  warm: [1.0, 0.44, 0.14] as const,
  rimColor: [0.624, 0.769, 1.0] as const,
  rimDir: [0.25, 0.75, 0.6] as const,
  lanternHeight: 0.95,
  // K406-neu: kleine Glut 6-14 px statt weisser Kugel (Grundstand 0,46/0,60).
  glowScale: 0.20,
  glowOpacity: 0.82,
  // Flanker beruhigen (LESBARKEIT): Gegner nahe Mira dunkler, bleiben lesbar.
  enemyDimInner: 0.35,
  enemyDimOuter: 1.35,
  enemyDimMin: 0.22,
  enemyDimStrength: 1.0,
  // K509: Mantel-Gradierung auf dunkelblaugrau, getrennt fuer PC (Standard) und
  // Tablet (Lambert + Figuren-Fill), damit beide Profile gleich dunkel/farbig sind.
  coatTintPc: [0.32, 0.62, 0.86] as const,
  coatTintTablet: [0.40, 0.54, 0.86] as const,
  coatGainPc: 0.27,
  coatGainTablet: 0.185,
  // K509: warmer Lichtsaum zur Handlaterne (Schulter/Kapuze).
  warmRimIntensity: 0.55,
  warmRimPow: 2.6,
  // K509 R2: Mantel-Ausgabe in Linearraum. Feste dunkle Blaugrau-Farbe, die
  // nach Licht/Faltung/Post auf beiden Profilen (Standard/Lambert) im Ziel
  // 0,10-0,22 liegt und PC/Tablet nicht auseinanderlaeuft (Zeit/Pose).
  coatOutPc: [0.0205, 0.0248, 0.0375] as const,
  coatOutTablet: [0.0235, 0.0283, 0.0425] as const,};

const HERO_LIGHT_DECL = `
varying vec3 vHeroWorld;
uniform vec3 uHeroLantern;
uniform float uHeroKeyI;
uniform float uHeroAtt;
uniform float uHeroFillI;
uniform float uHeroRimI;
uniform float uHeroRimPow;
uniform vec3 uHeroRimDir;
uniform vec3 uHeroWarmC;
uniform vec3 uHeroRimC;
uniform float uHeroWarmRimI;
uniform float uHeroWarmRimPow;
uniform float uHeroLocalScale;
uniform float uHeroHeight;
uniform float uHeroCoatGain;
uniform vec3 uHeroCoatTint;
uniform vec3 uHeroCoatOut;
float gHeroCoatM = 0.0;
float gHeroCoatFold = 1.0;
uniform float uHeroHealK;
varying vec3 vHeroLocal;
varying float vHeroScarfW;`;
const HERO_LIGHT_FRAG = `
{
  vec3 Nv = normalize(normal);
  vec3 Vv = normalize(vViewPosition);
  vec3 Lw = uHeroLantern - vHeroWorld;
  float ld = length(Lw);
  vec3 Lv = normalize((viewMatrix * vec4(uHeroLantern, 1.0)).xyz + vViewPosition);
  float ndl = max(dot(Nv, Lv), 0.0);
  float att = 1.0 / (1.0 + uHeroAtt * ld * ld);
  reflectedLight.directDiffuse += diffuseColor.rgb * uHeroWarmC * uHeroKeyI * att * (0.25 + 0.75 * ndl);
  float ndv = max(dot(Nv, Vv), 0.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * uHeroWarmC * uHeroFillI * (0.35 + 0.65 * ndv);
  vec3 LrimV = normalize((viewMatrix * vec4(uHeroRimDir, 0.0)).xyz);
  float rimD = max(dot(Nv, LrimV), 0.0);
  float fres = pow(1.0 - clamp(dot(Nv, Vv), 0.0, 1.0), uHeroRimPow);
  vec3 Nw = inverseTransformDirection(Nv, viewMatrix);
  float heroUp = smoothstep(0.05, 0.55, Nw.y);
  // K514: Schal bleibt matt/gedeckt (kein Leuchten durch kuehlen Saum).
  float heroScarfDim = 1.0 - 0.70 * clamp(vHeroScarfW, 0.0, 1.0);
  vec3 heroCoolRim = (diffuseColor.rgb * 0.35 + uHeroRimC * 0.65) * uHeroRimC * uHeroRimI * fres * heroUp * (0.15 + 0.85 * rimD) * heroScarfDim;
  // K509: warmer Lichtsaum zur Handlaterne hin (Schulter/Kapuze).
  float warmRim = pow(1.0 - clamp(dot(Nv, Vv), 0.0, 1.0), uHeroWarmRimPow) * max(dot(Nv, Lv), 0.0);
  warmRim *= smoothstep(-0.1, 0.45, Nw.y) * smoothstep(0.0, 0.35, dot(Nv, Lv));
  vec3 heroWarmRim = uHeroWarmC * uHeroWarmRimI * warmRim * uHeroKeyI;
  reflectedLight.directDiffuse += heroCoolRim + heroWarmRim;
  // K509 R2: Mantel (nicht Gesicht/Tuch) bekommt eine feste dunkle
  // Blaugrau-Ausgabe mit leichter Formschattierung zur Laterne; sonst
  // treiben Pose/Licht/Profil die Helligkeit und den Farbton auseinander.
  if (gHeroCoatM > 0.001) {
    float coatShade = 0.80 + 0.20 * (0.30 + 0.70 * ndl) + 0.06 * fres * (0.15 + 0.85 * rimD);
    vec3 coatLit = uHeroCoatOut * gHeroCoatFold * coatShade;
    reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, coatLit + heroCoolRim * 0.55 + heroWarmRim * 0.65, gHeroCoatM);
    reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(0.0), gHeroCoatM);
    reflectedLight.directSpecular = mix(reflectedLight.directSpecular, vec3(0.0), gHeroCoatM);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(0.0), gHeroCoatM);
  }
  // K513: kurzer roter Schimmer am Mantel (Heilung) statt Ring.
  float healMantel = smoothstep(0.72, 1.02, vHeroLocal.y) * (1.0 - smoothstep(1.52, 1.74, vHeroLocal.y));
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.16, 0.10) * uHeroHealK * healMantel * 1.8;}`;

function makeGlowTexture(): THREE.DataTexture {
  const S = 64;
  const d = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.hypot(x - c, y - c) / c;
    const a = r >= 1 ? 0 : Math.pow(1 - r, 2.6);
    const hot = Math.max(0, 1 - r * 1.5);
    const o = (y * S + x) * 4;
    d[o] = 255;
    d[o + 1] = Math.round(140 + 70 * hot);
    d[o + 2] = Math.round(45 + 80 * hot);
    d[o + 3] = Math.round(a * 255);
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export interface HeroLight {
  update(ctx: AppContext, groundY: number): void;
}

/** Laternen-Glueh nur fuer die aktive Heldin Mira im v3-Figurenmodus. */
export function heroLightVisible(activeId: string | null | undefined, enabled: boolean, v3Figures: boolean): boolean {
  return enabled && v3Figures && activeId === "mira";
}

export function createHeroLight(scene: THREE.Scene): HeroLight {
  const uniforms = {
    uHeroLantern: { value: new THREE.Vector3() },
    uHeroKeyI: { value: HERO_LIGHT.keyIntensity },
    uHeroAtt: { value: HERO_LIGHT.att },
    uHeroFillI: { value: HERO_LIGHT.fillIntensity },
    uHeroRimI: { value: HERO_LIGHT.rimIntensity },
    uHeroRimPow: { value: HERO_LIGHT.rimPow },
    uHeroRimDir: { value: new THREE.Vector3(...HERO_LIGHT.rimDir) },
    uHeroWarmC: { value: new THREE.Vector3(...HERO_LIGHT.warm) },
    uHeroRimC: { value: new THREE.Vector3(...HERO_LIGHT.rimColor) },
    uHeroHealK: { value: 0 },
  };
  const enemyDimUniforms = {
    uHeroDimPos: { value: new THREE.Vector3() },
    uHeroDimStrength: { value: 0 },
  };
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(), blending: THREE.AdditiveBlending, transparent: true,
    opacity: HERO_LIGHT.glowOpacity, depthWrite: false, depthTest: false, fog: false,
  }));
  glow.scale.set(HERO_LIGHT.glowScale, HERO_LIGHT.glowScale, 1);
  glow.name = "k157-hero-glow";
  glow.renderOrder = 6;
  glow.visible = false;
  scene.add(glow);

  // K513: kein goldener Lichtkreis am Boden mehr (Ring entfernt).
  // 27.12.: je Figur merken. Vorher galt "eine gepatcht = alle": war Kael zuerst geladen, blieb Mira hell und fleckig (und umgekehrt).
  const gepatcht = new Set<string>();
  function patchHeld(id: string): boolean {
    const hero = scene.getObjectByName(`fig3d-${id}`);
    if (!hero) return false;
    const meshes: THREE.Mesh[] = [];
    hero.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    if (!meshes.length) return false;
    patchHeroMeshes(meshes);
    gepatcht.add(id);
    return true;
  }
  function patchHeroMeshes(meshes: THREE.Mesh[]): void {
    for (const mesh of meshes) {
      const m = mesh.material as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | undefined;
      if (!m || m.userData.lfHeroLightPatched) continue;
      m.userData.lfHeroLightPatched = true;
      const body = m.userData.lfHeroBody === true;
      const isTabletMat = (m as unknown as { isMeshLambertMaterial?: boolean }).isMeshLambertMaterial === true;
      const localScale = typeof m.userData.lfHeroLocalScale === "number" ? m.userData.lfHeroLocalScale as number : 1;
      const heroH = typeof m.userData.lfHeroHeight === "number" ? m.userData.lfHeroHeight as number : 1.7;
      const localScaleStr = localScale.toFixed(5);
      const matUniforms = {
        uHeroLocalScale: { value: localScale },
        uHeroHeight: { value: heroH },
        uHeroCoatGain: { value: isTabletMat ? HERO_LIGHT.coatGainTablet : HERO_LIGHT.coatGainPc },
        uHeroCoatTint: { value: new THREE.Vector3(...(isTabletMat ? HERO_LIGHT.coatTintTablet : HERO_LIGHT.coatTintPc)) },
        uHeroCoatOut: { value: new THREE.Vector3(...(isTabletMat ? HERO_LIGHT.coatOutTablet : HERO_LIGHT.coatOutPc)) },
      };
      const prev = m.onBeforeCompile;
      const prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
      m.onBeforeCompile = (shader, renderer) => {
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>
varying vec3 vHeroWorld;
varying vec3 vHeroLocal;
varying float vHeroScarfW;`)
          .replace("#include <project_vertex>", `#include <project_vertex>
vHeroWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vHeroLocal = position * ${localScaleStr};
float heroScarfW = 0.0;
${body ? `#ifdef USE_SKINNING
  // K514: Schalbereich ueber Knochengewichte (Skin-Joints: 4 = neck, 5 = head).
  float heroNeckW = 0.0;
  float heroHeadW = 0.0;
  if (int(skinIndex.x + 0.5) == 4) heroNeckW += skinWeight.x;
  if (int(skinIndex.y + 0.5) == 4) heroNeckW += skinWeight.y;
  if (int(skinIndex.z + 0.5) == 4) heroNeckW += skinWeight.z;
  if (int(skinIndex.w + 0.5) == 4) heroNeckW += skinWeight.w;
  if (int(skinIndex.x + 0.5) == 5) heroHeadW += skinWeight.x;
  if (int(skinIndex.y + 0.5) == 5) heroHeadW += skinWeight.y;
  if (int(skinIndex.z + 0.5) == 5) heroHeadW += skinWeight.z;
  if (int(skinIndex.w + 0.5) == 5) heroHeadW += skinWeight.w;
  heroScarfW = smoothstep(0.35, 0.65, heroNeckW) * (1.0 - smoothstep(0.15, 0.45, heroHeadW));
  // Schmaler Halsschal statt Schulterumhang (Bind-Pose-Breite).
  heroScarfW *= 1.0 - smoothstep(0.115, 0.165, abs(vHeroLocal.x));
#endif` : ""}
vHeroScarfW = heroScarfW;`);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>\n${HERO_LIGHT_DECL}`)
          .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_LIGHT_FRAG}`);
        // K513-Fix: vHeroLocal gilt fuer alle Mira-Materialien (healMantel in
        // HERO_LIGHT_FRAG); vorher fehlte die Deklaration bei Nicht-Koerper-
        // Materialien -> Shader-Linkfehler -> Mira unsichtbar.
        if (body) {
          shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
{
  // K514: dunkles Karmin (sRGB ~ H 358, S 0,55, V 0,35; "altes Blut") NUR am
  // schmalen Halsschal (Knochenmaske vHeroScarfW), mit Stofffalten/Schatten.
  // Kapuze, Haare und Gesicht bleiben Mantelfarbe; kein Emissive.
  float hH = uHeroHeight;
  float heroRotM = clamp(vHeroScarfW, 0.0, 1.0);
  float heroRotFold = 0.80 + 0.20 * (0.5 + 0.5 * sin(vHeroLocal.x * 52.0 + vHeroLocal.y * 26.0 + vHeroLocal.z * 37.0));
  heroRotFold *= 0.86 + 0.14 * (0.5 + 0.5 * sin(vHeroLocal.x * 17.0 - vHeroLocal.z * 21.0 + 1.3));
  vec3 heroScarfCol = vec3(0.100, 0.0205, 0.0215);
  float heroFold = 0.90 + 0.10 * (0.5 + 0.5 * sin(vHeroLocal.x * 24.0 + vHeroLocal.z * 31.0 + vHeroLocal.y * 7.0));
  // Gesicht (oberes Ende) bleibt warm/heller; Mantel dunkelblaugrau.
  float heroFace = smoothstep(0.875 * hH, 0.905 * hH, vHeroLocal.y);
  float coatL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 coatGraded = vec3(coatL) * uHeroCoatTint * uHeroCoatGain * heroFold;
  diffuseColor.rgb = mix(coatGraded, diffuseColor.rgb * heroFold, max(heroFace, heroRotM));
  diffuseColor.rgb = mix(diffuseColor.rgb, heroScarfCol * heroRotFold, heroRotM * 0.96);
  diffuseColor.rgb *= mix(1.0, 0.80, heroFace * (1.0 - heroRotM));
  gHeroCoatM = 1.0 - max(heroFace, heroRotM);
  gHeroCoatFold = heroFold;
}`);
        }
        if (prev) prev.call(m, shader, renderer);
        Object.assign(shader.uniforms, uniforms, {
          ...matUniforms,
          uHeroWarmRimI: { value: HERO_LIGHT.warmRimIntensity * (uniforms.uHeroKeyI.value / HERO_LIGHT.keyIntensity) },
          uHeroWarmRimPow: { value: HERO_LIGHT.warmRimPow },
        });
      };
      m.customProgramCacheKey = () => `${prevKey ? prevKey() : ""}-lf-hero-light`;
      m.needsUpdate = true;
      mesh.renderOrder = 4;
      // K293: Silhouetten-Unterlage/Outline vollstaendig entfernt (kein Netz,
      // auch keine Breite 0) - gilt fuer Mira und Kael.
    }
  }

  let enemyPatchTick = 0;
  function patchEnemies(): void {
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !o.name) return;
      if (!/^fig3d-.*-(near|far)(-v\d+)?$/.test(o.name)) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const raw of mats) {
        const m = raw as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | undefined;
        if (!m || m.userData.lfHeroDimPatched) continue;
        m.userData.lfHeroDimPatched = true;
        const prev = m.onBeforeCompile;
        const prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
        m.onBeforeCompile = (shader, renderer) => {
          if (prev) prev.call(m, shader, renderer);
          if (shader.fragmentShader.includes("uHeroDimPos")) return;
          shader.uniforms.uHeroDimPos = enemyDimUniforms.uHeroDimPos;
          shader.uniforms.uHeroDimStrength = enemyDimUniforms.uHeroDimStrength;
          shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform vec3 uHeroDimPos;\nuniform float uHeroDimStrength;")
            .replace("#include <opaque_fragment>", `#include <opaque_fragment>
{
  float heroDimD = distance(vFigWorld.xz, uHeroDimPos.xz);
  float heroDimK = 1.0 - smoothstep(${HERO_LIGHT.enemyDimInner.toFixed(2)}, ${HERO_LIGHT.enemyDimOuter.toFixed(2)}, heroDimD);
  gl_FragColor.rgb *= mix(1.0, ${HERO_LIGHT.enemyDimMin.toFixed(2)}, heroDimK * uHeroDimStrength);
}`);
          m.userData.lfHeroDimApplied = shader.fragmentShader.includes("heroDimD");
        };
        m.userData.lfHeroDimUniforms = enemyDimUniforms;
        m.customProgramCacheKey = () => `${prevKey ? prevKey() : ""}-lf-hero-dim`;
        m.needsUpdate = true;
      }
    });
  }

  function update(ctx: AppContext, groundY: number): void {
    const aktiv = ctx.figures?.figureHero3d?.id;
    if (aktiv && !gepatcht.has(aktiv)) patchHeld(aktiv);
    if ((enemyPatchTick++ % 30) === 0) patchEnemies();
    const fh = ctx.figures?.figureHero3d;
    const lights = ctx.lighting?.lights;
    if (!lights) return;
    // Handlaterne aus dem Held-Layer (figureHero3d.lanternWorld, letzter Frame);
    // lights.lantern.position wird in lighting.update vor figures.update gesetzt
    // und zeigt dort noch den alten Brust-Offset, nicht die Handlaterne.
    const lw = fh?.lanternWorld;
    const lp = lights.lantern.position;
    const lx = lw ? lw.x : lp.x;
    const lz = lw ? lw.z : lp.z;
    uniforms.uHeroLantern.value.set(lx, groundY + HERO_LIGHT.lanternHeight, lz);
    // K316: Mit dem Tod erlischt das Laternenlicht in 0,8 s (Faktor 1 -> 0).
    const lk = Math.max(0, Math.min(1, fh?.lanternLightK ?? 1));
    uniforms.uHeroKeyI.value = HERO_LIGHT.keyIntensity * lk;
    uniforms.uHeroFillI.value = HERO_LIGHT.fillIntensity * lk;
    uniforms.uHeroRimI.value = HERO_LIGHT.rimIntensity * lk;
    glow.material.opacity = HERO_LIGHT.glowOpacity * lk;
    const show = heroLightVisible(fh?.id, !!fh?.enabled, ctx.figures?.v3FiguresEnabled !== false) && lk > 0.001;
    enemyDimUniforms.uHeroDimPos.value.set(ctx.sim.playerX, groundY + 0.8, ctx.sim.playerZ);
    enemyDimUniforms.uHeroDimStrength.value = show ? HERO_LIGHT.enemyDimStrength : 0;
    glow.visible = show && !glow.userData.lfProbeHide;
    uniforms.uHeroHealK.value = (ctx.effects?.spielerFeedback?.healK ?? 0) * lk;
    if (show) {
      glow.position.set(lx, lw ? lw.y : groundY + HERO_LIGHT.lanternHeight, lz);
    }
  }

  return { update };
}
