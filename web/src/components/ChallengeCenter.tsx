"use client";

import { useState } from "react";
import { Clock, Check, X, AlertCircle, Loader2 } from "lucide-react";
import { useArena } from "@/components/RealtimeArenaProvider";
import {
  DifficultyBadge,
  formatCountdown,
} from "@/components/DifficultyBadge";
import { BASE_RATING } from "@/lib/rating";

export function ChallengeCenter() {
  const {
    incomingChallenges,
    outgoingChallenges,
    nowMs,
    acceptChallenge,
    declineChallenge,
    cancelChallenge,
  } = useArena();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-primary">Challenges</h2>
        <span className="font-mono text-xs tabular-nums text-muted">
          2m TTL
        </span>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-sm text-verdict-wa">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{error}</span>
        </div>
      )}

      <div>
        <div className="mb-2.5 flex items-center justify-between font-mono text-xs uppercase tracking-wider text-muted">
          <span>Incoming</span>
          <span className="rounded bg-surface px-2 py-0.5 tabular-nums text-amber-accent">
            {incomingChallenges.length}
          </span>
        </div>

        <div className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-subtle bg-surface">
          {incomingChallenges.length === 0 ? (
            <div className="px-4 py-6 text-sm text-muted">
              No incoming challenges.
            </div>
          ) : (
            incomingChallenges.map((c) => {
              const name = c.challenger?.username ?? "player";
              const isBusy = busyId === c.id;
              return (
                <div key={c.id} className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 truncate">
                      <span className="truncate font-mono text-sm font-semibold text-primary">
                        @{name}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-muted">
                        {c.challenger?.rating ?? BASE_RATING}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-amber-accent sm:text-sm">
                      <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {formatCountdown(c.expires_at, nowMs)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.difficulties.map((d, i) => (
                      <DifficultyBadge key={i} difficulty={d} slot={i + 1} />
                    ))}
                    <span className="ml-auto font-mono text-xs tabular-nums text-muted">
                      {c.duration_minutes}m
                    </span>
                  </div>

                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setError(null);
                        setBusyId(c.id);
                        const res = await acceptChallenge(c.id);
                        if (res.error) setError(res.error);
                        setBusyId(null);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-2 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 sm:text-sm cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <Check className="h-4 w-4" strokeWidth={1.75} />
                      )}
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setError(null);
                        setBusyId(c.id);
                        const res = await declineChallenge(c.id);
                        if (res.error) setError(res.error);
                        setBusyId(null);
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa disabled:opacity-50 sm:text-sm cursor-pointer"
                    >
                      <X className="h-4 w-4" strokeWidth={1.75} />
                      Decline
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div>
        <div className="mb-2.5 flex items-center justify-between font-mono text-xs uppercase tracking-wider text-muted">
          <span>Sent</span>
          <span className="rounded bg-surface px-2 py-0.5 tabular-nums text-muted">
            {outgoingChallenges.length}
          </span>
        </div>

        <div className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-subtle bg-surface">
          {outgoingChallenges.length === 0 ? (
            <div className="px-4 py-6 text-sm text-muted">
              No outgoing invites.
            </div>
          ) : (
            outgoingChallenges.map((c) => {
              const name = c.opponent?.username ?? "opponent";
              const isBusy = busyId === c.id;
              return (
                <div key={c.id} className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-sm font-medium text-primary">
                      @{name}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-muted sm:text-sm">
                      <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                      {formatCountdown(c.expires_at, nowMs)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {c.difficulties.map((d, i) => (
                        <DifficultyBadge key={i} difficulty={d} slot={i + 1} />
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setError(null);
                        setBusyId(c.id);
                        const res = await cancelChallenge(c.id);
                        if (res.error) setError(res.error);
                        setBusyId(null);
                      }}
                      className="shrink-0 rounded-md border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa disabled:opacity-50 sm:text-sm cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
