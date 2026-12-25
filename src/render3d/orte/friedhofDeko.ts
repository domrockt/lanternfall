/**
 * K33: Dichte, erzaehlende DEKO-Gruppen im Friedhof (docs/v3/ORT-FRIEDHOF.md,
 * "Krypten, Graeber, Statuen"). Masse und Kollision stammen aus
 * public/v2/deko/deko.json; die Gruppen stehen bewusst geclustert (offenes
 * Grab mit Schaufel und Kerzen, umgestuerzter Engel, Kerzen vor der Gruft,
 * Grabglocke, Familiengrab, Beinhaus, Mausoleum) und nicht gleichmaessig.
 * Laufwege bleiben frei (nichts blockiert die Wegmitte), nichts Hohes steht
 * zwischen Kamera und Weg (Suedstreifen nur flach).
 */
import type { OrtProp } from "./types";

export interface DekoMass {
  h: number;
  w: number;
  d: number;
  col?: { form: "circle"; r: number } | { form: "rect"; w: number; d: number };
  /** Blickfang fuer die Sichtpruefung (grosse Statue, Grab, Bau). */
  eye?: boolean;
  /** Kleinteil: blockiert nicht (ORT-FRIEDHOF: Kleinteile ohne Kollision). */
  small?: boolean;
}

/** Masse/Kollision aus public/v2/deko/deko.json (Test gleicht ab). */
export const DEKO_MASS: Record<string, DekoMass> = {
  "gruft": { h: 4.2, w: 5.0, d: 6.0, col: { form: "rect", w: 5.0, d: 6.0 }, eye: true },
  "mausoleum": { h: 3.8, w: 4.0, d: 4.5, col: { form: "rect", w: 4.0, d: 4.5 }, eye: true },
  "eisentor": { h: 4.0, w: 4.5, d: 0.3, col: { form: "rect", w: 4.5, d: 0.3 }, eye: true },
  "grab-aufgebrochen-a": { h: 1.62, w: 1.52, d: 2.62, col: { form: "rect", w: 0.9, d: 2.0 }, eye: true },
  "grab-aufgebrochen-b": { h: 1.62, w: 1.52, d: 2.62, col: { form: "rect", w: 0.9, d: 2.0 }, eye: true },
  "grab-aufgebrochen-c": { h: 1.62, w: 1.52, d: 2.62, col: { form: "rect", w: 0.9, d: 2.0 }, eye: true },
  "grabglocke": { h: 1.22, w: 0.85, d: 0.9, col: { form: "rect", w: 0.85, d: 0.9 }, eye: true },
  "kindergrab": { h: 0.56, w: 0.52, d: 0.92, col: { form: "circle", r: 0.46 } },
  "beinhaus": { h: 2.0, w: 2.4, d: 0.8, col: { form: "rect", w: 2.4, d: 0.8 }, eye: true },
  "familiengrab": { h: 1.3, w: 3.0, d: 3.0, col: { form: "rect", w: 3.0, d: 3.0 }, eye: true },
  "sarkophag": { h: 1.1, w: 1.0, d: 2.3, col: { form: "rect", w: 1.0, d: 2.3 }, eye: true },
  "sarkophag-offen": { h: 1.1, w: 1.0, d: 2.3, col: { form: "rect", w: 1.0, d: 2.3 }, eye: true },
  "kerze": { h: 0.16, w: 0.16, d: 0.16, col: { form: "circle", r: 0.08 }, small: true },
  "kerze-an": { h: 0.16, w: 0.16, d: 0.16, col: { form: "circle", r: 0.08 }, small: true },
  "kranz": { h: 0.14, w: 0.52, d: 0.52, col: { form: "circle", r: 0.26 }, small: true },
  "kette": { h: 0.1, w: 0.95, d: 0.45, col: { form: "circle", r: 0.475 }, small: true },
  "schaufel": { h: 1.12, w: 0.32, d: 0.4, col: { form: "circle", r: 0.2 }, small: true },
  "laterne-rest": { h: 0.36, w: 0.34, d: 0.34, col: { form: "circle", r: 0.17 }, small: true },
  "kraehe": { h: 0.36, w: 0.28, d: 0.42, col: { form: "circle", r: 0.21 }, small: true },
  "vase": { h: 0.32, w: 0.46, d: 0.52, col: { form: "circle", r: 0.26 }, small: true },
  "schaedel": { h: 0.22, w: 0.2, d: 0.26, col: { form: "circle", r: 0.13 }, small: true },
  "spinnweben": { h: 0.55, w: 0.55, d: 0.12, col: { form: "circle", r: 0.275 }, small: true },
  "kreuz-klein": { h: 0.78, w: 0.42, d: 0.24, col: { form: "circle", r: 0.21 }, small: true },
  "sensenmann-denkmal": { h: 3.0, w: 1.55, d: 1.1, col: { form: "circle", r: 0.62 }, eye: true },
  "kopflose-heilige": { h: 2.1, w: 1.151, d: 0.708, col: { form: "circle", r: 0.55 }, eye: true },
  "kniende-trauernde": { h: 1.2, w: 0.531, d: 0.678, col: { form: "circle", r: 0.4 }, eye: true },
  "weinender-engel": { h: 2.4, w: 1.345, d: 1.02, col: { form: "circle", r: 0.65 }, eye: true },
  "weinender-engel-pose2": { h: 2.4, w: 1.345, d: 1.02, col: { form: "circle", r: 0.65 }, eye: true },
  "weinender-engel-pose3": { h: 2.4, w: 1.345, d: 1.02, col: { form: "circle", r: 0.65 }, eye: true },
  "wasserspeier-a": { h: 1.0, w: 0.645, d: 0.862, col: { form: "rect", w: 0.645, d: 0.862 } },
  "wasserspeier-b": { h: 1.0, w: 0.645, d: 0.862, col: { form: "rect", w: 0.645, d: 0.862 } },
};

function placeholderFor(name: string): NonNullable<OrtProp["placeholder"]> {
  if (name.startsWith("grab-aufgebrochen")) return "mound";
  if (name === "grabglocke" || name === "kreuz-klein") return "cross";
  if (name.startsWith("sarkophag") || name === "beinhaus") return "slab";
  if (name.startsWith("weinender") || name.startsWith("kopflose") || name.startsWith("kniende")) return "cylinder";
  return "box";
}

function p(
  id: string,
  name: string,
  x: number,
  z: number,
  rot: number,
  extra: Partial<OrtProp> = {},
): OrtProp {
  const m = DEKO_MASS[name];
  if (!m) throw new Error(`DEKO_MASS fehlt: ${name}`);
  const kind: OrtProp["kind"] =
    name.startsWith("grab-aufgebrochen") ? "open-grave"
      : name === "weinender-engel" || name === "weinender-engel-pose2" || name === "weinender-engel-pose3"
        || name === "kopflose-heilige" || name === "kniende-trauernde" || name === "sensenmann-denkmal" ? "statue"
        : name === "sarkophag" || name === "sarkophag-offen" || name === "familiengrab" || name === "beinhaus"
          || name === "grabglocke" || name === "kindergrab" || name.startsWith("wasserspeier") ? "deko"
          : "deko";
  return {
    id, name, kind, x, z, rot,
    heightM: m.h, widthM: m.w, depthM: m.d,
    placeholder: placeholderFor(name),
    ...extra,
  };
}

/** K33: neue Deko-Gruppen (Modelle aus public/v2/deko). */
export const DEKO_PROPS: OrtProp[] = [
  // --- Runder Platz: jedes offene Grab erzaehlt seine eigene Geschichte ---
  // Grab 1 (NW im Platz): Schaufel, brennende und erloschene Kerzen, Kranz.
  p("schaufel-g1", "schaufel", -3.55, -3.1, 0.4),
  p("kerze-g1a", "kerze-an", -5.55, -2.1, 0),
  p("kerze-g1b", "kerze", -5.2, -1.3, 0),
  p("kranz-g1", "kranz", -4.4, -4.0, 0.2),
  p("vase-g1", "vase", -3.5, -1.6, 0.5),
  p("kraehe-g1", "kraehe", -4.9, -0.7, -0.5),
  // Grab 2 (NO im Platz): Schaufel, Schaedel, Kette, erloschene Laterne.
  p("schaufel-g2", "schaufel", 5.55, -1.9, -0.3),
  p("kerze-g2a", "kerze-an", 4.1, -0.15, 0),
  p("kerze-g2b", "kerze", 3.6, 0.3, 0),
  p("schaedel-g2", "schaedel", 5.7, -0.6, 0.3),
  p("kette-g2", "kette", 3.55, -2.5, 0.7),
  p("laterne-g2", "laterne-rest", 5.3, -3.1, 0.2),
  p("kranz-g2", "kranz", 3.4, -1.2, 0.1),
  // Grab 3 (SW): Schaufel, Kerzen, Kranz, Vase, Krähe.
  p("schaufel-g3", "schaufel", -4.45, 9.2, 0.5),
  p("kerze-g3a", "kerze-an", -6.55, 8.9, 0),
  p("kerze-g3b", "kerze", -6.4, 7.8, 0),
  p("kranz-g3", "kranz", -5.8, 9.95, 0.2),
  p("vase-g3", "vase", -4.55, 7.6, 0.5),
  p("kraehe-g3", "kraehe", -6.3, 9.9, -0.4),
  // Grab 4 (SO): Schaufel, Schaedel, Kette, Laterne.
  p("schaufel-g4", "schaufel", 7.5, 7.8, 0.9),
  p("kerze-g4a", "kerze-an", 4.6, 8.1, 0),
  p("schaedel-g4", "schaedel", 7.2, 10.4, 0.2),
  p("kette-g4", "kette", 4.9, 10.5, 0.6),
  p("laterne-g4", "laterne-rest", 7.6, 9.6, 0.3),
  p("kranz-g4", "kranz", 5.8, 7.0, 0.4),
  // Grab 5 (Sued): Schaufel, Kerzen, Kranz, kleines Kreuz.
  p("schaufel-g5", "schaufel", 0.5, 9.9, 0.3),
  p("kerze-g5a", "kerze-an", -2.4, 11.2, 0),
  p("kerze-g5b", "kerze", -1.0, 12.3, 0),
  p("kranz-g5", "kranz", 0.2, 11.9, 0.2),
  p("kreuz-g5", "kreuz-klein", -2.4, 9.6, 0.1),
  p("laterne-g5", "laterne-rest", 0.9, 11.1, 0.4),

  // --- Umgestuerzter Engel am Rand des Platzes/SW-Grabfeld ---
  p("engel-gefallen", "weinender-engel-pose2", -9.2, 13.0, 0.35, { tiltX: -1.28 }),
  p("kerze-engel-1", "kerze-an", -8.4, 12.5, 0),
  p("kerze-engel-2", "kerze", -8.0, 13.1, 0),
  p("kranz-engel", "kranz", -9.8, 13.6, 0.3),
  p("schaedel-engel", "schaedel", -8.8, 14.0, 0.2),
  p("kraehe-engel", "kraehe", -10.0, 12.6, -0.6),

  // --- Nordwesten: kopflose Heilige (Kopf am Sockel) ---
  p("grab-neu-nw2", "grab-aufgebrochen-a", -30.5, -23.2, 0.3),
  p("kerze-nw-1", "kerze-an", -29.6, -22.7, 0),
  p("kerze-nw-2", "kerze", -29.4, -23.9, 0),
  p("schaedel-nw-1", "schaedel", -31.2, -22.3, 0.4),
  p("kranz-nw", "kranz", -30.0, -24.3, 0.2),
  p("kraehe-nw", "kraehe", -31.4, -24.0, -0.8),
  // Nordwest-Ecke: niedrige Gruppe an der Mauer
  p("kerze-nwe-1", "kerze-an", -32.0, -24.0, 0),
  p("kerze-nwe-2", "kerze", -33.2, -25.0, 0),
  p("kranz-nwe", "kranz", -31.2, -25.6, 0.1),
  p("schaedel-nwe", "schaedel", -33.4, -23.8, 0.3),
  p("kreuz-nwe", "kreuz-klein", -31.5, -26.8, -0.1),
  p("laterne-nwe", "laterne-rest", -32.8, -26.4, 0.5),

  // --- Nordmauer westlich vom Tor: aufgebrochenes Grab (Blickfang) ---
  p("grab-neu-nw", "grab-aufgebrochen-c", -11.4, -25.5, 0.1),
  p("schaufel-nw", "schaufel", -10.3, -25.0, 0.4),
  p("kerze-nw3", "kerze-an", -12.6, -25.1, 0),
  p("kerze-nw4", "kerze", -12.4, -26.4, 0),
  p("schaedel-nw2", "schaedel", -10.5, -26.5, 0.2),
  p("kranz-nw2", "kranz", -11.4, -24.0, 0.3),
  p("kette-nw2", "kette", -12.8, -26.2, 0.5),
  // Sarkophag an der Nordmauer (Blickfang fuer die Nordwest-Ecke)
  p("grab-neu-nw3", "grab-aufgebrochen-b", -21.0, -25.2, 0.15),
  p("kerze-sarknw-1", "kerze-an", -19.6, -24.8, 0),
  p("kerze-sarknw-2", "kerze", -19.8, -26.2, 0),
  p("schaedel-sarknw", "schaedel", -22.4, -24.6, 0.2),
  p("kranz-sarknw", "kranz", -22.2, -26.4, 0.3),
  // Trauernde oestlich des Tores (Blickfang Nordmitte)
  p("grab-neu-tor", "grab-aufgebrochen-c", 0.6, -25.5, -0.15),
  p("kerze-torm-1", "kerze-an", 1.6, -25.0, 0),
  p("kerze-torm-2", "kerze", 1.8, -26.4, 0),
  p("schaedel-torm", "schaedel", -0.6, -25.0, 0.2),
  p("kranz-torm", "kranz", 0.4, -24.0, 0.3),
  // Gruppe an der Kapellenseite (Nordost-Nord)
  p("kerze-kapn-1", "kerze-an", 15.4, -25.4, 0),
  p("kerze-kapn-2", "kerze", 16.2, -24.8, 0),
  p("schaedel-kapn", "schaedel", 15.0, -24.4, 0.3),
  p("kranz-kapn", "kranz", 16.4, -25.8, 0.2),
  p("laterne-kapn", "laterne-rest", 15.8, -26.4, 0.4),

  // --- Nordmauer westlich vom Tor: Wasserspeier mit Opfergaben ---
  p("kerze-nm-1", "kerze-an", -18.5, -28.8, 0),
  p("kerze-nm-2", "kerze", -21.2, -28.8, 0),
  p("kette-nm", "kette", -19.4, -28.2, 0.4),
  p("schaedel-nm", "schaedel", -20.4, -28.9, 0.2),
  p("laterne-nm", "laterne-rest", -17.6, -28.4, 0.6),

  // --- Tor: Schaufel, Kette, Kerzen links und rechts ---
  p("schaufel-tor", "schaufel", -10.0, -27.0, 0.8),
  p("laterne-tor", "laterne-rest", -10.8, -27.6, 0.3),
  p("kette-tor", "kette", -11.5, -26.6, 0.2),
  p("schaedel-tor", "schaedel", -10.2, -26.0, 0.3),
  p("kraehe-tor", "kraehe", -11.2, -27.0, -0.5),
  p("kerze-tor-1", "kerze", -9.8, -27.8, 0),
  p("kerze-tor-2", "kerze-an", -11.8, -27.9, 0),
  p("kerze-tor-3", "kerze-an", -2.2, -27.6, 0),
  p("kerze-tor-4", "kerze", -1.8, -26.8, 0),
  p("kreuz-tor", "kreuz-klein", -1.6, -27.8, 0.1),
  p("kranz-tor", "kranz", -2.4, -26.2, 0.2),
  p("schaedel-tor-2", "schaedel", -1.4, -26.0, 0.5),

  // --- Kapelle: Kerzen und Schaedel an den Seiten ---
  p("kerze-kap-1", "kerze-an", 6.8, -21.8, 0),
  p("kerze-kap-2", "kerze", 6.4, -21.0, 0),
  p("schaedel-kap", "schaedel", 7.4, -22.4, 0.2),
  p("kranz-kap", "kranz", 6.2, -22.2, 0.3),
  p("kerze-kap-3", "kerze", 15.6, -22.0, 0),
  p("kerze-kap-4", "kerze-an", 15.2, -21.2, 0),
  p("schaedel-kap-2", "schaedel", 16.0, -22.6, 0.4),

  // --- Familiengrab (NW): Kerzen, Kranz, Kette, Krähe ---
  p("kerze-fam-1", "kerze-an", -22.1, -7.0, 0),
  p("kerze-fam-2", "kerze", -22.0, -8.8, 0),
  p("kranz-fam", "kranz", -25.8, -7.2, 0.2),
  p("schaedel-fam", "schaedel", -23.0, -6.0, 0.1),
  p("kraehe-fam", "kraehe", -24.6, -10.0, -0.7),
  p("laterne-fam", "laterne-rest", -22.2, -10.0, 0.2),
  p("kette-fam", "kette", -25.9, -9.0, 0.5),

  // --- Kindergrab (SW-Grabfeld): leise Gaben ---
  p("kerze-kind-1", "kerze-an", -14.0, 11.4, 0),
  p("kerze-kind-2", "kerze", -14.2, 12.6, 0),
  p("kranz-kind", "kranz", -16.0, 11.6, 0.2),
  p("vase-kind", "vase", -15.8, 12.8, 0.4),

  // --- Grabglocke (SO des Platzes) ---
  p("kerze-glocke-1", "kerze-an", 6.0, 12.5, 0),
  p("kerze-glocke-2", "kerze", 6.2, 11.4, 0),
  p("kranz-glocke", "kranz", 8.0, 12.4, 0.2),
  p("schaedel-glocke", "schaedel", 8.0, 11.2, 0.3),
  p("kette-glocke", "kette", 7.0, 13.2, 0.5),
  p("laterne-glocke", "laterne-rest", 5.6, 11.8, 0.2),

  // --- Beinhaus an der Westmauer ---
  p("kerze-bein-1", "kerze-an", -34.3, -11.4, 0),
  p("kerze-bein-2", "kerze", -34.1, -12.5, 0),
  p("schaedel-bein-1", "schaedel", -34.5, -10.6, 0.2),
  p("schaedel-bein-2", "schaedel", -34.0, -13.3, 0.5),
  p("kraehe-bein", "kraehe", -34.5, -12.9, -0.4),
  p("kranz-bein", "kranz", -33.8, -11.0, 0.1),
  p("laterne-bein", "laterne-rest", -34.7, -13.7, 0.6),

  // --- Mausoleum (SW): Kerzen vor der Tuer, trauernde Figur ---
  p("kerze-maus-1", "kerze-an", -27.2, 16.8, 0),
  p("kerze-maus-2", "kerze-an", -26.9, 17.7, 0),
  p("kerze-maus-3", "kerze", -26.8, 18.7, 0),
  p("kerze-maus-4", "kerze", -27.0, 19.5, 0),
  p("kranz-maus", "kranz", -27.4, 15.8, 0.2),
  p("schaedel-maus", "schaedel", -26.4, 17.1, 0.3),
  p("laterne-maus", "laterne-rest", -27.6, 18.3, 0.4),
  p("spinnweben-maus", "spinnweben", -27.95, 18.0, 1.4),
  p("trauernde-maus", "kniende-trauernde", -26.6, 14.8, 2.2),

  // --- Gruft (Ost): Kerzenstummel, Schaedel, Ketten vor dem Portal ---
  p("kerze-gruft-1", "kerze-an", 26.0, -12.0, 0),
  p("kerze-gruft-2", "kerze-an", 26.4, -11.4, 0),
  p("kerze-gruft-3", "kerze", 25.6, -11.0, 0),
  p("kerze-gruft-4", "kerze-an", 26.0, -4.0, 0),
  p("kerze-gruft-5", "kerze", 26.4, -4.5, 0),
  p("kerze-gruft-6", "kerze", 25.5, -3.6, 0),
  p("schaedel-gruft-1", "schaedel", 25.0, -11.6, 0.3),
  p("schaedel-gruft-2", "schaedel", 25.2, -4.2, 0.5),
  p("kranz-gruft-1", "kranz", 26.2, -12.6, 0.2),
  p("kranz-gruft-2", "kranz", 26.7, -3.3, 0.4),
  p("kette-gruft", "kette", 27.0, -11.2, 0.6),
  p("laterne-gruft", "laterne-rest", 24.8, -12.3, 0.3),
  p("spinnweben-gruft", "spinnweben", 27.2, -12.3, 1.3),

  // --- Offener Sarkophag bei der Gruft ---
  p("sarkophag-offen-1", "sarkophag-offen", 20.5, -14.2, 0.15),
  p("kerze-sark-1", "kerze-an", 19.2, -13.8, 0),
  p("kerze-sark-2", "kerze", 19.4, -15.0, 0),
  p("schaedel-sark", "schaedel", 21.6, -13.4, 0.2),
  p("kranz-sark", "kranz", 21.4, -15.2, 0.3),
  p("kette-sark", "kette", 20.8, -16.0, 0.5),

  // --- Engel, der durch die Finger schaut (Nordost des Platzes) ---
  p("engel-blick", "weinender-engel-pose3", 13.5, -6.8, -0.4),
  p("kerze-blick-1", "kerze-an", 12.6, -6.2, 0),
  p("kerze-blick-2", "kerze", 12.5, -7.5, 0),
  p("kranz-blick", "kranz", 14.4, -6.0, 0.2),
  p("schaedel-blick", "schaedel", 14.3, -7.4, 0.4),

  // --- Nordost-Ecke: Trauernde unter der toten Eiche ---
  p("trauernde-oak", "kniende-trauernde", 25.0, -25.0, -0.6),
  p("kerze-oak-1", "kerze-an", 24.0, -24.6, 0),
  p("kerze-oak-2", "kerze", 24.3, -25.6, 0),
  p("kranz-oak", "kranz", 25.8, -24.2, 0.2),
  p("schaedel-oak", "schaedel", 25.9, -25.7, 0.3),
  p("kraehe-oak", "kraehe", 24.2, -24.0, -0.5),
  // Nordost-Ecke: Trauernde an der Ostmauer + niedrige Gruppe
  p("grab-neu-nec", "grab-aufgebrochen-a", 34.3, -22.0, 1.2),
  p("kerze-nec-1", "kerze-an", 32.0, -23.5, 0),
  p("kerze-nec-2", "kerze", 33.0, -24.5, 0),
  p("kranz-nec", "kranz", 31.2, -25.0, 0.1),
  p("schaedel-nec", "schaedel", 33.2, -23.2, 0.3),
  p("kreuz-nec", "kreuz-klein", 31.8, -26.0, -0.1),
  p("laterne-nec", "laterne-rest", 32.8, -25.8, 0.5),

  // --- Zusaetzliches aufgebrochenes Grab im NO (erzaehlt mit Schaufel) ---
  p("grab-neu-ne", "grab-aufgebrochen-b", 21.5, -19.0, 0.25),
  p("schaufel-ne", "schaufel", 22.7, -18.6, 0.5),
  p("kerze-ne-1", "kerze-an", 20.4, -18.2, 0),
  p("kerze-ne-2", "kerze", 20.2, -19.8, 0),
  p("schaedel-ne", "schaedel", 22.5, -20.2, 0.2),
  p("kranz-ne", "kranz", 21.5, -17.4, 0.3),
  p("kette-ne", "kette", 20.7, -20.5, 0.6),

  // --- Ostmitte: Gruppen beiderseits der Gruft (Blick aus dem Norden) ---
  p("kerze-cw-1", "kerze-an", 24.2, -17.5, 0),
  p("kerze-cw-2", "kerze", 24.8, -18.8, 0),
  p("kranz-cw", "kranz", 23.8, -19.6, 0.2),
  p("schaedel-cw", "schaedel", 25.0, -17.0, 0.3),
  p("kreuz-cw", "kreuz-klein", 24.4, -20.8, 0.1),
  p("laterne-cw", "laterne-rest", 23.6, -18.4, 0.5),
  p("vase-cw", "vase", 25.0, -20.0, 0.4),
  p("kerze-ce-1", "kerze-an", 34.2, -17.6, 0),
  p("kerze-ce-2", "kerze", 34.8, -18.8, 0),
  p("kranz-ce", "kranz", 34.0, -19.8, 0.2),
  p("schaedel-ce", "schaedel", 35.0, -16.8, 0.3),
  p("kreuz-ce", "kreuz-klein", 34.4, -21.0, 0.1),
  p("laterne-ce", "laterne-rest", 35.1, -20.4, 0.5),
  p("vase-ce", "vase", 33.9, -16.6, 0.4),

  // --- Ostmitte an der Mauer ---
  p("kerze-om-1", "kerze-an", 28.6, -15.6, 0),
  p("kerze-om-2", "kerze", 29.6, -16.4, 0),
  p("kranz-om", "kranz", 30.4, -15.4, 0.2),
  p("schaedel-om", "schaedel", 30.0, -17.2, 0.4),
  p("kreuz-om", "kreuz-klein", 28.8, -17.6, -0.1),
  p("laterne-om", "laterne-rest", 31.0, -16.6, 0.5),

  // --- Westmitte zwischen Weg und Mausoleum ---
  p("kerze-wm-1", "kerze-an", -29.0, 9.5, 0),
  p("kerze-wm-2", "kerze", -29.8, 10.6, 0),
  p("kranz-wm", "kranz", -28.2, 11.0, 0.2),
  p("schaedel-wm", "schaedel", -30.0, 9.2, 0.3),
  p("kreuz-wm", "kreuz-klein", -28.6, 12.2, 0.1),
  p("laterne-wm", "laterne-rest", -29.4, 12.8, 0.4),

  // --- Suedosten: Engel an der Ostmauer, niedrige Gruppen am Teich/Suedrand ---
  p("engel-se", "weinender-engel", 33.2, 17.5, -1.0),
  p("kerze-se-1", "kerze-an", 32.3, 17.0, 0),
  p("kerze-se-2", "kerze", 32.2, 18.4, 0),
  p("kranz-se", "kranz", 34.1, 16.8, 0.2),
  p("schaedel-se", "schaedel", 34.0, 18.6, 0.4),
  p("kraehe-se", "kraehe", 33.6, 16.4, -0.6),
  p("kerze-teich-1", "kerze-an", 20.0, 15.2, 0),
  p("kerze-teich-2", "kerze", 21.4, 15.0, 0),
  p("kranz-teich", "kranz", 22.8, 15.5, 0.3),
  p("schaedel-teich", "schaedel", 24.0, 15.6, 0.2),
  p("kerze-sec-1", "kerze-an", 31.5, 25.0, 0),
  p("kerze-sec-2", "kerze", 32.4, 26.2, 0),
  p("kranz-sec", "kranz", 30.8, 27.0, 0.2),
  p("schaedel-sec", "schaedel", 33.0, 25.6, 0.3),
  p("kreuz-sec", "kreuz-klein", 31.2, 28.2, 0.1),
  p("laterne-sec", "laterne-rest", 32.8, 27.4, 0.5),
  p("vase-sec", "vase", 30.2, 25.8, 0.4),
  p("kette-sec", "kette", 33.4, 28.4, 0.6),

  // --- Suedwesten: niedrige Gruppen an der Suedmauer ---
  p("kerze-swc-1", "kerze-an", -31.5, 25.0, 0),
  p("kerze-swc-2", "kerze", -32.4, 26.2, 0),
  p("kranz-swc", "kranz", -30.8, 26.8, 0.2),
  p("schaedel-swc", "schaedel", -33.0, 25.6, 0.3),
  p("kreuz-swc", "kreuz-klein", -31.2, 28.0, 0.1),
  p("laterne-swc", "laterne-rest", -32.8, 27.6, 0.5),
  p("vase-swc", "vase", -30.4, 25.4, 0.4),
  p("kette-swc", "kette", -33.2, 28.4, 0.6),
  p("kerze-sw-1", "kerze-an", -27.5, 22.0, 0),
  p("kerze-sw-2", "kerze", -26.8, 23.0, 0),
  p("kranz-sw", "kranz", -28.2, 23.4, 0.2),
  p("schaedel-sw", "schaedel", -27.0, 23.8, 0.3),
  p("kreuz-sw", "kreuz-klein", -29.0, 22.2, 0.1),
  p("laterne-sw", "laterne-rest", -28.8, 23.9, 0.5),
  p("vase-sw", "vase", -26.2, 22.4, 0.4),

  // --- Suedmitte: niedrige Grabgruppe an der Suedmauer ---
  p("kerze-sm-1", "kerze-an", -0.5, 22.8, 0),
  p("kerze-sm-2", "kerze", 0.6, 23.4, 0),
  p("kranz-sm", "kranz", 1.5, 22.5, 0.2),
  p("schaedel-sm", "schaedel", -1.2, 23.7, 0.3),
  p("kreuz-sm", "kreuz-klein", 0.2, 21.8, 0.1),
  p("laterne-sm", "laterne-rest", 1.0, 24.0, 0.5),
  p("vase-sm", "vase", -0.2, 24.6, 0.4),
  p("kette-sm", "kette", 2.2, 23.8, 0.6),
  p("kraehe-sm", "kraehe", -1.8, 22.4, -0.4),
];
