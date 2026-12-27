/**
 * TABLET K553: Ladebild mit echtem Fortschritt und weichem Uebergang ins Titelbild.
 * Nutzt die vorhandenen DOM-Elemente aus index.html (#lf-loading, -fill, -step,
 * -pct) und ergaenzt nur die Blende (Opacity-Transition) per eigenem Stil.
 */
let stilInstalliert = false;

function installiereStil(): void {
  if (stilInstalliert || typeof document === "undefined") return;
  stilInstalliert = true;
  const s = document.createElement("style");
  s.id = "lf-ladebild-blende";
  s.textContent = "#lf-loading{transition:opacity .10s ease!important;}#lf-loading .fill{transition:width .08s linear!important;}";
  document.head.appendChild(s);
}

function el(id: string): HTMLElement | null {
  return typeof document !== "undefined" ? document.getElementById(id) : null;
}

export function ladeBildZeige(): void {
  if (typeof document === "undefined") return;
  installiereStil();
  const l = el("lf-loading");
  if (l) {
    l.style.display = "flex";
    l.style.opacity = "1";
  }
}

export function ladeBildSetze(p: number, step?: string): void {
  if (typeof document === "undefined") return;
  const v = Math.max(0, Math.min(1, Number.isFinite(p) ? p : 0));
  const fill = el("lf-loading-fill");
  const pct = el("lf-loading-pct");
  const st = el("lf-loading-step");
  if (fill) fill.style.width = `${Math.round(v * 100)}%`;
  if (pct) pct.textContent = `${Math.round(v * 100)} %`;
  if (st && step) st.textContent = step;
}

/** Weicher Uebergang ins Titelbild; danach aus dem Baum nehmen (display none). */
export function ladeBildBlendeAus(ms = 120): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  installiereStil();
  const l = el("lf-loading");
  if (!l) return Promise.resolve();
  ladeBildSetze(1, "Fertig");
  l.style.opacity = "0";
  return new Promise((resolve) => {
    setTimeout(() => {
      if (l.style.opacity === "0") l.style.display = "none";
      resolve();
    }, Math.max(0, ms) + 20);
  });
}

export function ladeBildWeg(): void {
  const l = el("lf-loading");
  if (l) { l.style.display = "none"; l.style.opacity = "0"; }
}

/** Anteil bereits geladener Titel-Dateien aus den Resource-Timings (echter Fortschritt). */
export function titelDateiAnteil(muster: string[]): number {
  if (typeof performance === "undefined" || muster.length === 0) return 0;
  try {
    const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    let fertig = 0;
    for (const m of muster) {
      const hit = res.some((r) => r.name.includes(m) && r.responseEnd > 0);
      if (hit) fertig++;
    }
    return fertig / muster.length;
  } catch {
    return 0;
  }
}
