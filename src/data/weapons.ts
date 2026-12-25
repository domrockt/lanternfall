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
      { level: 1, damage: 18, cooldown: 0.90, count: 1, pierce: 0, speed: 190, knockback: 26, note: "1 Funke" },
      { level: 2, damage: 22, cooldown: 0.78, count: 1, pierce: 0, speed: 195, knockback: 27, note: "+Schaden, +Feuerrate" },
      { level: 3, damage: 14, cooldown: 0.72, count: 2, pierce: 0, speed: 200, knockback: 28, note: "+1 Funke" },
      { level: 4, damage: 16, cooldown: 0.68, count: 2, pierce: 1, speed: 205, knockback: 30, note: "Durchschlag 1" },
      { level: 5, damage: 19, cooldown: 0.60, count: 2, pierce: 1, speed: 210, knockback: 32, note: "+Schaden, +Tempo" },
      { level: 6, damage: 20, cooldown: 0.62, count: 3, pierce: 2, speed: 215, knockback: 34, note: "+1 Funke, Durchschlag 2" },
      { level: 7, damage: 21, cooldown: 0.60, count: 3, pierce: 2, speed: 220, knockback: 36, note: "Max-Tempo" },
      { level: 8, damage: 22, cooldown: 0.62, count: 4, pierce: 3, speed: 230, knockback: 40, note: "4 Funken, Durchschlag 3" },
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
      { level: 1, damage: 16, cooldown: 2.30, radius: 38, slow: 0.25, freeze: 0.3 },
      { level: 2, damage: 20, cooldown: 2.15, radius: 43, slow: 0.30, freeze: 0.4 },
      { level: 3, damage: 25, cooldown: 2.00, radius: 48, slow: 0.35, freeze: 0.5 },
      { level: 4, damage: 31, cooldown: 1.90, radius: 54, slow: 0.40, freeze: 0.6 },
      { level: 5, damage: 38, cooldown: 1.80, radius: 60, slow: 0.45, freeze: 0.7 },
      { level: 6, damage: 46, cooldown: 1.70, radius: 66, slow: 0.50, freeze: 0.8 },
      { level: 7, damage: 56, cooldown: 1.55, radius: 72, slow: 0.55, freeze: 0.9 },
      { level: 8, damage: 92, cooldown: 1.25, radius: 78, slow: 0.60, freeze: 1.1 },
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
    // m11-weapons-identity K3: Kurvenform = Fächer-Dichte (count 3→7) + Durchschlag
    // (0→4). "+Schaden"-Stufen (2/4/6) von +23–31 % auf +26–30 % gehoben und mit
    // Tempo (cooldown −0,13/−0,12/−0,06) gekoppelt. L8 unverändert (Korridor-Pin).
    levels: [
      { level: 1, damage: 12, cooldown: 1.05, count: 3, pierce: 0, speed: 240, knockback: 12 },
      { level: 2, damage: 14, cooldown: 0.92, count: 3, pierce: 0, speed: 245, knockback: 13, note: "+Tempo" },
      { level: 3, damage: 17, cooldown: 0.85, count: 4, pierce: 1, speed: 250, knockback: 14, note: "+1 Dorn, Durchschlag 1" },
      { level: 4, damage: 20, cooldown: 0.78, count: 4, pierce: 1, speed: 255, knockback: 15, note: "+Schaden, +Tempo" },
      { level: 5, damage: 24, cooldown: 0.70, count: 5, pierce: 2, speed: 260, knockback: 16, note: "+1 Dorn, Durchschlag 2" },
      { level: 6, damage: 29, cooldown: 0.64, count: 5, pierce: 2, speed: 265, knockback: 17, note: "+Schaden, +Tempo" },
      { level: 7, damage: 34, cooldown: 0.58, count: 6, pierce: 3, speed: 272, knockback: 18, note: "+1 Dorn, Durchschlag 3" },
      { level: 8, damage: 34, cooldown: 0.58, count: 7, pierce: 4, speed: 280, knockback: 20, note: "7 Dornen, Durchschlag 4" },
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
    // m11-weapons-identity K3: Kurvenform = Kette (0→6) + Trefferzahl (1→5). Die
    // "+Schaden"-Stufe L2 (+24 %) wird über Tempo (2,10→1,95) auf +27 % gehoben;
    // L5 bekommt den ersten Ketten-Sprung (2→3, +65 %), L6 den Blitz-Sprung
    // (2→3 Siege, +83 %), L7 vier Siege (Kette 4, +119 %). L8 unverändert
    // (Korridor-Pin).
    // K27 (GAME.md-Regelaenderung): Blitz trifft im Umkreis 2,0 m. Einzelschaden
    // gegenueber v1 auf ~0,62 gesenkt, damit die Gesamtstaerke im Balance-Band
    // bleibt (Flaeche trifft mehrere Ziele, Einzelziel-DPS bleibt >= 0,5x Median).
    // K110 (M63): EIN Faktor, Feuerfrequenz der Sturmrune (Abklingzeit x1,2),
    // bringt den 3-Seed-Bot wieder in das 10-%-Band (Kills -1,52 % statt -18,12 %)
    // und fullrun-seed3 vor 1900 s; 2,0-m-Flaeche und Einzelschaden bleiben.
    levels: [
      { level: 1, damage: 10, cooldown: 2.64, count: 1, chain: 0 },
      { level: 2, damage: 11, cooldown: 2.34, count: 1, chain: 0, note: "+Tempo" },
      { level: 3, damage: 13, cooldown: 2.16, count: 2, chain: 0, note: "+1 Blitz" },
      { level: 4, damage: 15, cooldown: 2.04, count: 2, chain: 2, note: "Kettenblitz 2" },
      { level: 5, damage: 17, cooldown: 1.92, count: 2, chain: 3, note: "Kette 3" },
      { level: 6, damage: 20, cooldown: 1.80, count: 3, chain: 3, note: "+1 Blitz" },
      { level: 7, damage: 26, cooldown: 1.80, count: 4, chain: 4, note: "+1 Blitz, Kette 4" },
      { level: 8, damage: 24, cooldown: 1.86, count: 5, chain: 6, note: "5 Blitze, Kette 6" },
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
    // m11-weapons-identity K3: Kurvenform = Orbit (Radius 34→62, +4/Stufe) + Dauer
    // (+0,4 s/Stufe) + Lichter (1→5). Vorher war Radius+Dauer quasi flach (+3/+0,3);
    // jede Stufe hat jetzt einen sichtbaren Orbit-Sprung. L8 leicht über Baseline
    // (Proxy 119→126, +6 %; DPS-Anteil im Harness ≤ 0,3 %) — Radius 62 hält den
    // Abstand zu Seelenleuchtfeuer (Rad 64) knapp, Signatur bleibt XP-Magnet+Brand.
    levels: [
      { level: 1, damage: 12, cooldown: 2.40, count: 1, radius: 34, duration: 2.4 },
      { level: 2, damage: 14, cooldown: 2.25, count: 1, radius: 38, duration: 2.8, note: "+Orbit" },
      { level: 3, damage: 16, cooldown: 2.15, count: 2, radius: 42, duration: 3.2, note: "+1 Licht" },
      { level: 4, damage: 19, cooldown: 2.05, count: 2, radius: 46, duration: 3.6, note: "+Orbit" },
      { level: 5, damage: 22, cooldown: 1.95, count: 3, radius: 50, duration: 4.0, note: "+1 Licht" },
      { level: 6, damage: 26, cooldown: 1.85, count: 3, radius: 54, duration: 4.4, note: "+Orbit" },
      { level: 7, damage: 30, cooldown: 1.75, count: 4, radius: 58, duration: 4.8, note: "+1 Licht" },
      { level: 8, damage: 44, cooldown: 1.65, count: 5, radius: 62, duration: 5.2, note: "5 Lichter, weiter Orbit" },
    ],
  },
};
