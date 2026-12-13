"use client";

import { useState } from "react";
import { BarChart3, SlidersHorizontal } from "lucide-react";
import { ProfileHeader, computePeakRating } from "@/components/ProfileView";
import { RatingGraph } from "@/components/RatingGraph";
import { MatchHistoryTable } from "@/components/MatchHistoryTable";
import { LeetCodeVerifyPanel } from "@/components/LeetCodeVerifyPanel";
import { EditProfileForm } from "@/components/EditProfileForm";
import type { LeetCodeVerification, Profile } from "@/types/database";
import type { MatchWithOpponent } from "@/lib/queries/profile";

export function OwnProfileTabs({
  profile,
  matches,
  initialVerification,
  initialTab = "overview",
}: {
  profile: Profile;
  matches: MatchWithOpponent[];
  initialVerification: LeetCodeVerification | null;
  initialTab?: "overview" | "settings";
}) {
  const [tab, setTab] = useState<"overview" | "settings">(initialTab);
  const peakRating = computePeakRating(profile.rating, matches, profile.id);

  return (
    <div className="space-y-6">
      <ProfileHeader
        profile={profile}
        peakRating={peakRating}
        matches={matches}
        isOwnProfile={true}
        onVerifyClick={() => setTab("settings")}
      />

      <div className="flex items-center gap-6 border-b border-border-subtle text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={`-mb-px inline-flex items-center gap-1.5 border-b-2 pb-2.5 transition-colors duration-150 cursor-pointer ${
            tab === "overview"
              ? "border-primary text-primary"
              : "border-transparent text-muted hover:text-primary"
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Overview</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("settings")}
          className={`-mb-px inline-flex items-center gap-1.5 border-b-2 pb-2.5 transition-colors duration-150 cursor-pointer ${
            tab === "settings"
              ? "border-primary text-primary"
              : "border-transparent text-muted hover:text-primary"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Settings</span>
          {!profile.leetcode_verified && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-amber-accent"
              title="LeetCode verification pending"
            />
          )}
        </button>
      </div>

      {tab === "overview" ? (
        <div className="space-y-6">
          {!profile.leetcode_verified && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface px-4 py-2.5 text-xs">
              <span className="text-muted">LeetCode handle unverified</span>
              <button
                type="button"
                onClick={() => setTab("settings")}
                className="font-medium text-amber-accent underline underline-offset-4 hover:text-primary cursor-pointer"
              >
                Verify now
              </button>
            </div>
          )}

          <RatingGraph
            profileId={profile.id}
            currentRating={profile.rating}
            matches={matches}
          />
          <MatchHistoryTable profileId={profile.id} matches={matches} />
        </div>
      ) : (
        <div className="space-y-8">
          <LeetCodeVerifyPanel
            profile={profile}
            initialVerification={initialVerification}
          />
          <div className="border-t border-border-subtle pt-8">
            <EditProfileForm profile={profile} />
          </div>
        </div>
      )}
    </div>
  );
}
