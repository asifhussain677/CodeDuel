export type SoundCue =
  | "invite"
  | "matched"
  | "ac"
  | "warning"
  | "victory"
  | "defeat";

const SOUND_MUTE_KEY = "codeduel-sound-muted";
const SOUND_CHANGE_EVENT = "codeduel-sound-change";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtx) {
    if (audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioCtx = new Ctor();
    return audioCtx;
  } catch {
    return null;
  }
}

export function isSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SOUND_MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage errors in restricted contexts
  }
  window.dispatchEvent(new Event(SOUND_CHANGE_EVENT));
}

export function subscribeSoundMuted(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === SOUND_MUTE_KEY) onChange();
  };
  window.addEventListener(SOUND_CHANGE_EVENT, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(SOUND_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  durationSec: number,
  type: OscillatorType = "sine",
  peakGain = 0.055
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playSound(cue: SoundCue): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (cue) {
      case "invite":
        scheduleTone(ctx, 587.33, 0, 0.14, "sine", 0.05);
        scheduleTone(ctx, 880, 0.08, 0.18, "sine", 0.045);
        break;
      case "matched":
        scheduleTone(ctx, 523.25, 0, 0.12, "triangle", 0.06);
        scheduleTone(ctx, 659.25, 0.09, 0.12, "triangle", 0.06);
        scheduleTone(ctx, 783.99, 0.18, 0.22, "triangle", 0.06);
        break;
      case "ac":
        scheduleTone(ctx, 659.25, 0, 0.12, "sine", 0.055);
        scheduleTone(ctx, 987.77, 0.09, 0.22, "sine", 0.055);
        break;
      case "warning":
        scheduleTone(ctx, 440, 0, 0.12, "triangle", 0.045);
        scheduleTone(ctx, 440, 0.18, 0.12, "triangle", 0.045);
        break;
      case "victory":
        scheduleTone(ctx, 523.25, 0, 0.14, "sine", 0.055);
        scheduleTone(ctx, 659.25, 0.1, 0.14, "sine", 0.055);
        scheduleTone(ctx, 783.99, 0.2, 0.16, "sine", 0.055);
        scheduleTone(ctx, 1046.5, 0.31, 0.28, "sine", 0.06);
        break;
      case "defeat":
        scheduleTone(ctx, 392.0, 0, 0.16, "sine", 0.045);
        scheduleTone(ctx, 329.63, 0.14, 0.26, "sine", 0.045);
        break;
    }
  } catch {
    // Ignore Web Audio errors when autoplay is blocked before user gesture
  }
}
