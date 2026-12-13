"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ChevronUp,
  Loader2,
  MessageSquare,
  Pencil,
  Trash2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatBlogDate } from "@/lib/blogs";
import { BASE_RATING, getRatingTier } from "@/lib/rating";
import type { BlogCommentWithAuthor, BlogDetail } from "@/lib/queries/blogs";
import type { Profile } from "@/types/database";
import { Avatar } from "@/components/Avatar";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

type CommentSort = "oldest" | "newest";

export function BlogDetailClient({
  initialBlog,
  currentUserId,
  currentProfile,
}: {
  initialBlog: BlogDetail;
  currentUserId: string | null;
  currentProfile: Profile | null;
}) {
  const router = useRouter();
  const [blog, setBlog] = useState(initialBlog);
  const [commentSort, setCommentSort] = useState<CommentSort>("oldest");

  const [likePending, setLikePending] = useState(false);
  const [deleteConfirming, setDeleteConfirming] = useState(false);
  const [deletingBlog, setDeletingBlog] = useState(false);

  const [newComment, setNewComment] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentContent, setEditingCommentContent] = useState("");
  const [savingCommentId, setSavingCommentId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(
    null
  );
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<
    string | null
  >(null);

  const [error, setError] = useState<string | null>(null);

  const isAuthor = currentUserId === blog.author_id;
  const authorName = blog.author?.username ?? "player";
  const wasEdited =
    Date.parse(blog.updated_at) - Date.parse(blog.created_at) > 5_000;

  const sortedComments = useMemo(() => {
    if (commentSort === "oldest") {
      return blog.comments;
    }
    return [...blog.comments].reverse();
  }, [blog.comments, commentSort]);

  async function handleToggleLike() {
    if (!currentUserId) {
      router.push(`/login?next=/blogs/${blog.id}`);
      return;
    }
    if (likePending) return;

    setError(null);
    setLikePending(true);

    const nextLiked = !blog.viewerHasLiked;
    const prevLiked = blog.viewerHasLiked;
    const prevCount = blog.likeCount;

    setBlog((prev) => ({
      ...prev,
      viewerHasLiked: nextLiked,
      likeCount: Math.max(0, prev.likeCount + (nextLiked ? 1 : -1)),
    }));

    const supabase = createClient();
    const { error: likeErr } = nextLiked
      ? await supabase
          .from("blog_likes")
          .insert({ blog_id: blog.id, user_id: currentUserId })
      : await supabase
          .from("blog_likes")
          .delete()
          .eq("blog_id", blog.id)
          .eq("user_id", currentUserId);

    if (likeErr) {
      setBlog((prev) => ({
        ...prev,
        viewerHasLiked: prevLiked,
        likeCount: prevCount,
      }));
      setError(likeErr.message);
    }

    setLikePending(false);
  }

  async function handleDeleteBlog() {
    if (!isAuthor || deletingBlog) return;

    setError(null);
    setDeletingBlog(true);

    const supabase = createClient();
    const { error: deleteErr } = await supabase
      .from("blogs")
      .delete()
      .eq("id", blog.id);

    if (deleteErr) {
      setError(deleteErr.message);
      setDeletingBlog(false);
      return;
    }

    router.push("/blogs");
    router.refresh();
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUserId) {
      router.push(`/login?next=/blogs/${blog.id}`);
      return;
    }

    const trimmed = newComment.trim();
    if (!trimmed) {
      setError("Comment cannot be empty.");
      return;
    }
    if (trimmed.length > 2000) {
      setError("Comment cannot exceed 2000 characters.");
      return;
    }

    setError(null);
    setPostingComment(true);

    const supabase = createClient();
    const { data, error: insertErr } = await supabase
      .from("blog_comments")
      .insert({
        blog_id: blog.id,
        author_id: currentUserId,
        content: trimmed,
      })
      .select("*")
      .single();

    if (insertErr || !data) {
      setError(insertErr?.message ?? "Failed to post comment.");
      setPostingComment(false);
      return;
    }

    const created: BlogCommentWithAuthor = {
      ...(data as BlogCommentWithAuthor),
      author: currentProfile
        ? {
            id: currentProfile.id,
            username: currentProfile.username,
            avatar_url: currentProfile.avatar_url,
            rating: currentProfile.rating,
          }
        : null,
    };

    setBlog((prev) => ({
      ...prev,
      commentCount: prev.commentCount + 1,
      comments: [...prev.comments, created],
    }));
    setNewComment("");
    setPostingComment(false);
    router.refresh();
  }

  async function handleSaveCommentEdit(commentId: string) {
    const trimmed = editingCommentContent.trim();
    if (!trimmed) {
      setError("Comment cannot be empty.");
      return;
    }
    if (trimmed.length > 2000) {
      setError("Comment cannot exceed 2000 characters.");
      return;
    }

    setError(null);
    setSavingCommentId(commentId);

    const supabase = createClient();
    const { data, error: updateErr } = await supabase
      .from("blog_comments")
      .update({ content: trimmed })
      .eq("id", commentId)
      .select("content, updated_at")
      .single();

    if (updateErr || !data) {
      setError(updateErr?.message ?? "Failed to update comment.");
      setSavingCommentId(null);
      return;
    }

    setBlog((prev) => ({
      ...prev,
      comments: prev.comments.map((c) =>
        c.id === commentId
          ? { ...c, content: data.content, updated_at: data.updated_at }
          : c
      ),
    }));
    setEditingCommentId(null);
    setEditingCommentContent("");
    setSavingCommentId(null);
  }

  async function handleDeleteComment(commentId: string) {
    setError(null);
    setDeletingCommentId(commentId);

    const supabase = createClient();
    const { error: deleteErr } = await supabase
      .from("blog_comments")
      .delete()
      .eq("id", commentId);

    if (deleteErr) {
      setError(deleteErr.message);
      setDeletingCommentId(null);
      return;
    }

    setBlog((prev) => ({
      ...prev,
      commentCount: Math.max(0, prev.commentCount - 1),
      comments: prev.comments.filter((c) => c.id !== commentId),
    }));
    setConfirmDeleteCommentId(null);
    setDeletingCommentId(null);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/blogs"
          className="inline-flex items-center gap-1.5 font-mono text-sm text-muted transition-colors duration-150 hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          All posts
        </Link>

        {isAuthor && (
          <div className="flex items-center gap-2">
            <Link
              href={`/blogs/${blog.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-3.5 py-1.5 text-sm font-medium text-primary transition-colors duration-150 hover:border-border-strong hover:bg-elevated"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
              Edit
            </Link>

            {deleteConfirming ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={deletingBlog}
                  onClick={handleDeleteBlog}
                  className="inline-flex items-center gap-1 rounded-md bg-verdict-wa px-3 py-1.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-verdict-wa/90 disabled:opacity-50 cursor-pointer"
                >
                  {deletingBlog && (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      strokeWidth={1.75}
                    />
                  )}
                  Confirm delete
                </button>
                <button
                  type="button"
                  disabled={deletingBlog}
                  onClick={() => setDeleteConfirming(false)}
                  className="rounded-md border border-border-subtle bg-surface px-3 py-1.5 text-sm font-medium text-muted hover:text-primary cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setDeleteConfirming(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-3.5 py-1.5 text-sm font-medium text-muted transition-colors duration-150 hover:border-verdict-wa/50 hover:text-verdict-wa cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-sm text-verdict-wa">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{error}</span>
        </div>
      )}

      <article className="overflow-hidden rounded-lg border border-border-subtle bg-surface">
        <div className="border-b border-border-subtle px-5 py-5">
          <h1 className="text-2xl font-semibold tracking-tight text-primary">
            {blog.title}
          </h1>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link href={`/profile/${authorName}`}>
                <Avatar
                  username={authorName}
                  avatarUrl={blog.author?.avatar_url}
                  size="md"
                />
              </Link>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs sm:text-sm text-muted">
                <Link
                  href={`/profile/${authorName}`}
                  className="font-medium text-primary hover:underline"
                >
                  @{authorName}
                </Link>
                <span
                  style={{
                    color: getRatingTier(blog.author?.rating ?? BASE_RATING)
                      .colorHex,
                  }}
                  className="rounded border border-border-subtle bg-canvas px-1.5 py-0.5 text-[11px] font-semibold"
                >
                  {getRatingTier(blog.author?.rating ?? BASE_RATING).title}
                </span>
                <span className="tabular-nums text-amber-accent">
                  {blog.author?.rating ?? BASE_RATING}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  {formatBlogDate(blog.created_at)}
                </span>
                {wasEdited && <span>(edited)</span>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
              {blog.company && (
                <Link
                  href={`/blogs?company=${encodeURIComponent(blog.company)}`}
                  className="rounded-md border border-amber-accent/30 bg-amber-accent/10 px-2 py-0.5 font-medium text-amber-accent hover:bg-amber-accent/20"
                >
                  {blog.company}
                </Link>
              )}
              {blog.role && (
                <span className="rounded-md border border-border-subtle bg-canvas px-2 py-0.5 text-muted">
                  {blog.role}
                </span>
              )}
              {blog.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/blogs?tag=${encodeURIComponent(tag)}`}
                  className="rounded-md border border-border-subtle bg-canvas px-2 py-0.5 text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary"
                >
                  #{tag}
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-5 px-5 py-5 sm:flex-row">
          <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-center sm:pt-1">
            <button
              type="button"
              disabled={likePending}
              onClick={handleToggleLike}
              aria-label={blog.viewerHasLiked ? "Remove upvote" : "Upvote post"}
              className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs tabular-nums transition-colors duration-150 sm:w-14 sm:flex-col sm:gap-0.5 sm:py-2 cursor-pointer ${
                blog.viewerHasLiked
                  ? "border-amber-accent/50 bg-amber-accent/10 text-amber-accent"
                  : "border-border-subtle bg-canvas text-muted hover:border-border-strong hover:text-primary"
              }`}
            >
              <ChevronUp className="h-4 w-4" strokeWidth={2} />
              <span className="font-semibold">{blog.likeCount}</span>
            </button>
          </div>

          <div className="min-w-0 flex-1">
            <MarkdownRenderer content={blog.content} />
          </div>
        </div>
      </article>

      <section
        id="comments"
        className="rounded-lg border border-border-subtle bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 py-3">
          <div className="flex items-center gap-2">
            <MessageSquare
              className="h-4 w-4 text-muted"
              strokeWidth={1.75}
            />
            <h2 className="text-sm font-semibold text-primary">Comments</h2>
            <span className="font-mono text-xs tabular-nums text-muted">
              {blog.comments.length}
            </span>
          </div>

          <div className="inline-flex items-center rounded-md border border-border-subtle bg-canvas p-0.5 font-mono text-[11px]">
            {(["oldest", "newest"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCommentSort(mode)}
                className={`rounded px-2 py-0.5 capitalize transition-colors duration-150 cursor-pointer ${
                  commentSort === mode
                    ? "bg-elevated font-semibold text-primary"
                    : "text-muted hover:text-primary"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="border-b border-border-subtle px-5 py-4">
          {currentUserId ? (
            <form onSubmit={handleAddComment} className="space-y-2.5">
              <textarea
                rows={3}
                maxLength={2000}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Write a comment..."
                className="w-full rounded-md border border-border-subtle bg-canvas p-3 text-sm text-primary placeholder-muted/60 outline-none transition-colors duration-150 focus:border-border-strong"
              />
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] tabular-nums text-muted">
                  {newComment.length}/2000
                </span>
                <button
                  type="submit"
                  disabled={postingComment || !newComment.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {postingComment && (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      strokeWidth={1.75}
                    />
                  )}
                  Post comment
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-3 text-xs text-muted">
              <span>Sign in to upvote or join the discussion.</span>
              <Link
                href={`/login?next=/blogs/${blog.id}`}
                className="rounded-md bg-accent px-3 py-1.5 font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
              >
                Sign in
              </Link>
            </div>
          )}
        </div>

        <div className="divide-y divide-border-subtle">
          {sortedComments.length === 0 ? (
            <div className="px-5 py-6 text-xs text-muted">
              No comments yet.
            </div>
          ) : (
            sortedComments.map((comment) => {
              const commentUser = comment.author?.username ?? "player";
              const commentRating = comment.author?.rating ?? BASE_RATING;
              const commentTier = getRatingTier(commentRating);
              const isOwner = currentUserId === comment.author_id;
              const isEditing = editingCommentId === comment.id;
              const isPostAuthor = comment.author_id === blog.author_id;

              return (
                <div key={comment.id} className="px-5 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Link href={`/profile/${commentUser}`}>
                        <Avatar
                          username={commentUser}
                          avatarUrl={comment.author?.avatar_url}
                          size="sm"
                        />
                      </Link>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted">
                        <Link
                          href={`/profile/${commentUser}`}
                          className="font-medium text-primary hover:underline"
                        >
                          @{commentUser}
                        </Link>
                        <span
                          style={{ color: commentTier.colorHex }}
                          className="text-[11px] font-medium"
                        >
                          {commentTier.title}
                        </span>
                        {isPostAuthor && (
                          <span className="rounded border border-amber-accent/40 bg-amber-accent/10 px-1.5 py-0.5 text-[10px] text-amber-accent">
                            OP
                          </span>
                        )}
                        <span className="tabular-nums">{commentRating}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {formatBlogDate(comment.created_at)}
                        </span>
                      </div>
                    </div>

                    {isOwner && !isEditing && (
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCommentId(comment.id);
                            setEditingCommentContent(comment.content);
                            setConfirmDeleteCommentId(null);
                          }}
                          className="text-muted hover:text-primary cursor-pointer"
                        >
                          Edit
                        </button>
                        {confirmDeleteCommentId === comment.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingCommentId === comment.id}
                              onClick={() => handleDeleteComment(comment.id)}
                              className="font-semibold text-verdict-wa hover:underline cursor-pointer"
                            >
                              {deletingCommentId === comment.id
                                ? "Deleting..."
                                : "Confirm"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCommentId(null)}
                              className="text-muted hover:text-primary cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteCommentId(comment.id)
                            }
                            className="text-muted hover:text-verdict-wa cursor-pointer"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="mt-2.5 space-y-2">
                      <textarea
                        rows={3}
                        maxLength={2000}
                        value={editingCommentContent}
                        onChange={(e) =>
                          setEditingCommentContent(e.target.value)
                        }
                        className="w-full rounded-md border border-border-strong bg-canvas p-2.5 text-sm text-primary outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={
                            savingCommentId === comment.id ||
                            !editingCommentContent.trim()
                          }
                          onClick={() => handleSaveCommentEdit(comment.id)}
                          className="rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                        >
                          {savingCommentId === comment.id
                            ? "Saving..."
                            : "Save"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCommentId(null);
                            setEditingCommentContent("");
                          }}
                          className="rounded-md border border-border-subtle bg-canvas px-2.5 py-1 text-xs font-medium text-muted hover:text-primary cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-primary/90">
                      {comment.content}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
