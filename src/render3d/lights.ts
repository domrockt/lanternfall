/**
 * Lichter + Nebel für den HD-2D-Spike (Leitfaden §6.2).
 *
 * - Mond: gerichtet, kühl, wirft Schatten (nur Requisiten/Gelände, 1024²-Map, §10)
 * - Laterne am Spieler: Punktlicht, warm, Radius = Gameplay-Lesbarkeit
 * - Nebel: Distanznebel im Material (billig), Farbe aus der Palette
 * Alle Farben aus src/palette.ts.
 */
import * as THREE from "three";
import { PAL } from "../palette";

const MOON_BOUNDS = 28; // Shadow-Kamera ±28 m um den Spieler

export class LightsRig {
  readonly moon: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly lantern: THREE.PointLight;
  private readonly moonTarget = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    // Umgebungslicht: kühle Nachthimmel-/Boden-Basis
    this.hemi = new THREE.HemisphereLight(PAL[4], PAL[2], 0.8); // nightSlate / night
    scene.add(this.hemi);

    // Mond: kühl (paleMist), Schatten 1024², nur Requisiten/Gelände casten
    this.moon = new THREE.DirectionalLight(PAL[9], 1.2);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(1024, 1024);
    this.moon.shadow.camera.left = -MOON_BOUNDS;
    this.moon.shadow.camera.right = MOON_BOUNDS;
    this.moon.shadow.camera.top = MOON_BOUNDS;
    this.moon.shadow.camera.bottom = -MOON_BOUNDS;
    this.moon.shadow.camera.near = 1;
    this.moon.shadow.camera.far = 90;
    this.moon.shadow.bias = -0.002;
    this.moon.shadow.normalBias = 0.02;
    // WICHTIG: Ortho-Grenzen wirken erst nach updateProjectionMatrix()
    // (LightShadow.updateMatrices tut das NICHT — sonst Default ±5 m).
    this.moon.shadow.camera.updateProjectionMatrix();
    scene.add(this.moon);
    scene.add(this.moonTarget);
    this.moon.target = this.moonTarget;

    // Laterne am Spieler: warm (lantern), kein Schatten (Budget §10)
    this.lantern = new THREE.PointLight(PAL[21], 2.4, 14, 1.8);
    this.lantern.castShadow = false;
    scene.add(this.lantern);

    // Distanznebel im Material + Hintergrund aus derselben Palettenfarbe
    scene.fog = new THREE.Fog(PAL[3], 16, 52); // nightMid
    scene.background = new THREE.Color(PAL[1]); // nightDeep (über dem Nebel-Horizont)
  }

  /** Folgt dem Spieler (Laterne exakt, Mond-Frame mitverschieben gegen Shadow-Swimming). */
  update(px: number, pz: number, t: number): void {
    this.lantern.position.set(px, 1.7, pz);
    this.lantern.intensity = 2.4 + Math.sin(t * 7) * 0.12; // Flacker-Frequency der Laterne

    this.moonTarget.position.set(px, 0, pz);
    // Mond steht fest nordwestlich hoch; Frame wandert mit (±28 m Umfeld)
    this.moon.position.set(px - 14, 34, pz - 10);
  }
}
