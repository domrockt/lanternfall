import type { WeaponDef, WeaponId } from "./types";

/** Alle 6 Waffen, je Stufe 1–8. In M1 ist `ember` implementiert, der Rest ist Datenbasis. */
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  ember: {
    id: "ember",
    name: "Glutfunke",
    behavior: "ember",
    description: "Zielsuchendes Feuerprojektil auf den nächsten Gegner.",
    maxLevel: 8,
    implemented: true,
    iconColor: 18,
    // m11-weapons-identity K2: Kurvenform = Tempo/Durchschlag (Feuerrate fällt 0,90→0,50,
    // Funken 1→4, Pierce 0→3). Jede Stufe ≥ +25 % DPS-Proxy (vorher +23–31 % bei den
    // "+Schaden"-Stufen). L8 unverändert (Korridor-Pin m10-mira-dps-corridor).
    levels: [
      { level: 1, damage: 10, cooldown: 0.90, count: 1, pierce: 0, speed: 190, knockback: 26, note: "1 Funke" },
      { level: 2, damage: 12, cooldown: 0.78, count: 1, pierce: 0, speed: 195, knockback: 27, note: "+Feuerrate" },
      { level: 3, damage: 14, cooldown: 0.72, count: 2, pierce: 0, speed: 200, knockback: 28, note: "+1 Funke" },
      { level: 4, damage: 16, cooldown: 0.68, count: 2, pierce: 1, speed: 205, knockback: 30, note: "Durchschlag 1" },
      { level: 5, damage: 19, cooldown: 0.60, count: 2, pierce: 1, speed: 210, knockback: 32, note: "+Schaden, +Tempo" },
      { level: 6, damage: 22, cooldown: 0.55, count: 3, pierce: 2, speed: 215, knockback: 34, note: "+1 Funke, Durchschlag 2" },
      { level: 7, damage: 25, cooldown: 0.50, count: 3, pierce: 2, speed: 220, knockback: 36, note: "Max-Tempo" },
      { level: 8, damage: 28, cooldown: 0.50, count: 4, pierce: 3, speed: 230, knockback: 40, note: "4 Funken, Durchschlag 3" },
    ],
  },
  flail: {
    id: "flail",
    name: "Kettenflegel",
    behavior: "flail",
    description: "Halbkreis-Schwung in Laufrichtung, starker Rückstoß.",
    maxLevel: 8,
    implemented: true,
    iconColor: 6,
    // m11-weapons-identity K2: Kurvenform = Fläche (Radius 56→94, +8/Stufe statt +4) plus
    // Schaden. L7 war die schwächste Stufe des Spiels (+19 %) — jetzt +22 %. L8 leicht
    // über Baseline (Proxy 180→206, +14 %): DPS-Anteil im Harness-Lauf 0,2–0,3 %, kein
    // Korridor-Risiko; Radius 94 macht die Fläche zur Signatur vor dem Zornpendel.
    levels: [
      { level: 1, damage: 19, cooldown: 1.10, radius: 56, knockback: 55, note: "Halbkreis" },
      { level: 2, damage: 23, cooldown: 1.06, radius: 60, knockback: 58 },
      { level: 3, damage: 27, cooldown: 0.98, radius: 66, knockback: 61, note: "+Fläche" },
      { level: 4, damage: 32, cooldown: 0.91, radius: 74, knockback: 64, note: "+Fläche" },
      { level: 5, damage: 38, cooldown: 0.85, radius: 78, count: 2, knockback: 68, note: "beidseitig" },
      { level: 6, damage: 44, cooldown: 0.80, radius: 82, count: 2, knockback: 72 },
      { level: 7, damage: 51, cooldown: 0.76, radius: 88, count: 2, knockback: 76, note: "+Fläche" },
      { level: 8, damage: 60, cooldown: 0.70, radius: 94, count: 2, knockback: 88, note: "Zornschwung" },
    ],
  },
  frost: {
    id: "frost",
    name: "Frostnova",
    behavior: "frost",
    description: "Puls um den Spieler, verlangsamt und friert kurz ein.",
    maxLevel: 8,
    implemented: true,
    iconColor: 8,
    // m11-weapons-identity K2: Kurvenform = Kontrolle (Slow +0,05/Stufe statt +0,03,
    // Freeze +0,1/Stufe statt +0,05, Radius +5–6/Stufe statt +4). Schaden/Rate wachsen
    // mit (jede Stufe ≥ +26 % DPS-Proxy). L8 slow 0,60/freeze 1,1 → Ewiger Winter
    // überbietet beides klar (0,65/1,2, K3).
    levels: [
      { level: 1, damage: 6, cooldown: 2.40, radius: 38, slow: 0.25, freeze: 0.3 },
      { level: 2, damage: 8, cooldown: 2.25, radius: 43, slow: 0.30, freeze: 0.4 },
      { level: 3, damage: 10, cooldown: 2.10, radius: 48, slow: 0.35, freeze: 0.5 },
      { level: 4, damage: 12, cooldown: 2.00, radius: 54, slow: 0.40, freeze: 0.6 },
      { level: 5, damage: 15, cooldown: 1.90, radius: 60, slow: 0.45, freeze: 0.7 },
      { level: 6, damage: 18, cooldown: 1.80, radius: 66, slow: 0.50, freeze: 0.8 },
      { level: 7, damage: 22, cooldown: 1.70, radius: 72, slow: 0.55, freeze: 0.9 },
      { level: 8, damage: 27, cooldown: 1.60, radius: 78, slow: 0.60, freeze: 1.1 },
    ],
  },
  thorn: {
    id: "thorn",
    name: "Dornensalve",
    behavior: "thorn",
    description: "Fächer aus Dornen in Blickrichtung.",
    maxLevel: 8,
    implemented: true,
    iconColor: 30,
    levels: [
      { level: 1, damage: 8, cooldown: 1.05, count: 3, pierce: 0, speed: 240, knockback: 12 },
      { level: 2, damage: 10, cooldown: 1.00, count: 3, pierce: 0, speed: 245, knockback: 13 },
      { level: 3, damage: 12, cooldown: 0.95, count: 4, pierce: 1, speed: 250, knockback: 14 },
      { level: 4, damage: 14, cooldown: 0.90, count: 4, pierce: 1, speed: 255, knockback: 15 },
      { level: 5, damage: 17, cooldown: 0.82, count: 5, pierce: 2, speed: 260, knockback: 16 },
      { level: 6, damage: 20, cooldown: 0.76, count: 5, pierce: 2, speed: 265, knockback: 17 },
      { level: 7, damage: 24, cooldown: 0.70, count: 6, pierce: 3, speed: 270, knockback: 18 },
      { level: 8, damage: 28, cooldown: 0.62, count: 7, pierce: 4, speed: 280, knockback: 20 },
    ],
  },
  storm: {
    id: "storm",
    name: "Sturmrune",
    behavior: "storm",
    description: "Blitzschläge auf Gegner im Bild, ab Stufe 4 Kettenblitz.",
    maxLevel: 8,
    implemented: true,
    iconColor: 21,
    levels: [
      { level: 1, damage: 16, cooldown: 2.20, count: 1, chain: 0 },
      { level: 2, damage: 19, cooldown: 2.10, count: 1, chain: 0 },
      { level: 3, damage: 22, cooldown: 2.00, count: 2, chain: 0 },
      { level: 4, damage: 26, cooldown: 1.90, count: 2, chain: 2 },
      { level: 5, damage: 31, cooldown: 1.80, count: 3, chain: 2 },
      { level: 6, damage: 36, cooldown: 1.70, count: 3, chain: 3 },
      { level: 7, damage: 42, cooldown: 1.60, count: 4, chain: 4 },
      { level: 8, damage: 50, cooldown: 1.45, count: 5, chain: 6 },
    ],
  },
  lantern: {
    id: "lantern",
    name: "Geisterlaterne",
    behavior: "lantern",
    description: "Kreisende Lichter um den Spieler.",
    maxLevel: 8,
    implemented: true,
    iconColor: 22,
    levels: [
      { level: 1, damage: 7, cooldown: 2.60, count: 1, radius: 34, duration: 2.4 },
      { level: 2, damage: 8, cooldown: 2.50, count: 1, radius: 36, duration: 2.7 },
      { level: 3, damage: 9, cooldown: 2.40, count: 2, radius: 38, duration: 3.0 },
      { level: 4, damage: 11, cooldown: 2.30, count: 2, radius: 40, duration: 3.3 },
      { level: 5, damage: 13, cooldown: 2.20, count: 3, radius: 43, duration: 3.6 },
      { level: 6, damage: 15, cooldown: 2.10, count: 3, radius: 46, duration: 4.0 },
      { level: 7, damage: 18, cooldown: 2.00, count: 4, radius: 49, duration: 4.4 },
      { level: 8, damage: 22, cooldown: 1.85, count: 5, radius: 52, duration: 5.0 },
    ],
  },
};
