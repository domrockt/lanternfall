// Tests für scripts/lf-device-gfxinfo.mjs (Lane m10-gfxinfo-parser-lib, Karte #13641).
// Fixierte gfxinfo-Auszüge: echte Geraete-Dumps aus
// ~/games/.evidence/m10-device-janky-node/k1-baseline-device.json (Redmi Pad Pro,
// Window 0 der janky-node-Baseline) — bekannte Werte, kein Device-Zugriff nötig.
import { describe, expect, it } from "vitest";
import {
  diffGfxinfo,
  jankyDeadlineMs,
  parseDumpsysRefreshRate,
  parseGfxinfo,
} from "../scripts/lf-device-gfxinfo.mjs";

// Archivierter Roh-Auszug (rawBefore des Baseline-Fensters).
const RAW_BEFORE = `Applications Graphics Acceleration Info:
Uptime: 135947116 Realtime: 747916115

** Graphics info for pid 7031 [de.domrockt.lanternfall] **

Stats since: 133133410725300ns
Total frames rendered: 282961
Janky frames: 8721 (3.08%)
Janky frames (legacy): 78571 (27.77%)
50th percentile: 8ms
90th percentile: 18ms
95th percentile: 22ms
99th percentile: 36ms
Number Missed Vsync: 530
Number High input latency: 242739
Number Slow UI thread: 660
Number Slow bitmap uploads: 0
Number Slow issue draw commands: 8717
Number Frame deadline missed: 8721
Number Frame deadline missed (legacy): 14315
`;

// Archivierter Roh-Auszug (rawAfter desselben Fensters).
const RAW_AFTER = RAW_BEFORE
  .replace("Uptime: 135947116 Realtime: 747916115", "Uptime: 135957852 Realtime: 747926851")
  .replace("Total frames rendered: 282961", "Total frames rendered: 284063")
  .replace("Janky frames: 8721 (3.08%)", "Janky frames: 8821 (3.11%)")
  .replace("Janky frames (legacy): 78571 (27.77%)", "Janky frames (legacy): 79597 (28.02%)")
  .replace("Number High input latency: 242739", "Number High input latency: 244723")
  .replace("Number Slow UI thread: 660", "Number Slow UI thread: 663")
  .replace("Number Slow issue draw commands: 8717", "Number Slow issue draw commands: 8817")
  .replace("Number Frame deadline missed: 8721", "Number Frame deadline missed: 8821")
  .replace("Number Frame deadline missed (legacy): 14315", "Number Frame deadline missed (legacy): 14430");

describe("parseGfxinfo", () => {
  it("parst den archivierten Raw-Auszug mit bekannten Werten", () => {
    const p = parseGfxinfo(RAW_BEFORE);
    expect(p.totalFrames).toBe(282961);
    expect(p.jankyFrames).toBe(8721);
    expect(p.p50).toBe(8);
    expect(p.p90).toBe(18);
    expect(p.p95).toBe(22);
    expect(p.p99).toBe(36);
    expect(p.jankyPct).toBe(3.08); // 8721/282961 -> kumulativ, 2 Dezimalen
    expect(p.windowMeta.hasHistogram).toBe(false);
    expect(p.windowMeta.refreshHz).toBeNull();
    expect(p.windowMeta.deadlineMs).toBeNull();
  });

  it("parst rawAfter desselben Fensters", () => {
    const p = parseGfxinfo(RAW_AFTER);
    expect(p.totalFrames).toBe(284063);
    expect(p.jankyFrames).toBe(8821);
    expect(p.jankyPct).toBe(3.11); // 8821/284063 = 3.1053... -> 3,11
  });

  it("behält den Berichtstext vor HISTOGRAM in raw (Methode remeasure-Lane)", () => {
    const p = parseGfxinfo(RAW_BEFORE + "HISTOGRAM\n0-16ms 1000");
    expect(p.raw).toBe(RAW_BEFORE);
    expect(p.windowMeta.hasHistogram).toBe(true);
  });

  it("liefert null-Felder bei leerem/gestörtem Bericht statt zu werfen", () => {
    for (const empty of ["", null, undefined, "kein gfxinfo-Bericht"]) {
      const p = parseGfxinfo(empty as string);
      expect(p.totalFrames).toBeNull();
      expect(p.jankyFrames).toBeNull();
      expect(p.jankyPct).toBeNull();
      expect(p.p95).toBeNull();
    }
  });

  it("nimmt refreshHz über opts auf und leitet die Deadline ab (120 Hz)", () => {
    const p = parseGfxinfo(RAW_BEFORE, { refreshHz: 120 });
    expect(p.windowMeta.refreshHz).toBe(120);
    expect(p.windowMeta.deadlineMs).toBe(8.3);
    // Basisfelder unverändert:
    expect(p.totalFrames).toBe(282961);
  });
});

describe("diffGfxinfo (Methode identisch zur window_()-Funktion der remeasure-Lane)", () => {
  it("differenziert die archivierten Fenster-Dumps korrekt", () => {
    const win = diffGfxinfo(parseGfxinfo(RAW_BEFORE), parseGfxinfo(RAW_AFTER));
    expect(win.diffFrames).toBe(1102); // 284063 - 282961
    expect(win.diffJanky).toBe(100); // 8821 - 8721
    expect(win.jankyPct).toBe(9.07); // 100/1102, 2 Dezimalen — Wert aus der Baseline
    expect(win.p95FrameMs).toBe(22);
  });

  it("liefert null jankyPct bei diffFrames <= 0 (kein Reset-Risiko)", () => {
    const p = parseGfxinfo(RAW_BEFORE);
    expect(diffGfxinfo(p, p).jankyPct).toBeNull();
    expect(diffGfxinfo(p, p).diffFrames).toBe(0);
  });

  it("trennt kumulativen (3.08 %) und Fenster-Janky (9.07 %)", () => {
    const before = parseGfxinfo(RAW_BEFORE);
    const after = parseGfxinfo(RAW_AFTER);
    expect(before.jankyPct).toBe(3.08);
    expect(after.jankyPct).toBe(3.11);
    expect(diffGfxinfo(before, after).jankyPct).toBe(9.07);
  });
});

describe("jankyDeadlineMs (8,3- vs. 16,7-ms-Deadline je Refresh-Rate)", () => {
  it("60-Hz-Panel: 16,7 ms (Janky-Kante der K3-Methode)", () => {
    expect(jankyDeadlineMs(60)).toBe(16.7);
  });
  it("120-Hz-Panel: 8,3 ms", () => {
    expect(jankyDeadlineMs(120)).toBe(8.3);
  });
  it("90-Hz-Panel: 11,1 ms", () => {
    expect(jankyDeadlineMs(90)).toBe(11.1);
  });
  it("ungültige Raten -> null", () => {
    expect(jankyDeadlineMs(0)).toBeNull();
    expect(jankyDeadlineMs(-60)).toBeNull();
    expect(jankyDeadlineMs(null)).toBeNull();
    expect(jankyDeadlineMs(Number.NaN)).toBeNull();
  });
});

describe("parseDumpsysRefreshRate (dumpsys display)", () => {
  it("erkennt gängige dumpsys-Schreibweisen", () => {
    expect(parseDumpsysRefreshRate("mRefreshRate=120")).toBe(120);
    expect(parseDumpsysRefreshRate("Refresh rate: 60.0 Hz")).toBe(60);
    expect(parseDumpsysRefreshRate("refresh rate : 90.0 Hz")).toBe(90);
  });

  it("Fallback: '<n> Hz' in einer refresh-Zeile", () => {
    expect(parseDumpsysRefreshRate("mode id=3 2400x1080@120.0, refresh=120.0")).toBe(120);
  });

  it("ohne Refresh-Angabe null", () => {
    expect(parseDumpsysRefreshRate("DisplayDeviceInfo{... density 440 ...}")).toBeNull();
    expect(parseDumpsysRefreshRate("")).toBeNull();
    expect(parseDumpsysRefreshRate(null)).toBeNull();
  });
});
