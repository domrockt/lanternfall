/**
 * Requisiten-Set "Ruinen" (Skizze/Rezept, M11-world Vorbereitung).
 * Typen laut Briefing: Mauern, Zäune, Gräber. Modellbau = spätere Karte.
 */

import type { PropSet } from "./prop-set";

export const RUINS_SET: PropSet = {
  id: "ruins",
  label: "Ruinen (Mauern, Zäune, Gräber)",
  props: [
    {
      id: "ruin_wall",
      label: "Ruinen-Mauerstück",
      triangleBudget: 420,
      heightM: 1.8,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 6,
      placement: { maskOnly: "walkable", minSpacingM: 5, scaleJitter: [0.8, 1.2], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "box", sizeM: [2.4, 1.4, 0.4], offsetM: [0, 0.7, 0], colorRole: "mist (Stein)" },
          { shape: "box", sizeM: [0.8, 0.4, 0.4], offsetM: [1.4, 1.6, 0], colorRole: "mist (gebrochene Krone)" },
          { shape: "plane", sizeM: [2.2, 0.5, 0.5], offsetM: [0, 0.05, 0.1], colorRole: "mossDark (Rankenfuß)" },
        ],
        notes: "Krone ausgebrochen (2 Box-Stufen), Lücken später per Alpha-Test; Instanzen in Reihen drehen → Mauerzüge.",
      },
    },
    {
      id: "ruin_fence",
      label: "Verrosteter Zaun",
      triangleBudget: 200,
      heightM: 1.0,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 12,
      placement: { maskOnly: "walkable", minSpacingM: 2.5, scaleJitter: [0.9, 1.1], rotJitterDeg: 30 },
      forgeDraft: {
        parts: [
          { shape: "box", sizeM: [1.8, 0.06, 0.06], offsetM: [0, 0.9, 0], colorRole: "emberBrown (Latte)" },
          { shape: "box", sizeM: [1.8, 0.06, 0.06], offsetM: [0, 0.55, 0], colorRole: "emberBrown (Latte)" },
          { shape: "cylinder", sizeM: [0.07, 1.0, 0.07], offsetM: [-0.85, 0.5, 0], colorRole: "emberDark (Pfahl, schief)" },
          { shape: "cylinder", sizeM: [0.07, 1.0, 0.07], offsetM: [0.85, 0.5, 0], colorRole: "emberDark (Pfahl, schief)" },
        ],
        notes: "Zwei Latten + zwei schief eingeschlagene Pfähle; leicht verrostet, keine Kontur (Post-Kante genügt).",
      },
    },
    {
      id: "ruin_grave",
      label: "Grabstein",
      triangleBudget: 150,
      heightM: 0.8,
      castsShadow: true, // > 0,7 m — Grenzfall, absichtlich drüber (Schattenwurf gewünscht)
      texelDensity: 32,
      densityPerChunk: 9,
      placement: { maskOnly: "walkable", minSpacingM: 2.2, scaleJitter: [0.85, 1.15], rotJitterDeg: 25 },
      forgeDraft: {
        parts: [
          { shape: "box", sizeM: [0.5, 0.8, 0.12], offsetM: [0, 0.4, 0], colorRole: "paleMist (Stein, verwittert)" },
          { shape: "cylinder", sizeM: [0.25, 0.12, 0.12], offsetM: [0, 0.78, 0], colorRole: "paleMist (abgerundeter Kopf)" },
          { shape: "plane", sizeM: [0.7, 0.3, 0.5], offsetM: [0, 0.02, 0], colorRole: "mossDark (Erdschüttung)" },
        ],
        notes: "Leicht geneigt (5–10° Neigung per Instanz-Rotation), Umried-Gruppe über Dichte steuern.",
      },
    },
  ],
};
