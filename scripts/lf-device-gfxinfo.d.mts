// Typdeklarationen zu scripts/lf-device-gfxinfo.mjs
// (Lane m10-gfxinfo-parser-lib: gemeinsames gfxinfo-Parsing für device-probes).

export interface GfxinfoWindowMeta {
  refreshHz: number | null;
  deadlineMs: number | null;
  hasHistogram: boolean;
}

export interface GfxinfoParsed {
  totalFrames: number | null;
  jankyFrames: number | null;
  /** kumulativ seit Stat-Reset (Bericht), 2 Dezimalen */
  jankyPct: number | null;
  p50: number | null;
  p90: number | null;
  p95: number | null;
  p99: number | null;
  /** Berichtstext vor HISTOGRAM (wie in der janky-remeasure-Lane) */
  raw: string;
  windowMeta: GfxinfoWindowMeta;
}

export interface GfxinfoDiff {
  diffFrames: number;
  diffJanky: number;
  /** Fenster-janky %, 2 Dezimalen, null wenn diffFrames <= 0 */
  jankyPct: number | null;
  p95FrameMs: number | null;
  windowMeta: { refreshHz: number | null; deadlineMs: number | null };
}

export interface GfxinfoParseOptions {
  /** Panel-Refresh-Rate (rAF-Probe oder dumpsys display) */
  refreshHz?: number | null;
}

export declare function parseGfxinfo(
  raw: string | null | undefined,
  opts?: GfxinfoParseOptions,
): GfxinfoParsed;

export declare function diffGfxinfo(
  before: Partial<GfxinfoParsed> | null | undefined,
  after: Partial<GfxinfoParsed> | null | undefined,
): GfxinfoDiff;

/** 1000/hz gerundet auf 0,1 ms: 60 -> 16,7, 90 -> 11,1, 120 -> 8,3; ungueltig -> null */
export declare function jankyDeadlineMs(refreshHz: number | null | undefined): number | null;

/** Best-effort: Refresh-Rate aus `adb shell dumpsys display`-Ausgabe, sonst null */
export declare function parseDumpsysRefreshRate(raw: string | null | undefined): number | null;
