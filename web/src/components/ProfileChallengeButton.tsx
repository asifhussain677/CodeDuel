"use client";

import { useState } from "react";
import { Swords } from "lucide-react";
import { useArena } from "@/components/RealtimeArenaProvider";
import { ChallengeModal } from "@/components/ChallengeModal";
import type { Profile } from "@/types/database";

export function ProfileChallengeButton({
  targetProfile,
}: {
  targetProfile: Profile;
}) {
  const { currentUser, onlineUserIds } = useArena();
  const [modalOpen, setModalOpen] = useState(false);

  if (!currentUser || currentUser.id === targetProfile.id) {
    return null;
  }

  const canChallenge = Boolean(
    currentUser.leetcode_verified && targetProfile.leetcode_verified
  );
  const isOnline = onlineUserIds.has(targetProfile.id);

  const disabledReason = !currentUser.leetcode_verified
    ? "Verify your LeetCode handle first"
    : !targetProfile.leetcode_verified
    ? "Opponent LeetCode handle is unverified"
    : `Challenge @${targetProfile.username}`;

  return (
    <>
      <button
        type="button"
        disabled={!canChallenge}
        onClick={() => setModalOpen(true)}
        title={disabledReason}
        className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted/60 sm:text-sm cursor-pointer"
      >
        {isOnline && (
          <span
            className="h-2 w-2 rounded-full bg-verdict-ac"
            aria-hidden="true"
          />
        )}
        <Swords className="h-3.5 w-3.5" strokeWidth={1.75} />
        Challenge
      </button>

      {modalOpen && (
        <ChallengeModal
          opponent={targetProfile}
          onClose={() => setModalOpen(false)}
        />
      )}
    </>
  );
}
