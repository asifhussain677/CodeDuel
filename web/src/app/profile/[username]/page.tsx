import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserMatchHistory } from "@/lib/queries/profile";
import { ProfileView } from "@/components/ProfileView";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .ilike("username", username)
    .maybeSingle();

  if (!profile) {
    notFound();
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const typedProfile = profile as Profile;
  const matches = await getUserMatchHistory(typedProfile.id);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <ProfileView
        profile={typedProfile}
        matches={matches}
        isOwnProfile={user?.id === typedProfile.id}
      />
    </div>
  );
}
