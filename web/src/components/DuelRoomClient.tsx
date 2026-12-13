"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Clock,
  ExternalLink,
  Flag,
  Loader2,
  RefreshCw,
  RotateCcw,
  Share2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { engineFetch } from "@/lib/engine";
import { formatCountdown, formatSolveElapsed } from "@/lib/scoring";
import { getRatingTier } from "@/lib/rating";
import { playSound } from "@/lib/sound";
import { useArena } from "@/components/RealtimeArenaProvider";
import { Avatar } from "@/components/Avatar";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import type { Difficulty, Match, MatchSolve, Profile } from "@/types/database";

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
  const {
    incomingChallenges,
    outgoingChallenges,
    nowMs: arenaNowMs,
    refreshChallenges,
    acceptChallenge,
    declineChallenge,
    cancelChallenge,
  } = useArena();

  const [match, setMatch] = useState<Match>(initialMatch);
  const [solves, setSolves] = useState<MatchSolve[]>(initialSolves);
  const [serverNowMs, setServerNowMs] = useState<number>(() =>
    Date.parse(initialServerNow)
  );
  const clockOffsetRef = useRef<number>(0);
  const timeoutSyncTriggeredRef = useRef(false);
  const prevSolveCountRef = useRef<number | null>(null);
  const warnedRef = useRef(false);
  const prevStatusRef = useRef<Match["status"]>(initialMatch.status);

  const [polling, setPolling] = useState(false);
  const [pollCooldownUntil, setPollCooldownUntil] = useState(0);
  const [forfeitConfirming, setForfeitConfirming] = useState(false);
  const [forfeiting, setForfeiting] = useState(false);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [copiedResult, setCopiedResult] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isParticipant =
    currentUserId === player1.id || currentUserId === player2.id;
  const opponentProfile = currentUserId === player1.id ? player2 : player1;
  const canRematch =
    isParticipant && player1.leetcode_verified && player2.leetcode_verified;

  const incomingRematch = useMemo(
    () =>
      incomingChallenges.find((c) => c.challenger_id === opponentProfile.id) ??
      null,
    [incomingChallenges, opponentProfile.id]
  );

  const outgoingRematch = useMemo(
    () =>
      outgoingChallenges.find((c) => c.opponent_id === opponentProfile.id) ??
      null,
    [outgoingChallenges, opponentProfile.id]
  );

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
        `/api/matches/${encodeURIComponent(initialMatch.id)}`,
        { requireAuth: true }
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
        `/api/matches/${encodeURIComponent(match.id)}`,
        { requireAuth: true }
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

  const sortedProblems = useMemo(
    () => [...match.problems].sort((a, b) => a.slot - b.slot),
    [match.problems]
  );

  const remainingMs = Math.max(0, endsAtMs - serverNowMs);

  useEffect(() => {
    if (prevSolveCountRef.current === null) {
      prevSolveCountRef.current = solves.length;
      return;
    }
    if (solves.length > prevSolveCountRef.current) {
      playSound("ac");
    }
    prevSolveCountRef.current = solves.length;
  }, [solves.length]);

  useEffect(() => {
    if (
      match.status === "active" &&
      remainingMs > 0 &&
      remainingMs <= 60_000 &&
      !warnedRef.current
    ) {
      warnedRef.current = true;
      playSound("warning");
    }
  }, [match.status, remainingMs]);

  useEffect(() => {
    const prevStatus = prevStatusRef.current;
    prevStatusRef.current = match.status;
    if (prevStatus === "active" && match.status === "completed" && isParticipant) {
      if (!match.is_draw && match.winner_id === currentUserId) {
        playSound("victory");
      } else if (!match.is_draw) {
        playSound("defeat");
      }
    }
  }, [match.status, match.winner_id, match.is_draw, isParticipant, currentUserId]);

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

  async function handleSendRematch() {
    if (!canRematch) return;
    setActionError(null);
    setRematchBusy(true);
    try {
      const diffs = sortedProblems.map((p) => p.difficulty);
      const difficulties: [Difficulty, Difficulty, Difficulty] =
        diffs.length === 3
          ? [diffs[0], diffs[1], diffs[2]]
          : ["Easy", "Medium", "Hard"];

      const supabase = createClient();
      const { error: insertError } = await supabase.from("challenges").insert({
        challenger_id: currentUserId,
        opponent_id: opponentProfile.id,
        difficulties,
        duration_minutes: match.duration_minutes,
        status: "pending",
      });

      if (insertError) {
        setActionError(insertError.message);
        return;
      }

      await refreshChallenges();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to send rematch."
      );
    } finally {
      setRematchBusy(false);
    }
  }

  async function handleAcceptRematch(challengeId: string) {
    setActionError(null);
    setRematchBusy(true);
    try {
      const res = await acceptChallenge(challengeId);
      if (res.error) {
        setActionError(res.error);
      }
    } finally {
      setRematchBusy(false);
    }
  }

  async function handleDeclineRematch(challengeId: string) {
    setActionError(null);
    setRematchBusy(true);
    try {
      const res = await declineChallenge(challengeId);
      if (res.error) {
        setActionError(res.error);
      }
    } finally {
      setRematchBusy(false);
    }
  }

  async function handleCancelRematch(challengeId: string) {
    setActionError(null);
    setRematchBusy(true);
    try {
      const res = await cancelChallenge(challengeId);
      if (res.error) {
        setActionError(res.error);
      }
    } finally {
      setRematchBusy(false);
    }
  }

  async function handleCopyResult() {
    const line1 = `CodeDuel · @${player1.username} ${match.player1_score} - ${match.player2_score} @${player2.username}`;
    const line2Parts = [verdictTitle];
    if (endReasonLabel) line2Parts.push(endReasonLabel);
    if (isParticipant) {
      const myDelta = currentUserId === player1.id ? p1Delta : p2Delta;
      if (myDelta) line2Parts.push(`Elo ${myDelta.text}`);
    }
    const boardSummary = sortedProblems
      .map((p) => {
        const s1 = solveLookup.has(`${player1.id}:${p.title_slug}`);
        const s2 = solveLookup.has(`${player2.id}:${p.title_slug}`);
        return `Q${p.slot} (${p.difficulty[0]}): ${s1 ? "AC" : "-"} / ${s2 ? "AC" : "-"}`;
      })
      .join(" | ");
    const shareUrl =
      typeof window !== "undefined" ? window.location.href : "";
    const text = [line1, line2Parts.join(" · "), boardSummary, shareUrl]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopiedResult(true);
      setTimeout(() => setCopiedResult(false), 2000);
    } catch {
      setActionError("Copy failed — copy the match URL from your address bar.");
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

  const opponentId = opponentProfile.id;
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
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border-subtle bg-surface px-5 py-4">
        <div className="flex flex-wrap items-center gap-3 font-mono">
          <span className="text-sm font-semibold text-primary">
            DUEL #{match.id.slice(0, 8)}
          </span>
          <span className="text-muted">·</span>
          <span className="text-sm tabular-nums text-muted">
            {match.duration_minutes}m
          </span>
          <span className="text-muted">·</span>
          {match.status === "active" ? (
            <span className="rounded bg-amber-accent/15 px-2 py-0.5 text-xs font-semibold text-amber-accent">
              LIVE
            </span>
          ) : match.status === "completed" ? (
            <span className="rounded bg-verdict-ac/15 px-2 py-0.5 text-xs font-semibold text-verdict-ac">
              COMPLETED
            </span>
          ) : (
            <span className="rounded bg-elevated px-2 py-0.5 text-xs font-semibold text-muted">
              CANCELLED
            </span>
          )}
          {match.status === "active" && !isParticipant && (
            <span className="rounded bg-elevated px-2 py-0.5 text-xs font-medium text-muted">
              Spectating
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`font-mono text-3xl font-semibold tabular-nums ${clockClass}`}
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
                className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-canvas px-3.5 py-2 text-xs font-medium text-primary transition-colors duration-150 hover:bg-elevated disabled:opacity-50 sm:text-sm cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${polling ? "animate-spin" : ""}`}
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
                    className="inline-flex items-center gap-1.5 rounded-md bg-verdict-wa px-3 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-verdict-wa/90 disabled:opacity-50 sm:text-sm cursor-pointer"
                  >
                    {forfeiting && (
                      <Loader2
                        className="h-4 w-4 animate-spin"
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
                    className="rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:text-primary sm:text-sm cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setForfeitConfirming(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa sm:text-sm cursor-pointer"
                >
                  <Flag className="h-4 w-4" strokeWidth={1.75} />
                  Forfeit
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {actionError && (
        <div className="flex items-start gap-2.5 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3.5 text-sm text-verdict-wa">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{actionError}</span>
        </div>
      )}

      {match.status === "completed" && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border-strong bg-surface px-5 py-4">
          <div className="flex flex-wrap items-center gap-3 font-mono text-sm">
            <span className={`text-base font-semibold ${verdictClass}`}>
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
              @{player1.username} {match.player1_score} - {match.player2_score}{" "}
              @{player2.username}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canRematch &&
              (incomingRematch ? (
                <>
                  <button
                    type="button"
                    disabled={rematchBusy}
                    onClick={() => handleAcceptRematch(incomingRematch.id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 sm:text-sm cursor-pointer"
                  >
                    {rematchBusy ? (
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        strokeWidth={1.75}
                      />
                    ) : (
                      <Check className="h-4 w-4" strokeWidth={1.75} />
                    )}
                    Accept rematch
                  </button>
                  <button
                    type="button"
                    disabled={rematchBusy}
                    onClick={() => handleDeclineRematch(incomingRematch.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa disabled:opacity-50 sm:text-sm cursor-pointer"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} />
                    Decline
                  </button>
                </>
              ) : outgoingRematch ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-3 py-2 font-mono text-xs tabular-nums text-amber-accent sm:text-sm">
                    <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Rematch sent ·{" "}
                    {formatCountdown(outgoingRematch.expires_at, arenaNowMs)}
                  </span>
                  <button
                    type="button"
                    disabled={rematchBusy}
                    onClick={() => handleCancelRematch(outgoingRematch.id)}
                    className="rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa disabled:opacity-50 sm:text-sm cursor-pointer"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={rematchBusy}
                  onClick={handleSendRematch}
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 sm:text-sm cursor-pointer"
                >
                  {rematchBusy ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      strokeWidth={1.75}
                    />
                  ) : (
                    <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                  )}
                  Rematch
                </button>
              ))}

            <button
              type="button"
              onClick={handleCopyResult}
              className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary sm:text-sm cursor-pointer"
            >
              {copiedResult ? (
                <Check
                  className="h-4 w-4 text-verdict-ac"
                  strokeWidth={1.75}
                />
              ) : (
                <Share2 className="h-4 w-4" strokeWidth={1.75} />
              )}
              {copiedResult ? "Copied" : "Copy result"}
            </button>

            <Link
              href="/profile"
              className="rounded-md border border-border-subtle bg-canvas px-3.5 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary sm:text-sm"
            >
              Match history
            </Link>
            <Link
              href="/dashboard"
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors duration-150 sm:text-sm ${
                canRematch
                  ? "border border-border-subtle bg-canvas text-primary hover:border-border-strong hover:bg-elevated"
                  : "bg-accent text-accent-fg hover:bg-accent-hover"
              }`}
            >
              Back to Arena
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-subtle bg-surface sm:grid-cols-2 sm:divide-x sm:divide-y-0">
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

      <div className="overflow-hidden rounded-lg border border-border-subtle bg-surface">
        <div className="hidden h-10 grid-cols-12 items-center border-b border-border-subtle px-5 font-mono text-xs uppercase tracking-wider text-muted sm:grid">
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
          {sortedProblems.map((problem) => {
            const p1Solve = solveLookup.get(
              `${player1.id}:${problem.title_slug}`
            );
            const p2Solve = solveLookup.get(
              `${player2.id}:${problem.title_slug}`
            );

            return (
              <div
                key={problem.title_slug}
                className="grid min-h-[60px] grid-cols-12 items-center gap-2 px-5 py-3 transition-colors duration-150 hover:bg-elevated/50"
              >
                <div className="col-span-12 flex min-w-0 items-center gap-3 sm:col-span-5">
                  <span className="font-mono text-sm text-muted">
                    Q{problem.slot}
                  </span>
                  <a
                    href={problem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-primary hover:text-amber-accent hover:underline sm:text-[15px]"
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

                <div className="col-span-2 text-right font-mono text-sm tabular-nums text-muted sm:col-span-1">
                  {problem.points}
                </div>

                <div className="col-span-3 text-right font-mono text-xs tabular-nums sm:col-span-2 sm:text-sm">
                  {p1Solve ? (
                    <span className="inline-block rounded bg-verdict-ac/15 px-2 py-0.5 font-medium text-verdict-ac">
                      AC {formatSolveElapsed(match.started_at, p1Solve.solved_at)}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </div>

                <div className="col-span-3 text-right font-mono text-xs tabular-nums sm:col-span-2 sm:text-sm">
                  {p2Solve ? (
                    <span className="inline-block rounded bg-verdict-ac/15 px-2 py-0.5 font-medium text-verdict-ac">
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
  const tier = getRatingTier(ratingAfter ?? ratingBefore);

  return (
    <div className="flex items-center justify-between gap-4 px-5 py-4">
      <div className="flex min-w-0 items-center gap-3.5">
        <Avatar
          username={profile.username}
          avatarUrl={profile.avatar_url}
          size="md"
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/profile/${profile.username}`}
              className="truncate font-mono text-base font-semibold text-primary hover:underline"
            >
              @{profile.username}
            </Link>
            <span
              style={{ color: tier.colorHex }}
              className="rounded border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-semibold"
            >
              {tier.title}
            </span>
            {isSelf && (
              <span className="rounded border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-muted">
                You
              </span>
            )}
            {isWinner && (
              <span className="rounded bg-verdict-ac/15 px-2 py-0.5 font-mono text-xs font-semibold text-verdict-ac">
                WIN
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-muted sm:text-sm">
            <span>
              {ratingAfter !== null
                ? `${ratingBefore} → ${ratingAfter}`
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
        <div className="text-[11px] uppercase tracking-wider text-muted">
          Score
        </div>
        <div className="text-2xl font-semibold tabular-nums text-primary">
          {score}
        </div>
      </div>
    </div>
  );
}
