/**
 * Requisiten-Set "Moor" (Skizze/Rezept, M11-world Vorbereitung).
 * Typen laut Briefing: Steine, Pilze, Büsche. Modellbau = spätere Karte.
 */

import type { PropSet } from "./prop-set";

export const MOOR_SET: PropSet = {
  id: "moor",
  label: "Moor (Steine, Pilze, Büsche)",
  props: [
    {
      id: "moor_stone",
      label: "Moorstein",
      triangleBudget: 180,
      heightM: 0.9,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 14,
      placement: { maskOnly: "walkable", minSpacingM: 3, scaleJitter: [0.7, 1.4], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "sphere", sizeM: [0.9, 0.6, 0.8], offsetM: [0, 0.25, 0], colorRole: "fog (Steingrau)" },
          { shape: "plane", sizeM: [0.5, 0.05, 0.4], offsetM: [0.1, 0.5, 0.05], colorRole: "marsh (Moosfläche)" },
        ],
        notes: "Unregelmäßiger Findling, oben Moosfleck; Basis im Boden versenken.",
      },
    },
    {
      id: "moor_mushroom",
      label: "Giftpilz",
      triangleBudget: 120,
      heightM: 0.35,
      castsShadow: false, // ≤ 0,7 m
      texelDensity: 32,
      densityPerChunk: 22,
      placement: { maskOnly: "walkable", minSpacingM: 1.5, scaleJitter: [0.6, 1.3], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "cylinder", sizeM: [0.08, 0.25, 0.08], offsetM: [0, 0.125, 0], colorRole: "boneLight (Stiel)" },
          { shape: "sphere", sizeM: [0.3, 0.16, 0.3], offsetM: [0, 0.3, 0], colorRole: "crimson (Hut, Emissive-Punkte)" },
        ],
        notes: "Hut mit 2–3 Glutpunkten (Emissive-Maske), kleine Gruppe von 1–3 über Instanz-Skalierung.",
      },
    },
    {
      id: "moor_bush",
      label: "Moorbusch",
      triangleBudget: 260,
      heightM: 1.1,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 10,
      placement: { maskOnly: "walkable", minSpacingM: 4, scaleJitter: [0.8, 1.3], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "sphere", sizeM: [1.1, 0.7, 1.0], offsetM: [0, 0.45, 0], colorRole: "mossDark (Laub)" },
          { shape: "cylinder", sizeM: [0.12, 0.3, 0.12], offsetM: [0, 0.15, 0], colorRole: "emberDark (Astbasis)" },
        ],
        notes: "Drei überlappende Kugellappen statt einer Kugel, unten dunkler; Alpha-Test-Blätter später.",
      },
    },
  ],
};
