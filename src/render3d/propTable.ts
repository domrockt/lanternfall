/**
 * EINE Tabelle Name -> Modell-Datei, Groesse (m), Drehung, Nah/Fern.
 *
 * Neue Modelle der Spur MODELLE liegen unter public/v2/props-v3/<datei> und
 * werden hier nur eingetragen. Fehlt die props-v3-Datei, laedt der Loader
 * automatisch die heutige Datei aus public/v2/props/<fallback>.
 *
 * rotationY: Drehung um die Hochachse, damit die Vorderseite (+Z der
 * Schmiede-Modelle) zur Spielkamera (Blick aus -Z nach +Z) zeigt -> PI.
 */

export interface PropModelEntry {
  /** Bevorzugte Datei in public/v2/props-v3/ (nur Name, .glb optional). */
  file: string;
  /** Heutige Datei in public/v2/props/ (Rueckfall). */
  fallback: string | null;
  /** Zielhoehe in Metern (Bounding-Box y). */
  heightM: number;
  /** Yaw in Radiant; Standard PI = Vorderseite zur Kamera. */
  rotationY: number;
  /** Nah/Fern-Varianten (props-v3); ohne Angabe gilt `file`. */
  near?: string;
  far?: string;
  /** Bis zu dieser Distanz (m) wird die Nah-Variante benutzt. */
  nearMaxM?: number;
  /** Optionales Emissive (Leuchtpilze/Laterne). */
  emissive?: number;
  emissiveIntensity?: number;
  /** Castet Schatten (Standard: true). */
  castShadow?: boolean;
}

const FACING_CAMERA = Math.PI;

export const PROP_MODELS: Record<string, PropModelEntry> = {
  // --- Moor-Worldgen ---
  "moor-mooskiesel": {
    file: "stein-mittel.glb", fallback: "moor-mooskiesel.glb", heightM: 0.85, rotationY: FACING_CAMERA,
    near: "stein-mittel.glb", far: "stein-mittel-fern.glb", nearMaxM: 26,
  },
  "moor-leuchtpilz": {
    file: "leuchtpilz-gross.glb", fallback: "moor-leuchtpilz.glb", heightM: 0.28, rotationY: FACING_CAMERA,
    near: "leuchtpilz-gross.glb", far: "leuchtpilz-gross-fern.glb", nearMaxM: 26,
    emissive: 0x2fa89a, emissiveIntensity: 0.22,
  },
  "moor-mooskissen": {
    file: "grasbusch-a.glb", fallback: "moor-mooskissen.glb", heightM: 0.72, rotationY: FACING_CAMERA,
    near: "grasbusch-a.glb", far: "grasbusch-a-fern.glb", nearMaxM: 26, castShadow: false,
  },
  // --- Ruinen-Worldgen ---
  "ruinen-grab": {
    file: "grab-1.glb", fallback: "ruinen-grab.glb", heightM: 1.30, rotationY: FACING_CAMERA,
    near: "grab-1.glb", far: "grab-5.glb", nearMaxM: 24,
  },
  "grabstein-klein": {
    file: "grab-5.glb", fallback: "ruinen-grab.glb", heightM: 0.70, rotationY: FACING_CAMERA,
  },
  "grab-1": { file: "grab-1.glb", fallback: "ruinen-grab.glb", heightM: 1.30, rotationY: FACING_CAMERA },
  "grab-2": { file: "grab-2.glb", fallback: "ruinen-grab.glb", heightM: 1.30, rotationY: FACING_CAMERA },
  "grab-3": { file: "grab-3.glb", fallback: "ruinen-grab.glb", heightM: 1.05, rotationY: FACING_CAMERA },
  "grab-4": { file: "grab-4.glb", fallback: "ruinen-grab.glb", heightM: 0.95, rotationY: FACING_CAMERA },
  "grab-5": { file: "grab-5.glb", fallback: "ruinen-grab.glb", heightM: 0.70, rotationY: FACING_CAMERA },
  "eisenkreuz": { file: "eisenkreuz.glb", fallback: "ruinen-grab.glb", heightM: 1.40, rotationY: FACING_CAMERA },
  "offenes-grab": { file: "offenes-grab.glb", fallback: "geroell-platte.glb", heightM: 0.35, rotationY: FACING_CAMERA, castShadow: false },
  "bruchsteinmauer": {
    file: "bruchsteinmauer.glb", fallback: "ruinen-mauer-fragment.glb", heightM: 1.14, rotationY: FACING_CAMERA,
    near: "bruchsteinmauer.glb", far: "bruchsteinmauer.glb", nearMaxM: 26,
  },
  "zaun": {
    file: "zaun.glb", fallback: "moor-zaun.glb", heightM: 1.20, rotationY: FACING_CAMERA,
    near: "zaun.glb", far: "zaun-fern.glb", nearMaxM: 26,
  },
  "ruinen-mauer-fragment": {
    file: "bruchsteinmauer.glb", fallback: "ruinen-mauer-fragment.glb", heightM: 1.14, rotationY: FACING_CAMERA,
    near: "bruchsteinmauer.glb", far: "bruchsteinmauer.glb", nearMaxM: 26,
  },
  "ruinen-saeule-geborsten": { file: "ruinen-saeule-geborsten.glb", fallback: "ruinen-saeule-geborsten.glb", heightM: 3.2, rotationY: FACING_CAMERA },
  "ruinen-kapellenwand": {
    file: "kapelle.glb", fallback: "ruinen-kapellenwand.glb", heightM: 7.8, rotationY: FACING_CAMERA,
    near: "kapelle.glb", far: "kapelle-fern.glb", nearMaxM: 30,
  },
  "ruinen-statue": { file: "ruinen-statue.glb", fallback: "ruinen-statue.glb", heightM: 2.5, rotationY: FACING_CAMERA },
  "ruinen-brunnen": { file: "ruinen-brunnen.glb", fallback: "ruinen-brunnen.glb", heightM: 1.3, rotationY: FACING_CAMERA },
  "ruinen-treppe": { file: "ruinen-treppe.glb", fallback: "ruinen-treppe.glb", heightM: 1.35, rotationY: FACING_CAMERA },
  "ruinen-bogen-gestuerzt": { file: "ruinen-bogen-gestuerzt.glb", fallback: "ruinen-bogen-gestuerzt.glb", heightM: 1.2, rotationY: FACING_CAMERA },
  // --- Geröll ---
  "geroell-steine": { file: "geroell-steine.glb", fallback: "geroell-steine.glb", heightM: 0.75, rotationY: FACING_CAMERA },
  "geroell-platte": { file: "geroell-platte.glb", fallback: "geroell-platte.glb", heightM: 0.32, rotationY: FACING_CAMERA },
  // --- Extras / Landmarken ---
  "moor-baum-totholz": {
    file: "baum-a.glb", fallback: "moor-baum-totholz.glb", heightM: 5.0, rotationY: FACING_CAMERA,
    near: "baum-a.glb", far: "baum-a-fern.glb", nearMaxM: 28,
  },
  "moor-laternenpfahl": {
    file: "laterne.glb", fallback: "moor-laternenpfahl.glb", heightM: 2.72, rotationY: FACING_CAMERA,
    near: "laterne.glb", far: "laterne-fern.glb", nearMaxM: 28,
  },
  "laterne": {
    file: "laterne.glb", fallback: "moor-laternenpfahl.glb", heightM: 2.72, rotationY: FACING_CAMERA,
    near: "laterne.glb", far: "laterne-fern.glb", nearMaxM: 28,
  },
  "totholz": {
    file: "totholz.glb", fallback: "moor-totholzast.glb", heightM: 0.45, rotationY: FACING_CAMERA,
    near: "totholz.glb", far: "totholz-fern.glb", nearMaxM: 26, castShadow: false,
  },
  "ruinen-obelisk": { file: "ruinen-obelisk.glb", fallback: "ruinen-obelisk.glb", heightM: 3.0, rotationY: FACING_CAMERA },
  "ruinen-torbogen": { file: "ruinen-torbogen.glb", fallback: "ruinen-torbogen.glb", heightM: 2.6, rotationY: FACING_CAMERA },
  "moor-totholzast": {
    file: "totholz.glb", fallback: "moor-totholzast.glb", heightM: 0.45, rotationY: FACING_CAMERA,
    near: "totholz.glb", far: "totholz-fern.glb", nearMaxM: 26, castShadow: false,
  },
  "moor-wurzel": { file: "moor-wurzel.glb", fallback: "moor-wurzel.glb", heightM: 0.4, rotationY: FACING_CAMERA, castShadow: false },
  // --- F-Modelle (Spur MODELLE, props-v3) ---
  "kapelle": {
    file: "kapelle.glb", fallback: "ruinen-kapellenwand.glb", heightM: 7.8, rotationY: FACING_CAMERA,
    near: "kapelle.glb", far: "kapelle-fern.glb", nearMaxM: 30,
  },
  "baum-a": {
    file: "baum-a.glb", fallback: "moor-baum-totholz.glb", heightM: 5.4, rotationY: FACING_CAMERA,
    near: "baum-a.glb", far: "baum-a-fern.glb", nearMaxM: 28,
  },
  "baum-b": {
    file: "baum-b.glb", fallback: "moor-baum-totholz.glb", heightM: 4.4, rotationY: FACING_CAMERA,
    near: "baum-b.glb", far: "baum-b-fern.glb", nearMaxM: 28,
  },
  "eiche-a": {
    file: "eiche-a.glb", fallback: "moor-baum-totholz.glb", heightM: 8.405, rotationY: FACING_CAMERA,
    near: "eiche-a.glb", far: "eiche-a-fern.glb", nearMaxM: 34,
  },
  "eiche-b": {
    file: "eiche-b.glb", fallback: "moor-baum-totholz.glb", heightM: 5.905, rotationY: FACING_CAMERA,
    near: "eiche-b.glb", far: "eiche-b-fern.glb", nearMaxM: 32,
  },
  "eiche-c": {
    file: "eiche-c.glb", fallback: "moor-baum-totholz.glb", heightM: 7.129, rotationY: FACING_CAMERA,
    near: "eiche-c.glb", far: "eiche-c-fern.glb", nearMaxM: 32,
  },
  "grabstein-hoch": { file: "grab-1.glb", fallback: "ruinen-grab.glb", heightM: 1.30, rotationY: FACING_CAMERA },
  "mauerrest": {
    file: "bruchsteinmauer.glb", fallback: "ruinen-mauer-fragment.glb", heightM: 1.14, rotationY: FACING_CAMERA,
    near: "bruchsteinmauer.glb", far: "bruchsteinmauer.glb", nearMaxM: 26,
  },
  "leuchtpilz-gross": {
    file: "leuchtpilz-gross.glb", fallback: "moor-leuchtpilz.glb", heightM: 0.30, rotationY: FACING_CAMERA,
    near: "leuchtpilz-gross.glb", far: "leuchtpilz-gross-fern.glb", nearMaxM: 26,
    emissive: 0x2fa89a, emissiveIntensity: 0.20,
  },
  "leuchtpilz-klein": {
    file: "leuchtpilz-klein.glb", fallback: "moor-leuchtpilz.glb", heightM: 0.20, rotationY: FACING_CAMERA,
    near: "leuchtpilz-klein.glb", far: "leuchtpilz-klein-fern.glb", nearMaxM: 26,
    emissive: 0x2fa89a, emissiveIntensity: 0.20,
  },
  "teichrand": {
    file: "teichrand.glb", fallback: "moor-mooskiesel.glb", heightM: 0.35, rotationY: FACING_CAMERA,
    near: "teichrand.glb", far: "teichrand-fern.glb", nearMaxM: 26,
  },
  "mooskissen": {
    file: "mooskissen.glb", fallback: "moor-mooskissen.glb", heightM: 0.45, rotationY: FACING_CAMERA,
    near: "mooskissen.glb", far: "mooskissen-fern.glb", nearMaxM: 26,
  },
  "kiesel": {
    file: "kiesel.glb", fallback: "moor-mooskiesel.glb", heightM: 0.28, rotationY: FACING_CAMERA,
    near: "kiesel.glb", far: "kiesel-fern.glb", nearMaxM: 26,
  },
  "grasbusch-a": { file: "grasbusch-a.glb", fallback: null, heightM: 0.5, rotationY: FACING_CAMERA, near: "grasbusch-a.glb", far: "grasbusch-a-fern.glb", nearMaxM: 26, castShadow: false },
  "grasbusch-b": { file: "grasbusch-b.glb", fallback: null, heightM: 0.5, rotationY: FACING_CAMERA, near: "grasbusch-b.glb", far: "grasbusch-b-fern.glb", nearMaxM: 26, castShadow: false },
  "stein-gross": { file: "stein-gross.glb", fallback: "moor-mooskiesel.glb", heightM: 1.2, rotationY: FACING_CAMERA, near: "stein-gross.glb", far: "stein-gross-fern.glb", nearMaxM: 26 },
  "stein-mittel": { file: "stein-mittel.glb", fallback: "moor-mooskiesel.glb", heightM: 0.85, rotationY: FACING_CAMERA, near: "stein-mittel.glb", far: "stein-mittel-fern.glb", nearMaxM: 26 },
  // --- K446 Friedhofs-Requisiten (UMGEBUNG, eigene Schmiede-Modelle) ---
  "offenes-grab-k446": {
    file: "offenes-grab-k446.glb", fallback: null, heightM: 1.55, rotationY: FACING_CAMERA,
    near: "offenes-grab-k446.glb", far: "offenes-grab-k446-fern.glb", nearMaxM: 26, castShadow: false,
  },
  "baum-seil": {
    file: "baum-seil.glb", fallback: null, heightM: 5.2, rotationY: FACING_CAMERA,
    near: "baum-seil.glb", far: "baum-seil-fern.glb", nearMaxM: 28,
  },
  "leichenkarren": {
    file: "leichenkarren.glb", fallback: null, heightM: 1.55, rotationY: FACING_CAMERA,
    near: "leichenkarren.glb", far: "leichenkarren-fern.glb", nearMaxM: 28,
  },
  "laternenpfahl-schief": {
    file: "laternenpfahl-schief.glb", fallback: null, heightM: 2.85, rotationY: FACING_CAMERA,
    near: "laternenpfahl-schief.glb", far: "laternenpfahl-schief-fern.glb", nearMaxM: 28,
  },
};

export const PROP_V3_BASE_URL = "/v2/props-v3";
export const PROP_FALLBACK_BASE_URL = "/v2/props";

export type PropLod = "near" | "mittel" | "fern";

/** Kandidaten-URLs in Ladereihenfolge (props-v3 zuerst, dann Rueckfall).
 *  Tablet-Profil: preferV3=true waehlt auch bei file===fallback die
 *  props-v3-Fassung und schaltet mit lod die vorhandene Fernstufe frueher. */
export function propModelCandidates(name: string, preferV3 = false, lod: PropLod = "near"): string[] {
  const e = PROP_MODELS[name];
  if (!e) return [];
  const urls: string[] = [];
  const add = (base: string, file: string | null | undefined) => {
    if (!file) return;
    const f = file.endsWith(".glb") ? file : `${file}.glb`;
    const u = `${base}/${f}`;
    if (!urls.includes(u)) urls.push(u);
  };
  if (preferV3) {
    const stem = e.file.replace(/\.glb$/, "");
    if (lod === "fern") {
      add(PROP_V3_BASE_URL, `${stem}-fern.glb`);
      add(PROP_V3_BASE_URL, e.far);
      add(PROP_V3_BASE_URL, `${stem}-mittel.glb`);
      add(PROP_V3_BASE_URL, e.file);
    } else if (lod === "mittel") {
      add(PROP_V3_BASE_URL, `${stem}-mittel.glb`);
      add(PROP_V3_BASE_URL, e.file);
    } else {
      add(PROP_V3_BASE_URL, e.file);
    }
    add(PROP_FALLBACK_BASE_URL, e.fallback);
    return urls;
  }
  if (e.file !== e.fallback) add(PROP_V3_BASE_URL, e.file);
  add(PROP_FALLBACK_BASE_URL, e.fallback);
  return urls;
}

/** Alle Tabellen-Eintraege fuer Preload (props-v3 zuerst, dann Rueckfall). */
export function propTablePreloadUrls(): string[] {
  const urls: string[] = [];
  for (const name of Object.keys(PROP_MODELS)) {
    for (const u of propModelCandidates(name)) if (!urls.includes(u)) urls.push(u);
  }
  return urls;
}

export function propModelEntry(name: string): PropModelEntry | null {
  return PROP_MODELS[name] ?? null;
}

const EXACT_FACING = new Set([
  "ruinen-grab", "ruinen-kapellenwand", "ruinen-statue", "ruinen-brunnen",
  "ruinen-saeule-geborsten", "ruinen-treppe", "ruinen-bogen-gestuerzt",
  "ruinen-mauer-fragment", "kapelle", "grabstein-hoch", "grabstein-klein",
  "mauerrest", "moor-leuchtpilz", "leuchtpilz-gross", "leuchtpilz-klein",
  "grab-1", "grab-2", "grab-3", "grab-4", "grab-5", "eisenkreuz", "offenes-grab", "bruchsteinmauer", "zaun", "eiche-a", "eiche-b", "eiche-c",
  "offenes-grab-k446", "baum-seil", "leichenkarren", "laternenpfahl-schief",
]);

/** Yaw eines Modells: Vorderseite zur Kamera, kleine natuerliche Streuung. */
export function propModelYaw(name: string, rotRad: number): number {
  const e = PROP_MODELS[name];
  if (!e) return rotRad;
  const jitter = EXACT_FACING.has(name) ? 0.05 : 0.3;
  return e.rotationY + (rotRad - Math.PI) * jitter;
}
