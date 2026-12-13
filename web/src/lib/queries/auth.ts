import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export interface CurrentUserResult {
  user: User | null;
  profile: Profile | null;
}

/**
 * Deduplicates auth + profile queries across Server Components within a single
 * Next.js request (Navbar, ArenaBootstrap, and page handlers share one lookup).
 */
export const getCurrentUserWithProfile = cache(
  async (): Promise<CurrentUserResult> => {
    const isConfigured = Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );

    if (!isConfigured) {
      return { user: null, profile: null };
    }

    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        return { user: null, profile: null };
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      return {
        user,
        profile: (profile as Profile | null) ?? null,
      };
    } catch {
      return { user: null, profile: null };
    }
  }
);
