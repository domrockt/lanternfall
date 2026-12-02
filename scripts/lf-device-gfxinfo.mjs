// M10-gfxinfo-parser-lib: wiederverwendbare Parsing-Bibliothek für Gerätemessungen
// (device-probe) über Android-gfxinfo-Rohberichte.
//
// Extraktion aus scripts/m10-janky-remeasure.mjs (Lane m10-janky-remeasure, gemerged
// 2026-11-28): die dortige inline gfxinfo()-Funktion ist die verbindliche Methodik
// (K1-Befund) — exakt dieselben Regexes, damit künftige device-probes konstant und
// billig sind statt jede Lane ihr eigenes Doppel-Parsing zu bauen.
//
// Nutzung (Perf-Job-Briefings):
//   import { parseGfxinfo, diffGfxinfo, jankyDeadlineMs } from "../scripts/lf-device-gfxinfo.mjs";
//   const before = parseGfxinfo(await (await bridgeFetch("/gfxinfo")).text());
//   ... Messfenster ...
//   const after = parseGfxinfo(await (await bridgeFetch("/gfxinfo")).text());
//   const win = diffGfxinfo(before, after); // { diffFrames, diffJanky, jankyPct, p95FrameMs }
// Deadline: jankyDeadlineMs(refreshHz) -> 16,7 ms @60 Hz, 11,1 ms @90 Hz, 8,3 ms @120 Hz
// (Refresh-Rate im Bridge-Betrieb via rAF-Probe wie in m10-janky-remeasure.mjs;
// mit dumpsys-Zugriff via parseDumpsysRefreshRate). Details: docs/lanes/m10-gfxinfo-parser-lib.md

const round2 = (x) => Math.round(x * 100) / 100;
/** Janky-Prozent mit der Rundung der remeasure-Lane: 2 Dezimalen (Math.round(x*10000)/100). */
const pct2 = (part, whole) => (whole > 0 ? Math.round((part / whole) * 10000) / 100 : null);

/** Parst einen kumulativen gfxinfo-Rohbericht (Bridge /gfxinfo bzw.
 *  `adb shell dumpsys gfxinfo <pkg>`).
 *  Perzentile sind wie im Bericht kumulativ seit Stat-Reset — Fensterwerte
 *  erhält man durch Differenz zweier Parses (diffGfxinfo).
 *  opts.refreshHz: Panel-Refresh-Rate (rAF-Probe oder dumpsys display); landet
 *  mit der zugehörigen Frame-Deadline in windowMeta. */
export function parseGfxinfo(raw, opts = {}) {
  const text = String(raw ?? "");
  const num = (re) => {
    const m = text.match(re);
    return m ? Number(m[1]) : null;
  };
  const totalFrames = num(/Total frames rendered: (\d+)/);
  const jankyFrames = num(/Janky frames: (\d+)/);
  const refreshHz = opts.refreshHz != null ? Number(opts.refreshHz) : null;
  const deadlineMs = refreshHz ? jankyDeadlineMs(refreshHz) : null;
  return {
    totalFrames,
    jankyFrames,
    jankyPct: pct2(jankyFrames, totalFrames), // kumulativ seit Stat-Reset
    p50: num(/50th percentile: (\d+)ms/),
    p90: num(/90th percentile: (\d+)ms/),
    p95: num(/95th percentile: (\d+)ms/),
    p99: num(/99th percentile: (\d+)ms/),
    raw: text.split("HISTOGRAM")[0],
    windowMeta: {
      refreshHz: refreshHz != null && Number.isFinite(refreshHz) ? refreshHz : null,
      deadlineMs,
      hasHistogram: text.includes("HISTOGRAM"),
    },
  };
}

/** Fenster-Differenz zweier kumulativer Parses — Methode identisch zur
 *  window_()-Funktion der janky-remeasure-Lane (Commit 08ef5235): Frames und
 *  Janky-Counter diffen, jankyPct auf 2 Dezimalen, p95 als Berichtswert. */
export function diffGfxinfo(before, after) {
  const b = before ?? {};
  const a = after ?? {};
  const diffFrames = (a.totalFrames ?? 0) - (b.totalFrames ?? 0);
  const diffJanky = (a.jankyFrames ?? 0) - (b.jankyFrames ?? 0);
  const refreshHz = a.windowMeta?.refreshHz ?? b.windowMeta?.refreshHz ?? null;
  return {
    diffFrames,
    diffJanky,
    jankyPct: pct2(diffJanky, diffFrames),
    p95FrameMs: a.p95 ?? null,
    windowMeta: {
      refreshHz,
      deadlineMs: refreshHz ? jankyDeadlineMs(refreshHz) : null,
    },
  };
}

/** Chrome-Frame-Deadline (janky-Kante) je Panel-Refresh-Rate: 1000/hz, gerundet
 *  auf 0,1 ms — 60 Hz -> 16,7 ms, 90 Hz -> 11,1 ms, 120 Hz -> 8,3 ms.
 *  Methode der janky-remeasure-Lane: bei 60-Hz-Panel gilt die 16,7-ms-Kante. */
export function jankyDeadlineMs(refreshHz) {
  const hz = Number(refreshHz);
  if (!Number.isFinite(hz) || hz <= 0) return null;
  return Math.round((1000 / hz) * 10) / 10;
}

/** Best-effort-Parser für `adb shell dumpsys display` (Refresh-Rate-Zeile).
 *  Akzeptiert u. a. "refreshRate=120", "Refresh rate: 120.0 Hz",
 *  "refresh rate : 120.0 Hz". Gibt ganzzahlige Hz zurück oder null.
 *  Die APK erzwingt seit 2026-11-28 das Panel auf 60 Hz (preferredDisplayMode)
 *  — im Bridge-Betrieb bleibt die rAF-Probe (panelHzEstimate) die Primärquelle. */
export function parseDumpsysRefreshRate(raw) {
  const text = String(raw ?? "");
  const rate = text.match(/refresh\s*(?:rate)?\s*[=:]\s*(\d+(?:\.\d+)?)\s*(?:Hz)?/i);
  if (!rate) {
    // Fallback: "<n> Hz" in einer Zeile, die refresh erwähnt (z. B. Mode-Zeile).
    for (const line of text.split("\n")) {
      if (!/refresh/i.test(line)) continue;
      const hz = line.match(/(\d+(?:\.\d+)?)\s*Hz/i);
      if (hz) return Math.round(Number(hz[1]));
    }
    return null;
  }
  return Math.round(Number(rate[1]));
}
