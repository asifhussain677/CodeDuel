import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { getUserMatchHistory } from "@/lib/queries/profile";
import { OwnProfileTabs } from "@/components/OwnProfileTabs";
import type { LeetCodeVerification } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function MyProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { user, profile } = await getCurrentUserWithProfile();

  if (!user) {
    redirect("/login?next=/profile");
  }

  if (!profile) {
    redirect("/dashboard");
  }

  const resolvedParams = await searchParams;
  const initialTab =
    resolvedParams.tab === "settings" ? "settings" : "overview";

  const supabase = await createClient();
  let verification: LeetCodeVerification | null = null;
  try {
    const { data } = await supabase
      .from("leetcode_verifications")
      .select("*")
      .eq("user_id", user.id)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    verification = (data as LeetCodeVerification | null) ?? null;
  } catch {
    verification = null;
  }

  const matches = await getUserMatchHistory(user.id);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <OwnProfileTabs
        profile={profile}
        matches={matches}
        initialVerification={verification}
        initialTab={initialTab}
      />
    </div>
  );
}
