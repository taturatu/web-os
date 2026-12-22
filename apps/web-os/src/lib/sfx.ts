import { getSettings, updateSettings, useOsSettings } from "./settings";

/**
 * System sound effects (Wave 6): tiny Web Audio synth blips — no
 * audio files, no network. One shared AudioContext, created lazily
 * on the first sound (browsers require a user gesture before audio
 * can start; calls made before any gesture simply stay silent and
 * the context resumes on later calls).
 *
 * The on/off switch is OsSettings.sfxEnabled (default on). It is
 * exposed in the theme-pack section of the 壁紙スタジオ app and
 * travels inside theme packs (lib/themePack).
 */

export type SfxName =
  | "boot"
  | "notify"
  | "error"
  | "trash"
  | "windowOpen"
  | "windowClose"
  | "click";

interface Tone {
  freq: number;
  /** Seconds after the sound's start. */
  at: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  /** Optional pitch glide target (Hz) reached by the tone's end. */
  glideTo?: number;
}

const SOUNDS: Record<SfxName, Tone[]> = {
  // Two rising notes — a friendly power-on chime.
  boot: [
    { freq: 523.25, at: 0, dur: 0.14, type: "sine" },
    { freq: 783.99, at: 0.11, dur: 0.22, type: "sine" },
  ],
  // Short double blip for an incoming notification.
  notify: [
    { freq: 880, at: 0, dur: 0.09, type: "sine", gain: 0.8 },
    { freq: 1174.66, at: 0.08, dur: 0.14, type: "sine", gain: 0.8 },
  ],
  // Low descending buzz for errors.
  error: [
    { freq: 220, at: 0, dur: 0.16, type: "square", gain: 0.45, glideTo: 164.81 },
    { freq: 164.81, at: 0.14, dur: 0.2, type: "square", gain: 0.45 },
  ],
  // Paper-crumple-ish sweep down for emptying the trash.
  trash: [
    { freq: 740, at: 0, dur: 0.1, type: "triangle", glideTo: 320 },
    { freq: 420, at: 0.07, dur: 0.12, type: "triangle", glideTo: 140 },
    { freq: 180, at: 0.16, dur: 0.14, type: "sine", gain: 0.7 },
  ],
  windowOpen: [{ freq: 659.25, at: 0, dur: 0.08, type: "sine", gain: 0.55 }],
  windowClose: [{ freq: 440, at: 0, dur: 0.08, type: "sine", gain: 0.55, glideTo: 349.23 }],
  click: [{ freq: 1200, at: 0, dur: 0.03, type: "sine", gain: 0.35 }],
};

let ctx: AudioContext | null = null;

function audioContext(): AudioContext | null {
  try {
    if (!ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
}

export function sfxEnabled(): boolean {
  try {
    return getSettings().sfxEnabled !== false;
  } catch {
    return true;
  }
}

export function setSfxEnabled(on: boolean): void {
  updateSettings({ sfxEnabled: on });
  if (on) playSfx("click");
}

/** React hook form of the switch (re-renders with OsSettings). */
export function useSfxEnabled(): boolean {
  const settings = useOsSettings();
  return settings.sfxEnabled !== false;
}

/** Play one named system sound. Silent no-op when disabled,
 *  unsupported, or blocked before the first user gesture. */
export function playSfx(name: SfxName): void {
  if (!sfxEnabled()) return;
  const ac = audioContext();
  if (!ac || ac.state !== "running") return;
  const tones = SOUNDS[name];
  if (!tones) return;
  try {
    const master = ac.createGain();
    master.gain.value = 0.16;
    master.connect(ac.destination);
    const t0 = ac.currentTime + 0.01;
    for (const tone of tones) {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = tone.type ?? "sine";
      const start = t0 + tone.at;
      osc.frequency.setValueAtTime(tone.freq, start);
      if (tone.glideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, tone.glideTo), start + tone.dur);
      }
      const peak = tone.gain ?? 1;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + tone.dur);
      osc.connect(g);
      g.connect(master);
      osc.start(start);
      osc.stop(start + tone.dur + 0.03);
    }
  } catch {
    /* audio unavailable — sounds are decorative only */
  }
}
