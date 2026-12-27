/**
 * K390/K524: fruer Titel vor dem schweren App-Start. Der rAF-Aufruf liegt
 * hier, damit main.ts frei von requestAnimationFrame bleibt (K19/MENUES).
 */
export function starteFruehOderBoot(boot: () => void): void {
  const fruehTitel = typeof document !== "undefined" && !!document.querySelector?.("[data-lf-frueh]");
  if (fruehTitel && typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => { setTimeout(() => boot(), 400); });
  } else {
    boot();
  }
}
