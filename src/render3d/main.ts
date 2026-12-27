/**
 * Lanternfall v3 Renderer-Entry: nur Start und Modulreihenfolge.
 * Die Bereiche liegen in ./app/* (je Modul create(ctx) -> { update, resize?, dispose? });
 * gemeinsamer Zustand ist AppContext (Szene, Kamera, Renderer, Uhr, Profil).
 * Details und Uebergabe-Tabelle: docs/v3/MODULKARTE.md.
 */
import "../laden/frueh";
import { bootBrowser, setBrowserStarter, startApp } from "./app/boot";
import { starteFruehOderBoot } from "./app/fruehTitel";
import * as cameraSetup from "./app/cameraSetup";
import * as lighting from "./app/lighting";
import * as hud from "./app/hud";
import * as resolution from "./app/resolution";
import * as world from "./app/world";
import * as figures from "./app/figures";
import * as effects from "./app/effects";
import * as input from "./app/input";
import * as k487Lod from "./app/k487Lod";
import type { RendererOptions } from "./app/shared";

export * from "./app/profile";
export * from "./app/shared";

/** Sichtbare Aufbaureihenfolge der Bereiche (Szene/Kamera vor Welt/Figuren/Effekten). */
export const APP_MODULES = [
  cameraSetup,
  lighting,
  hud,
  resolution,
  world,
  figures,
  effects,
  input,
  k487Lod,
];

export function createRenderer(options: RendererOptions = {}): void {
  startApp(options, APP_MODULES);
}

if (typeof window !== "undefined") {
  setBrowserStarter((options) => startApp(options, APP_MODULES));
  starteFruehOderBoot(bootBrowser);
}
