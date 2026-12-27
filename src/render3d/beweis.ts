/**
 * STRUKTUR K337: Beweis-Zaehler der DARSTELLUNG (nicht der Simulation).
 *
 * Gezaehlt wird an der Stelle, an der der Renderer den Clip / das Geschoss
 * wirklich abspielt:
 * - Figure3DLayer / FigureBoss3DLayer: Angriffs-, Treffer- und Todesclip
 * - EnemyShotsVfxLayer: gezeichnete Gegner-/Boss-Geschosse
 * - FigureHero3DLayer: Wurf-/Treffer-/Todesclip der Heldin
 *
 * Nur im echten Lauf aktiv (setBeweisAktiv(source.kind === "sim")); die
 * Testbuehne zaehlt nicht. Die Zaehler sind heisse Pfad-frei: Inkremente
 * passieren nur beim Clipwechsel (selten), Kosten << 0,05 ms je Bild.
 */
import { ENEMY_LIST, BOSSES } from "../data";

export interface GegnerBeweis {
  angriffClipGestartet: number;
  angriffTraf: number;
  trefferClip: number;
  todClip: number;
  geschossGezeichnet: number;
}

export interface HeldinBeweis {
  wurfClip: number;
  trefferClip: number;
  todClip: number;
}

export interface BeweisStand {
  gegner: Record<string, GegnerBeweis>;
  heldin: HeldinBeweis;
  bau?: string;
  maengel?: string[];
}

declare const __LF_BUILD__: string;

/** Bauzeichen der Fassung (Commit-Kurzform + Build-Zeit aus vite define). */
export function bauZeichen(): string {
  try {
    return typeof __LF_BUILD__ === "string" && __LF_BUILD__ ? __LF_BUILD__ : "dev";
  } catch {
    return "dev";
  }
}

type GegnerFeld = keyof GegnerBeweis;

const leer = (): GegnerBeweis => ({
  angriffClipGestartet: 0, angriffTraf: 0, trefferClip: 0, todClip: 0, geschossGezeichnet: 0,
});

let aktiv = false;
const gegner: Record<string, GegnerBeweis> = Object.create(null);
const heldin: HeldinBeweis = { wurfClip: 0, trefferClip: 0, todClip: 0 };
const ownerIds: (string | null)[] = [];
for (const e of ENEMY_LIST) ownerIds.push(e.id);
for (const b of BOSSES) ownerIds.push(b.id);

export function setBeweisAktiv(v: boolean): void {
  aktiv = v === true;
}

export function beweisAktiv(): boolean {
  return aktiv;
}

function eintrag(id: string): GegnerBeweis {
  let e = gegner[id];
  if (!e) { e = leer(); gegner[id] = e; }
  return e;
}

export function zaehleGegner(id: string | null | undefined, feld: GegnerFeld): void {
  if (!aktiv || !id) return;
  eintrag(id)[feld]++;
}

/** Zaehlt ein wirklich gezeichnetes Geschoss fuer einen Gegner-/Boss-Slot. */
export function zaehleGeschoss(owner: number, anzahl = 1): void {
  if (!aktiv || anzahl <= 0) return;
  let code = -1;
  if (owner >= 0) code = owner;
  else if (owner <= -2) code = ENEMY_LIST.length + (-owner - 2);
  if (code < 0 || code >= ownerIds.length) return;
  const id = ownerIds[code];
  if (!id) return;
  eintrag(id).geschossGezeichnet += anzahl;
}

export function zaehleHeldin(feld: keyof HeldinBeweis): void {
  if (!aktiv) return;
  heldin[feld]++;
}

export function beweisStand(): BeweisStand {
  const g: Record<string, GegnerBeweis> = {};
  for (const id of ownerIds) if (id) g[id] = { ...(gegner[id] ?? leer()) };
  return { gegner: g, heldin: { ...heldin } };
}

export function beweisReset(): void {
  for (const k of Object.keys(gegner)) delete gegner[k];
  heldin.wurfClip = 0;
  heldin.trefferClip = 0;
  heldin.todClip = 0;
}
