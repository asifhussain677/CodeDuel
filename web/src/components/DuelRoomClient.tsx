"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ExternalLink,
  Flag,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { engineFetch } from "@/lib/engine";
import { formatCountdown, formatSolveElapsed } from "@/lib/scoring";
import { Avatar } from "@/components/Avatar";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import type { Match, MatchSolve, Profile } from "@/types/database";

interface DuelRoomClientProps {
  initialMatch: Match;
  initialSolves: MatchSolve[];
  player1: Profile;
  player2: Profile;
  currentUserId: string;
  initialServerNow: string;
}

interface MatchStatePayload {
  match: Match;
  solves: MatchSolve[];
  serverNow: string;
}

function mergeSolves(
  existing: MatchSolve[],
  incoming: MatchSolve[]
): MatchSolve[] {
  const byId = new Map<string, MatchSolve>();
  for (const s of existing) byId.set(s.id, s);
  for (const s of incoming) byId.set(s.id, s);
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(a.solved_at) - Date.parse(b.solved_at)
  );
}

function formatDelta(
  before: number,
  after: number | null
): {
  text: string;
  className: string;
} | null {
  if (after === null) return null;
  const delta = after - before;
  if (delta > 0) {
    return { text: `+${delta}`, className: "text-verdict-ac" };
  }
  if (delta < 0) {
    return { text: `${delta}`, className: "text-verdict-wa" };
  }
  return { text: "0", className: "text-muted" };
}

const END_REASON_LABELS: Record<NonNullable<Match["end_reason"]>, string> = {
  all_solved: "All 3 solved",
  timeout: "Time expired",
  forfeit: "Forfeit",
  cancelled: "Cancelled",
};

export function DuelRoomClient({
  initialMatch,
  initialSolves,
  player1,
  player2,
  currentUserId,
  initialServerNow,
}: DuelRoomClientProps) {
  const router = useRouter();
  const [match, setMatch] = useState<Match>(initialMatch);
  const [solves, setSolves] = useState<MatchSolve[]>(initialSolves);
  const [serverNowMs, setServerNowMs] = useState<number>(() =>
    Date.parse(initialServerNow)
  );
  const clockOffsetRef = useRef<number>(0);
  const timeoutSyncTriggeredRef = useRef(false);

  const [polling, setPolling] = useState(false);
  const [pollCooldownUntil, setPollCooldownUntil] = useState(0);
  const [forfeitConfirming, setForfeitConfirming] = useState(false);
  const [forfeiting, setForfeiting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isParticipant =
    currentUserId === player1.id || currentUserId === player2.id;

  useEffect(() => {
    clockOffsetRef.current = Date.parse(initialServerNow) - Date.now();
  }, [initialServerNow]);

  useEffect(() => {
    if (match.status !== "active" && pollCooldownUntil <= 0) {
      return;
    }

    const interval = setInterval(() => {
      const nextNow = Date.now() + clockOffsetRef.current;
      setServerNowMs(nextNow);
      if (pollCooldownUntil > 0 && nextNow >= pollCooldownUntil) {
        setPollCooldownUntil(0);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [match.status, pollCooldownUntil]);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    async function syncFromEngine() {
      const res = await engineFetch<MatchStatePayload>(
        `/api/matches/${encodeURIComponent(initialMatch.id)}`
      );
      if (!cancelled && res.ok && res.data) {
        clockOffsetRef.current = Date.parse(res.data.serverNow) - Date.now();
        setServerNowMs(Date.parse(res.data.serverNow));
        setMatch(res.data.match);
        setSolves((prev) => mergeSolves(prev, res.data!.solves));
      }
    }

    void syncFromEngine();

    const channel = supabase
      .channel(`duel-room:${initialMatch.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "matches",
          filter: `id=eq.${initialMatch.id}`,
        },
        (payload) => {
          const updated = payload.new as Match;
          setMatch(updated);
          if (updated.status === "completed") {
            router.refresh();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "match_solves",
          filter: `match_id=eq.${initialMatch.id}`,
        },
        (payload) => {
          const added = payload.new as MatchSolve;
          setSolves((prev) => mergeSolves(prev, [added]));
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [initialMatch.id, router]);

  const endsAtMs = Date.parse(match.ends_at);
  useEffect(() => {
    if (
      match.status !== "active" ||
      serverNowMs < endsAtMs ||
      timeoutSyncTriggeredRef.current
    ) {
      return;
    }

    timeoutSyncTriggeredRef.current = true;
    const timer = setTimeout(async () => {
      const res = await engineFetch<MatchStatePayload>(
        `/api/matches/${encodeURIComponent(match.id)}`
      );
      if (res.ok && res.data) {
        setMatch(res.data.match);
        setSolves((prev) => mergeSolves(prev, res.data!.solves));
        if (res.data.match.status === "completed") {
          router.refresh();
        }
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [match.id, match.status, endsAtMs, serverNowMs, router]);

  const solveLookup = useMemo(() => {
    const map = new Map<string, MatchSolve>();
    for (const s of solves) {
      map.set(`${s.user_id}:${s.problem_slug}`, s);
    }
    return map;
  }, [solves]);

  const remainingMs = Math.max(0, endsAtMs - serverNowMs);
  const clockClass =
    match.status !== "active"
      ? "text-muted"
      : remainingMs <= 60_000
      ? "text-verdict-wa"
      : remainingMs <= 5 * 60_000
      ? "text-amber-accent"
      : "text-primary";

  const cooldownSec = Math.max(
    0,
    Math.ceil((pollCooldownUntil - serverNowMs) / 1000)
  );

  async function handleManualPoll() {
    setActionError(null);
    setPolling(true);
    try {
      const res = await engineFetch<
        MatchStatePayload & { retryAfterMs?: number }
      >(`/api/matches/${encodeURIComponent(match.id)}/poll`, {
        method: "POST",
        requireAuth: true,
      });

      if (!res.ok || !res.data) {
        if (res.status === 429 && res.data?.retryAfterMs) {
          setPollCooldownUntil(
            Date.now() + clockOffsetRef.current + res.data.retryAfterMs
          );
        }
        setActionError(res.error ?? "Failed to poll LeetCode submissions.");
        return;
      }

      const syncedNow = Date.parse(res.data.serverNow);
      clockOffsetRef.current = syncedNow - Date.now();
      setServerNowMs(syncedNow);
      setMatch(res.data.match);
      setSolves((prev) => mergeSolves(prev, res.data!.solves));
      setPollCooldownUntil(syncedNow + 5000);
      if (res.data.match.status === "completed") {
        router.refresh();
      }
    } finally {
      setPolling(false);
    }
  }

  async function handleForfeit() {
    setActionError(null);
    setForfeiting(true);
    try {
      const res = await engineFetch<{ match: Match }>(
        `/api/matches/${encodeURIComponent(match.id)}/forfeit`,
        {
          method: "POST",
          requireAuth: true,
        }
      );

      if (!res.ok || !res.data) {
        setActionError(res.error ?? "Failed to forfeit match.");
        return;
      }

      setMatch(res.data.match);
      setForfeitConfirming(false);
      router.refresh();
    } finally {
      setForfeiting(false);
    }
  }

  const p1Delta = formatDelta(
    match.player1_rating_before,
    match.player1_rating_after
  );
  const p2Delta = formatDelta(
    match.player2_rating_before,
    match.player2_rating_after
  );

  const opponentId = currentUserId === player1.id ? player2.id : player1.id;
  const opponentHasScored =
    (currentUserId === player1.id ? match.player2_score : match.player1_score) >
      0 || solves.some((s) => s.user_id === opponentId);
  const startedAtMs = Date.parse(match.started_at);
  const isCurrentForfeitUnrated =
    !opponentHasScored &&
    (solves.length === 0 ||
      (Number.isFinite(startedAtMs) && serverNowMs - startedAtMs <= 2 * 60 * 1000));

  const endReasonLabel =
    match.end_reason === "forfeit"
      ? match.player1_rating_after === match.player1_rating_before &&
        match.player2_rating_after === match.player2_rating_before
        ? "Forfeit · Unrated"
        : "Forfeit"
      : match.end_reason
      ? END_REASON_LABELS[match.end_reason]
      : null;

  let verdictTitle = "Match Complete";
  let verdictClass = "text-primary";
  if (match.status === "completed") {
    if (match.is_draw) {
      verdictTitle = "Draw";
      verdictClass = "text-muted";
    } else if (isParticipant) {
      if (match.winner_id === currentUserId) {
        verdictTitle = "Victory";
        verdictClass = "text-verdict-ac";
      } else {
        verdictTitle = "Defeat";
        verdictClass = "text-verdict-wa";
      }
    } else {
      const winnerName =
        match.winner_id === player1.id ? player1.username : player2.username;
      verdictTitle = `@${winnerName} won`;
      verdictClass = "text-verdict-ac";
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
          <span className="font-semibold text-primary">
            DUEL #{match.id.slice(0, 8)}
          </span>
          <span className="text-muted">·</span>
          <span className="tabular-nums text-muted">
            {match.duration_minutes}m
          </span>
          <span className="text-muted">·</span>
          {match.status === "active" ? (
            <span className="font-semibold text-amber-accent">LIVE</span>
          ) : match.status === "completed" ? (
            <span className="font-semibold text-verdict-ac">COMPLETED</span>
          ) : (
            <span className="font-semibold text-muted">CANCELLED</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`font-mono text-2xl font-semibold tabular-nums ${clockClass}`}
          >
            {match.status === "active"
              ? formatCountdown(match.ends_at, serverNowMs)
              : "0:00"}
          </div>

          {match.status === "active" && isParticipant && (
            <div className="flex items-center gap-2 border-l border-border-subtle pl-3">
              <button
                type="button"
                disabled={polling || cooldownSec > 0}
                onClick={handleManualPoll}
                className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-primary transition-colors duration-150 hover:bg-elevated disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${polling ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                />
                {polling
                  ? "Checking..."
                  : cooldownSec > 0
                  ? `Wait ${cooldownSec}s`
                  : "Check now"}
              </button>

              {forfeitConfirming ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={forfeiting}
                    onClick={handleForfeit}
                    className="inline-flex items-center gap-1 rounded-md bg-verdict-wa px-2.5 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-verdict-wa/90 disabled:opacity-50 cursor-pointer"
                  >
                    {forfeiting && (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        strokeWidth={1.75}
                      />
                    )}
                    {isCurrentForfeitUnrated
                      ? "Confirm forfeit (unrated)"
                      : "Confirm forfeit (rated)"}
                  </button>
                  <button
                    type="button"
                    disabled={forfeiting}
                    onClick={() => setForfeitConfirming(false)}
                    className="rounded-md border border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-medium text-muted transition-colors duration-150 hover:text-primary cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setForfeitConfirming(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Forfeit
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {actionError && (
        <div className="flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-xs text-verdict-wa">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{actionError}</span>
        </div>
      )}

      {match.status === "completed" && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border-strong bg-surface px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <span className={`text-sm font-semibold ${verdictClass}`}>
              {verdictTitle}
            </span>
            {endReasonLabel && (
              <>
                <span className="text-muted">·</span>
                <span className="text-muted">{endReasonLabel}</span>
              </>
            )}
            <span className="text-muted">·</span>
            <span className="tabular-nums text-primary">
              @{player1.username} {match.player1_score} - {match.player2_score} @{player2.username}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/profile"
              className="rounded-md border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-medium text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary"
            >
              Match history
            </Link>
            <Link
              href="/dashboard"
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
            >
              Back to Arena
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <PlayerHeaderCell
          profile={player1}
          score={match.player1_score}
          ratingBefore={match.player1_rating_before}
          ratingAfter={match.player1_rating_after}
          delta={p1Delta}
          isSelf={currentUserId === player1.id}
          isWinner={match.status === "completed" && match.winner_id === player1.id}
        />
        <PlayerHeaderCell
          profile={player2}
          score={match.player2_score}
          ratingBefore={match.player2_rating_before}
          ratingAfter={match.player2_rating_after}
          delta={p2Delta}
          isSelf={currentUserId === player2.id}
          isWinner={match.status === "completed" && match.winner_id === player2.id}
        />
      </div>

      <div className="rounded-lg border border-border-subtle bg-surface">
        <div className="hidden h-9 grid-cols-12 items-center border-b border-border-subtle px-4 font-mono text-[11px] uppercase tracking-wider text-muted sm:grid">
          <div className="col-span-5">Problem</div>
          <div className="col-span-2">Difficulty</div>
          <div className="col-span-1 text-right">Pts</div>
          <div className="col-span-2 truncate text-right">
            @{player1.username}
          </div>
          <div className="col-span-2 truncate text-right">
            @{player2.username}
          </div>
        </div>

        <div className="divide-y divide-border-subtle">
          {match.problems.map((problem) => {
            const p1Solve = solveLookup.get(
              `${player1.id}:${problem.title_slug}`
            );
            const p2Solve = solveLookup.get(
              `${player2.id}:${problem.title_slug}`
            );

            return (
              <div
                key={problem.title_slug}
                className="grid min-h-[52px] grid-cols-12 items-center gap-2 px-4 py-2.5 transition-colors duration-150 hover:bg-elevated/50"
              >
                <div className="col-span-12 flex min-w-0 items-center gap-2.5 sm:col-span-5">
                  <span className="font-mono text-xs text-muted">
                    Q{problem.slot}
                  </span>
                  <a
                    href={problem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-primary hover:text-amber-accent hover:underline"
                  >
                    <span className="truncate">{problem.title}</span>
                    <ExternalLink
                      className="h-3.5 w-3.5 shrink-0 text-muted"
                      strokeWidth={1.75}
                    />
                  </a>
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <DifficultyBadge difficulty={problem.difficulty} />
                </div>

                <div className="col-span-2 text-right font-mono text-xs tabular-nums text-muted sm:col-span-1">
                  {problem.points}
                </div>

                <div className="col-span-3 text-right font-mono text-xs tabular-nums sm:col-span-2">
                  {p1Solve ? (
                    <span className="text-verdict-ac">
                      AC {formatSolveElapsed(match.started_at, p1Solve.solved_at)}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </div>

                <div className="col-span-3 text-right font-mono text-xs tabular-nums sm:col-span-2">
                  {p2Solve ? (
                    <span className="text-verdict-ac">
                      AC {formatSolveElapsed(match.started_at, p2Solve.solved_at)}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="font-mono text-[11px] text-muted">
        Accepted submissions on LeetCode are polled automatically after match
        start. First player to solve all 3 wins immediately; otherwise highest
        weighted score wins, tie-broken by earliest last AC.
      </p>
    </div>
  );
}

function PlayerHeaderCell({
  profile,
  score,
  ratingBefore,
  ratingAfter,
  delta,
  isSelf,
  isWinner,
}: {
  profile: Profile;
  score: number;
  ratingBefore: number;
  ratingAfter: number | null;
  delta: { text: string; className: string } | null;
  isSelf: boolean;
  isWinner: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar
          username={profile.username}
          avatarUrl={profile.avatar_url}
          size="md"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Link
              href={`/profile/${profile.username}`}
              className="truncate font-mono text-sm font-semibold text-primary hover:underline"
            >
              @{profile.username}
            </Link>
            {isSelf && (
              <span className="rounded-md border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-muted">
                You
              </span>
            )}
            {isWinner && (
              <span className="font-mono text-[11px] font-semibold text-verdict-ac">
                WIN
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-muted">
            <span>
              {ratingAfter !== null
                ? `${ratingBefore} -> ${ratingAfter}`
                : `${ratingBefore} Elo`}
            </span>
            {delta && <span className={delta.className}>({delta.text})</span>}
            {profile.leetcode_username && (
              <span>· lc/{profile.leetcode_username}</span>
            )}
          </div>
        </div>
      </div>

      <div className="text-right font-mono">
        <div className="text-[10px] uppercase tracking-wider text-muted">
          Score
        </div>
        <div className="text-xl font-semibold tabular-nums text-primary">
          {score}
        </div>
      </div>
    </div>
  );
}
