// M10-gfxinfo-parser-lib: wiederverwendbare Parsing-Bibliothek für Gerätemessungen
// (device-probe) über Android-gfxinfo-Rohberichte.
//
// Extraktion aus scripts/m10-janky-remeasure.mjs (Lane m10-janky-remeasure, gemerged
// 2026-11-28): die dortige inline gfxinfo()-Funktion ist die verbindliche Methodik
// (K1-Befund) — exakt dieselben Regexes, damit künftige device-probes konstant und
// billig sind statt jede Lane ihr eigenes Doppel-Parsing zu bauen.
//
// Nutzung (Perf-Job-Briefings):
//   import { parseGfxinfo } from "../scripts/lf-device-gfxinfo.mjs";
//   const before = parseGfxinfo(await (await bridgeFetch("/gfxinfo")).text());
//   ... Messfenster ...
//   const after = parseGfxinfo(await (await bridgeFetch("/gfxinfo")).text());
//   const diffFrames = after.totalFrames - before.totalFrames; // Fenster-Janky diffen
// Details + Deadline-Logik: docs/lanes/m10-gfxinfo-parser-lib.md

/** Parst einen kumulativen gfxinfo-Rohbericht (Bridge /gfxinfo bzw.
 *  `adb shell dumpsys gfxinfo <pkg>`) in Pflichtfelder.
 *  Perzentile sind wie im Bericht kumulativ seit Stat-Reset — Fensterwerte
 *  erhält man durch Differenz zweier Parses (siehe diffGfxinfo, K2). */
export function parseGfxinfo(raw) {
  const text = String(raw ?? "");
  const num = (re) => {
    const m = text.match(re);
    return m ? Number(m[1]) : null;
  };
  return {
    totalFrames: num(/Total frames rendered: (\d+)/),
    jankyFrames: num(/Janky frames: (\d+)/),
    p50: num(/50th percentile: (\d+)ms/),
    p90: num(/90th percentile: (\d+)ms/),
    p95: num(/95th percentile: (\d+)ms/),
    p99: num(/99th percentile: (\d+)ms/),
    raw: text.split("HISTOGRAM")[0],
  };
}
