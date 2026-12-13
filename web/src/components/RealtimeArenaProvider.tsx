"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Challenge, Profile } from "@/types/database";

export interface ChallengeWithProfiles extends Challenge {
  challenger?: Pick<Profile, "id" | "username" | "avatar_url" | "rating"> | null;
  opponent?: Pick<Profile, "id" | "username" | "avatar_url" | "rating"> | null;
}

interface ArenaContextValue {
  currentUser: Profile | null;
  onlineUserIds: Set<string>;
  incomingChallenges: ChallengeWithProfiles[];
  outgoingChallenges: ChallengeWithProfiles[];
  nowMs: number;
  refreshChallenges: () => Promise<void>;
  acceptChallenge: (challengeId: string) => Promise<{ error?: string }>;
  declineChallenge: (challengeId: string) => Promise<{ error?: string }>;
  cancelChallenge: (challengeId: string) => Promise<{ error?: string }>;
}

const ArenaContext = createContext<ArenaContextValue | null>(null);

export function useArena() {
  const ctx = useContext(ArenaContext);
  if (!ctx) {
    throw new Error("useArena must be used within RealtimeArenaProvider");
  }
  return ctx;
}

type CachedProfile = Pick<
  Profile,
  "id" | "username" | "avatar_url" | "rating"
>;

const PROFILE_CACHE_TTL_MS = 60_000;

export function RealtimeArenaProvider({
  currentUser,
  children,
}: {
  currentUser: Profile | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const currentUserId = currentUser?.id ?? null;
  const currentUsername = currentUser?.username ?? null;
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [challenges, setChallenges] = useState<ChallengeWithProfiles[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const profilesCacheRef = useRef<
    Map<string, { profile: CachedProfile; fetchedAt: number }>
  >(new Map());

  const hydrateProfiles = useCallback(
    async (rows: Challenge[]): Promise<ChallengeWithProfiles[]> => {
      if (rows.length === 0) return [];
      const now = Date.now();
      const missingIds = new Set<string>();
      for (const c of rows) {
        const cachedChallenger = profilesCacheRef.current.get(c.challenger_id);
        if (
          !cachedChallenger ||
          now - cachedChallenger.fetchedAt > PROFILE_CACHE_TTL_MS
        ) {
          missingIds.add(c.challenger_id);
        }
        const cachedOpponent = profilesCacheRef.current.get(c.opponent_id);
        if (
          !cachedOpponent ||
          now - cachedOpponent.fetchedAt > PROFILE_CACHE_TTL_MS
        ) {
          missingIds.add(c.opponent_id);
        }
      }

      if (missingIds.size > 0) {
        const supabase = createClient();
        const { data } = await supabase
          .from("profiles")
          .select("id, username, avatar_url, rating")
          .in("id", Array.from(missingIds));

        const fetchedAt = Date.now();
        for (const p of (data ?? []) as CachedProfile[]) {
          profilesCacheRef.current.set(p.id, { profile: p, fetchedAt });
        }
      }

      return rows.map((c) => ({
        ...c,
        challenger:
          profilesCacheRef.current.get(c.challenger_id)?.profile ?? null,
        opponent: profilesCacheRef.current.get(c.opponent_id)?.profile ?? null,
      }));
    },
    []
  );

  const refreshChallenges = useCallback(async () => {
    if (!currentUserId || !isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data } = await supabase
      .from("challenges")
      .select("*")
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });

    if (data) {
      const hydrated = await hydrateProfiles(data as Challenge[]);
      setChallenges(hydrated);
    }
  }, [currentUserId, hydrateProfiles]);

  // 1-second ticker for challenge expiration countdowns
  useEffect(() => {
    if (!currentUserId) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [currentUserId]);

  // Subscribe to Supabase Realtime Presence + Challenges + Match Creation
  useEffect(() => {
    if (!currentUserId || !currentUsername || !isSupabaseConfigured()) return;

    let cancelled = false;
    const supabase = createClient();

    async function loadInitialChallenges() {
      const { data } = await supabase
        .from("challenges")
        .select("*")
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false });

      if (!cancelled && data) {
        const hydrated = await hydrateProfiles(data as Challenge[]);
        if (!cancelled) {
          setChallenges(hydrated);
        }
      }
    }

    void loadInitialChallenges();

    const lobbyChannel = supabase.channel("arena-lobby", {
      config: { presence: { key: currentUserId } },
    });

    lobbyChannel
      .on("presence", { event: "sync" }, () => {
        const state = lobbyChannel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await lobbyChannel.track({
            user_id: currentUserId,
            username: currentUsername,
            online_at: new Date().toISOString(),
          });
        }
      });

    const dbChannel = supabase
      .channel(`user-duel-events:${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "challenges",
        },
        () => {
          void refreshChallenges();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "matches",
        },
        (payload) => {
          const match = payload.new as {
            id?: string;
            player1_id?: string;
            player2_id?: string;
          };
          if (
            match.id &&
            (match.player1_id === currentUserId ||
              match.player2_id === currentUserId)
          ) {
            router.push(`/duel/${match.id}`);
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(lobbyChannel);
      void supabase.removeChannel(dbChannel);
    };
  }, [
    currentUserId,
    currentUsername,
    hydrateProfiles,
    refreshChallenges,
    router,
  ]);

  const acceptChallenge = useCallback(
    async (challengeId: string): Promise<{ error?: string }> => {
      if (!isSupabaseConfigured()) {
        return { error: "Supabase is not configured." };
      }

      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        return { error: "Please sign in again to accept challenges." };
      }

      const engineUrl =
        process.env.NEXT_PUBLIC_ENGINE_URL || "http://localhost:4000";

      try {
        const res = await fetch(
          `${engineUrl}/api/challenges/${encodeURIComponent(challengeId)}/accept`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
          }
        );

        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          match?: { id: string };
        };

        if (!res.ok) {
          return {
            error: body.error || `Failed to accept challenge (${res.status})`,
          };
        }

        if (body.match?.id) {
          router.push(`/duel/${body.match.id}`);
        }
        await refreshChallenges();
        return {};
      } catch {
        return {
          error:
            "Duel engine server is offline. Accepting matches will activate once Phase 4's Node.js server is running.",
        };
      }
    },
    [refreshChallenges, router]
  );

  const declineChallenge = useCallback(
    async (challengeId: string): Promise<{ error?: string }> => {
      const supabase = createClient();
      const { error } = await supabase
        .from("challenges")
        .update({ status: "declined" })
        .eq("id", challengeId);

      if (error) return { error: error.message };
      await refreshChallenges();
      return {};
    },
    [refreshChallenges]
  );

  const cancelChallenge = useCallback(
    async (challengeId: string): Promise<{ error?: string }> => {
      const supabase = createClient();
      const { error } = await supabase
        .from("challenges")
        .update({ status: "cancelled" })
        .eq("id", challengeId);

      if (error) return { error: error.message };
      await refreshChallenges();
      return {};
    },
    [refreshChallenges]
  );

  const activeChallenges = useMemo(
    () =>
      challenges.filter(
        (c) =>
          c.status === "pending" && new Date(c.expires_at).getTime() > nowMs
      ),
    [challenges, nowMs]
  );

  const incomingChallenges = useMemo(
    () =>
      currentUser
        ? activeChallenges.filter((c) => c.opponent_id === currentUser.id)
        : [],
    [activeChallenges, currentUser]
  );

  const outgoingChallenges = useMemo(
    () =>
      currentUser
        ? activeChallenges.filter((c) => c.challenger_id === currentUser.id)
        : [],
    [activeChallenges, currentUser]
  );

  const value = useMemo<ArenaContextValue>(
    () => ({
      currentUser,
      onlineUserIds,
      incomingChallenges,
      outgoingChallenges,
      nowMs,
      refreshChallenges,
      acceptChallenge,
      declineChallenge,
      cancelChallenge,
    }),
    [
      currentUser,
      onlineUserIds,
      incomingChallenges,
      outgoingChallenges,
      nowMs,
      refreshChallenges,
      acceptChallenge,
      declineChallenge,
      cancelChallenge,
    ]
  );

  return (
    <ArenaContext.Provider value={value}>{children}</ArenaContext.Provider>
  );
}
