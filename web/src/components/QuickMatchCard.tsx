"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Swords, X, Zap } from "lucide-react";
import { engineFetch } from "@/lib/engine";
import { playSound } from "@/lib/sound";
import { useArena } from "@/components/RealtimeArenaProvider";

type PresetKey = "standard" | "blitz" | "grinder";

interface QueuedCounts {
  standard: number;
  blitz: number;
  grinder: number;
  total: number;
}

type MatchmakingStatusPayload =
  | {
      status: "idle";
      queuedByPreset: QueuedCounts;
    }
  | {
      status: "queued";
      preset: PresetKey;
      waitMs: number;
      queuedByPreset: QueuedCounts;
    }
  | {
      status: "matched";
      matchId: string;
      opponentUsername: string;
      preset: PresetKey;
    };

const PRESET_CARDS: Array<{
  key: PresetKey;
  label: string;
  spec: string;
}> = [
  { key: "standard", label: "Standard", spec: "E/M/H · 45m" },
  { key: "blitz", label: "Blitz", spec: "E/E/E · 15m" },
  { key: "grinder", label: "Grinder", spec: "M/M/H · 45m" },
];

function formatWaitClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function getEloBandLabel(waitMs: number): string {
  if (waitMs < 20_000) return "±200 Elo";
  if (waitMs < 45_000) return "±400 Elo";
  return "Any Elo";
}

export function QuickMatchCard() {
  const router = useRouter();
  const { currentUser } = useArena();
  const isVerified = Boolean(currentUser?.leetcode_verified);

  const [preset, setPreset] = useState<PresetKey>("standard");
  const [searching, setSearching] = useState(false);
  const [joining, setJoining] = useState(false);
  const [matchedOpponent, setMatchedOpponent] = useState<string | null>(null);
  const [waitMs, setWaitMs] = useState(0);
  const [counts, setCounts] = useState<QueuedCounts>({
    standard: 0,
    blitz: 0,
    grinder: 0,
    total: 0,
  });
  const [error, setError] = useState<string | null>(null);

  const searchingRef = useRef(false);
  const matchedRef = useRef(false);

  useEffect(() => {
    searchingRef.current = searching;
  }, [searching]);

  // Fetch initial matchmaking status / queued counts once verified
  useEffect(() => {
    if (!isVerified) return;
    let cancelled = false;

    async function loadInitialStatus() {
      const res = await engineFetch<MatchmakingStatusPayload>(
        "/api/matchmaking/status",
        { requireAuth: true }
      );
      if (cancelled || !res.ok || !res.data) return;

      if (res.data.status === "matched") {
        // Do not auto-redirect on initial Arena mount (e.g. after returning from a duel)
        void engineFetch("/api/matchmaking/leave", {
          method: "POST",
          requireAuth: true,
        });
        return;
      }

      setCounts(res.data.queuedByPreset);
      if (res.data.status === "queued") {
        setPreset(res.data.preset);
        setWaitMs(res.data.waitMs);
        setSearching(true);
      }
    }

    void loadInitialStatus();
    return () => {
      cancelled = true;
    };
  }, [isVerified]);

  // Smooth local wait clock + 2.5s server polling while searching
  useEffect(() => {
    if (!searching) return;

    const tick = setInterval(() => {
      setWaitMs((prev) => prev + 1000);
    }, 1000);

    const poll = setInterval(async () => {
      const res = await engineFetch<MatchmakingStatusPayload>(
        "/api/matchmaking/status",
        { requireAuth: true }
      );
      if (!res.ok || !res.data) return;

      if (res.data.status === "matched") {
        matchedRef.current = true;
        setSearching(false);
        setMatchedOpponent(res.data.opponentUsername);
        playSound("matched");
        router.push(`/duel/${res.data.matchId}`);
        return;
      }

      setCounts(res.data.queuedByPreset);
      if (res.data.status === "queued") {
        setWaitMs(res.data.waitMs);
      } else {
        setSearching(false);
      }
    }, 2500);

    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [searching, router]);

  // Leave queue cleanly if user navigates away while searching
  useEffect(() => {
    return () => {
      if (searchingRef.current && !matchedRef.current) {
        void engineFetch("/api/matchmaking/leave", {
          method: "POST",
          requireAuth: true,
        });
      }
    };
  }, []);

  async function handleJoin() {
    if (!isVerified || joining) return;
    setError(null);
    setJoining(true);
    try {
      const res = await engineFetch<MatchmakingStatusPayload>(
        "/api/matchmaking/join",
        {
          method: "POST",
          body: { preset },
          requireAuth: true,
        }
      );

      if (!res.ok || !res.data) {
        setError(res.error ?? "Failed to start Quick Match.");
        return;
      }

      if (res.data.status === "matched") {
        matchedRef.current = true;
        setSearching(false);
        setMatchedOpponent(res.data.opponentUsername);
        playSound("matched");
        router.push(`/duel/${res.data.matchId}`);
        return;
      }

      setCounts(res.data.queuedByPreset);
      if (res.data.status === "queued") {
        setWaitMs(res.data.waitMs);
        setSearching(true);
      }
    } finally {
      setJoining(false);
    }
  }

  async function handleCancel() {
    setSearching(false);
    setWaitMs(0);
    setError(null);
    const res = await engineFetch<MatchmakingStatusPayload>(
      "/api/matchmaking/leave",
      {
        method: "POST",
        requireAuth: true,
      }
    );
    if (res.ok && res.data && "queuedByPreset" in res.data) {
      setCounts(res.data.queuedByPreset);
    }
  }

  return (
    <section className="rounded-lg border border-border-subtle bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-amber-accent" strokeWidth={1.75} />
          <h2 className="text-base font-semibold text-primary">Quick Match</h2>
        </div>
        {counts.total > 0 && (
          <span className="font-mono text-xs tabular-nums text-muted">
            {counts.total} in queue
          </span>
        )}
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 px-3 py-2.5 text-xs text-verdict-wa sm:text-sm">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{error}</span>
        </div>
      )}

      {matchedOpponent ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-verdict-ac/40 bg-verdict-ac/10 px-4 py-3 font-mono text-sm text-verdict-ac">
          <span className="flex items-center gap-2 font-semibold">
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            Matched with @{matchedOpponent} — opening duel room...
          </span>
        </div>
      ) : searching ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-md border border-amber-accent/40 bg-canvas px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-3 font-mono text-sm">
            <Loader2
              className="h-4 w-4 animate-spin text-amber-accent"
              strokeWidth={1.75}
            />
            <span className="font-semibold text-primary">
              Searching {PRESET_CARDS.find((p) => p.key === preset)?.label}
            </span>
            <span className="rounded bg-surface px-2 py-0.5 text-xs tabular-nums text-amber-accent">
              {getEloBandLabel(waitMs)}
            </span>
            <span className="tabular-nums text-muted">
              {formatWaitClock(waitMs)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa sm:text-sm cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid flex-1 grid-cols-3 gap-2">
            {PRESET_CARDS.map((card) => {
              const active = preset === card.key;
              const qCount = counts[card.key];
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setPreset(card.key)}
                  className={`rounded-md border px-3 py-2 text-left transition-colors duration-150 cursor-pointer ${
                    active
                      ? "border-amber-accent bg-elevated"
                      : "border-border-subtle bg-canvas hover:border-border-strong hover:bg-elevated/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-sm font-medium ${
                        active ? "text-amber-accent" : "text-primary"
                      }`}
                    >
                      {card.label}
                    </span>
                    {qCount > 0 && (
                      <span className="font-mono text-[11px] tabular-nums text-verdict-ac">
                        {qCount}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-muted">
                    {card.spec}
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!isVerified || joining}
            onClick={handleJoin}
            title={
              !isVerified
                ? "Verify your LeetCode handle first"
                : "Find a ranked opponent automatically"
            }
            className="inline-flex items-center justify-center gap-2 rounded-md bg-accent px-5 py-3 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted/60 sm:shrink-0 cursor-pointer"
          >
            {joining ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Swords className="h-4 w-4" strokeWidth={1.75} />
            )}
            {joining ? "Joining..." : "Find Match"}
          </button>
        </div>
      )}
    </section>
  );
}
