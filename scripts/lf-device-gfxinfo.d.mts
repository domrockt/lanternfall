// Typdeklarationen zu scripts/lf-device-gfxinfo.mjs
// (Lane m10-gfxinfo-parser-lib: gemeinsames gfxinfo-Parsing für device-probes).

export interface GfxinfoParsed {
  totalFrames: number | null;
  jankyFrames: number | null;
  p50: number | null;
  p90: number | null;
  p95: number | null;
  p99: number | null;
  raw: string;
}

export declare function parseGfxinfo(raw: string | null | undefined): GfxinfoParsed;
