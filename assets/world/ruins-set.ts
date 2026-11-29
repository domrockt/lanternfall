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
    // Lane m11-render3d-ruinen-bind (K2): 6 neue Ruinen-Rezepte aus der Asset-Schmiede
    // (Lane m11-assets-ruinen-props-r2, art-director-Abnahme in deren Lane-Doku K4).
    // Höhen/Spec = r2-Lane-Doku K5; tris-Messungen in ~/games/.evidence/m11-assets-ruinen-props-r2/belege.json.
    {
      id: "ruin_column",
      label: "Geborstene Säule",
      triangleBudget: 1500,
      heightM: 3.4,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 3,
      placement: { maskOnly: "walkable", minSpacingM: 5, scaleJitter: [0.85, 1.15], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "cylinder", sizeM: [0.6, 2.8, 0.6], offsetM: [0, 1.6, 0], colorRole: "mist (kannelierter Schaft)" },
          { shape: "box", sizeM: [0.9, 0.4, 0.9], offsetM: [0, 0.2, 0], colorRole: "mist (Basissockel)" },
        ],
        notes: "Echte Schmiede-GLB: ruinen-saeule-geborsten (20261129-073449-…-5ba0, 1476 Tris). Skizze historisch.",
      },
    },
    {
      id: "ruin_chapel_wall",
      label: "Kapellenwand mit Fenster",
      triangleBudget: 1500,
      heightM: 3.6,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 3,
      placement: { maskOnly: "walkable", minSpacingM: 5, scaleJitter: [0.85, 1.15], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "box", sizeM: [3.2, 3.4, 0.4], offsetM: [0, 1.7, 0], colorRole: "mist (Wand)" },
          { shape: "box", sizeM: [0.7, 1.6, 0.5], offsetM: [0, 2.2, 0], colorRole: "mist (spitzbogiges Fenster, Durchbruch)" },
        ],
        notes: "Echte Schmiede-GLB: ruinen-kapellenwand (20261129-073449-…-dfe7, 1450 Tris). Gebrochene Oberkante.",
      },
    },
    {
      id: "ruin_statue",
      label: "Verwitterte Heiligenfigur",
      triangleBudget: 1500,
      heightM: 2.6,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 3,
      placement: { maskOnly: "walkable", minSpacingM: 4, scaleJitter: [0.85, 1.15], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "cylinder", sizeM: [0.5, 1.8, 0.4], offsetM: [0, 1.2, 0], colorRole: "paleMist (Kapuzenrobe)" },
          { shape: "sphere", sizeM: [0.3, 0.3, 0.3], offsetM: [0, 2.3, 0], colorRole: "paleMist (verwittertes Gesicht)" },
        ],
        notes: "Echte Schmiede-GLB: ruinen-statue (20261129-073449-…-2311, 1195 Tris). Abgebrochener Unterarm.",
      },
    },
    {
      id: "ruin_well",
      label: "Ruinen-Brunnen",
      triangleBudget: 1500,
      heightM: 1.4,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 4,
      placement: { maskOnly: "walkable", minSpacingM: 5, scaleJitter: [0.9, 1.1], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "cylinder", sizeM: [1.6, 1.0, 1.6], offsetM: [0, 0.5, 0], colorRole: "mist (Mauerungs-Kessel)" },
          { shape: "cylinder", sizeM: [1.0, 0.1, 1.0], offsetM: [0, 1.01, 0], colorRole: "emberDark (dunkler Schacht)" },
          { shape: "box", sizeM: [0.12, 1.4, 0.12], offsetM: [0, 0.7, 0.7], colorRole: "emberBrown (Stützpfosten mit Holzbalken)" },
        ],
        notes: "Echte Schmiede-GLB: ruinen-brunnen (20261129-080617-…-bbe5, 1434 Tris). Textur-Patch folgt (Mesh-Repair-Job).",
      },
    },
    {
      id: "ruin_stairs",
      label: "Treppenstufen-Rest",
      triangleBudget: 1500,
      heightM: 1.6,
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 3,
      placement: { maskOnly: "walkable", minSpacingM: 5, scaleJitter: [0.9, 1.1], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "box", sizeM: [1.6, 0.32, 0.5], offsetM: [0, 0.16, 0], colorRole: "mist (Stufe 1)" },
          { shape: "box", sizeM: [1.6, 0.32, 0.5], offsetM: [0, 0.48, -0.5], colorRole: "mist (Stufe 2)" },
          { shape: "box", sizeM: [1.6, 0.32, 0.5], offsetM: [0, 0.8, -1.0], colorRole: "mist (Stufe 3)" },
          { shape: "box", sizeM: [1.6, 0.32, 0.5], offsetM: [0, 1.12, -1.5], colorRole: "mist (Landung, gebrochenes Ende)" },
        ],
        notes: "Echte Schmiede-GLB: ruinen-treppe (20261129-073449-…-b898, 1470 Tris). 5 Stufen + Landung.",
      },
    },
    {
      id: "ruin_fallen_arch",
      label: "Gestürzter Bogen",
      triangleBudget: 1500,
      heightM: 1.2, // liegend — Gesamthöhe über Boden
      castsShadow: true, // > 0,7 m
      texelDensity: 32,
      densityPerChunk: 3,
      placement: { maskOnly: "walkable", minSpacingM: 5, scaleJitter: [0.9, 1.1], rotJitterDeg: 360 },
      forgeDraft: {
        parts: [
          { shape: "cylinder", sizeM: [0.4, 1.8, 0.4], offsetM: [-0.7, 0.4, 0], colorRole: "mist (Pfeilerstummel)" },
          { shape: "cylinder", sizeM: [0.4, 1.8, 0.4], offsetM: [0.7, 0.4, 0], colorRole: "mist (Pfeilerstummel)" },
          { shape: "box", sizeM: [1.8, 0.5, 0.5], offsetM: [0, 0.7, 0], colorRole: "mist (liegender Rundbogen, gebrochenes Ende)" },
        ],
        notes: "Echte Schmiede-GLB: ruinen-bogen-gestuerzt (20261129-080617-…-2427, 1453 Tris). Mesh-Repair folgt.",
      },
    },
  ],
};
