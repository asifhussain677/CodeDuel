"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { MatchWithOpponent } from "@/lib/queries/profile";

type ResultFilter = "all" | "win" | "loss" | "draw";

const FILTER_OPTIONS: { key: ResultFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "win", label: "W" },
  { key: "loss", label: "L" },
  { key: "draw", label: "D" },
];

const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function getMatchResultKey(
  match: MatchWithOpponent,
  profileId: string
): "win" | "loss" | "draw" | "live" {
  if (match.status !== "completed") return "live";
  if (match.is_draw) return "draw";
  return match.winner_id === profileId ? "win" : "loss";
}

export function MatchHistoryTable({
  profileId,
  matches,
}: {
  profileId: string;
  matches: MatchWithOpponent[];
}) {
  const [filter, setFilter] = useState<ResultFilter>("all");

  const filteredMatches = useMemo(() => {
    if (filter === "all") return matches;
    return matches.filter(
      (match) => getMatchResultKey(match, profileId) === filter
    );
  }, [matches, profileId, filter]);

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold text-primary">
            Match History
          </h2>
          <span className="font-mono text-xs tabular-nums text-muted">
            {filteredMatches.length}
          </span>
        </div>

        <div className="inline-flex items-center rounded-md border border-border-subtle bg-surface p-0.5 font-mono text-xs">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`rounded px-2.5 py-1 transition-colors duration-150 cursor-pointer ${
                  active
                    ? "bg-elevated font-semibold text-primary"
                    : "text-muted hover:text-primary"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-lg border border-border-subtle bg-surface">
        <div className="hidden h-9 grid-cols-12 items-center border-b border-border-subtle px-3 font-mono text-[11px] uppercase tracking-wider text-muted sm:grid">
          <div className="col-span-2">Result</div>
          <div className="col-span-3">Opponent</div>
          <div className="col-span-2 text-right">Score</div>
          <div className="col-span-2 text-right">Delta</div>
          <div className="col-span-2 text-right">Date</div>
          <div className="col-span-1 text-right">Board</div>
        </div>

        <div className="divide-y divide-border-subtle">
          {matches.length === 0 ? (
            <div className="px-4 py-6 text-xs text-muted">
              No matches recorded yet.
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="px-4 py-6 text-xs text-muted">
              No matches match this filter.
            </div>
          ) : (
            filteredMatches.map((match) => {
              const isPlayer1 = match.player1_id === profileId;
              const myScore = isPlayer1
                ? match.player1_score
                : match.player2_score;
              const oppScore = isPlayer1
                ? match.player2_score
                : match.player1_score;
              const ratingBefore = isPlayer1
                ? match.player1_rating_before
                : match.player2_rating_before;
              const ratingAfter = isPlayer1
                ? match.player1_rating_after
                : match.player2_rating_after;
              const delta =
                ratingAfter !== null ? ratingAfter - ratingBefore : null;

              const resultKey = getMatchResultKey(match, profileId);
              const resultLabel =
                resultKey === "win"
                  ? "WIN"
                  : resultKey === "loss"
                  ? "LOSS"
                  : resultKey === "draw"
                  ? "DRAW"
                  : "LIVE";
              const resultClass =
                resultKey === "win"
                  ? "text-verdict-ac"
                  : resultKey === "loss"
                  ? "text-verdict-wa"
                  : resultKey === "draw"
                  ? "text-muted"
                  : "text-amber-accent";

              return (
                <div
                  key={match.id}
                  className="grid min-h-[48px] grid-cols-12 items-center px-3 py-2 font-mono text-xs transition-colors duration-150 hover:bg-elevated/60"
                >
                  <div className={`col-span-2 font-semibold ${resultClass}`}>
                    {resultLabel}
                  </div>
                  <div className="col-span-4 truncate sm:col-span-3">
                    {match.opponent ? (
                      <Link
                        href={`/profile/${match.opponent.username}`}
                        className="text-primary hover:underline"
                      >
                        @{match.opponent.username}
                      </Link>
                    ) : (
                      <span className="text-muted">unknown</span>
                    )}
                  </div>
                  <div className="col-span-2 text-right tabular-nums text-primary">
                    {myScore}-{oppScore}
                  </div>
                  <div className="col-span-2 text-right tabular-nums">
                    {delta === null ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <span
                        className={
                          delta > 0
                            ? "text-verdict-ac"
                            : delta < 0
                            ? "text-verdict-wa"
                            : "text-muted"
                        }
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </span>
                    )}
                  </div>
                  <div className="hidden text-right tabular-nums text-muted sm:col-span-2 sm:block">
                    {SHORT_DATE.format(new Date(match.created_at))}
                  </div>
                  <div className="col-span-2 text-right sm:col-span-1">
                    <Link
                      href={`/duel/${match.id}`}
                      className="text-muted transition-colors duration-150 hover:text-primary hover:underline"
                    >
                      View
                    </Link>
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
