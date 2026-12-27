/**
 * STRUKTUR K355: Ort-Modelle, die in den ersten 30 Spielsekunden nicht im Bild
 * sind, nicht ins Startpaket laden; sie kommen nach startBereit nach.
 * Wird von ortField.ts (FREMD, 1 Zeile) vor dem Laden der Modellnamen gerufen.
 */
import { istTabletProfil } from "./fetch";
const START_MODELLE = new Set<string>([
  "bruchsteinmauer", "eisenkreuz", "geroell-platte", "grab-1", "grab-2", "grab-3", "grab-4",
  "grasbusch-a", "grasbusch-b", "kerze", "kerze-an", "kette", "kiesel", "kopflose-heilige",
  "kraehe", "kranz", "kreuz-klein", "laterne", "laterne-rest", "moor-wurzel", "mooskissen",
  "schaedel", "schaufel", "sensenmann-denkmal", "stein-gross", "stein-mittel", "vase",
  "weinender-engel", "weinender-engel-pose3",
]);

const gestartet = new WeakSet<object>();
const nachStart = new Set<() => void>();
let nachOrtRebuild: (() => void) | null = null;
let startFertig = false;

export function setzeNachOrtRebuild(fn: (() => void) | null): void { nachOrtRebuild = fn; }

export function filtereStartModelle(liste: string[], feld: object): string[] {
  if (startFertig || typeof window === "undefined") return liste;
  // K352: nur das Tablet haelt Rest-Ort-Modelle zurueck (Paketgroesse). Der PC
  // laedt sie im Ladeablauf und waermt ihre Shader/Texturen dort vor.
  if (!istTabletProfil()) return liste;
  if (!gestartet.has(feld)) {
    gestartet.add(feld);
    const feldAny = feld as {
      loadAndRebuild?: () => Promise<unknown>;
      buildStaticProps?: (assets: unknown) => void;
      __k369Marken?: boolean;
    };
    // K369: Messmarken um den synchronen Neuaufbau der Ort-Instanzen.
    if (typeof performance !== "undefined" && !feldAny.__k369Marken && typeof feldAny.buildStaticProps === "function") {
      feldAny.__k369Marken = true;
      const orig = feldAny.buildStaticProps.bind(feld);
      feldAny.buildStaticProps = (assets: unknown) => {
        performance.mark("lf-ort-build-start");
        try { orig(assets); } finally { performance.mark("lf-ort-build-ende"); }
      };
    }
    nachStart.add(() => {
      if (typeof feldAny.loadAndRebuild === "function") {
        if (typeof performance !== "undefined") performance.mark("lf-ort-rest-start");
        void Promise.resolve(feldAny.loadAndRebuild()).then(() => {
          if (typeof performance !== "undefined") performance.mark("lf-ort-rest-ende");
          try { nachOrtRebuild?.(); } catch { /* defensiv */ }
        }).catch(() => {});
      }
    });
  }
  const start = liste.filter((n) => START_MODELLE.has(n));
  // Alles unbekannt: nicht versehentlich eine leere Welt bauen.
  return start.length > 0 ? start : liste;
}

/** Von loop.ts aufgerufen, sobald das Startpaket fertig ist. */
export function meldeStartBereit(): void {
  if (startFertig) return;
  startFertig = true;
  const liste = [...nachStart];
  nachStart.clear();
  for (const f of liste) {
    try { f(); } catch { /* defensiv */ }
  }
}
