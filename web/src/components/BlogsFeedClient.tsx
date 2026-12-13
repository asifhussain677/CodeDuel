"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronUp,
  MessageSquare,
  Plus,
  Search,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatBlogDate, stripMarkdownSnippet } from "@/lib/blogs";
import { BASE_RATING, getRatingTier } from "@/lib/rating";
import type { BlogFeedItem } from "@/lib/queries/blogs";
import { Avatar } from "@/components/Avatar";

type SortMode = "newest" | "votes" | "discussed";

const SORT_OPTIONS: { key: SortMode; label: string }[] = [
  { key: "newest", label: "Newest" },
  { key: "votes", label: "Most Voted" },
  { key: "discussed", label: "Most Discussed" },
];

export function BlogsFeedClient({
  initialPosts,
  currentUserId,
  initialCompany = "",
  initialTag = "",
  initialQuery = "",
}: {
  initialPosts: BlogFeedItem[];
  currentUserId: string | null;
  initialCompany?: string;
  initialTag?: string;
  initialQuery?: string;
}) {
  const router = useRouter();
  const [posts, setPosts] = useState<BlogFeedItem[]>(initialPosts);
  const [sortBy, setSortBy] = useState<SortMode>("newest");
  const [query, setQuery] = useState(initialQuery);
  const [selectedCompany, setSelectedCompany] = useState(initialCompany);
  const [selectedTag, setSelectedTag] = useState(initialTag);
  const [pendingLikeId, setPendingLikeId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const companyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const post of posts) {
      if (post.company) {
        counts.set(post.company, (counts.get(post.company) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12);
  }, [posts]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const post of posts) {
      for (const tag of post.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 16);
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = posts.filter((post) => {
      if (
        selectedCompany &&
        post.company?.toLowerCase() !== selectedCompany.toLowerCase()
      ) {
        return false;
      }
      if (selectedTag && !post.tags.includes(selectedTag.toLowerCase())) {
        return false;
      }
      if (!needle) return true;

      const haystack = [
        post.title,
        post.company ?? "",
        post.role ?? "",
        post.author?.username ?? "",
        post.tags.join(" "),
        post.content,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "votes") {
        return (
          b.likeCount - a.likeCount ||
          Date.parse(b.created_at) - Date.parse(a.created_at)
        );
      }
      if (sortBy === "discussed") {
        return (
          b.commentCount - a.commentCount ||
          Date.parse(b.created_at) - Date.parse(a.created_at)
        );
      }
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
  }, [posts, query, selectedCompany, selectedTag, sortBy]);

  const totalComments = useMemo(
    () => posts.reduce((sum, p) => sum + p.commentCount, 0),
    [posts]
  );

  async function handleToggleLike(post: BlogFeedItem) {
    if (!currentUserId) {
      router.push("/login?next=/blogs");
      return;
    }
    if (pendingLikeId === post.id) return;

    setActionError(null);
    setPendingLikeId(post.id);

    const nextLiked = !post.viewerHasLiked;
    const delta = nextLiked ? 1 : -1;

    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id
          ? {
              ...item,
              viewerHasLiked: nextLiked,
              likeCount: Math.max(0, item.likeCount + delta),
            }
          : item
      )
    );

    const supabase = createClient();
    const { error } = nextLiked
      ? await supabase
          .from("blog_likes")
          .insert({ blog_id: post.id, user_id: currentUserId })
      : await supabase
          .from("blog_likes")
          .delete()
          .eq("blog_id", post.id)
          .eq("user_id", currentUserId);

    if (error) {
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? {
                ...item,
                viewerHasLiked: post.viewerHasLiked,
                likeCount: post.likeCount,
              }
            : item
        )
      );
      setActionError(error.message);
    }

    setPendingLikeId(null);
  }

  const hasActiveFilters = Boolean(
    selectedCompany || selectedTag || query.trim()
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border-subtle bg-surface p-5">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-primary">
            Discuss
          </h1>
          <span className="rounded-md border border-border-subtle bg-canvas px-2.5 py-0.5 font-mono text-xs tabular-nums text-muted">
            {filteredPosts.length} posts
          </span>
        </div>

        <Link
          href={currentUserId ? "/blogs/new" : "/login?next=/blogs/new"}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
          New post
        </Link>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-md border border-border-subtle bg-surface p-0.5 font-mono text-xs">
              {SORT_OPTIONS.map((opt) => {
                const active = sortBy === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSortBy(opt.key)}
                    className={`rounded px-3 py-1.5 transition-colors duration-150 cursor-pointer ${
                      active
                        ? "bg-elevated font-semibold text-primary"
                        : "text-muted hover:text-primary"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-80">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, company, role, tag..."
                className="h-10 w-full rounded-md border border-border-subtle bg-surface pl-9 pr-9 text-sm text-primary placeholder-muted/60 outline-none transition-colors duration-150 focus:border-border-strong"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              {selectedCompany && (
                <button
                  type="button"
                  onClick={() => setSelectedCompany("")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-accent/40 bg-amber-accent/10 px-2 py-0.5 text-amber-accent hover:bg-amber-accent/15 cursor-pointer"
                >
                  company: {selectedCompany}
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              )}
              {selectedTag && (
                <button
                  type="button"
                  onClick={() => setSelectedTag("")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-elevated px-2 py-0.5 text-primary hover:border-muted cursor-pointer"
                >
                  #{selectedTag}
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedCompany("");
                  setSelectedTag("");
                  setQuery("");
                }}
                className="text-muted underline underline-offset-4 hover:text-primary cursor-pointer"
              >
                Clear all
              </button>
            </div>
          )}

          {actionError && (
            <div className="rounded-md border border-verdict-wa/40 bg-verdict-wa/10 px-3 py-2 text-xs text-verdict-wa">
              {actionError}
            </div>
          )}

          <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
            {filteredPosts.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-muted">
                {posts.length === 0
                  ? "No interview posts yet. Share the first experience."
                  : "No posts match the current filters."}
              </div>
            ) : (
              filteredPosts.map((post) => {
                const authorName = post.author?.username ?? "player";
                const authorRating = post.author?.rating ?? BASE_RATING;
                const authorTier = getRatingTier(authorRating);
                const excerpt = stripMarkdownSnippet(post.content, 160);

                return (
                  <article
                    key={post.id}
                    className="flex items-start justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-elevated/50"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <Link
                        href={`/profile/${authorName}`}
                        className="mt-0.5 shrink-0"
                      >
                        <Avatar
                          username={authorName}
                          avatarUrl={post.author?.avatar_url}
                          size="md"
                        />
                      </Link>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/blogs/${post.id}`}
                            className="text-base font-semibold text-primary transition-colors duration-150 hover:text-amber-accent"
                          >
                            {post.title}
                          </Link>

                          {post.company && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedCompany((prev) =>
                                  prev.toLowerCase() ===
                                  post.company!.toLowerCase()
                                    ? ""
                                    : post.company!
                                )
                              }
                              className="rounded-md border border-amber-accent/30 bg-amber-accent/10 px-2 py-0.5 font-mono text-xs font-medium text-amber-accent transition-colors duration-150 hover:bg-amber-accent/20 cursor-pointer"
                            >
                              {post.company}
                            </button>
                          )}

                          {post.role && (
                            <span className="rounded-md border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-xs text-muted">
                              {post.role}
                            </span>
                          )}
                        </div>

                        {excerpt && (
                          <p className="line-clamp-1 text-sm text-muted">
                            {excerpt}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-muted">
                          <Link
                            href={`/profile/${authorName}`}
                            className="hover:text-primary hover:underline"
                          >
                            @{authorName}
                          </Link>
                          <span
                            style={{ color: authorTier.colorHex }}
                            className="text-[11px] font-medium"
                          >
                            {authorTier.title}
                          </span>
                          <span className="tabular-nums text-amber-accent">
                            {authorRating}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">
                            {formatBlogDate(post.created_at)}
                          </span>

                          {post.tags.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {post.tags.slice(0, 3).map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() =>
                                    setSelectedTag((prev) =>
                                      prev === tag ? "" : tag
                                    )
                                  }
                                  className="rounded border border-border-subtle bg-canvas px-1.5 py-0.5 text-[10px] text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary cursor-pointer"
                                >
                                  #{tag}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 pt-0.5 font-mono text-xs tabular-nums">
                      <button
                        type="button"
                        disabled={pendingLikeId === post.id}
                        onClick={() => handleToggleLike(post)}
                        title={post.viewerHasLiked ? "Remove upvote" : "Upvote"}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 transition-colors duration-150 cursor-pointer ${
                          post.viewerHasLiked
                            ? "border-amber-accent/50 bg-amber-accent/10 text-amber-accent"
                            : "border-border-subtle bg-canvas text-muted hover:border-border-strong hover:text-primary"
                        }`}
                      >
                        <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>{post.likeCount}</span>
                      </button>

                      <Link
                        href={`/blogs/${post.id}#comments`}
                        className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-canvas px-2 py-1 text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary"
                      >
                        <MessageSquare
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                        />
                        <span>{post.commentCount}</span>
                      </Link>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>

        <aside className="space-y-4 lg:col-span-3">
          <div className="rounded-lg border border-border-subtle bg-surface p-4">
            <h2 className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Companies
            </h2>
            {companyCounts.length === 0 ? (
              <p className="mt-2.5 text-xs text-muted">No companies yet.</p>
            ) : (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {companyCounts.map(([company, count]) => {
                  const active =
                    selectedCompany.toLowerCase() === company.toLowerCase();
                  return (
                    <button
                      key={company}
                      type="button"
                      onClick={() =>
                        setSelectedCompany((prev) =>
                          prev.toLowerCase() === company.toLowerCase()
                            ? ""
                            : company
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors duration-150 cursor-pointer ${
                        active
                          ? "border-amber-accent/50 bg-amber-accent/15 text-amber-accent"
                          : "border-border-subtle bg-canvas text-primary hover:border-border-strong"
                      }`}
                    >
                      <span>{company}</span>
                      <span className="tabular-nums text-muted">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border-subtle bg-surface p-4">
            <h2 className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Popular Tags
            </h2>
            {tagCounts.length === 0 ? (
              <p className="mt-2.5 text-xs text-muted">No tags yet.</p>
            ) : (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {tagCounts.map(([tag, count]) => {
                  const active = selectedTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSelectedTag((prev) => (prev === tag ? "" : tag))
                      }
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors duration-150 cursor-pointer ${
                        active
                          ? "border-amber-accent/50 bg-amber-accent/15 text-amber-accent"
                          : "border-border-subtle bg-canvas text-muted hover:border-border-strong hover:text-primary"
                      }`}
                    >
                      <span>#{tag}</span>
                      <span className="tabular-nums">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border-subtle bg-surface px-4 py-3 font-mono text-xs tabular-nums text-muted">
            <span>{posts.length} posts</span>
            <span>{totalComments} replies</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
