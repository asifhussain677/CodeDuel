import Link from "next/link";
import { ExternalLink, Flame, Settings } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { RatingGraph } from "@/components/RatingGraph";
import { MatchHistoryTable } from "@/components/MatchHistoryTable";
import { ProfileChallengeButton } from "@/components/ProfileChallengeButton";
import { getNextTierProgress, getRatingTier } from "@/lib/rating";
import type { Profile } from "@/types/database";
import type { MatchWithOpponent } from "@/lib/queries/profile";

const JOINED_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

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

export function computeRecentForm(
  matches: MatchWithOpponent[],
  profileId: string
): { recent: Array<"W" | "L" | "D">; winStreak: number } {
  const completed = [...matches]
    .filter((m) => m.status === "completed")
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const results: Array<"W" | "L" | "D"> = completed.map((m) => {
    if (m.is_draw) return "D";
    return m.winner_id === profileId ? "W" : "L";
  });

  let winStreak = 0;
  for (const r of results) {
    if (r === "W") {
      winStreak += 1;
    } else {
      break;
    }
  }

  // Display oldest-to-newest left-to-right (up to last 5)
  const recent = results.slice(0, 5).reverse();
  return { recent, winStreak };
}

export function ProfileHeader({
  profile,
  peakRating,
  matches = [],
  isOwnProfile = false,
  h2h = null,
  onVerifyClick,
}: {
  profile: Profile;
  peakRating?: number;
  matches?: MatchWithOpponent[];
  isOwnProfile?: boolean;
  h2h?: { wins: number; losses: number; draws: number } | null;
  onVerifyClick?: () => void;
}) {
  const tier = getRatingTier(profile.rating);
  const nextProgress = getNextTierProgress(profile.rating);
  const totalGames = profile.wins + profile.losses + profile.draws;
  const winRate =
    totalGames > 0 ? Math.round((profile.wins / totalGames) * 100) : 0;
  const resolvedPeak = peakRating ?? profile.rating;
  const peakDiff = resolvedPeak - profile.rating;
  const { recent, winStreak } = computeRecentForm(matches, profile.id);
  const joinedLabel = JOINED_DATE.format(new Date(profile.created_at));

  let tierProgressPct = 100;
  if (nextProgress && tier.maxElo !== null) {
    const span = Math.max(1, tier.maxElo + 1 - tier.minElo);
    const gained = Math.max(0, profile.rating - tier.minElo);
    tierProgressPct = Math.min(100, Math.round((gained / span) * 100));
  }

  const winsPct = totalGames > 0 ? (profile.wins / totalGames) * 100 : 0;
  const lossesPct = totalGames > 0 ? (profile.losses / totalGames) * 100 : 0;
  const drawsPct = totalGames > 0 ? (profile.draws / totalGames) * 100 : 0;

  return (
    <section className="overflow-hidden rounded-lg border border-border-subtle bg-surface">
      <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-start">
        <div className="flex items-start gap-4">
          <Avatar
            username={profile.username}
            avatarUrl={profile.avatar_url}
            size="lg"
          />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-semibold text-primary">
                @{profile.username}
              </h1>
              <span
                style={{ color: tier.colorHex }}
                className="rounded-md border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-[11px] font-semibold"
              >
                {tier.title}
              </span>
              {profile.leetcode_verified ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-[11px] text-verdict-ac">
                  <span className="h-1.5 w-1.5 rounded-full bg-verdict-ac" />
                  Verified
                </span>
              ) : onVerifyClick ? (
                <button
                  type="button"
                  onClick={onVerifyClick}
                  className="rounded-md border border-border-strong bg-elevated px-2 py-0.5 font-mono text-[11px] text-amber-accent transition-colors duration-150 hover:bg-border-subtle cursor-pointer"
                >
                  Verify LeetCode
                </button>
              ) : (
                <span className="rounded-md border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-[11px] text-muted">
                  Unverified
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-muted">
              {profile.leetcode_username && (
                <>
                  <a
                    href={`https://leetcode.com/u/${encodeURIComponent(
                      profile.leetcode_username
                    )}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 transition-colors duration-150 hover:text-primary"
                  >
                    lc/{profile.leetcode_username}
                    <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                  </a>
                  <span>·</span>
                </>
              )}
              <span>Joined {joinedLabel}</span>
            </div>

            {profile.bio?.trim() ? (
              <p className="max-w-xl pt-0.5 text-sm leading-relaxed text-muted">
                {profile.bio}
              </p>
            ) : null}
          </div>
        </div>

        {(recent.length > 0 ||
          (isOwnProfile && !onVerifyClick) ||
          !isOwnProfile ||
          Boolean(h2h)) && (
          <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0">
            {h2h && h2h.wins + h2h.losses + h2h.draws > 0 && (
              <span
                title="Your head-to-head record against this player"
                className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums"
              >
                <span className="text-muted">H2H</span>
                <span>
                  <span className="text-verdict-ac">{h2h.wins}W</span>
                  <span className="text-muted">-</span>
                  <span className="text-verdict-wa">{h2h.losses}L</span>
                  {h2h.draws > 0 && (
                    <>
                      <span className="text-muted">-</span>
                      <span className="text-muted">{h2h.draws}D</span>
                    </>
                  )}
                </span>
              </span>
            )}
            {winStreak >= 2 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-canvas px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-amber-accent">
                <Flame className="h-3 w-3" strokeWidth={1.75} />
                {winStreak}W
              </span>
            )}
            {recent.length > 0 && (
              <div
                className="flex items-center gap-1"
                aria-label="Recent duel results"
              >
                {recent.map((r, i) => (
                  <span
                    key={`${r}-${i}`}
                    className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded font-mono text-[11px] font-semibold ${
                      r === "W"
                        ? "bg-verdict-ac/15 text-verdict-ac"
                        : r === "L"
                        ? "bg-verdict-wa/15 text-verdict-wa"
                        : "bg-elevated text-muted"
                    }`}
                  >
                    {r}
                  </span>
                ))}
              </div>
            )}
            {isOwnProfile && !onVerifyClick && (
              <Link
                href="/profile?tab=settings"
                className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-medium text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary"
              >
                <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
                Settings
              </Link>
            )}
            {!isOwnProfile && <ProfileChallengeButton targetProfile={profile} />}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 divide-y divide-border-subtle border-t border-border-subtle font-mono sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-muted">
            Rating
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold tabular-nums text-amber-accent">
              {profile.rating}
            </span>
            <span className="truncate text-[11px] tabular-nums text-muted">
              {nextProgress
                ? `${nextProgress.pointsNeeded} to ${nextProgress.nextTitle}`
                : "Max tier"}
            </span>
          </div>
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-elevated">
            <div
              style={{
                width: `${tierProgressPct}%`,
                backgroundColor: tier.colorHex,
              }}
              className="h-full rounded-full transition-all duration-150"
            />
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-muted">
            Peak
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-semibold tabular-nums text-primary">
              {resolvedPeak}
            </span>
            {peakDiff > 0 && (
              <span className="text-[11px] tabular-nums text-muted">
                -{peakDiff}
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-muted">
            Record
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-primary">
            <span className="text-verdict-ac">{profile.wins}</span>
            <span className="text-muted">-</span>
            <span className="text-verdict-wa">{profile.losses}</span>
            <span className="text-muted">-</span>
            <span className="text-muted">{profile.draws}</span>
          </div>
          {totalGames > 0 && (
            <div className="mt-2 flex h-1 w-full overflow-hidden rounded-full bg-elevated">
              {winsPct > 0 && (
                <div
                  style={{ width: `${winsPct}%` }}
                  className="h-full bg-verdict-ac"
                />
              )}
              {lossesPct > 0 && (
                <div
                  style={{ width: `${lossesPct}%` }}
                  className="h-full bg-verdict-wa"
                />
              )}
              {drawsPct > 0 && (
                <div
                  style={{ width: `${drawsPct}%` }}
                  className="h-full bg-border-strong"
                />
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-muted">
            Win Rate
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-semibold tabular-nums text-primary">
              {winRate}%
            </span>
            <span className="text-[11px] tabular-nums text-muted">
              {totalGames} duel{totalGames === 1 ? "" : "s"}
            </span>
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
  h2h?: { wins: number; losses: number; draws: number } | null;
}

export function ProfileView({
  profile,
  matches,
  isOwnProfile,
  h2h = null,
}: ProfileViewProps) {
  const peakRating = computePeakRating(profile.rating, matches, profile.id);

  return (
    <div className="space-y-8">
      <ProfileHeader
        profile={profile}
        peakRating={peakRating}
        matches={matches}
        isOwnProfile={isOwnProfile}
        h2h={h2h}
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
