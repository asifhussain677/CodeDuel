"use client";

import { useEffect, useRef, useState } from "react";
import { Swords, Clock, Check, X, AlertCircle, Loader2 } from "lucide-react";
import { useArena } from "@/components/RealtimeArenaProvider";
import {
  DifficultyBadge,
  formatCountdown,
} from "@/components/DifficultyBadge";
import { BASE_RATING } from "@/lib/rating";
import { playSound } from "@/lib/sound";

export function IncomingChallengePopup() {
  const {
    incomingChallenges,
    nowMs,
    acceptChallenge,
    declineChallenge,
  } = useArena();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const seenChallengeIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const currentIds = new Set(incomingChallenges.map((c) => c.id));
    if (seenChallengeIdsRef.current === null) {
      seenChallengeIdsRef.current = currentIds;
      return;
    }

    let hasNewInvite = false;
    for (const id of currentIds) {
      if (!seenChallengeIdsRef.current.has(id)) {
        hasNewInvite = true;
        break;
      }
    }
    seenChallengeIdsRef.current = currentIds;

    if (hasNewInvite) {
      playSound("invite");
    }
  }, [incomingChallenges]);

  if (incomingChallenges.length === 0) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0">
      {incomingChallenges.map((challenge) => {
        const isBusy = busyId === challenge.id;
        const challengerName = challenge.challenger?.username ?? "player";

        return (
          <div
            key={challenge.id}
            className="rounded-lg border border-border-strong bg-surface p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Swords
                  className="h-3.5 w-3.5 text-amber-accent"
                  strokeWidth={1.75}
                />
                <span className="font-mono text-xs font-semibold text-primary">
                  @{challengerName}
                </span>
                <span className="font-mono text-xs tabular-nums text-muted">
                  ({challenge.challenger?.rating ?? BASE_RATING})
                </span>
              </div>

              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-amber-accent">
                <Clock className="h-3 w-3" strokeWidth={1.75} />
                {formatCountdown(challenge.expires_at, nowMs)}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {challenge.difficulties.map((diff, i) => (
                <DifficultyBadge key={i} difficulty={diff} slot={i + 1} />
              ))}
              <span className="ml-auto font-mono text-[11px] tabular-nums text-muted">
                {challenge.duration_minutes}m
              </span>
            </div>

            {actionError && (
              <div className="mt-2.5 flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-2 text-xs text-verdict-wa">
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{actionError}</span>
              </div>
            )}

            <div className="mt-3 flex items-center gap-2 border-t border-border-subtle pt-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setActionError(null);
                  setBusyId(challenge.id);
                  const res = await acceptChallenge(challenge.id);
                  if (res.error) setActionError(res.error);
                  setBusyId(null);
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
              >
                {isBusy ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    strokeWidth={1.75}
                  />
                ) : (
                  <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                Accept
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setActionError(null);
                  setBusyId(challenge.id);
                  const res = await declineChallenge(challenge.id);
                  if (res.error) setActionError(res.error);
                  setBusyId(null);
                }}
                className="flex items-center justify-center gap-1 rounded-md border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa disabled:opacity-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                Decline
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
