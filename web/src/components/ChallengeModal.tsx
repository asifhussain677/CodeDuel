"use client";

import { useEffect, useState } from "react";
import { X, Swords, Clock, Loader2, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useArena } from "@/components/RealtimeArenaProvider";
import { Avatar } from "@/components/Avatar";
import { calculateMaxPoints } from "@/lib/scoring";
import type { Difficulty, Profile } from "@/types/database";

const DIFFICULTIES: Difficulty[] = ["Easy", "Medium", "Hard"];
const DURATIONS = [15, 30, 45, 60];

const PRESETS: {
  label: string;
  difficulties: [Difficulty, Difficulty, Difficulty];
  duration: number;
}[] = [
  { label: "Standard", difficulties: ["Easy", "Medium", "Hard"], duration: 45 },
  { label: "Blitz", difficulties: ["Easy", "Easy", "Easy"], duration: 15 },
  { label: "Grinder", difficulties: ["Medium", "Medium", "Hard"], duration: 45 },
  { label: "Boss", difficulties: ["Hard", "Hard", "Hard"], duration: 60 },
];

export function ChallengeModal({
  opponent,
  onClose,
}: {
  opponent: Profile;
  onClose: () => void;
}) {
  const { currentUser, refreshChallenges } = useArena();
  const [slots, setSlots] = useState<[Difficulty, Difficulty, Difficulty]>([
    "Easy",
    "Medium",
    "Hard",
  ]);
  const [duration, setDuration] = useState<number>(45);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalPoints = calculateMaxPoints(slots);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function updateSlot(index: 0 | 1 | 2, value: Difficulty) {
    setSlots((prev) => {
      const next: [Difficulty, Difficulty, Difficulty] = [...prev];
      next[index] = value;
      return next;
    });
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    setError(null);
    setSubmitting(true);

    try {
      const supabase = createClient();

      const { error: insertError } = await supabase.from("challenges").insert({
        challenger_id: currentUser.id,
        opponent_id: opponent.id,
        difficulties: slots,
        duration_minutes: duration,
        status: "pending",
      });

      if (insertError) {
        setError(insertError.message);
        return;
      }

      await refreshChallenges();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send challenge."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="challenge-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-xl rounded-lg border border-border-strong bg-surface">
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <div className="flex items-center gap-3">
            <Avatar
              username={opponent.username}
              avatarUrl={opponent.avatar_url}
              size="md"
            />
            <div>
              <h2
                id="challenge-modal-title"
                className="font-mono text-base font-semibold text-primary"
              >
                Challenge @{opponent.username}
              </h2>
              <p className="font-mono text-xs tabular-nums text-muted">
                {opponent.rating} Elo · {opponent.wins}W-{opponent.losses}L
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-muted transition-colors duration-150 hover:bg-elevated hover:text-primary cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-4 flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-sm text-verdict-wa">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.75}
            />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSend} className="divide-y divide-border-subtle">
          <div className="px-5 py-4">
            <div className="mb-2.5 text-xs font-medium text-muted">
              Presets
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PRESETS.map((preset) => {
                const isPresetActive =
                  preset.duration === duration &&
                  preset.difficulties[0] === slots[0] &&
                  preset.difficulties[1] === slots[1] &&
                  preset.difficulties[2] === slots[2];
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setSlots(preset.difficulties);
                      setDuration(preset.duration);
                    }}
                    className={`rounded-md border px-3 py-2 text-left transition-colors duration-150 cursor-pointer ${
                      isPresetActive
                        ? "border-amber-accent bg-elevated"
                        : "border-border-subtle bg-canvas hover:border-border-strong hover:bg-elevated"
                    }`}
                  >
                    <div
                      className={`text-sm font-medium ${
                        isPresetActive ? "text-amber-accent" : "text-primary"
                      }`}
                    >
                      {preset.label}
                    </div>
                    <div className="mt-0.5 font-mono text-xs tabular-nums text-muted">
                      {preset.difficulties.map((d) => d[0]).join("/")} ·{" "}
                      {preset.duration}m
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span className="font-medium text-muted">Problem slots</span>
              <span className="font-mono font-semibold tabular-nums text-amber-accent">
                Max {totalPoints} pts
              </span>
            </div>

            <div className="divide-y divide-border-subtle rounded-md border border-border-subtle bg-canvas">
              {([0, 1, 2] as const).map((idx) => (
                <div
                  key={idx}
                  className="flex h-12 items-center justify-between px-3.5"
                >
                  <span className="font-mono text-sm font-medium text-primary">
                    Q{idx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {DIFFICULTIES.map((diff) => {
                      const active = slots[idx] === diff;
                      return (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => updateSlot(idx, diff)}
                          className={`rounded-md border px-3 py-1 font-mono text-xs transition-colors duration-150 cursor-pointer ${
                            active
                              ? "border-amber-accent bg-elevated font-semibold text-amber-accent"
                              : "border-border-subtle bg-surface text-muted hover:border-border-strong hover:text-primary"
                          }`}
                        >
                          {diff}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="px-5 py-4">
            <label className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-muted">
              <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
              Time limit
            </label>
            <div className="grid grid-cols-4 gap-2">
              {DURATIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDuration(mins)}
                  className={`rounded-md border py-2 font-mono text-sm tabular-nums transition-colors duration-150 cursor-pointer ${
                    duration === mins
                      ? "border-amber-accent bg-elevated font-semibold text-amber-accent"
                      : "border-border-subtle bg-canvas text-muted hover:border-border-strong hover:text-primary"
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 px-5 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border-subtle bg-canvas px-4 py-2 text-sm font-medium text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2
                  className="h-4 w-4 animate-spin"
                  strokeWidth={1.75}
                />
              ) : (
                <Swords className="h-4 w-4" strokeWidth={1.75} />
              )}
              {submitting ? "Sending..." : "Send challenge"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
