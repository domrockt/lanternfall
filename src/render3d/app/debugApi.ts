/** window.__lf3d: Beleg-/Mess-Hooks (nur lesen/inszenieren, kein Spielverhalten). */
import * as THREE from "three";
import type { AppContext } from "./context";
import { GAME_CAM_SPEC, CAM_SETUP, LIVE_EVO_SIGNATURE_IDS } from "./shared";
import { effectiveFovDeg } from "../gameCamera";
import { TYPE_CLASS_IDS } from "../billboards";
import { WORLD_HEIGHT_M } from "../bosses";
import { cellAt, heightNearest } from "../worldfield";
import { wispRuinAnchors } from "../details";
import { biomeWeights } from "../../worldgen/biome";
import { WORLD_SEED } from "../terrain";
import { generateOffers, type Offer } from "../../logic/levelup";
import { SeededRng } from "../../logic/rng";
import { levelupOfferSeed } from "../hud";
import type { HeroId } from "../hero";
import type { PropsStatus } from "../propsGltf";
import { hochladen } from "../../laden/hochladen";
import { beweisStand, beweisReset, bauZeichen } from "../beweis";
import { sammleMaengel } from "../maengel";
import { worldToLocal } from "../orte/ortGeometry";
import { wispSkullSlot } from "../effekte/wispSkull";


function _segRect3D(ax:number,ay:number,az:number,bx:number,by:number,bz:number,cx:number,cz:number,w:number,d:number,h:number):boolean{
  const dx=bx-ax,dy=by-ay,dz=bz-az; let t0=0,t1=1;
  const slab=(p:number,dd:number,lo:number,hi:number):boolean=>{
    if(Math.abs(dd)<1e-9) return p>=lo&&p<=hi;
    let a=(lo-p)/dd,b=(hi-p)/dd; if(a>b){const t=a;a=b;b=t;}
    if(a>t0) t0=a; if(b<t1) t1=b; return t0<=t1;
  };
  if(!slab(ax-cx,dx,-w*0.5,w*0.5)) return false;
  if(!slab(az-cz,dz,-d*0.5,d*0.5)) return false;
  return slab(ay,dy,0,h);
}
function _segCircle3D(ax:number,ay:number,az:number,bx:number,by:number,bz:number,cx:number,cz:number,r:number,h:number):boolean{
  const dx=bx-ax,dy=by-ay,dz=bz-az,fx=ax-cx,fz=az-cz,a=dx*dx+dz*dz;
  if(a<1e-12) return fx*fx+fz*fz<=r*r&&ay>=0&&ay<=h;
  let t=-(fx*dx+fz*dz)/a; if(t<0)t=0; if(t>1)t=1;
  const nx=ax+dx*t-cx,nz=az+dz*t-cz;
  if(nx*nx+nz*nz>r*r) return false;
  const y=ay+dy*t; return y>=0&&y<=h;
}
function _sichtBlockiert(od:any,ax:number,ay:number,az:number,bx:number,by:number,bz:number):boolean{
  if(!od) return false;
  for(const o of od.obstacles||[]){
    if(!o.blocksSight) continue;
    const hit=o.shape==="rect"?_segRect3D(ax,ay,az,bx,by,bz,o.x,o.z,o.w||0,o.d||0,o.heightM):_segCircle3D(ax,ay,az,bx,by,bz,o.x,o.z,o.r||0,o.heightM);
    if(hit) return true;
  }
  for(const p of od.props||[]){
    if(p.kind==="open-grave"||p.kind==="lantern") continue;
    const fallen=Math.abs(p.tiltX||0)>1.0||Math.abs(p.tiltZ||0)>1.0;
    const effH=(fallen?Math.min(p.heightM,0.9):p.heightM)+0.25;
    if(effH<=0.15) continue;
    if(p.kind==="tree"){
      if(_segCircle3D(ax,ay,az,bx,by,bz,p.x,p.z,Math.max(0.4,(p.widthM||3)*0.28),effH)) return true;
    } else {
      const w=p.widthM||0.8,d=p.depthM||0.4;
      if(_segCircle3D(ax,ay,az,bx,by,bz,p.x,p.z,Math.max(w,d)*0.5+0.15,effH)) return true;
    }
  }
  for(const w of od.walls||[]){
    const horizontal=w.side==="north"||w.side==="south";
    const lo=horizontal?Math.min(w.from.x,w.to.x):Math.min(w.from.z,w.to.z);
    const hi=horizontal?Math.max(w.from.x,w.to.x):Math.max(w.from.z,w.to.z);
    const fixed=horizontal?w.from.z:w.from.x;
    const cx=horizontal?(lo+hi)*0.5:fixed, cz=horizontal?fixed:(lo+hi)*0.5;
    const sw=horizontal?hi-lo:w.thicknessM, sd=horizontal?w.thicknessM:hi-lo;
    let hit=_segRect3D(ax,ay,az,bx,by,bz,cx,cz,sw,sd,w.heightM);
    if(hit){
      const along=horizontal?bx:bz;
      for(const op of w.openings||[]) if(Math.abs(along-op.at)<op.widthM*0.5) hit=false;
    }
    if(hit) return true;
  }
  return false;
}
function _terrainBlockiert(cam:{x:number,y:number,z:number},wx:number,ty:number,wz:number):boolean{
  for(let t=0.06;t<0.95;t+=0.06){
    const lx=cam.x+(wx-cam.x)*t, lz=cam.z+(wz-cam.z)*t, ly=cam.y+(ty-cam.y)*t;
    if(heightNearest(lx,lz)>ly+0.04) return true;
  }
  return false;
}
function _gegnerVerdeckt(od:any,cam:{x:number,y:number,z:number},wx:number,gy:number,wz:number,h:number,blockers?:Array<{x:number,z:number,r:number,h:number}>):boolean{
  const cl=od?worldToLocal(od,cam.x,cam.z):null, tl=od?worldToLocal(od,wx,wz):null;
  for(const k of [0.55]){
    const ty=gy+h*k;
    let blockiert=od?_sichtBlockiert(od,cl!.x,cam.y,cl!.z,tl!.x,ty,tl!.z):false;
    if(!blockiert) blockiert=_terrainBlockiert(cam,wx,ty,wz);
    if(!blockiert && od && blockers) for(const b of blockers){
      if(_segCircle3D(cl!.x,cam.y,cl!.z,tl!.x,ty,tl!.z,b.x,b.z,b.r,b.h)){blockiert=true;break;}
    }
    if(!blockiert) return false;
  }
  return true;
}

export function createDebugApi(ctx: AppContext): any {
  const { scene, renderer, post, lights, lowRes, anchor, resFactor, camera, sim, source, injected, bindSource, playerCombat, profile } = ctx;
  const prewarmPromise = ctx.prewarmPromise;
  const setTestHinweis = ctx.setTestHinweis;
  const setLoading = ctx.setLoading;
  const grassBushes = ctx.world.grassBushes;
  const mushrooms = ctx.world.mushrooms;
  const groundProps = ctx.world.groundProps;
  const landmarks = ctx.world.landmarks;
  const world = ctx.world.world;
  const details = ctx.world.details;
  const props = ctx.world.props;
  const bossLoad = ctx.figures.bossLoad;
  const bossLayer = ctx.figures.bossLayer;
  const figureBoss3d = ctx.figures.figureBoss3d;
  const v3FiguresEnabled = ctx.figures.v3FiguresEnabled;
  const heroLayer = ctx.figures.heroLayer;
  const figureHero3d = ctx.figures.figureHero3d;
  const figure3d = ctx.figures.figure3d;
  const figureSprite = ctx.figures.figureSprite;
  const billboards = ctx.figures.billboards;
  const hudOverlay = ctx.hudOverlay;
  const damageNumbers = ctx.damageNumbers;
  const fx = ctx.effects.fx;
  const sight = ctx.cameraSetup.sight;
  const kameraProject = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera).clone();
  const grass = {
    setVisible: (v: boolean) => ctx.world.setGrassVisible(v),
    visible: () => ctx.world.grassVisible,
    count: () => ctx.world.grassBushes.count,
    meshName: "grass-bush-mesh",
  };
  const api = {
  scene: () => scene,
  prewarm: prewarmPromise,
  testHinweis: (text?: string) => setTestHinweis(text),
  setLoading: (p: number, step: string) => setLoading(p, step),
  renderer: () => renderer,
  postPipe: () => post,
  finishMs: () => ctx.loop?.finishMs?.() ?? { avg: 0, max: 0 },
  lights: () => lights,
  rendererString: (() => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    } catch {
      return "unknown";
    }
  })(),
  info: renderer.info,
  lowRes,
  // K2-Beleg (Lane m11-render3d-grasebene-einbau): A/B der Gras-Ebene am
  // SELBEN Frame (Cross-Run-Vergleich ist wegen Sim-Animationsrauschen
  // ungueltig, belegt: 2 identische Laeufe 11-16 % AE bei fuzz 5 %).
  // Nur Mess-Hook, kein Spielverhalten (Default sichtbar).
  grass: {
    setVisible: (v: boolean) => {
      ctx.world.setGrassVisible(v);
      return grassBushes.group.visible;
    },
    visible: () => grassBushes.group.visible,
    count: () => grassBushes.count,
    meshName: "grass-bush-mesh",
  },
  resFactor,
  groundReady: Promise.all([world.groundReady, groundProps.ready, grassBushes.ready, mushrooms.ready]),
  damageNumbers: { count: () => damageNumbers.count(), summary: () => damageNumbers.summary(), clear: () => damageNumbers.clear() },
  // K518: Kampf-Feedback (Canvas-Ebene) fuer Messung/Waechter, nur lesen.
  combat: () => ctx.flow?.feedbackDebug?.() ?? null,
  k531: { state: () => ctx.k531?.debug?.() ?? null },
  dynRes: {
    enabled: () => ctx.resolution.dynResEnabled,
    scale: () => ctx.resolution.dynScale,
    setEnabled: (on: boolean) => ctx.resolution.setEnabled(on),
  },
  /**
   * K5-Beleg (m11-render3d-entry-spielerinput): Weltpunkt (m) → Pixel in der
   * Low-Res-Content-Auflösung. Nur Mess-Hook (Probe prüft „rechts am Schirm"
   * gegen die echte Kamera), kein Spielverhalten.
   */
  projectToScreen: (x: number, z: number, y = 0.8) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: (v.x + 1) * 0.5 * lowRes.w, y: (1 - v.y) * 0.5 * lowRes.h };
  },
  // STRUKTUR K354: Beweis-Zaehler + Maengel aus dem echten Lauf + Bauzeichen.
  maengel: () => sammleMaengel({
    scene, figure3d, figureBoss3d, figureHero3d, sim, sourceKind: source.kind,
    propsStatus: (props as any)?.status, tablet: profile.tablet, lowRes,
  }),
  beweis: () => ({
    ...beweisStand(),
    bau: bauZeichen(),
    maengel: sammleMaengel({
      scene, figure3d, figureBoss3d, figureHero3d, sim, sourceKind: source.kind,
      propsStatus: (props as any)?.status, tablet: profile.tablet, lowRes,
    }),
  }),
  beweisReset: () => { beweisReset(); return true; },
  gegnerSicht: () => {
    const W = typeof window !== "undefined" ? window.innerWidth : 1920;
    const H = typeof window !== "undefined" ? window.innerHeight : 1080;
    const hm = ctx.figures?.figure3d?.manifestData ?? null;
    const od = ctx.ortDef ?? null;
    const arrX = (sim as any).x as Float32Array | undefined;
    const arrZ = (sim as any).z as Float32Array | undefined;
    const arrT = (sim as any).type as Uint8Array | undefined;
    const n = Math.min(arrX?.length ?? 0, 1024);
    const blockers: Array<{x:number,z:number,r:number,h:number}> = [];
    if (od) {
      const pl = worldToLocal(od, sim.playerX, sim.playerZ);
      blockers.push({ x: pl.x, z: pl.z, r: 0.5, h: 1.9 });
      const bv = bindSource?.bossView;
      if (bv) for (let bi = 0; bi < bv.count; bi++) {
        if (!bv.alive[bi]) continue;
        const bl = worldToLocal(od, bv.x[bi], bv.z[bi]);
        blockers.push({ x: bl.x, z: bl.z, r: 2.6, h: (WORLD_HEIGHT_M as Record<string, number>)[bv.bossIds[bi]] ?? 2 });
      }
      const dy = (sim as any).dying;
      if (dy && dy.count) for (let di = 0; di < Math.min(dy.count, 1024); di++) {
        const did = TYPE_CLASS_IDS[dy.type[di]] ?? "";
        const dh = (hm && hm[did]?.heightM) || 1.2;
        const dl = worldToLocal(od, dy.x[di], dy.z[di]);
        blockers.push({ x: dl.x, z: dl.z, r: Math.max(0.35, dh * 0.28), h: dh });
      }
    }
    const out: any[] = [];
    const v = new THREE.Vector3();
    const wispPose = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, fx: 0, fz: 1 };
    for (let i = 0; i < n; i++) {
      const x = arrX![i], z = arrZ![i];
      if (!Number.isFinite(x) || !Number.isFinite(z) || x < -500 || z < -500) continue;
      // K551: nur lebende Slots pruefen (tote Slots bleiben im SoA geparkt).
      const ev = (sim as any).simView?.enemies;
      const flagsArr = (sim as any).flags ?? ev?.flags;
      const hpArr = (sim as any).hp ?? ev?.hp;
      if (flagsArr && (flagsArr[i] & 1) === 0) continue;
      if (hpArr && !(hpArr[i] > 0)) continue;
      const age = (sim as any).spawnAge ? (sim as any).spawnAge[i] : 999;
      if (age < 1.0) continue; // noch in der Auftauch-Animation
      const type = arrT ? arrT[i] : 0;
      const classId = TYPE_CLASS_IDS[type] ?? `type${type}`;
      const h = (hm && hm[classId]?.heightM) || 1.2;
      const hover = (hm && hm[classId]?.hover) || 0;
      // Sichtbarer Rueckstoss (nur Darstellung) aus der Figurenschicht, damit
      // der Kasten den gezeichneten Gegner trifft; die Liste kommt aus der Sim.
      const f3: any = ctx.figures?.figure3d;
      let vx = x, vz = z;
      if (f3?.slotDrawX && Number.isFinite(f3.slotDrawX[i]) && f3.slotDrawX[i] !== 0) {
        vx = f3.slotDrawX[i]; vz = f3.slotDrawZ[i];
      }
      let gy = f3?.slotDrawY ? f3.slotDrawY[i] : heightNearest(vx, vz) + hover;
      // K434: Der Wisp-Schaedel schwebt in Modellhoehe (~0,67 m, WISP_SKULL_TRACK),
      // nicht auf gy+hover. Ohne diese Hoehe lag der Messkasten unter dem Koerper.
      if (classId === "wisp" && wispSkullSlot(i, wispPose)) {
        vx = wispPose.x; vz = wispPose.z;
        gy = wispPose.y - h * 0.5;
      }
      v.set(vx, gy, vz).project(camera);
      if (v.z > 1 || v.z < -1) continue;
      const ndcX = v.x, ndcY = v.y;
      if (Math.abs(ndcX) > 1 || ndcY < -1.05 || ndcY > 1.05) continue;
      if (_gegnerVerdeckt(od, camera.position, vx, gy, vz, h, blockers)) continue;
      // K467: Der Sichtkasten umfasst die ganze senkrechte Figur im Bild.
      // Bei der 50-Grad-Kamera wandert der Kopf am Bildrand durch die
      // Perspektive seitlich weg (Bogzombie links: Fuss x~103, Kopf x~47);
      // ein nur um den Fuss zentrierter Kasten verfehlt den Koerper und
      // meldet einen sichtbaren Gegner faelschlich als verdeckt.
      const halfW = Math.max(0.15, h * 0.25);
      const ce = camera.matrixWorld.elements;
      const cl = Math.hypot(ce[0], ce[2]) || 1;
      const ux = ce[0] / cl, uz = ce[2] / cl;
      let sx0 = Infinity, sx1 = -Infinity, sy0 = Infinity, sy1 = -Infinity;
      for (const yy of [gy, gy + h]) {
        for (const s of [-1, 1]) {
          v.set(vx + ux * halfW * s, yy, vz + uz * halfW * s).project(camera);
          const px = (v.x * 0.5 + 0.5) * W;
          const py = (1 - (v.y * 0.5 + 0.5)) * H;
          if (px < sx0) sx0 = px;
          if (px > sx1) sx1 = px;
          if (py < sy0) sy0 = py;
          if (py > sy1) sy1 = py;
        }
      }
      const bx0 = Math.floor(sx0), by0 = Math.floor(sy0);
      const bx1 = Math.ceil(sx1), by1 = Math.ceil(sy1);
      if (bx0 < 0 || by0 < 0 || bx1 > W || by1 > H) continue;
      if (bx1 - bx0 < 4 || by1 - by0 < 4) continue;
      out.push({
        slot: i, classId, x: +x.toFixed(2), z: +z.toFixed(2), heightM: +h.toFixed(2),
        drawX: f3?.slotDrawX ? +f3.slotDrawX[i].toFixed(2) : null,
        drawZ: f3?.slotDrawZ ? +f3.slotDrawZ[i].toFixed(2) : null,
        box: { x0: bx0, y0: by0, x1: bx1, y1: by1 },
      });
    }
    return out;
  },
  simSource: {
    kind: source.kind,
    label: source.label,
    injected: injected !== null,
    count: () => sim.count,
    alive: () => source.enemyCount?.() ?? sim.count,
    player: () => ({ x: sim.playerX, z: sim.playerZ }),
    animTime: () => source.animTime(),
    tick: source.tickNow ?? null,
  },
  // K1/K2 (m11-render3d-hitstop-lokal): Beleg-Hook der Stop-Uhr — enabled
  // (?hitstop=0), Restlaufzeit und Zaehler; nur Mess-Hook, kein Verhalten.
  hitStop: {
    enabled: () => bindSource?.hitStopOn ?? false,
    activeMs: (nowMs?: number) => (bindSource ? bindSource.hitStopActiveMs(nowMs ?? performance.now()) : 0),
    stats: () => bindSource?.hitStopStats ?? null,
  },
  setResolution: ctx.resolution.setResolution,
  landmarksReady: landmarks.ready,
  // M0-Abnahme: Sim in festen 60-Hz-Ticks vorspulen (fester Seed, gleiche
  // Tickfolge wie Echtzeit; Level-up-Panel wird mit Angebot 0 aufgeloest).
  advanceSim: async (seconds: number) => {
    // STRUKTUR L3: erst alles bis zur Zielzeit sicher laden, dann springen.
    const ziel = source.animTime() + Math.max(0, Number(seconds) || 0);
    if (ctx.sicherBis) await ctx.sicherBis(ziel);
    return ctx.hud.advanceSimInternal(seconds);
  },
  sicherBis: (tS: number) => (ctx.sicherBis ? ctx.sicherBis(tS) : Promise.resolve()),
  ladePlan: () => ctx.ladePlan ?? null,
  ladePlanTick: (tS: number) => ctx.ladePlanTick?.(tS),
  hochladen: () => hochladen.stats(),
  startBereit: () => ctx.startBereit === true,
  // K1 (m11-render3d-hud-levelup-verkabelung): deterministischer XP-Hook für
  // Probe/Abnahme — echter Level-Up-Moment (grantXp → applyXp-SSOT → Ring →
  // drain → Feed → Panel), Muster bosses.spawn (Debug-Inszenierung, kein
  // Spielverhalten). Rückgabe: Level nach dem Grant (null ohne Bindung).
  grantXp: (amount: number) => {
    bindSource?.grantXp(amount);
    return bindSource?.level ?? null;
  },
  // Lane m11-render3d-cheststage-live-wiring (K2/K3): Beleg-Hook der Truhe-
  // Bühne (Muster __lf3d.fx/__lf3dSimBind) — Zustand + Slot-Positionen für
  // Probe/Abnahme (meshPresent + Position nahe Sim-Event). Mess-Hook, kein
  // Spielverhalten.
  chest: {
    stage: ctx.effects.chestStage,
    state: () => ({
      live: ctx.effects.ctx.effects.chestStage.logic.liveCount(),
      metrics: { ...ctx.effects.chestStage.logic.metrics },
    }),
    slots: () => {
      const out: ({ slot: number; x: number; z: number; active: boolean; closed: boolean } | null)[] = [];
      for (let i = 0; i < ctx.effects.ctx.effects.chestStage.logic.capacity; i++) {
        const s = ctx.effects.ctx.effects.chestStage.logic.slotState(i);
        out.push(s ? { slot: s.slot, x: s.x, z: s.z, active: s.active, closed: s.closed } : null);
      }
      return out;
    },
  },
  // K2 (diese Lane m11-render3d-evo-hint-wiring): Evo-Hint-Hook — set/clear
  // setzt den Demo-Override NUR im Demo-Pfad (?mock=1, Präzedenz grantXp:
  // Debug-Inszenierung); im Bind-Pfad bleibt set() wirkungslos (echte
  // Build-SSOT gewinnt). ready() liest den WIRKSAMEN Zustand (Bind: echte
  // Liste; Demo: Override) — Beleg für Probes.
  evoHint: {
    set: (names: string[]) => {
      ctx.hud.demoEvolutionReady = names.map((n: string) => ({ name: n }));
    },
    clear: () => {
      ctx.hud.demoEvolutionReady = null;
    },
    ready: () =>
      bindSource
        ? ctx.hud.liveEvoReadyItems().map((e: any) => e.name)
        : (ctx.hud.demoEvolutionReady?.map((e: any) => e.name) ?? []),
  },
  level: () => bindSource?.level ?? null,
  // K1/K3 (m11-render3d-main-levelup-anschluss): Panel-/Build-Beleg-Hook —
  // die Probe vergleicht Panel-Offerten mit der Build-SSOT (ctx.hud.powerupsLayer.
  // build) und tippt über pick() (K2-Eingangsverkabelung). dropped = Watch
  // auf den Ring-Überlauf (Kapazität 16, Vertrag simSource.ts).
  levelup: {
    build: () => ({
      weapons: ctx.hud.powerupsLayer.build.weapons.map((w: any) => ({ ...w })),
      passives: ctx.hud.powerupsLayer.build.passives.map((p: any) => ({ ...p })),
    }),
    fields: () => (ctx.hud.lastLevelupFields ? { ...ctx.hud.lastLevelupFields } : null),
    open: () => ctx.hud.levelupFeed.open,
    dropped: () => bindSource?.events.dropped ?? 0,
    pick: (index: number) => ctx.hud.levelupFeed.pick(index),
    /** K3-Beleg (gewaehlt == angewendet): die zuletzt grantete Entscheidung. */
    resolution: () => (ctx.hud.lastLevelupResolution ? { ...ctx.hud.lastLevelupResolution } : null),
    // K3-Beleg (SSOT-Vergleich): Offerten/Hints aus dem JETZTigen Build
    // neu berechnet — die Probe vergleicht sie mit dem GERENDERTEN Panel
    // (hud vm cards/hints). expectedOffers nutzt denselben Vertrag wie die
    // Panel-Quelle (generateOffers + levelupOfferSeed(level)).
    expectedOffers: () =>
      ctx.hud.lastLevelupFields
        ? generateOffers(
            ctx.hud.powerupsLayer.build.weapons, ctx.hud.powerupsLayer.build.passives,
            new SeededRng(levelupOfferSeed(ctx.hud.lastLevelupFields.level)),
          ).map((o) => ({ ...o }))
        : null,
    expectedHints: () => [...ctx.hud.levelupHints],
    // K3-Beleg (Eingangsverkabelung/Evolutionspfad): echte Grants über die
    // Layer-API applyOffer (Waffe ODER Passiv, Progressions-API — Debug-
    // Inszenierung, Muster bosses.spawn; macht den Evolutionspfad für den
    // hint-Beleg deterministisch erreichbar).
    applyOffer: (offer: Offer) => ctx.hud.powerupsLayer.applyOffer(offer),
  },
  jsMs: () => ({ avg: ctx.metrics.jsAvg, max: ctx.metrics.jsMax }),
  // K2 (m11-render3d-main-attribution-hooks): Rolling-ms je System (Fix-
  // Empfehlung 4 endurance-guard) — Lesung für Probe/Verify. Rest-JS =
  // jsMs − post.renderMs − ctx.effects.fx.jsMs − ms.billboards − ms.details − ms.world.
  ms: {
    billboards: () => ({ avg: ctx.metrics.billboardsAvg, max: ctx.metrics.billboardsMax }),
    details: () => ({ avg: ctx.metrics.detailsAvg, max: ctx.metrics.detailsMax }),
    world: () => ({ avg: ctx.metrics.worldAvg, max: ctx.metrics.worldMax }),
    hud: () => ({ avg: ctx.metrics.hudAvg, max: ctx.metrics.hudMax }),
  },
  pending: null as [number, number][] | null,
  last: null as number[][] | null,
  anchor,
  ort: (() => {
    const of = ctx.world.ortField;
    const od = ctx.ortDef;
    if (!of || !od) return null;
    return {
      id: od.id,
      name: od.name,
      widthM: od.widthM,
      heightM: od.heightM,
      tiles: of.props.group.children.length,
      ready: () => of.status.ready,
      status: () => ({ ...of.status, samples: of.status.samples.length }),
      heightAt: (x: number, z: number) => of.heightAt(x, z),
      height: () => of.heightAt(sim.playerX, sim.playerZ),
      models: () => of.modelNames(),
    };
  })(),
  fieldProbe: (x: number, z: number) => ({ cell: ctx.world.ortField ? 0 : cellAt(x, z), h: heightNearest(x, z) }),
  // K1 (m11-render3d-ladezeit-v2): Zustand des GLB-Parallel-Vorwärmens
  // (Lade-Pfad-Hebel) — progress 0..1 monoton, loaded/failed aus dem Job.
  propsPreload: ctx.world.propsPreloadState,
  propsReady: ctx.world.props.ready as Promise<PropsStatus>,
  // K6 (m11-render3d-scene-abnahme): Boss-Schicht-Zustand für Probe/Abnahme —
  // laden/failed aus dem Async-Ladepfad, Debug-Spawn (v1-Hook) für Shot-
  // Inszenierung, Sichtzähler ohne Leichen-Slots.
  bosses: ctx.figures.bossLoad
    ? {
        ready: () => ctx.figures.bossLoad,
        spawn: (i: number) => {
          bindSource?.debugSpawnBoss(i);
          return bindSource?.bossAliveCount() ?? 0;
        },
        alive: () => bindSource?.bossAliveCount() ?? 0,
        visible: () => (ctx.figures.v3FiguresEnabled ? ctx.figures.figureBoss3d.visibleCount : ctx.figures.bossLayer?.visibleCount ?? -1),
        layer: () => ctx.figures.bossLayer,
      }
    : null,
  // K2 (m11-render3d-scene-abnahme): Szenen-Zustand für Probe/Abnahme —
  // Requisiten-Proben (Nah-Shot-Inszenierung), Licht-Bindung, Biom-Gewichte.
  // K335 (KAMERA): Beleg-Hook fuer deterministische Licht-/Effektbilder im
  // pausierten Lauf — meldet alle Quellen fuer das aktuelle Bild und wendet
  // den Licht-Vorrat mit festem dt an (kein Spielverhalten).
  licht: {
    schritt: (dt: number) => {
      ctx.lighting.update(0);
      ctx.world.update(0);
      ctx.effects.spellVfx?.debugStep(dt, camera);
      ctx.lighting.endeBild(dt, camera);
      return ctx.lighting.vorrat.stand();
    },
    stand: () => ctx.lighting.vorrat.stand(),
  },
  sceneInfo: () => ({
    propSamples: ctx.world.props.status.samples,
    glbInstances: ctx.world.props.status.glbInstances,
    fallbackInstances: ctx.world.props.status.fallbackInstances,
    lanternAccents: lights.accents.length,
    moodBound: lights.moodBoundToTerrain,
    biome: Array.from(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED)),
  }),
  sight: ctx.cameraSetup.sight,
  // Lane m11-render3d-kamera-zielbild (K1/K3): reines Mess-Hook — projiziert
  // die GERENDERTEN Billboard-Quadrate (Instanz-Matrizen; Position = Füße,
  // Y-Skalierung = Welthöhe aus dem Atlas) in NDC → Anteil an der Bildhöhe.
  // Nur LESEN (ctx.figures.billboards/bosses unangetastet), kein Verhalten-Change.
  kamera: {
    spec: () => {
      const dist = GAME_CAM_SPEC.dist;
      const fovDeg = effectiveFovDeg(GAME_CAM_SPEC);
      const halfExtentM = dist * Math.tan((fovDeg * Math.PI) / 360);
      return {
        camName: ctx.cameraSetup.camName,
        fovDeg,
        tiltDeg: GAME_CAM_SPEC.tiltDeg,
        distM: dist,
        lowResW: lowRes.w,
        lowResH: lowRes.h,
        widthM: 2 * halfExtentM * (lowRes.w / lowRes.h),
        heightM: 2 * halfExtentM,
      };
    },
    // Diagnose (K1): lebende Slots laut Quelle + Sim-Tick — erklärt die
    // Dichte nahe dem Spieler (Spawn-Ring, Bot-Tempo).
    sim: () => ({
      aliveCount: bindSource?.enemyCount?.() ?? null,
      tick: source.tickNow?.() ?? null,
      player: { x: sim.playerX, z: sim.playerZ },
      meshCount: ctx.figures.billboards.mesh.count,
    }),
    figures: () => {
      const v = new THREE.Vector3();
      // .clone(): project() wird zweimal je Figur gerufen — sonst würden
      // feet/head dasselbe Vektor-Objekt teilen (NDC-Delta = 0).
      const project = (x: number, y: number, z: number) => v.set(x, y, z).project(camera).clone();
      interface Fig {
        kind: "enemy" | "boss";
        classId: string;
        heightM: number;
        heightFrac: number;
        ndcX: number;
        ndcY: number;
        camDistM: number;
      }
      const out: Fig[] = [];
      // Gegner: Instanz-Matrizen des echten Renders (Kompakt-Slots 0..count-1).
      const mesh = ctx.figures.billboards.mesh;
      const mat = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, mat);
        mat.decompose(pos, quat, scl);
        const h = Math.abs(scl.y);
        if (!(h > 0)) continue;
        const feet = project(pos.x, pos.y, pos.z);
        const head = project(pos.x, pos.y + h, pos.z);
        out.push({
          kind: "enemy",
          classId: TYPE_CLASS_IDS[sim.type[i]] ?? `type${sim.type[i]}`,
          heightM: h,
          heightFrac: Math.abs(head.y - feet.y) / 2,
          ndcX: feet.x,
          ndcY: feet.y,
          camDistM: camera.position.distanceTo(pos),
        });
      }
      // Bosse: BossMirror-Slots (x/z Meter, PARK_M wenn inaktiv) + Welthöhe.
      if (bindSource) {
        const bv = bindSource.bossView;
        for (let i = 0; i < bv.count; i++) {
          if (!bv.alive[i]) continue;
          const id = bv.bossIds[i];
          const vis = ctx.figures.figureBoss3d.enabled ? ctx.figures.figureBoss3d.visualState(id) : null;
          const bx = vis ? vis.x : bv.x[i];
          const bz = vis ? vis.z : bv.z[i];
          const h = (vis ? vis.heightM * vis.grow
            : ((WORLD_HEIGHT_M as Record<string, number>)[id] ?? 2));
          const gy = heightNearest(bx, bz);
          const feet = project(bx, gy, bz);
          const head = project(bx, gy + h, bz);
          out.push({
            kind: "boss",
            classId: id,
            heightM: h,
            heightFrac: Math.abs(head.y - feet.y) / 2,
            ndcX: feet.x,
            ndcY: feet.y,
            camDistM: camera.position.distanceTo(v.set(bx, gy, bz)),
          });
        }
      }
      return out;
    },
    // K1 (m11-render3d-hero-gameentry-bind): der Held IST verkabelt — der
    // Hook liest das aktive HeroBillboard (Projektion wie figures(); ohne
    // geladenen Held ehrlich rendered: false). Bildhöhe-Band 8-10 % ist der
    // Probe-Punkt (K3, Grafik-Todo 0.2).
    hero: () => {
      const hb = ctx.figures.heroLayer.active;
      if (ctx.figures.figureHero3d.enabled && ctx.figures.figureHero3d.activeHeightM !== null) {
        const hm = ctx.figures.figureHero3d.activeHeightM;
        const y = heightNearest(sim.playerX, sim.playerZ);
        const feet = kameraProject(sim.playerX, y, sim.playerZ);
        const head = kameraProject(sim.playerX, y + hm, sim.playerZ);
        return {
          rendered: true,
          id: ctx.figures.figureHero3d.id,
          heightM: hm,
          heightFrac: Math.abs(head.y - feet.y) / 2,
          visible: ctx.figures.figureHero3d.enabled,
        };
      }
      if (!hb) return { rendered: false, id: null, heightM: null, heightFrac: null, visible: false };
      const y = hb.mesh.position.y;
      const feet = kameraProject(hb.mesh.position.x, y, hb.mesh.position.z);
      const head = kameraProject(hb.mesh.position.x, y + hb.heightM, hb.mesh.position.z);
      return {
        rendered: true,
        id: hb.id,
        heightM: hb.heightM,
        heightFrac: Math.abs(head.y - feet.y) / 2,
        // K2 (m11-render3d-ctx.cameraSetup.sight-hidehero): Sichtbar-Zustand — mit der
        // Hide-Option meldet der Hook rendered:true (Billboard existiert),
        // aber visible:false (im closeup-Frame nicht gezeichnet).
        visible: hb.mesh.visible,
      };
    },
    // K1: Probe-API — aktiven Held wechseln (kael/mira) + Lade-Beleg.
    heroId: () => (ctx.figures.figureHero3d.enabled ? ctx.figures.figureHero3d.id : ctx.figures.heroLayer.id),
    setHero: (id: string) => {
      const ok = ctx.figures.heroLayer.setHero(id as HeroId);
      const ok3 = ctx.figures.figureHero3d.setHero(id);
      if (!ok && !ok3) return null;
      return ctx.figures.figureHero3d.enabled ? ctx.figures.figureHero3d.id : ctx.figures.heroLayer.id;
    },
    heroReady: Promise.all([ctx.figures.heroLayer.ready, ctx.figures.figureHero3d.ready]).then(([a, b]) => ({
      loaded: [...a.loaded, ...b.loaded],
      failed: [...a.failed, ...b.failed],
    })),
  },
  // v3-Figur: Treffer-/Todes-Pose des Helden für Kontaktbogen/Probe.
  heroFx: {
    hit: () => { ctx.figures.heroLayer.triggerHit(); ctx.figures.figureHero3d.triggerHit(); },
    death: () => { ctx.figures.heroLayer.triggerDeath(); ctx.figures.figureHero3d.triggerDeath(); },
    reset: () => { ctx.figures.heroLayer.resetFx(); ctx.figures.figureHero3d.resetFx(); },
  },
  // v3-Figuren: 3D-Gegner (VAT), Sprite-Vergleich, Helden/Bosse (GLB).
  figures3d: {
    ready: () => ctx.figures.figure3d.ready,
    heroReady: () => ctx.figures.figureHero3d.ready,
    bossReady: () => ctx.figures.figureBoss3d.ready,
    sicher: (id: string) => ctx.figures.figure3d.sicher(id),
    bereit: (id: string) => ctx.figures.figure3d.bereit(id),
    bossSicher: (id: string) => ctx.figures.figureBoss3d.sicher?.(id) ?? Promise.resolve(),
    bossBereit: (id: string) => ctx.figures.figureBoss3d.bereit?.(id) ?? false,
    unbereitFehler: () => ctx.figures.figure3d.unbereitFehler,
    bossUnbereitFehler: () => ctx.figures.figureBoss3d.unbereitFehler ?? 0,
    stats: () => ({
      vat: ctx.figures.figure3d.stats(),
      sprite: ctx.figures.figureSprite.stats(),
      hero: { id: ctx.figures.figureHero3d.id, heightM: ctx.figures.figureHero3d.activeHeightM },
      bosses: { visible: ctx.figures.figureBoss3d.visibleCount },
      enabled: ctx.figures.figure3d.enabled,
      spriteEnabled: ctx.figures.figureSprite.enabled,
    }),
    setOverride: (list: unknown) => ctx.figures.figure3d.setOverride(list as never),
    debugGlb: (op: string, arg?: unknown) => op === "load" ? ctx.figures.figure3d.debugLoadGlb(arg as string) : op === "show" ? ctx.figures.figure3d.debugGlbShow(arg as never) : ctx.figures.figure3d.debugGlbInfo(),
    setMode: (mode: string) => {
      if (mode === "sprite") {
        ctx.figures.figure3d.enabled = false;
        ctx.figures.figureSprite.enabled = true;
      } else {
        ctx.figures.figureSprite.enabled = false;
        ctx.figures.figureSprite.setOverride(null);
        ctx.figures.figure3d.enabled = true;
      }
      return mode;
    },
    setSpriteOverride: (list: unknown) => ctx.figures.figureSprite.setOverride(list as never),
    setBossOverride: (id: string | null, x?: number, z?: number, facing?: number) =>
      ctx.figures.figureBoss3d.setBossOverride(id, x, z, facing),
    spriteReady: () => ctx.figures.figureSprite.ready,
    hero: () => ctx.figures.figureHero3d,
    bosses: () => ctx.figures.figureBoss3d,
    setHeroFacing: (angle: number | null) => ctx.figures.figureHero3d.setFacing(angle),
    setShadows: (v: boolean) => { ctx.figures.figure3d.shadowsEnabled = v; },
    setVisible: (v: boolean) => { ctx.figures.figure3d.group.visible = v; return v; },
  },
  // K2/K3-Beleg: HUD-Overlay-Zustand für Probe/Verify (Ops ganzzahlig,
  // Raster-Zähler = Glyph-Rebuilds; stehendes HUD -> konstant). lastState/
  // banner (K1/K2, Lane m11-render3d-main-bossmirror-live): letzter HUD-
  // Zustand + Boss-Banner-ViewModel — Beleg Live-Felder ≠ Demo-Felder.
  hud: {
    opsCount: () => ctx.hud.hudOpsCount,
    ops: () => ctx.hudOverlay.ops(),
    rasters: () => ctx.hudOverlay.cache().rasterCount(),
    lastState: () => ctx.hud.lastHudState,
    banner: () => ctx.hud.lastHudBanner,
    // K3 (m11-render3d-main-levelup-anschluss): Panel-ViewModel für die
    // SSOT-Probe (gerenderte Karten/Hints vs. build-SSOT).
    levelup: () => ctx.hudOverlay.levelup(),
  },
  // K3 (post.render-tSec): Sim-Sekunden zum post.render-Aufruf des letzten
  // Frames + Post-Pass-Dauer (ms, avg/max) — Messwerte, kein Verhalten-Change.
  post: {
    tSec: () => ctx.metrics.postTSec,
    renderMs: () => ({ avg: ctx.metrics.postRenderAvg, max: ctx.metrics.postRenderMax }),
  },
  // Biom-Tint (K2, m11-world-biome): Position + Zonen-Gewichte für Probe/Verify.
  probePos: () => ({
    x: sim.playerX,
    z: sim.playerZ,
    biome: Array.from(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED)),
  }),
  // K1/K4: Effekt-Ebene für Probe/Verify — Ring ist DIE echte Quelle des
  // Rendepfads (FxLayer drainiert ihn je Frame), Zustand liest die Slots.
  fx: {
    ring: ctx.effects.fxRing,
    metrics: ctx.effects.fx.metrics,
    jsMs: () => ({ avg: ctx.metrics.fxJsAvg, max: ctx.metrics.fxJsMax }),
    state: () => ({
      liveQuads: ctx.effects.fx.metrics.liveQuads,
      liveRings: ctx.effects.fx.metrics.liveRings,
      consumed: ctx.effects.fx.metrics.consumed,
      quadKinds: Array.from(new Set(ctx.effects.fx.quads.filter((s: any) => s.active).map((s: any) => s.kind))),
      ringKinds: Array.from(new Set(ctx.effects.fx.rings.filter((s: any) => s.active).map((s: any) => s.kind))),
    }),
    dispose: ctx.effects.disposeFx,
  },
  // K26/K27 (EFFEKTE): raumliche Zaubareffekte (Feuerball/Blitz) — Beleg-,
  // Perf- und Photoschutz-Hooks (nur lesen/inszenieren, kein Spielverhalten).
  effekte: {
    metrics: () => ctx.effects.spellVfx?.metrics() ?? null,
    bench: (nFire = 8, nStrike = 3) => {
      ctx.effects.spellVfx?.startBench(nFire, nStrike);
      return ctx.effects.spellVfx?.metrics() ?? null;
    },
    stopBench: () => {
      ctx.effects.spellVfx?.stopBench();
      return ctx.effects.spellVfx?.metrics() ?? null;
    },
    reset: () => {
      ctx.effects.spellVfx?.resetStats();
      return ctx.effects.spellVfx?.metrics() ?? null;
    },
    fireball: (xM: number, zM: number, dirX = 1, dirZ = 0) =>
      ctx.effects.spellVfx?.debugFireball(xM, zM, dirX, dirZ) ?? false,
    impact: (xM: number, zM: number) => {
      ctx.effects.spellVfx?.debugImpact(xM, zM);
    },
    storm: (xM: number, zM: number) => {
      ctx.effects.spellVfx?.debugStorm(xM, zM);
    },
    clear: () => {
      ctx.effects.spellVfx?.clear();
    },
    setFireTech: (tech: "raymarch" | "shells" | "hybrid") => ctx.effects.spellVfx?.setFireTech(tech) ?? null,
    pause: (v: boolean) => {
      if (ctx.hud.flow) ctx.hud.flow.paused = v;
      return ctx.hud.flow?.paused ?? false;
    },
    step: (dt: number) => {
      if (ctx.hud.flow) ctx.hud.flow.paused = true;
      ctx.effects.spellVfx?.debugStep(dt, camera);
      return ctx.effects.spellVfx?.metrics() ?? null;
    },
    // K85 (EFFEKTE): Irrlicht-Flammen um den Schaedel — Mess-/Beleg-Hooks.
    wisp: {
      metrics: () => ctx.effects.wispVfx?.metrics() ?? null,
      setVisible: (v: boolean) => ctx.effects.wispVfx?.setVisible(v) ?? false,
      setLightScale: (k: number) => ctx.effects.wispVfx?.setLightScale(k) ?? 0,
      clear: () => ctx.effects.wispVfx?.clear(),
      lights: () => ctx.effects.wispVfx?.lightInfo() ?? [],
    },
    // K314 (EFFEKTE): sichtbare Gegner-/Boss-Geschosse — nur Mess-Hook.
    enemyShots: {
      metrics: () => ctx.effects.enemyShotsVfx?.metrics() ?? null,
      counters: () => ctx.effects.enemyShotsVfx?.counters() ?? null,
      clear: () => ctx.effects.enemyShotsVfx?.clear(),
    },
  },
  // K2 (Lane m11-render3d-weapon-vfx-live): Beleg-Hook des Live-Waffen-VFX —
  // spawns zählt die echten spawnWeaponFx-Aufrufe des Frame-Pfads, projectiles
  // den beobachteten Projektilsatz, enabled den ?ctx.effects.fx=0-Schalter. ctx.effects.resetCounters
  // nullt NUR die Zähler (Baseline der Delta-Erkennung bleibt stehen).
  weaponVfx: {
    enabled: () => ctx.effects.fxWeaponEnabled,
    spawns: () => ctx.effects.weaponVfxSpawns,
    /** K3: zusaetzliche Kette/Kopf-Billboards (flail) — Schuss-Sprite bleibt 1 je Schuss. */
    chainSpawns: () => ctx.effects.weaponVfxChainSpawns,
    /** K1: Renderer-Spawns je Waffe (Beleg K2, exakt statt Frame-Sampler). */
    spawnsByWeapon: () => ({ ...ctx.effects.weaponVfxSpawnsByWeapon }),
    /**
     * K3-Beleg (Fortsetzung): Boden-Decal-Telemetrie von `ctx.effects.fx.ground` /
     * `ctx.effects.fx.groundLight` (flail/frost laufen NICHT über den Billboard-Zweig).
     * Nur Mess-Hook — `metrics` ist das Live-Objekt der GroundFxLayer.
     */
    groundMetrics: () => ({
      decal: { ...fx.ground.metrics },
      light: { ...fx.groundLight.metrics },
    }),
    /**
     * A/B am SELBEN Frame (K3): schaltet beide Boden-Ebenen sichtbar/unsichtbar.
     * Default sichtbar — kein Spielverhalten, nur Mess-Hook.
     */
    setGroundVisible: (v: boolean) => {
      ctx.effects.fx.ground.group.visible = v;
      ctx.effects.fx.groundLight.group.visible = v;
      return ctx.effects.fx.ground.group.visible;
    },
    skipped: () => ctx.effects.weaponVfxSkipped,
    evoSpawns: () => ctx.effects.liveEvoSpawns,
    evoIds: () => [...LIVE_EVO_SIGNATURE_IDS],
    projectiles: () => ctx.effects.projectilePool?.length ?? 0,
    atlas: () => ctx.effects.fx.spriteAtlas,
    /** Aktive Quads (Probe: Position/Größe/Sprite — Beleg statt Vermutung). */
    quads: () => ctx.effects.fx.quads
      .map((q: any, i: number) => (q.active ? {
        i, kind: q.kind, x: +q.x.toFixed(2), z: +q.z.toFixed(2),
        size: +q.size.toFixed(2), age: +q.age.toFixed(3), ttl: q.ttl,
        spriteTile: q.spriteTile, spriteFrames: q.spriteFrames,
      } : null))
      .filter((q: any) => q !== null),
    resetCounters: () => {
      ctx.effects.weaponVfxSpawns = 0;
      ctx.effects.weaponVfxChainSpawns = 0;
      ctx.effects.weaponVfxSkipped = 0;
      ctx.effects.liveEvoSpawns = 0;
      for (const id of Object.keys(ctx.effects.weaponVfxSpawnsByWeapon)) delete ctx.effects.weaponVfxSpawnsByWeapon[id];
    },
  },
  };
  (window as unknown as Record<string, unknown>).__lf3d = api;
  (window as unknown as Record<string, unknown>).__lf3dCtx = ctx;
  return api;
}
