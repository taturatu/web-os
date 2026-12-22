// Minimal type declarations for three@0.170.0 (2026-12-13).
// three ships no TypeScript definitions and @types/three is not installed,
// so Model3dApp uses this small surface only: scene graph, renderer,
// lights, bounding boxes, animation mixer, GLTF loading and orbit controls.
declare module "three" {
  export class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x?: number, y?: number, z?: number);
    set(x: number, y: number, z: number): this;
    copy(v: Vector3): this;
  }

  export class Color {
    constructor(color?: string | number | Color);
    set(color: string | number | Color): this;
  }

  export class Object3D {
    position: Vector3;
    scale: Vector3;
    visible: boolean;
    children: Object3D[];
    add(...objects: Object3D[]): this;
    remove(...objects: Object3D[]): this;
    traverse(callback: (object: Object3D) => void): void;
  }

  export class Group extends Object3D {}
  export class Scene extends Object3D {
    background: Color | null;
  }

  export class Camera extends Object3D {}
  export class PerspectiveCamera extends Camera {
    fov: number;
    aspect: number;
    near: number;
    far: number;
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
    updateProjectionMatrix(): void;
  }

  export class BufferAttribute {
    count: number;
  }

  export class BufferGeometry {
    attributes: Record<string, BufferAttribute | undefined>;
    index: BufferAttribute | null;
    dispose(): void;
  }

  export class Material {
    wireframe?: boolean;
    transparent?: boolean;
    opacity?: number;
    dispose(): void;
  }

  export class GridHelper extends Object3D {
    geometry: BufferGeometry;
    material: Material | Material[];
    constructor(
      size?: number,
      divisions?: number,
      colorCenterLine?: string | number | Color,
      colorGrid?: string | number | Color,
    );
  }

  export class Mesh extends Object3D {
    isMesh: true;
    geometry: BufferGeometry;
    material: Material | Material[];
  }

  export class Light extends Object3D {
    intensity: number;
  }
  export class AmbientLight extends Light {
    constructor(color?: string | number, intensity?: number);
  }
  export class DirectionalLight extends Light {
    constructor(color?: string | number, intensity?: number);
  }

  export class Box3 {
    min: Vector3;
    max: Vector3;
    constructor();
    setFromObject(object: Object3D): this;
    getSize(target: Vector3): Vector3;
    getCenter(target: Vector3): Vector3;
    isEmpty(): boolean;
  }

  export class AnimationClip {
    name: string;
    duration: number;
  }

  export class AnimationAction {
    paused: boolean;
    play(): this;
    stop(): this;
    reset(): this;
  }

  export class AnimationMixer {
    timeScale: number;
    constructor(root: Object3D);
    clipAction(clip: AnimationClip): AnimationAction;
    update(deltaTime: number): void;
    stopAllAction(): void;
  }

  export class Clock {
    constructor();
    getDelta(): number;
  }

  export interface WebGLRendererParameters {
    canvas?: HTMLCanvasElement;
    antialias?: boolean;
    preserveDrawingBuffer?: boolean;
    alpha?: boolean;
  }

  export class WebGLRenderer {
    domElement: HTMLCanvasElement;
    constructor(parameters?: WebGLRendererParameters);
    setSize(width: number, height: number, updateStyle?: boolean): void;
    setPixelRatio(ratio: number): void;
    render(scene: Scene, camera: PerspectiveCamera): void;
    dispose(): void;
    forceContextLoss(): void;
  }
}

declare module "three/addons/loaders/GLTFLoader.js" {
  import type { AnimationClip, Group } from "three";

  export interface GLTF {
    scene: Group;
    animations: AnimationClip[];
  }

  export class GLTFLoader {
    constructor();
    loadAsync(url: string): Promise<GLTF>;
  }
}

declare module "three/addons/controls/OrbitControls.js" {
  import type { Camera, Vector3 } from "three";

  export class OrbitControls {
    constructor(camera: Camera, domElement: HTMLElement);
    target: Vector3;
    autoRotate: boolean;
    autoRotateSpeed: number;
    enableDamping: boolean;
    dampingFactor: number;
    enablePan: boolean;
    update(): void;
    dispose(): void;
  }
}
