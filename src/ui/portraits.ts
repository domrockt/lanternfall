/**
 * Halbfiguren-Portraits fuer die Charakterwahl (gerenderte Bilder unter
 * src/ui/art/<id>.png; Fallback auf das jeweils vorhandene Bild).
 */
// @ts-ignore — Vite-Makro (ohne vite/client-Typen)
const ART = import.meta.glob("./art/*.jpg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

export function portraitUrl(id: string): string {
  return ART[`./art/${id}.jpg`] ?? ART["./art/mira.jpg"] ?? "";
}

export function hasPortrait(id: string): boolean {
  return Boolean(ART[`./art/${id}.jpg`]);
}

/** Portraits frueh anstossen, damit die Charakterwahl nie leer aufblitzt. */
export function preloadPortraits(): void {
  if (typeof Image === "undefined") return;
  for (const id of ["mira", "kael"]) {
    const url = portraitUrl(id);
    if (url) { const img = new Image(); img.src = url; }
  }
}
