import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { OpponentSearch } from "@/components/OpponentSearch";
import { ChallengeCenter } from "@/components/ChallengeCenter";
import { ArenaCapacityBadge } from "@/components/ArenaCapacityBadge";
import { BASE_RATING } from "@/lib/rating";
import type { Match } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { user, profile: typedProfile } = await getCurrentUserWithProfile();

  if (!user) {
    redirect("/login?next=/dashboard");
  }

  let activeMatch: Match | null = null;
  let activeOpponentName = "opponent";

  if (typedProfile) {
    const supabase = await createClient();
    const { data: activeData } = await supabase
      .from("matches")
      .select("*")
      .eq("status", "active")
      .or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeData) {
      activeMatch = activeData as Match;
      const opponentId =
        activeMatch.player1_id === user.id
          ? activeMatch.player2_id
          : activeMatch.player1_id;

      const { data: oppData } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", opponentId)
        .maybeSingle();

      if (oppData?.username) {
        activeOpponentName = oppData.username;
      }
    }
  }

  const myActiveScore = activeMatch
    ? activeMatch.player1_id === user.id
      ? activeMatch.player1_score
      : activeMatch.player2_score
    : 0;
  const oppActiveScore = activeMatch
    ? activeMatch.player1_id === user.id
      ? activeMatch.player2_score
      : activeMatch.player1_score
    : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-primary">
            Arena
          </h1>
          <p className="mt-0.5 font-mono text-xs text-muted">
            @{typedProfile?.username ?? "unknown"} ·{" "}
            <span className="tabular-nums text-amber-accent">
              {typedProfile?.rating ?? BASE_RATING} Elo
            </span>{" "}
            ·{" "}
            <span className="tabular-nums">
              {typedProfile
                ? `${typedProfile.wins}W-${typedProfile.losses}L-${typedProfile.draws}D`
                : "0W-0L-0D"}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs">
          <ArenaCapacityBadge />
          {typedProfile?.leetcode_verified ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2.5 py-1 text-verdict-ac">
              <span className="h-1.5 w-1.5 rounded-full bg-verdict-ac" />
              LC Verified
            </span>
          ) : (
            <Link
              href="/profile?tab=settings"
              className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 py-1 text-amber-accent transition-colors duration-150 hover:bg-elevated"
            >
              LC Unverified · Verify
            </Link>
          )}
        </div>
      </div>

      {activeMatch && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-accent/40 bg-surface px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <span className="font-semibold text-amber-accent">LIVE DUEL</span>
            <span className="text-primary">vs @{activeOpponentName}</span>
            <span className="tabular-nums text-muted">
              Score {myActiveScore}-{oppActiveScore}
            </span>
          </div>
          <Link
            href={`/duel/${activeMatch.id}`}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
          >
            Rejoin duel
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Link>
        </div>
      )}

      {!typedProfile ? (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 px-3.5 py-2.5 text-xs text-verdict-wa">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>
            Player profile row missing. Run supabase/02_rls.sql in Supabase SQL
            Editor and refresh.
          </span>
        </div>
      ) : !typedProfile.leetcode_verified ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4 text-xs text-muted">
          <span>
            {typedProfile.leetcode_username
              ? `Handle "${typedProfile.leetcode_username}" saved. Verify your LeetCode handle via bio token in Profile to start dueling.`
              : "Set and verify your LeetCode handle via bio token in Profile to start dueling."}
          </span>
          <Link
            href="/profile?tab=settings"
            className="font-medium text-primary underline underline-offset-4 hover:text-amber-accent"
          >
            Verify in profile
          </Link>
        </div>
      ) : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <OpponentSearch />
        </div>
        <div className="lg:col-span-4">
          <ChallengeCenter />
        </div>
      </div>
    </div>
  );
}
