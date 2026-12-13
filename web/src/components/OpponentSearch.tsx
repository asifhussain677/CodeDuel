"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, Swords, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useArena } from "@/components/RealtimeArenaProvider";
import { Avatar } from "@/components/Avatar";
import { ChallengeModal } from "@/components/ChallengeModal";
import type { Profile } from "@/types/database";

export function OpponentSearch() {
  const { currentUser, onlineUserIds } = useArena();
  const currentUserId = currentUser?.id ?? null;
  const [query, setQuery] = useState("");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [results, setResults] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(Boolean(currentUserId));
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedOpponent, setSelectedOpponent] = useState<Profile | null>(
    null
  );

  const onlinePeerIds = useMemo(() => {
    return Array.from(onlineUserIds)
      .filter((id) => id !== currentUserId)
      .sort();
  }, [onlineUserIds, currentUserId]);

  const onlineFilterKey = onlineOnly ? onlinePeerIds.join(",") : "";

  useEffect(() => {
    if (!currentUserId) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (onlineOnly && onlinePeerIds.length === 0) {
        if (!cancelled) {
          setResults([]);
          setSearchError(null);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setSearchError(null);
      try {
        const supabase = createClient();
        let req = supabase
          .from("profiles")
          .select("*")
          .neq("id", currentUserId)
          .order("rating", { ascending: false })
          .limit(25);

        if (onlineOnly) {
          req = req.in("id", onlinePeerIds);
        }

        const trimmed = query.trim();
        if (trimmed) {
          req = req.ilike("username", `%${trimmed}%`);
        }

        const { data, error } = await req;
        if (!cancelled) {
          if (error) {
            setSearchError(error.message);
            setResults([]);
          } else {
            setResults((data ?? []) as Profile[]);
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [currentUserId, query, onlineOnly, onlineFilterKey, onlinePeerIds]);

  const filteredResults = onlineOnly
    ? results.filter((p) => onlineUserIds.has(p.id))
    : results;

  const sortedResults = [...filteredResults].sort((a, b) => {
    const aOnline = onlineUserIds.has(a.id) ? 1 : 0;
    const bOnline = onlineUserIds.has(b.id) ? 1 : 0;
    if (aOnline !== bOnline) return bOnline - aOnline;
    return b.rating - a.rating;
  });

  const canSendChallenges = Boolean(currentUser?.leetcode_verified);
  const onlinePeerCount = onlinePeerIds.length;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-primary">Players</h2>
        </div>

        <button
          type="button"
          onClick={() => setOnlineOnly((prev) => !prev)}
          className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors duration-150 cursor-pointer ${
            onlineOnly
              ? "border-verdict-ac/50 bg-surface text-primary"
              : "border-border-subtle bg-surface text-muted hover:border-border-strong hover:text-primary"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              onlineOnly || onlinePeerCount > 0
                ? "bg-verdict-ac"
                : "bg-muted/50"
            }`}
          />
          Online ({onlinePeerCount})
        </button>
      </div>

      <div className="relative mb-3">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
          strokeWidth={1.75}
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by handle..."
          className="w-full rounded-md border border-border-subtle bg-surface py-2 pl-9 pr-3 font-mono text-xs text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
        />
      </div>

      <div className="rounded-lg border border-border-subtle bg-surface">
        <div className="hidden h-9 grid-cols-12 items-center border-b border-border-subtle px-3 font-mono text-[11px] uppercase tracking-wider text-muted sm:grid">
          <div className="col-span-5">Handle</div>
          <div className="col-span-2 text-right">Elo</div>
          <div className="col-span-2 text-right">W-L-D</div>
          <div className="col-span-3 text-right">Action</div>
        </div>

        <div className="divide-y divide-border-subtle">
          {!currentUser ? (
            <div className="px-4 py-6 text-xs text-verdict-wa">
              Profile unavailable. Run supabase/02_rls.sql in Supabase SQL
              Editor and refresh.
            </div>
          ) : searchError ? (
            <div className="px-4 py-6 text-xs text-verdict-wa">
              {searchError}
            </div>
          ) : loading ? (
            <div className="flex items-center gap-2 px-4 py-6 text-xs text-muted">
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                strokeWidth={1.75}
              />
              Loading players...
            </div>
          ) : sortedResults.length === 0 ? (
            <div className="px-4 py-6 text-xs text-muted">
              {onlineOnly
                ? "No opponents online right now."
                : "No matching handles."}
            </div>
          ) : (
            sortedResults.map((player) => {
              const isOnline = onlineUserIds.has(player.id);
              const bothVerified =
                canSendChallenges && player.leetcode_verified;

              return (
                <div
                  key={player.id}
                  className="grid min-h-[48px] grid-cols-12 items-center gap-2 px-3 py-2 transition-colors duration-150 hover:bg-elevated/60"
                >
                  <div className="col-span-7 flex min-w-0 items-center gap-2.5 sm:col-span-5">
                    <Avatar
                      username={player.username}
                      avatarUrl={player.avatar_url}
                      size="sm"
                    />
                    <span
                      title={isOnline ? "Online" : "Offline"}
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        isOnline ? "bg-verdict-ac" : "bg-border-strong"
                      }`}
                    />
                    <Link
                      href={`/profile/${player.username}`}
                      className="truncate font-mono text-xs font-medium text-primary hover:underline"
                    >
                      @{player.username}
                    </Link>
                    {!player.leetcode_verified && (
                      <span className="hidden rounded-md border border-border-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted md:inline">
                        Unverified
                      </span>
                    )}
                  </div>

                  <div className="col-span-2 hidden text-right font-mono text-xs tabular-nums text-amber-accent sm:block">
                    {player.rating}
                  </div>

                  <div className="col-span-2 hidden text-right font-mono text-xs tabular-nums text-muted sm:block">
                    {player.wins}-{player.losses}-{player.draws}
                  </div>

                  <div className="col-span-5 flex items-center justify-end gap-3 sm:col-span-3">
                    <span className="font-mono text-xs tabular-nums text-amber-accent sm:hidden">
                      {player.rating}
                    </span>
                    <button
                      type="button"
                      disabled={!bothVerified}
                      onClick={() => setSelectedOpponent(player)}
                      title={
                        !canSendChallenges
                          ? "Verify your LeetCode handle first"
                          : !player.leetcode_verified
                          ? "Opponent LeetCode handle is unverified"
                          : `Challenge @${player.username}`
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted/60 cursor-pointer"
                    >
                      <Swords className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Challenge
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {selectedOpponent && (
        <ChallengeModal
          opponent={selectedOpponent}
          onClose={() => setSelectedOpponent(null)}
        />
      )}
    </section>
  );
}
