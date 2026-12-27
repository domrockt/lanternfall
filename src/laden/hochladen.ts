/**
 * Eine Schlange fuer alles, was in den Grafikspeicher muss (Texturen, Netze,
 * Shader). Statt "2 Texturen je Bild" wird nach Zeit gearbeitet:
 *   - beim Laden: 12 ms je Bild
 *   - im Spiel:   3 ms je Bild
 * Jedes Stueck wird mit performance.now() vor/nach gemessen; die Schlange
 * zaehlt Dauer, Bytes und laengstes Stueck fuer Messung/Belege.
 */
import * as THREE from "three";

export type UploadArt = "textur" | "netz" | "shader";
export type UploadModus = "laden" | "spiel";

export const BUDGET_LADEN_MS = 12;
export const BUDGET_SPIEL_MS = 3;

export interface UploadStueck {
  art: UploadArt;
  name: string;
  bytes: number;
  run: () => void;
}

export interface UploadArtStat {
  anzahl: number;
  erledigt: number;
  fehler: number;
  bytes: number;
  ms: number;
  maxMs: number;
}

export interface UploadStats {
  modus: UploadModus;
  budgetMs: number;
  offen: number;
  gesamt: number;
  erledigt: number;
  fehler: number;
  bytes: number;
  ms: number;
  maxMs: number;
  maxName: string;
  nachArt: Record<UploadArt, UploadArtStat>;
  letzte: Array<{ art: UploadArt; name: string; ms: number; bytes: number }>;
  /** K355: wie viele Shader-Arten das Startpaket braucht / zusammengelegt wurden. */
  shaderUebersetzt: number;
  shaderZusammengelegt: number;
}

export interface UploadSchlangeOptionen {
  jetzt?: () => number;
  budgetLadenMs?: number;
  budgetSpielMs?: number;
  /** Fuer Tests: Ersatz fuer requestAnimationFrame. */
  rahmen?: () => Promise<void>;
}

function standardRahmen(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

export class UploadSchlange {
  private readonly q: UploadStueck[] = [];
  private readonly jetzt: () => number;
  private readonly budgetLadenMs: number;
  private readonly budgetSpielMs: number;
  private readonly rahmen: () => Promise<void>;
  private modus: UploadModus = "laden";
  private budgetOverrideMs: number | null = null;
  private gesamt = 0;
  private erledigt = 0;
  private fehler = 0;
  private bytes = 0;
  private ms = 0;
  private maxMs = 0;
  private maxName = "";
  private letzte: Array<{ art: UploadArt; name: string; ms: number; bytes: number }> = [];
  private shaderUebersetzt = 0;
  private shaderZusammengelegt = 0;
  private readonly nachArt: Record<UploadArt, UploadArtStat> = {
    textur: { anzahl: 0, erledigt: 0, fehler: 0, bytes: 0, ms: 0, maxMs: 0 },
    netz: { anzahl: 0, erledigt: 0, fehler: 0, bytes: 0, ms: 0, maxMs: 0 },
    shader: { anzahl: 0, erledigt: 0, fehler: 0, bytes: 0, ms: 0, maxMs: 0 },
  };

  constructor(opts: UploadSchlangeOptionen = {}) {
    this.jetzt = opts.jetzt ?? (() => performance.now());
    this.budgetLadenMs = opts.budgetLadenMs ?? BUDGET_LADEN_MS;
    this.budgetSpielMs = opts.budgetSpielMs ?? BUDGET_SPIEL_MS;
    this.rahmen = opts.rahmen ?? standardRahmen;
  }

  setModus(modus: UploadModus): void {
    this.modus = modus;
    this.budgetOverrideMs = null;
  }

  get modusAktuell(): UploadModus { return this.modus; }

  budgetMs(): number {
    if (this.budgetOverrideMs !== null) return this.budgetOverrideMs;
    return this.modus === "spiel" ? this.budgetSpielMs : this.budgetLadenMs;
  }

  /** Explizite Budgetgrenze (ms) setzen; null = Modus-Budget. */
  setBudget(ms: number | null): void {
    if (ms === null) { this.budgetOverrideMs = null; return; }
    if (!Number.isFinite(ms) || ms <= 0) throw new RangeError(`Upload-Budget ungueltig: ${ms}`);
    this.budgetOverrideMs = ms;
  }

  get offen(): number { return this.q.length; }

  /** K355: Zahl der gebrauchten Shader-Arten und der zusammengelegten festhalten. */
  setzeShaderZahl(arten: number, zusammengelegt: number): void {
    this.shaderUebersetzt = Math.max(0, Math.floor(arten));
    this.shaderZusammengelegt = Math.max(0, Math.floor(zusammengelegt));
  }

  /** Reiht ein Stueck ein; das Versprechen loest nach dem Hochladen auf. */
  push(art: UploadArt, name: string, run: () => void, bytes = 0): Promise<void> {
    const stueck: UploadStueck = { art, name, bytes: Math.max(0, bytes), run };
    this.gesamt++;
    this.nachArt[art].anzahl++;
    return new Promise<void>((resolve, reject) => {
      this.q.push({
        ...stueck,
        run: () => {
          try {
            run();
            resolve();
          } catch (e) {
            reject(e);
            throw e;
          }
        },
      });
    });
  }

  /** Arbeitet Stuecke ab, bis das Budget fuer dieses Bild erreicht ist.
   *  Das erste Stueck laeuft immer (sonst kaeme die Schlange nie voran).
   *  Rueckgabe: Anzahl erledigter Stuecke. */
  pump(maxMs: number = this.budgetMs()): number {
    if (this.q.length === 0) return 0;
    const start = this.jetzt();
    let n = 0;
    while (this.q.length > 0) {
      if (n > 0 && this.jetzt() - start >= maxMs) break;
      const stueck = this.q.shift()!;
      const t0 = this.jetzt();
      let ok = true;
      try {
        stueck.run();
      } catch {
        ok = false;
      }
      const dauer = Math.max(0, this.jetzt() - t0);
      const stat = this.nachArt[stueck.art];
      if (ok) { this.erledigt++; stat.erledigt++; }
      else { this.fehler++; stat.fehler++; }
      this.bytes += stueck.bytes;
      stat.bytes += stueck.bytes;
      this.ms += dauer;
      stat.ms += dauer;
      if (dauer > stat.maxMs) stat.maxMs = dauer;
      if (dauer > this.maxMs) { this.maxMs = dauer; this.maxName = stueck.name; }
      this.letzte.push({ art: stueck.art, name: stueck.name, ms: dauer, bytes: stueck.bytes });
      if (this.letzte.length > 32) this.letzte.shift();
      n++;
    }
    return n;
  }

  /** Leert die Schlange ueber mehrere Bilder hinweg (Ladephase). */
  async warte(maxMs?: number): Promise<void> {
    while (this.q.length > 0) {
      this.pump(maxMs);
      if (this.q.length > 0) await this.rahmen();
    }
  }

  /** Wartet auf konkrete Stuecke (z. B. Netze einer Klasse) und pumpt die
   *  Schlange dabei selbst weiter (Budget des aktuellen Modus). */
  async warteAuf(aufgaben: Promise<unknown>[]): Promise<void> {
    let offen = aufgaben.length;
    let ersterFehler: unknown = null;
    const liste = aufgaben.map((p) => Promise.resolve(p).then(
      () => { offen--; },
      (e) => { offen--; if (ersterFehler === null) ersterFehler = e; },
    ));
    while (offen > 0) {
      this.pump();
      if (offen > 0) await this.rahmen();
    }
    await Promise.all(liste);
    if (ersterFehler !== null) throw ersterFehler;
  }

  stats(): UploadStats {
    return {
      modus: this.modus,
      budgetMs: this.budgetMs(),
      offen: this.q.length,
      gesamt: this.gesamt,
      erledigt: this.erledigt,
      fehler: this.fehler,
      bytes: this.bytes,
      ms: this.ms,
      maxMs: this.maxMs,
      maxName: this.maxName,
      nachArt: {
        textur: { ...this.nachArt.textur },
        netz: { ...this.nachArt.netz },
        shader: { ...this.nachArt.shader },
      },
      letzte: this.letzte.slice(),
      shaderUebersetzt: this.shaderUebersetzt,
      shaderZusammengelegt: this.shaderZusammengelegt,
    };
  }

  zuruecksetzen(): void {
    this.q.length = 0;
    this.modus = "laden";
    this.budgetOverrideMs = null;
    this.gesamt = this.erledigt = this.fehler = 0;
    this.bytes = 0;
    this.ms = 0;
    this.maxMs = 0;
    this.maxName = "";
    this.letzte = [];
    this.shaderUebersetzt = 0;
    this.shaderZusammengelegt = 0;
    for (const a of Object.values(this.nachArt)) {
      a.anzahl = a.erledigt = a.fehler = 0;
      a.bytes = a.ms = a.maxMs = 0;
    }
  }
}

/** Die eine Schlange fuer die ganze App (Texturen, Netze, Shader). */
export const hochladen = new UploadSchlange();

/** Textur-Stueck in die Schlange stellen. */
export function hochladenTextur(
  renderer: THREE.WebGLRenderer,
  textur: THREE.Texture,
  name: string,
  bytes = 0,
  schlange: UploadSchlange = hochladen,
): Promise<void> {
  return schlange.push("textur", name, () => renderer.initTexture(textur), bytes);
}

const compilerProxy = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
const compilerRoot = new THREE.Object3D();

const netzZiele = new WeakMap<THREE.WebGLRenderer, THREE.WebGLRenderTarget>();
let spielZielPost = true;

/** K369: Das Spiel rendert mit Post-Pipeline in ein Renderziel (linearer
 *  Ausgabefarbraum); ohne Post direkt auf den Bildschirm (sRGB). Vorwaermen
 *  muss denselben Farbraum treffen, sonst entsteht beim ersten Bild ein
 *  zweites Programm. */
export function setzeSpielZielPost(an: boolean): void { spielZielPost = an; }

function holeSpielZiel(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  let ziel = netzZiele.get(renderer);
  if (!ziel) {
    ziel = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    netzZiele.set(renderer, ziel);
  }
  return ziel;
}

/** Fuehrt eine Kompilierung im selben Ausgabefarbraum wie das Spiel aus. */
export function imSpielZiel<T>(renderer: THREE.WebGLRenderer, fn: () => T): T {
  const vorher = renderer.getRenderTarget();
  renderer.setRenderTarget(spielZielPost ? holeSpielZiel(renderer) : null);
  try { return fn(); } finally { renderer.setRenderTarget(vorher); }
}

export async function imSpielZielAsync<T>(renderer: THREE.WebGLRenderer, fn: () => Promise<T>): Promise<T> {
  // compileAsync uebersetzt sofort (synchron) und wartet danach nur noch. Das Ziel
  // darf deshalb NICHT ueber das Warten hinweg umgestellt bleiben: das Spiel zeichnet
  // dazwischen Bilder, und zwei Aufrufe stellten sich gegenseitig das falsche Ziel zurueck.
  return await imSpielZiel(renderer, fn);
}

/** Zeichnet genau ein Netz verdeckt in ein 1x1-Ziel (Lichter der Szene
 *  bleiben): legt Puffer/Texturen an und wartet auf das Shader-Link-Ergebnis
 *  (Uniforms/Attribute) innerhalb des Queue-Stuecks. */
function zeichneVerdeckt(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  mesh: THREE.Object3D,
): void {
  const ziel = spielZielPost ? holeSpielZiel(renderer) : null;
  const vorherSichtbar = mesh.visible;
  const vorherCulled = mesh.frustumCulled;
  const geoAny = (mesh as unknown as { geometry?: { isInstancedBufferGeometry?: boolean; instanceCount?: number } }).geometry;
  const vorherIC = geoAny?.isInstancedBufferGeometry ? geoAny.instanceCount : undefined;
  if (geoAny?.isInstancedBufferGeometry && (geoAny.instanceCount ?? 0) === 0) geoAny.instanceCount = 1;
  const meshAny = mesh as unknown as { isInstancedMesh?: boolean; count?: number };
  const vorherCount = meshAny.isInstancedMesh ? meshAny.count : undefined;
  if (meshAny.isInstancedMesh && (meshAny.count ?? 0) === 0) meshAny.count = 1;
  const vorherZiel = renderer.getRenderTarget();
  const vorherAuto = renderer.shadowMap.autoUpdate;
  // Nur das Ziel-Mesh zeichnen: alle anderen Netze kurz unsichtbar machen
  // (Lichter bleiben), damit nicht die ganze Welt im Upload-Stueck gebacken wird.
  const kette = new Set<THREE.Object3D>();
  const ketteSicht: Array<[THREE.Object3D, boolean]> = [];
  for (let o: THREE.Object3D | null = mesh; o; o = o.parent) {
    kette.add(o);
    ketteSicht.push([o, o.visible]);
    o.visible = true;
  }
  const versteckt: Array<[THREE.Object3D, boolean]> = [];
  szene.traverse((o) => {
    if (kette.has(o) || !o.visible) return;
    const anyO = o as unknown as { isMesh?: boolean; isSprite?: boolean; isLine?: boolean; isPoints?: boolean };
    if (anyO.isMesh || anyO.isSprite || anyO.isLine || anyO.isPoints) {
      versteckt.push([o, true]);
      o.visible = false;
    }
  });
  mesh.visible = true;
  // K355: verdeckte Zeichnung darf nicht am Kamera-Frustum scheitern, sonst
  // bleibt der Shader ungewaermt und blockiert spaeter beim ersten Bild.
  mesh.frustumCulled = false;
  renderer.shadowMap.autoUpdate = false;
  // Ohne Post-Ziel wuerde ein 1x1-Ziel den linearen Programm-Schluessel bauen,
  // das Spiel braucht aber sRGB: dann mit colorWrite=false auf den Schirm.
  const matListe = (Array.isArray((mesh as unknown as { material?: unknown }).material)
    ? (mesh as unknown as { material: THREE.Material[] }).material
    : [(mesh as unknown as { material?: THREE.Material }).material]).filter(Boolean) as THREE.Material[];
  const vorherCW = matListe.map((m) => m.colorWrite);
  const vorherDW = matListe.map((m) => m.depthWrite);
  if (!spielZielPost) {
    for (const m of matListe) { m.colorWrite = false; m.depthWrite = false; }
  }
  try {
    renderer.setRenderTarget(ziel);
    renderer.render(szene, camera);
  } finally {
    renderer.setRenderTarget(vorherZiel);
    renderer.shadowMap.autoUpdate = vorherAuto;
    mesh.visible = vorherSichtbar;
    mesh.frustumCulled = vorherCulled;
    if (!spielZielPost) for (let i = 0; i < matListe.length; i++) { matListe[i].colorWrite = vorherCW[i]; matListe[i].depthWrite = vorherDW[i]; }
    if (geoAny?.isInstancedBufferGeometry && vorherIC !== undefined) geoAny.instanceCount = vorherIC;
    if (meshAny.isInstancedMesh && vorherCount !== undefined) meshAny.count = vorherCount;
    for (const [o, v] of versteckt) o.visible = v;
    for (const [o, v] of ketteSicht) o.visible = v;
  }
}

/** K407: ein vorhandenes Szenen-Objekt verdeckt zeichnen (Puffer/VAO/
 *  Pipeline anlegen), ohne es aus der Szene zu entfernen. */
export function zeichneObjektVerdeckt(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  objekt: THREE.Object3D,
): void {
  zeichneVerdeckt(renderer, szene, camera, objekt);
}

/** Platzhalter gleicher Art wie das Original, damit drei denselben
 *  Programm-Schluessel baut (Instancing/Instancing-Color/Sprite ...). */
function compilerPlatzhalter(vorlage: THREE.Object3D | undefined, material: THREE.Material): THREE.Object3D {
  const o = vorlage as (THREE.Object3D & {
    isInstancedMesh?: boolean; isMesh?: boolean; isSprite?: boolean; isPoints?: boolean; isLine?: boolean;
    geometry?: THREE.BufferGeometry; instanceColor?: THREE.InstancedBufferAttribute | null;
  }) | undefined;
  if (!o) {
    (compilerProxy as THREE.Mesh).material = material;
    return compilerProxy;
  }
  if (o.isInstancedMesh && o.geometry) {
    const p = new THREE.InstancedMesh(o.geometry, material as THREE.Material, 1);
    if (o.instanceColor) p.instanceColor = o.instanceColor;
    return p;
  }
  if (o.isSprite) return new THREE.Sprite(material as THREE.SpriteMaterial);
  if (o.isPoints && o.geometry) return new THREE.Points(o.geometry, material as THREE.PointsMaterial);
  if (o.isLine && o.geometry) return new THREE.Line(o.geometry, material as THREE.LineBasicMaterial);
  if (o.isMesh && o.geometry) return new THREE.Mesh(o.geometry, material);
  (compilerProxy as THREE.Mesh).material = material;
  return compilerProxy;
}

/** Ein Material (Shader) als eigenes Stueck vorbereiten: compile() mit der
 *  Hauptszene als Lichtquelle, aber nur diesem einen Material. */
export function hochladenShader(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  material: THREE.Material,
  name: string,
  schlange: UploadSchlange = hochladen,
  vorlage?: THREE.Object3D,
): Promise<void> {
  return schlange.push("shader", name, () => {
    const platzhalter = compilerPlatzhalter(vorlage, material);
    compilerRoot.children.length = 0;
    compilerRoot.add(platzhalter);
    renderer.compile(compilerRoot, camera, szene);
    compilerRoot.remove(platzhalter);
    // Erste Nutzung im selben Stueck: fetchUniforms/Attribute und Shader-Link
    // blockieren hier (gemessen), nicht spaeter mitten im Waerme-Bild.
    if (vorlage) zeichneVerdeckt(renderer, szene, camera, vorlage);
  }, 0);
}

/** Ein Objekt (Netz + Material(ien)) als EIN Stueck: Materialien kompilieren,
 *  dann verdeckt zeichnen (Puffer/Texturen + Shader-Link abwarten). */
export function hochladenObjekt(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  objekt: THREE.Object3D,
  materialien: THREE.Material[],
  name: string,
  bytes = 0,
  schlange: UploadSchlange = hochladen,
): Promise<void> {
  // Zwei Stuecke: erst Shader anstossen (linkProgram kehrt sofort zurueck),
  // nach kurzer Wartezeit verdeckt zeichnen (Uniforms/Attribute/Puffer).
  // So laeuft der Treiber-Link im Hintergrund statt als 100-ms-Block im Bild.
  let root: THREE.Object3D | null = null;
  const platzhalter: THREE.Object3D[] = [];
  const start = schlange.push("shader", `${name}:compile`, () => {
    root = new THREE.Object3D();
    for (const mat of materialien) {
      const p = compilerPlatzhalter(objekt, mat);
      root.add(p);
      platzhalter.push(p);
    }
    imSpielZiel(renderer, () => renderer.compile(root!, camera, szene));
  }, 0);
  return new Promise<void>((resolve, reject) => {
    start.then(async () => {
      try {
        if (root) await imSpielZielAsync(renderer, () => renderer.compileAsync(root!, camera, szene));
      } catch { /* Waerme-Zeichnung unten holt den Rest */ }
      if (root) for (const p of platzhalter) root.remove(p);
      schlange.push("netz", name, () => {
        zeichneVerdeckt(renderer, szene, camera, objekt);
      }, bytes).then(resolve, reject);
    }, reject);
  });
}

/** Ein Netz (Geometrie + zugehoerige Texturen) als eigenes Stueck hochladen.
 *  Zeichnet die Szene verdeckt in ein 1x1-Ziel, waehrend nur dieses Mesh
 *  sichtbar ist; drei legt dabei seine Puffer und Texturen an. */
export function hochladenNetz(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  mesh: THREE.Mesh,
  name: string,
  bytes = 0,
  schlange: UploadSchlange = hochladen,
): Promise<void> {
  return schlange.push("netz", name, () => {
    zeichneVerdeckt(renderer, szene, camera, mesh);
  }, bytes);
}

/** Bytes einer Textur grob (nur fuer Messung): Bildgroesse x 4 (bei KTX2: Datei). */
export function texturBytes(textur: unknown): number {
  const t = textur as { image?: { width?: number; height?: number; data?: ArrayBufferView }; isCompressedTexture?: boolean; mipmaps?: Array<{ data?: ArrayBufferView }> } | null;
  if (!t) return 0;
  if (t.isCompressedTexture && Array.isArray(t.mipmaps)) {
    return t.mipmaps.reduce((a, m) => a + (m?.data?.byteLength ?? 0), 0);
  }
  const w = t.image?.width ?? 0, h = t.image?.height ?? 0;
  return w * h * 4;
}


export function hatParallelesShaderLink(renderer: THREE.WebGLRenderer): boolean {
  try {
    return !!(renderer as unknown as { extensions?: { get?: (n: string) => unknown } }).extensions?.get?.("KHR_parallel_shader_compile");
  } catch { return false; }
}

/** K355: Shader-Arten eines Startpakets gebuendelt uebersetzen (linkProgram
 *  ohne Block), auf parallele Fertigstellung warten (compileAsync, KHR), erst
 *  danach zeichnet die Szene einmal verdeckt (Waerme-Frame). */
export async function hochladenShaderArten(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  liste: Array<{ material: THREE.Material; objekt: THREE.Object3D }>,
  schlange: UploadSchlange = hochladen,
): Promise<void> {
  if (liste.length === 0) return;
  const root = new THREE.Object3D();
  const platzhalter: THREE.Object3D[] = [];
  for (const e of liste) {
    const p = compilerPlatzhalter(e.objekt, e.material);
    root.add(p);
    platzhalter.push(p);
  }
  try {
    const start = schlange.push("shader", `shader-arten-${liste.length}`, () => {
      imSpielZiel(renderer, () => renderer.compile(root, camera, szene));
    }, 0);
    schlange.pump();
    await start;
    try { await imSpielZielAsync(renderer, () => renderer.compileAsync(root, camera, szene)); } catch { /* Fallback: Waerme-Frame zeichnet */ }
  } finally {
    for (const p of platzhalter) root.remove(p);
  }
}

/** K369: vorbereitete Platzhalter-Objekte im Spiel-Farbraum verlinken und
 *  einmal verdeckt zeichnen (Attribute/Uniforms werden dann schon geholt). */
export async function waermeShaderObjekte(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  objekte: THREE.Object3D[],
): Promise<void> {
  if (objekte.length === 0) return;
  const root = new THREE.Object3D();
  for (const o of objekte) root.add(o);
  try {
    await imSpielZielAsync(renderer, async () => {
      renderer.compile(root, camera, szene);
      await renderer.compileAsync(root, camera, szene);
    });
    // Zum ersten Zeichnen in die Szene (Lichter), danach wieder loesen.
    for (const o of objekte) { root.remove(o); szene.add(o); }
    for (const o of objekte) zeichneVerdeckt(renderer, szene, camera, o);
  } finally {
    for (const o of objekte) { root.remove(o); o.parent?.remove(o); }
  }
}

/** K369: Shader-Arten jetzt anstossen (Programme entstehen vor startBereit,
 *  renderer.info.programs bleibt), Link im Hintergrund fertig laufen lassen.
 *  Der Aufruf kehrt sofort zurueck (kein Warten auf compileAsync). */
export function starteShaderHintergrund(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  liste: Array<{ material: THREE.Material; objekt: THREE.Object3D }>,
): Promise<void> {
  if (liste.length === 0) return Promise.resolve();
  const root = new THREE.Object3D();
  const platzhalter: THREE.Object3D[] = [];
  for (const e of liste) {
    const p = compilerPlatzhalter(e.objekt, e.material);
    root.add(p);
    platzhalter.push(p);
  }
  let job: Promise<void> = Promise.resolve();
  try {
    imSpielZiel(renderer, () => renderer.compile(root, camera, szene));
    job = imSpielZielAsync(renderer, () => renderer.compileAsync(root, camera, szene)).then(() => undefined).catch(() => {});
  } finally {
    for (const p of platzhalter) root.remove(p);
  }
  return job;
}

/** K355: uebrige Shader-Arten nach dem Start asynchron uebersetzen (kein
 *  Block im Spiel, z. B. spell-decals/wisp-FX fuer spaetere Wellen). */
export function hochladenShaderHintergrund(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  liste: Array<{ material: THREE.Material; objekt: THREE.Object3D }>,
): void {
  if (liste.length === 0) return;
  const root = new THREE.Object3D();
  for (const e of liste) root.add(compilerPlatzhalter(e.objekt, e.material));
  try {
    renderer.compile(root, camera, szene);
    void renderer.compileAsync(root, camera, szene).catch(() => {});
  } catch { /* defensiv */ }
}


/** K355: uebrige Shader-Arten nach dem Start in kleinen Stuecken (3 je
 *  Takt) anstossen, damit kein einzelner Block ueber 50 ms entsteht. */
export function hochladenShaderHintergrundGestaffelt(
  renderer: THREE.WebGLRenderer,
  szene: THREE.Scene,
  camera: THREE.Camera,
  liste: Array<{ material: THREE.Material; objekt: THREE.Object3D }>,
  stueck = 1,
  abstandMs = 120,
): void {
  let i = 0;
  const tick = (): void => {
    if (i >= liste.length) return;
    const teil = liste.slice(i, i + Math.max(1, stueck));
    i += teil.length;
    const root = new THREE.Object3D();
    for (const e of teil) root.add(compilerPlatzhalter(e.objekt, e.material));
    try {
      renderer.compile(root, camera, szene);
      void renderer.compileAsync(root, camera, szene).catch(() => {});
    } catch { /* defensiv */ }
    if (i < liste.length && typeof setTimeout === "function") setTimeout(tick, abstandMs);
  };
  if (typeof setTimeout === "function") setTimeout(tick, 120);
  else tick();
}
