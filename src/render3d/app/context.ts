/** Typisierter gemeinsamer Zustand aller App-Module (Szene, Kamera, Renderer, Uhr, Profil). */
import type * as THREE from "three";
import type { Profile } from "./profile";
import type { RendererOptions } from "./shared";

export interface AppModule {
  readonly name: string;
  create(ctx: AppContext): { update?(dt: number): void; resize?(): void; dispose?(): void } | void;
}

export interface AppContext {
  readonly profile: Profile;
  readonly q: URLSearchParams;
  readonly options: RendererOptions;
  readonly anchor: { x: number; z: number };
  readonly canvas: HTMLCanvasElement;
  readonly canvas2: HTMLCanvasElement;
  readonly stage: HTMLDivElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly post: import("../post").PostPipeline;
  readonly clock: { last: number; rafId: number; bootReady: boolean; contextLost: boolean; appHidden: boolean };
  readonly profileTablet: boolean;
  // Module handles (late-bound, each module attaches its public surface).
  [key: string]: any;
}

export function createContext(base: Omit<AppContext, "profileTablet">): AppContext {
  return { ...base, profileTablet: base.profile.tablet } as AppContext;
}
