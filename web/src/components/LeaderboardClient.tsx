"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Swords, Trophy, X } from "lucide-react";
import { useArena } from "@/components/RealtimeArenaProvider";
import { Avatar } from "@/components/Avatar";
import { ChallengeModal } from "@/components/ChallengeModal";
import { RATING_TIERS, getRatingTier } from "@/lib/rating";
import type { Profile } from "@/types/database";

const TIERS_DESC = [...RATING_TIERS].reverse();

function getRankColor(rank: number): string {
  if (rank === 1) return "text-amber-accent";
  if (rank === 2) return "text-primary";
  if (rank === 3) return "text-amber-accent/80";
  return "text-muted";
}

export function LeaderboardClient({
  players,
  currentProfile,
  currentRank,
}: {
  players: Profile[];
  currentProfile: Profile | null;
  currentRank: number | null;
}) {
  const { currentUser, onlineUserIds } = useArena();
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("All");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [selectedOpponent, setSelectedOpponent] = useState<Profile | null>(
    null
  );

  const rankedPlayers = useMemo(
    () =>
      players.map((p, index) => ({
        profile: p,
        rank: index + 1,
        tier: getRatingTier(p.rating),
      })),
    [players]
  );

  const tierCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of rankedPlayers) {
      counts.set(item.tier.title, (counts.get(item.tier.title) ?? 0) + 1);
    }
    return counts;
  }, [rankedPlayers]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rankedPlayers.filter(({ profile, tier }) => {
      if (verifiedOnly && !profile.leetcode_verified) return false;
      if (tierFilter !== "All" && tier.title !== tierFilter) return false;
      if (
        needle &&
        !profile.username.toLowerCase().includes(needle) &&
        !(profile.leetcode_username ?? "").toLowerCase().includes(needle)
      ) {
        return false;
      }
      return true;
    });
  }, [rankedPlayers, query, tierFilter, verifiedOnly]);

  const canSendChallenges = Boolean(currentUser?.leetcode_verified);
  const myTier = currentProfile ? getRatingTier(currentProfile.rating) : null;
  const myGames = currentProfile
    ? currentProfile.wins + currentProfile.losses + currentProfile.draws
    : 0;
  const myWinRate =
    currentProfile && myGames > 0
      ? Math.round((currentProfile.wins / myGames) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border-subtle bg-surface p-5">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-primary">
            Leaderboard
          </h1>
          <span className="rounded-md border border-border-subtle bg-canvas px-2.5 py-0.5 font-mono text-xs tabular-nums text-muted">
            Top {players.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setVerifiedOnly((prev) => !prev)}
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs transition-colors duration-150 cursor-pointer ${
              verifiedOnly
                ? "border-verdict-ac/50 bg-verdict-ac/10 font-medium text-verdict-ac"
                : "border-border-subtle bg-canvas text-muted hover:border-border-strong hover:text-primary"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                verifiedOnly ? "bg-verdict-ac" : "bg-muted/60"
              }`}
            />
            Verified only
          </button>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search handle..."
              className="h-9 w-full rounded-md border border-border-subtle bg-canvas pl-9 pr-8 font-mono text-sm text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>
      </div>

      {currentProfile && currentRank !== null && myTier && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-accent/40 bg-surface px-5 py-3.5 font-mono text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-accent">
              <Trophy className="h-3.5 w-3.5" strokeWidth={1.75} />
              Your Rank
            </span>
            <span className="font-semibold tabular-nums text-primary">
              #{currentRank}
            </span>
            <Link
              href="/profile"
              className="font-semibold text-primary hover:underline"
            >
              @{currentProfile.username}
            </Link>
            <span
              style={{ color: myTier.colorHex }}
              className="rounded border border-border-subtle bg-canvas px-2 py-0.5 text-xs font-semibold"
            >
              {myTier.title}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm tabular-nums">
            <span className="font-semibold text-amber-accent">
              {currentProfile.rating} Elo
            </span>
            <span>
              <span className="text-verdict-ac">{currentProfile.wins}W</span>
              <span className="text-muted">-</span>
              <span className="text-verdict-wa">{currentProfile.losses}L</span>
              <span className="text-muted">-</span>
              <span className="text-muted">{currentProfile.draws}D</span>
            </span>
            <span className="text-muted">{myWinRate}% WR</span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
        <button
          type="button"
          onClick={() => setTierFilter("All")}
          className={`rounded-md border px-3 py-1.5 transition-colors duration-150 cursor-pointer ${
            tierFilter === "All"
              ? "border-border-strong bg-elevated font-semibold text-primary"
              : "border-border-subtle bg-surface text-muted hover:text-primary"
          }`}
        >
          All ({rankedPlayers.length})
        </button>
        {TIERS_DESC.map((tier) => {
          const count = tierCounts.get(tier.title) ?? 0;
          if (count === 0) return null;
          const active = tierFilter === tier.title;
          return (
            <button
              key={tier.title}
              type="button"
              onClick={() =>
                setTierFilter((prev) =>
                  prev === tier.title ? "All" : tier.title
                )
              }
              style={active ? { color: tier.colorHex } : undefined}
              className={`rounded-md border px-3 py-1.5 transition-colors duration-150 cursor-pointer ${
                active
                  ? "border-border-strong bg-elevated font-semibold"
                  : "border-border-subtle bg-surface text-muted hover:text-primary"
              }`}
            >
              {tier.title} ({count})
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-lg border border-border-subtle bg-surface">
        <div className="hidden h-10 grid-cols-12 items-center border-b border-border-subtle px-5 font-mono text-xs uppercase tracking-wider text-muted sm:grid">
          <div className="col-span-1">Rank</div>
          <div className="col-span-5">Player</div>
          <div className="col-span-2 text-right">Elo</div>
          <div className="col-span-2 text-right">Record</div>
          <div className="col-span-2 text-right">Action</div>
        </div>

        <div className="divide-y divide-border-subtle">
          {filtered.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-muted">
              No players match the current filter.
            </div>
          ) : (
            filtered.map(({ profile, rank, tier }) => {
              const isSelf = currentUser?.id === profile.id;
              const isOnline = onlineUserIds.has(profile.id);
              const totalGames = profile.wins + profile.losses + profile.draws;
              const winRate =
                totalGames > 0
                  ? Math.round((profile.wins / totalGames) * 100)
                  : 0;
              const canChallenge =
                Boolean(currentUser) &&
                !isSelf &&
                canSendChallenges &&
                profile.leetcode_verified;

              return (
                <div
                  key={profile.id}
                  className={`grid min-h-[60px] grid-cols-12 items-center gap-2 px-5 py-3 transition-colors duration-150 hover:bg-elevated/60 ${
                    isSelf ? "bg-elevated/35" : ""
                  }`}
                >
                  <div
                    className={`col-span-2 font-mono text-sm font-semibold tabular-nums sm:col-span-1 ${getRankColor(
                      rank
                    )}`}
                  >
                    #{rank}
                  </div>

                  <div className="col-span-6 flex min-w-0 items-center gap-3 sm:col-span-5">
                    <Avatar
                      username={profile.username}
                      avatarUrl={profile.avatar_url}
                      size="md"
                    />
                    <span
                      title={isOnline ? "Online" : "Offline"}
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        isOnline ? "bg-verdict-ac" : "bg-border-strong"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link
                          href={isSelf ? "/profile" : `/profile/${profile.username}`}
                          className="truncate font-mono text-sm font-medium text-primary hover:underline"
                        >
                          @{profile.username}
                        </Link>
                        {isSelf && (
                          <span className="rounded border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-muted">
                            You
                          </span>
                        )}
                        <span
                          style={{ color: tier.colorHex }}
                          className="hidden shrink-0 rounded border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-medium md:inline"
                        >
                          {tier.title}
                        </span>
                      </div>
                      {profile.leetcode_username && (
                        <div className="mt-0.5 truncate font-mono text-[11px] text-muted">
                          lc/{profile.leetcode_username}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-span-4 text-right font-mono text-sm font-semibold tabular-nums text-amber-accent sm:col-span-2">
                    {profile.rating}
                  </div>

                  <div className="col-span-2 hidden text-right font-mono text-xs tabular-nums sm:block sm:text-sm">
                    <div>
                      <span className="text-verdict-ac">{profile.wins}</span>
                      <span className="text-muted">-</span>
                      <span className="text-verdict-wa">{profile.losses}</span>
                      <span className="text-muted">-</span>
                      <span className="text-muted">{profile.draws}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {winRate}% WR
                    </div>
                  </div>

                  <div className="col-span-12 flex justify-end sm:col-span-2">
                    {currentUser && !isSelf ? (
                      <button
                        type="button"
                        disabled={!canChallenge}
                        onClick={() => setSelectedOpponent(profile)}
                        title={
                          !canSendChallenges
                            ? "Verify your LeetCode handle first"
                            : !profile.leetcode_verified
                            ? "Opponent LeetCode handle is unverified"
                            : `Challenge @${profile.username}`
                        }
                        className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted/60 cursor-pointer"
                      >
                        <Swords className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Challenge
                      </button>
                    ) : (
                      <Link
                        href={isSelf ? "/profile" : `/profile/${profile.username}`}
                        className="rounded-md border border-border-subtle bg-canvas px-3 py-1.5 font-mono text-xs text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary"
                      >
                        Profile
                      </Link>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {selectedOpponent && (
        <ChallengeModal
          opponent={selectedOpponent}
          onClose={() => setSelectedOpponent(null)}
        />
      )}
    </div>
  );
}
