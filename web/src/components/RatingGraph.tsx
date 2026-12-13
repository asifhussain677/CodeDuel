"use client";

import { useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BASE_RATING, RATING_TIERS, getRatingTier } from "@/lib/rating";
import type { MatchWithOpponent } from "@/lib/queries/profile";

const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

interface RatingPoint {
  rating: number;
  delta: number | null;
  dateLabel: string;
  opponent: string | null;
  result: "WIN" | "LOSS" | "DRAW" | "START";
  matchId: string | null;
}

function getResultLabel(
  match: MatchWithOpponent,
  profileId: string
): "WIN" | "LOSS" | "DRAW" {
  if (match.is_draw) return "DRAW";
  return match.winner_id === profileId ? "WIN" : "LOSS";
}

export function RatingGraph({
  profileId,
  currentRating,
  matches,
}: {
  profileId: string;
  currentRating: number;
  matches: MatchWithOpponent[];
}) {
  const gradientId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);

  const { points, completedCount, peakRating } = useMemo(() => {
    const completed = [...matches]
      .filter(
        (m) =>
          m.status === "completed" &&
          m.player1_rating_after !== null &&
          m.player2_rating_after !== null
      )
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

    const built: RatingPoint[] = [];

    if (completed.length === 0) {
      built.push({
        rating: currentRating || BASE_RATING,
        delta: null,
        dateLabel: "Start",
        opponent: null,
        result: "START",
        matchId: null,
      });
    } else {
      const first = completed[0];
      const firstBefore =
        first.player1_id === profileId
          ? first.player1_rating_before
          : first.player2_rating_before;
      built.push({
        rating: firstBefore,
        delta: null,
        dateLabel: SHORT_DATE.format(new Date(first.created_at)),
        opponent: null,
        result: "START",
        matchId: null,
      });

      for (const m of completed) {
        const isP1 = m.player1_id === profileId;
        const before = isP1
          ? m.player1_rating_before
          : m.player2_rating_before;
        const after = (isP1
          ? m.player1_rating_after
          : m.player2_rating_after) as number;
        const delta = after - before;
        const dateLabel = SHORT_DATE.format(new Date(m.created_at));
        built.push({
          rating: after,
          delta,
          dateLabel,
          opponent: m.opponent?.username ?? "opponent",
          result: getResultLabel(m, profileId),
          matchId: m.id,
        });
      }
    }

    const peak = Math.max(
      currentRating || BASE_RATING,
      ...built.map((p) => p.rating)
    );

    return {
      points: built,
      completedCount: completed.length,
      peakRating: peak,
    };
  }, [matches, profileId, currentRating]);

  const tier = getRatingTier(currentRating);
  const ratings = points.map((p) => p.rating);
  const rawMin = Math.min(...ratings, 1050);
  const rawMax = Math.max(...ratings, 1500);
  const yMin = Math.max(0, Math.floor((rawMin - 60) / 50) * 50);
  const yMax = Math.ceil((rawMax + 80) / 50) * 50;

  const width = 680;
  const height = 220;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 14;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  function toY(rating: number): number {
    const clamped = Math.min(yMax, Math.max(yMin, rating));
    return padTop + ((yMax - clamped) / Math.max(1, yMax - yMin)) * plotH;
  }

  function toX(idx: number): number {
    if (points.length <= 1) {
      return padLeft + plotW / 2;
    }
    return padLeft + (idx / (points.length - 1)) * plotW;
  }

  const thresholds = [1100, 1300, 1450, 1600, 1750, 1900, 2100];
  const coords = points.map((pt, idx) => ({
    x: toX(idx),
    y: toY(pt.rating),
  }));
  const polylinePoints = coords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const firstCoord = coords[0];
  const lastCoord = coords[coords.length - 1];
  const areaPath =
    coords.length > 1
      ? `M ${firstCoord.x.toFixed(1)},${(padTop + plotH).toFixed(
          1
        )} L ${coords
          .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
          .join(" L ")} L ${lastCoord.x.toFixed(1)},${(padTop + plotH).toFixed(
          1
        )} Z`
      : null;

  const displayedIndex =
    activeIndex !== null
      ? activeIndex
      : pinnedIndex !== null && pinnedIndex < points.length
      ? pinnedIndex
      : null;
  const displayedPoint =
    displayedIndex !== null ? points[displayedIndex] : null;
  const displayedCoord =
    displayedIndex !== null ? coords[displayedIndex] : null;
  const displayedTier = displayedPoint
    ? getRatingTier(displayedPoint.rating)
    : null;

  function findNearestPointIndex(clientX: number): number | null {
    const svg = svgRef.current;
    if (!svg || coords.length === 0) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    if (svgX < padLeft - 16 || svgX > padLeft + plotW + 16) {
      return null;
    }

    let nearestIdx = 0;
    let minDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < coords.length; i += 1) {
      const dist = Math.abs(coords[i].x - svgX);
      if (dist < minDist) {
        minDist = dist;
        nearestIdx = i;
      }
    }
    return nearestIdx;
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const nearest = findNearestPointIndex(e.clientX);
    setActiveIndex(nearest);
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (e.pointerType !== "mouse") {
      const nearest = findNearestPointIndex(e.clientX);
      if (nearest !== null) {
        setPinnedIndex((prev) => (prev === nearest ? null : nearest));
        setActiveIndex(null);
      }
    }
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold text-primary">
            Rating History
          </h2>
          <span
            style={{ color: tier.colorHex }}
            className="rounded-md border border-border-subtle bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold"
          >
            {tier.title}
          </span>
        </div>

        <span className="font-mono text-xs tabular-nums text-muted">
          {completedCount} rated duel{completedCount === 1 ? "" : "s"}
        </span>
      </div>

      <div className="rounded-lg border border-border-subtle bg-surface p-3">
        {/* Interactive Readout Strip */}
        <div className="mb-2.5 flex min-h-[24px] flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2 font-mono text-xs">
          {displayedPoint && displayedTier ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-semibold tabular-nums text-primary">
                {displayedPoint.rating} Elo
              </span>
              {displayedPoint.delta !== null && (
                <span
                  className={`font-semibold tabular-nums ${
                    displayedPoint.delta > 0
                      ? "text-verdict-ac"
                      : displayedPoint.delta < 0
                      ? "text-verdict-wa"
                      : "text-muted"
                  }`}
                >
                  {displayedPoint.delta > 0
                    ? `+${displayedPoint.delta}`
                    : displayedPoint.delta}
                </span>
              )}
              <span
                style={{ color: displayedTier.colorHex }}
                className="text-[11px] font-medium"
              >
                {displayedTier.title}
              </span>
              <span className="text-muted">·</span>
              {displayedPoint.result === "START" ? (
                <span className="text-muted">Initial rating</span>
              ) : (
                <span className="text-muted">
                  <span
                    className={
                      displayedPoint.result === "WIN"
                        ? "text-verdict-ac"
                        : displayedPoint.result === "LOSS"
                        ? "text-verdict-wa"
                        : "text-muted"
                    }
                  >
                    {displayedPoint.result}
                  </span>{" "}
                  vs @{displayedPoint.opponent}
                </span>
              )}
              <span className="text-muted">·</span>
              <span className="tabular-nums text-muted">
                {displayedPoint.dateLabel}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5 text-muted">
              <span>
                Peak{" "}
                <strong className="tabular-nums text-primary">
                  {peakRating}
                </strong>
              </span>
              <span>·</span>
              <span>
                Current{" "}
                <strong className="tabular-nums text-amber-accent">
                  {currentRating}
                </strong>
              </span>
            </div>
          )}

          <div className="flex items-center gap-2.5 text-[11px]">
            {displayedPoint?.matchId ? (
              <Link
                href={`/duel/${displayedPoint.matchId}`}
                className="font-medium text-amber-accent hover:underline"
              >
                View duel →
              </Link>
            ) : null}
            {pinnedIndex !== null ? (
              <button
                type="button"
                onClick={() => {
                  setPinnedIndex(null);
                  setActiveIndex(null);
                }}
                className="text-muted hover:text-primary cursor-pointer"
              >
                Clear
              </button>
            ) : !displayedPoint ? (
              <span className="text-muted/80">
                Hover or tap a point to inspect
              </span>
            ) : null}
          </div>
        </div>

        {/* SVG Graph + Floating Point Tooltip */}
        <div className="relative w-full">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            onPointerLeave={() => setActiveIndex(null)}
            className="h-auto w-full touch-pan-y select-none"
            role="img"
            aria-label="Interactive duel rating progression graph"
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--accent-secondary)"
                  stopOpacity="0.18"
                />
                <stop
                  offset="100%"
                  stopColor="var(--accent-secondary)"
                  stopOpacity="0"
                />
              </linearGradient>
            </defs>

            {RATING_TIERS.map((t) => {
              const bandLow = Math.max(yMin, t.minElo);
              const tierTopBound = t.maxElo === null ? yMax : t.maxElo + 1;
              const bandHigh = Math.min(yMax, tierTopBound);
              if (bandHigh <= bandLow) return null;
              const topY = toY(bandHigh);
              const bottomY = toY(bandLow);
              return (
                <rect
                  key={t.title}
                  x={padLeft}
                  y={topY}
                  width={plotW}
                  height={Math.max(0, bottomY - topY)}
                  fill={t.colorHex}
                  className="rating-graph-band"
                />
              );
            })}

            {thresholds.map((t) => {
              if (t <= yMin || t >= yMax) return null;
              const y = toY(t);
              return (
                <g key={t}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotW}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                    fill="var(--text-muted)"
                  >
                    {t}
                  </text>
                </g>
              );
            })}

            <rect
              x={padLeft}
              y={padTop}
              width={plotW}
              height={plotH}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="1"
            />

            {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

            {displayedCoord && (
              <line
                x1={displayedCoord.x}
                y1={padTop}
                x2={displayedCoord.x}
                y2={padTop + plotH}
                stroke="var(--border-strong)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {points.length > 1 && (
              <polyline
                fill="none"
                stroke="var(--accent-secondary)"
                strokeWidth="2"
                points={polylinePoints}
              />
            )}

            {points.map((pt, idx) => {
              const cx = coords[idx].x;
              const cy = coords[idx].y;
              const isSelected = displayedIndex === idx;
              return (
                <g key={`${pt.dateLabel}-${idx}`}>
                  {isSelected && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r="9"
                      fill="var(--accent-secondary)"
                      fillOpacity="0.18"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? "5" : "3.5"}
                    fill={
                      isSelected
                        ? "var(--accent-secondary)"
                        : "var(--bg-surface)"
                    }
                    stroke="var(--accent-secondary)"
                    strokeWidth="1.75"
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r="14"
                    fill="transparent"
                    tabIndex={0}
                    role="button"
                    aria-label={`${pt.dateLabel}: ${pt.rating} Elo`}
                    className="cursor-pointer outline-none"
                    onFocus={() => setActiveIndex(idx)}
                    onBlur={() => setActiveIndex(null)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPinnedIndex((prev) => (prev === idx ? null : idx));
                    }}
                  />
                </g>
              );
            })}

            <text
              x={padLeft}
              y={height - 6}
              textAnchor="start"
              fontSize="10"
              fontFamily="var(--font-mono)"
              fill="var(--text-muted)"
            >
              {points[0]?.dateLabel}
            </text>
            {points.length > 1 && (
              <text
                x={padLeft + plotW}
                y={height - 6}
                textAnchor="end"
                fontSize="10"
                fontFamily="var(--font-mono)"
                fill="var(--text-muted)"
              >
                {points[points.length - 1]?.dateLabel}
              </text>
            )}
          </svg>

          {/* Floating Tooltip Pill */}
          {displayedPoint && displayedCoord && (
            <div
              style={{
                left: `${(displayedCoord.x / width) * 100}%`,
                top: `${(displayedCoord.y / height) * 100}%`,
              }}
              className={`pointer-events-none absolute z-10 hidden sm:block whitespace-nowrap rounded-md border border-border-strong bg-elevated px-2.5 py-1.5 font-mono text-[11px] text-primary ${
                displayedCoord.x > width * 0.65
                  ? "-translate-x-[calc(100%+10px)]"
                  : "translate-x-[10px]"
              } ${
                displayedCoord.y < height * 0.35
                  ? "translate-y-[8px]"
                  : "-translate-y-[calc(100%+8px)]"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold tabular-nums">
                <span>{displayedPoint.rating} Elo</span>
                {displayedPoint.delta !== null && (
                  <span
                    className={
                      displayedPoint.delta > 0
                        ? "text-verdict-ac"
                        : displayedPoint.delta < 0
                        ? "text-verdict-wa"
                        : "text-muted"
                    }
                  >
                    {displayedPoint.delta > 0
                      ? `+${displayedPoint.delta}`
                      : displayedPoint.delta}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[10px] text-muted">
                {displayedPoint.result === "START"
                  ? "Initial rating"
                  : `${displayedPoint.result} vs @${displayedPoint.opponent}`}{" "}
                · {displayedPoint.dateLabel}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
