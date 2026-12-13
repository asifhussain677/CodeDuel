import { ExternalLink } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { RatingGraph } from "@/components/RatingGraph";
import { MatchHistoryTable } from "@/components/MatchHistoryTable";
import { getNextTierProgress, getRatingTier } from "@/lib/rating";
import type { Profile } from "@/types/database";
import type { MatchWithOpponent } from "@/lib/queries/profile";

export function computePeakRating(
  profileRating: number,
  matches: MatchWithOpponent[],
  profileId: string
): number {
  let peak = profileRating;
  for (const m of matches) {
    const isP1 = m.player1_id === profileId;
    const before = isP1 ? m.player1_rating_before : m.player2_rating_before;
    const after = isP1 ? m.player1_rating_after : m.player2_rating_after;
    if (before > peak) peak = before;
    if (after !== null && after > peak) peak = after;
  }
  return peak;
}

export function ProfileHeader({
  profile,
  peakRating,
  onVerifyClick,
}: {
  profile: Profile;
  peakRating?: number;
  isOwnProfile?: boolean;
  onVerifyClick?: () => void;
}) {
  const tier = getRatingTier(profile.rating);
  const nextProgress = getNextTierProgress(profile.rating);
  const totalGames = profile.wins + profile.losses + profile.draws;
  const winRate =
    totalGames > 0 ? Math.round((profile.wins / totalGames) * 100) : 0;
  const resolvedPeak = peakRating ?? profile.rating;

  let tierProgressPct = 100;
  if (nextProgress && tier.maxElo !== null) {
    const span = Math.max(1, tier.maxElo + 1 - tier.minElo);
    const gained = Math.max(0, profile.rating - tier.minElo);
    tierProgressPct = Math.min(100, Math.round((gained / span) * 100));
  }

  return (
    <section className="border-b border-border-subtle pb-6">
      <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
        <div className="flex items-start gap-4">
          <Avatar
            username={profile.username}
            avatarUrl={profile.avatar_url}
            size="lg"
          />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-semibold text-primary">
                @{profile.username}
              </h1>
              <span
                style={{ color: tier.colorHex }}
                className="rounded-md border border-border-subtle bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold"
              >
                {tier.title}
              </span>
              {profile.leetcode_verified ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2 py-0.5 font-mono text-[11px] text-verdict-ac">
                  <span className="h-1.5 w-1.5 rounded-full bg-verdict-ac" />
                  Verified
                </span>
              ) : onVerifyClick ? (
                <button
                  type="button"
                  onClick={onVerifyClick}
                  className="rounded-md border border-border-strong bg-surface px-2 py-0.5 font-mono text-[11px] text-amber-accent transition-colors duration-150 hover:bg-elevated cursor-pointer"
                >
                  Unverified
                </button>
              ) : (
                <span className="rounded-md border border-border-subtle bg-surface px-2 py-0.5 font-mono text-[11px] text-muted">
                  Unverified
                </span>
              )}
            </div>

            {profile.bio ? (
              <p className="max-w-xl text-sm text-muted">{profile.bio}</p>
            ) : (
              <p className="text-xs text-muted/60">No bio</p>
            )}

            {profile.leetcode_username && (
              <a
                href={`https://leetcode.com/u/${encodeURIComponent(
                  profile.leetcode_username
                )}/`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono text-xs text-muted transition-colors duration-150 hover:text-primary"
              >
                lc/{profile.leetcode_username}
                <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
              </a>
            )}
          </div>
        </div>

        <div className="space-y-2.5 border-t border-border-subtle pt-4 font-mono sm:border-t-0 sm:pt-0">
          <div className="flex flex-wrap items-center gap-5">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-muted">
                Elo
              </div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-amber-accent">
                {profile.rating}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-muted">
                Peak
              </div>
              <div className="mt-0.5 text-sm font-medium tabular-nums text-primary">
                {resolvedPeak}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-muted">
                Record
              </div>
              <div className="mt-0.5 text-sm font-medium tabular-nums text-primary">
                <span className="text-verdict-ac">{profile.wins}</span>-
                <span className="text-verdict-wa">{profile.losses}</span>-
                <span className="text-muted">{profile.draws}</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-muted">
                Win%
              </div>
              <div className="mt-0.5 text-sm font-medium tabular-nums text-primary">
                {winRate}%
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-muted">
                Duels
              </div>
              <div className="mt-0.5 text-sm font-medium tabular-nums text-primary">
                {totalGames}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-3 text-[11px] text-muted">
              <span>{tier.title}</span>
              <span className="tabular-nums">
                {nextProgress
                  ? `${nextProgress.pointsNeeded} pts to ${nextProgress.nextTitle}`
                  : "Max tier"}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-elevated">
              <div
                style={{
                  width: `${tierProgressPct}%`,
                  backgroundColor: tier.colorHex,
                }}
                className="h-full rounded-full transition-all duration-150"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

interface ProfileViewProps {
  profile: Profile;
  matches: MatchWithOpponent[];
  isOwnProfile: boolean;
}

export function ProfileView({
  profile,
  matches,
  isOwnProfile,
}: ProfileViewProps) {
  const peakRating = computePeakRating(profile.rating, matches, profile.id);

  return (
    <div className="space-y-8">
      <ProfileHeader
        profile={profile}
        peakRating={peakRating}
        isOwnProfile={isOwnProfile}
      />
      <RatingGraph
        profileId={profile.id}
        currentRating={profile.rating}
        matches={matches}
      />
      <MatchHistoryTable profileId={profile.id} matches={matches} />
    </div>
  );
}
