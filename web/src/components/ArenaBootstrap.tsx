import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { RealtimeArenaProvider } from "@/components/RealtimeArenaProvider";
import { IncomingChallengePopup } from "@/components/IncomingChallengePopup";

export async function ArenaBootstrap({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = await getCurrentUserWithProfile();

  return (
    <RealtimeArenaProvider currentUser={profile}>
      {children}
      {profile && <IncomingChallengePopup />}
    </RealtimeArenaProvider>
  );
}
