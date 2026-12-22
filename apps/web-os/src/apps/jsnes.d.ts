// Minimal type declarations for jsnes@1.2.1 (2026-12-13).
// jsnes ships no TypeScript definitions, so EmulatorApp uses this small
// surface only: NES construction, ROM loading, controller input and the
// JSON save-state API (toJSON / fromJSON).
declare module "jsnes" {
  export interface NesOptions {
    onFrame?: (framebuffer24: number[]) => void;
    onAudioSample?: (left: number, right: number) => void;
    onStatusUpdate?: (status: string) => void;
    preferredFrameRate?: number;
    emulateSound?: boolean;
    sampleRate?: number;
  }

  export class NES {
    constructor(opts?: NesOptions);
    loadROM(data: string): void;
    reloadROM(): void;
    reset(): void;
    frame(): void;
    buttonDown(controller: number, button: number): void;
    buttonUp(controller: number, button: number): void;
    zapperMove(x: number, y: number): void;
    zapperFireDown(): void;
    zapperFireUp(): void;
    getFPS(): number | null;
    toJSON(): Record<string, unknown>;
    fromJSON(state: Record<string, unknown>): void;
  }

  export class Controller {
    static BUTTON_A: number;
    static BUTTON_B: number;
    static BUTTON_SELECT: number;
    static BUTTON_START: number;
    static BUTTON_UP: number;
    static BUTTON_DOWN: number;
    static BUTTON_LEFT: number;
    static BUTTON_RIGHT: number;
    buttonDown(button: number): void;
    buttonUp(button: number): void;
  }
}
