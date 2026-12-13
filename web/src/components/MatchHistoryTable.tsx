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

  const { counts, filteredMatches } = useMemo(() => {
    const bucketCounts: Record<ResultFilter, number> = {
      all: matches.length,
      win: 0,
      loss: 0,
      draw: 0,
    };
    const filtered: MatchWithOpponent[] = [];

    for (const match of matches) {
      const key = getMatchResultKey(match, profileId);
      if (key === "win" || key === "loss" || key === "draw") {
        bucketCounts[key] += 1;
      }
      if (filter === "all" || key === filter) {
        filtered.push(match);
      }
    }

    return { counts: bucketCounts, filteredMatches: filtered };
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
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors duration-150 cursor-pointer ${
                  active
                    ? "bg-elevated font-semibold text-primary"
                    : "text-muted hover:text-primary"
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`text-[10px] tabular-nums ${
                    active ? "text-primary/80" : "text-muted/70"
                  }`}
                >
                  {counts[opt.key]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border-subtle bg-surface">
        <div className="hidden h-9 grid-cols-12 items-center border-b border-border-subtle px-3 font-mono text-[11px] uppercase tracking-wider text-muted sm:grid">
          <div className="col-span-2">Result</div>
          <div className="col-span-3">Opponent</div>
          <div className="col-span-2 text-center">Solves</div>
          <div className="col-span-1 text-right">Score</div>
          <div className="col-span-2 text-right">Delta</div>
          <div className="col-span-2 text-right">Date</div>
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
              const isUnratedForfeit =
                match.end_reason === "forfeit" && delta === 0;

              const solvedSlots = new Set(match.mySolves.map((s) => s.slot));
              const resultKey = getMatchResultKey(match, profileId);
              const resultLabel =
                resultKey === "win"
                  ? "WIN"
                  : resultKey === "loss"
                  ? "LOSS"
                  : resultKey === "draw"
                  ? "DRAW"
                  : "LIVE";
              const resultPillClass =
                resultKey === "win"
                  ? "bg-verdict-ac/15 text-verdict-ac"
                  : resultKey === "loss"
                  ? "bg-verdict-wa/15 text-verdict-wa"
                  : resultKey === "draw"
                  ? "bg-elevated text-muted"
                  : "bg-amber-accent/15 text-amber-accent";

              const dateLabel = SHORT_DATE.format(new Date(match.created_at));

              return (
                <div
                  key={match.id}
                  className="grid min-h-[48px] grid-cols-12 items-center gap-x-2 px-3 py-2 font-mono text-xs transition-colors duration-150 hover:bg-elevated/60"
                >
                  <div className="col-span-2 flex items-center gap-1.5">
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${resultPillClass}`}
                    >
                      {resultLabel}
                    </span>
                  </div>

                  <div className="col-span-5 min-w-0 sm:col-span-3">
                    <div className="flex items-center gap-1.5 truncate">
                      {match.opponent ? (
                        <Link
                          href={`/profile/${match.opponent.username}`}
                          className="truncate text-primary hover:underline"
                        >
                          @{match.opponent.username}
                        </Link>
                      ) : (
                        <span className="text-muted">unknown</span>
                      )}
                      {match.opponent && (
                        <span className="hidden text-[11px] tabular-nums text-muted md:inline">
                          {match.opponent.rating}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[10px] tabular-nums text-muted sm:hidden">
                      {dateLabel}
                    </div>
                  </div>

                  <div
                    className="hidden items-center justify-center gap-1.5 sm:col-span-2 sm:flex"
                    aria-label="Problems solved"
                  >
                    {([1, 2, 3] as const).map((slot) => {
                      const problem = match.problems.find(
                        (p) => p.slot === slot
                      );
                      const solved = solvedSlots.has(slot);
                      return (
                        <span
                          key={slot}
                          title={
                            problem
                              ? `Q${slot}: ${problem.title} (${
                                  solved ? "Solved" : "Unsolved"
                                })`
                              : `Q${slot}`
                          }
                          className={`h-2 w-2 rounded-full ${
                            solved ? "bg-verdict-ac" : "bg-border-strong/70"
                          }`}
                        />
                      );
                    })}
                  </div>

                  <div className="col-span-2 text-right tabular-nums text-primary sm:col-span-1">
                    {myScore}-{oppScore}
                  </div>

                  <div className="col-span-2 text-right tabular-nums">
                    {delta === null ? (
                      <span className="text-muted">—</span>
                    ) : isUnratedForfeit ? (
                      <span className="text-[11px] text-muted">Unrated</span>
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

                  <div className="col-span-1 flex items-center justify-end gap-3 sm:col-span-2">
                    <span className="hidden tabular-nums text-muted sm:inline">
                      {dateLabel}
                    </span>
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
