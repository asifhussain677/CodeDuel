"use client";

import { useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import {
  isSoundMuted,
  playSound,
  setSoundMuted,
  subscribeSoundMuted,
} from "@/lib/sound";

export function SoundToggle() {
  const muted = useSyncExternalStore(
    subscribeSoundMuted,
    isSoundMuted,
    () => false
  );

  function handleToggle() {
    const nextMuted = !muted;
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      playSound("invite");
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
      title={muted ? "Unmute sound cues" : "Mute sound cues"}
      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle bg-surface text-muted transition-colors duration-150 hover:border-border-strong hover:bg-elevated hover:text-primary cursor-pointer"
    >
      {muted ? (
        <VolumeX className="h-4 w-4" strokeWidth={1.75} />
      ) : (
        <Volume2 className="h-4 w-4" strokeWidth={1.75} />
      )}
    </button>
  );
}
