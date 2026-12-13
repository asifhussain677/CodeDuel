"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Bold,
  Code,
  FileText,
  Heading2,
  Link as LinkIcon,
  List,
  Loader2,
  SquareCode,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  BLOG_TAG_PRESETS,
  INTERVIEW_TEMPLATE,
  parseTagsInput,
  validateBlogInput,
} from "@/lib/blogs";
import type { Blog } from "@/types/database";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

type EditorTab = "write" | "split" | "preview";

export function BlogEditorForm({
  mode,
  authorId,
  initialBlog,
}: {
  mode: "create" | "edit";
  authorId: string;
  initialBlog?: Blog;
}) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [title, setTitle] = useState(initialBlog?.title ?? "");
  const [company, setCompany] = useState(initialBlog?.company ?? "");
  const [role, setRole] = useState(initialBlog?.role ?? "");
  const [tagsRaw, setTagsRaw] = useState(
    initialBlog?.tags ? initialBlog.tags.join(", ") : ""
  );
  const [content, setContent] = useState(initialBlog?.content ?? "");
  const [tab, setTab] = useState<EditorTab>("split");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedTags = useMemo(() => parseTagsInput(tagsRaw), [tagsRaw]);

  function togglePresetTag(preset: string) {
    const current = parseTagsInput(tagsRaw);
    const next = current.includes(preset)
      ? current.filter((t) => t !== preset)
      : current.length < 8
      ? [...current, preset]
      : current;
    setTagsRaw(next.join(", "));
  }

  function insertMarkdown(before: string, after: string, placeholder: string) {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${before}${placeholder}${after}`);
      return;
    }

    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || placeholder;
    const nextContent =
      content.slice(0, start) + before + selected + after + content.slice(end);
    setContent(nextContent);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  }

  function handleInsertTemplate() {
    setContent((prev) =>
      prev.trim() ? `${prev.trimEnd()}\n\n${INTERVIEW_TEMPLATE}` : INTERVIEW_TEMPLATE
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const validation = validateBlogInput({
      title,
      content,
      company,
      role,
      tags: tagsRaw,
    });

    if (validation.error) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    const supabase = createClient();

    if (mode === "create") {
      const { data, error: insertErr } = await supabase
        .from("blogs")
        .insert({
          author_id: authorId,
          ...validation.normalized,
        })
        .select("id")
        .single();

      if (insertErr || !data) {
        setError(insertErr?.message ?? "Failed to publish post.");
        setSubmitting(false);
        return;
      }

      router.push(`/blogs/${data.id}`);
      router.refresh();
      return;
    }

    if (!initialBlog) {
      setError("Missing blog post to update.");
      setSubmitting(false);
      return;
    }

    const { error: updateErr } = await supabase
      .from("blogs")
      .update(validation.normalized)
      .eq("id", initialBlog.id);

    if (updateErr) {
      setError(updateErr.message);
      setSubmitting(false);
      return;
    }

    router.push(`/blogs/${initialBlog.id}`);
    router.refresh();
  }

  const cancelHref =
    mode === "edit" && initialBlog ? `/blogs/${initialBlog.id}` : "/blogs";

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <h1 className="text-lg font-semibold tracking-tight text-primary">
          {mode === "create" ? "New post" : "Edit post"}
        </h1>

        <div className="flex items-center gap-2">
          <Link
            href={cancelHref}
            className="rounded-md border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
          >
            {submitting && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
            )}
            {mode === "create" ? "Publish" : "Save changes"}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-xs text-verdict-wa">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-4 rounded-lg border border-border-subtle bg-surface p-4 sm:grid-cols-12">
        <div className="sm:col-span-12">
          <label
            htmlFor="blog-title"
            className="mb-1.5 flex items-center justify-between text-xs font-medium text-primary"
          >
            <span>Title</span>
            <span className="font-mono text-[11px] tabular-nums text-muted">
              {title.trim().length}/160
            </span>
          </label>
          <input
            id="blog-title"
            type="text"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Google L4 SWE Interview Experience — Offer"
            className="h-9 w-full rounded-md border border-border-subtle bg-canvas px-3 text-sm text-primary placeholder-muted/60 outline-none transition-colors duration-150 focus:border-border-strong"
          />
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor="blog-company"
            className="mb-1.5 flex items-center justify-between text-xs font-medium text-primary"
          >
            <span>Company</span>
            <span className="text-[11px] font-normal text-muted">
              Optional
            </span>
          </label>
          <input
            id="blog-company"
            type="text"
            maxLength={60}
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="e.g. Google"
            className="h-9 w-full rounded-md border border-border-subtle bg-canvas px-3 text-sm text-primary placeholder-muted/60 outline-none transition-colors duration-150 focus:border-border-strong"
          />
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor="blog-role"
            className="mb-1.5 flex items-center justify-between text-xs font-medium text-primary"
          >
            <span>Role</span>
            <span className="text-[11px] font-normal text-muted">
              Optional
            </span>
          </label>
          <input
            id="blog-role"
            type="text"
            maxLength={60}
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="e.g. SDE-2"
            className="h-9 w-full rounded-md border border-border-subtle bg-canvas px-3 text-sm text-primary placeholder-muted/60 outline-none transition-colors duration-150 focus:border-border-strong"
          />
        </div>

        <div className="sm:col-span-4">
          <label
            htmlFor="blog-tags"
            className="mb-1.5 flex items-center justify-between text-xs font-medium text-primary"
          >
            <span>Tags</span>
            <span className="font-mono text-[11px] tabular-nums text-muted">
              {parsedTags.length}/8
            </span>
          </label>
          <input
            id="blog-tags"
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="dsa, system-design, offer"
            className="h-9 w-full rounded-md border border-border-subtle bg-canvas px-3 font-mono text-xs text-primary placeholder-muted/60 outline-none transition-colors duration-150 focus:border-border-strong"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:col-span-12">
          <span className="mr-1 font-mono text-[11px] text-muted">
            Presets:
          </span>
          {BLOG_TAG_PRESETS.map((preset) => {
            const active = parsedTags.includes(preset);
            return (
              <button
                key={preset}
                type="button"
                onClick={() => togglePresetTag(preset)}
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors duration-150 cursor-pointer ${
                  active
                    ? "border-amber-accent/50 bg-amber-accent/15 text-amber-accent"
                    : "border-border-subtle bg-canvas text-muted hover:border-border-strong hover:text-primary"
                }`}
              >
                #{preset}
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border-subtle bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-3 py-2">
          <div className="inline-flex items-center rounded-md border border-border-subtle bg-canvas p-0.5 font-mono text-xs">
            {(["write", "split", "preview"] as const).map((modeTab) => (
              <button
                key={modeTab}
                type="button"
                onClick={() => setTab(modeTab)}
                className={`rounded px-2.5 py-1 capitalize transition-colors duration-150 cursor-pointer ${
                  tab === modeTab
                    ? "bg-elevated font-semibold text-primary"
                    : "text-muted hover:text-primary"
                }`}
              >
                {modeTab}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {tab !== "preview" && (
              <>
                <button
                  type="button"
                  title="Heading"
                  onClick={() => insertMarkdown("## ", "", "Section title")}
                  className="rounded p-1.5 text-muted transition-colors duration-150 hover:bg-elevated hover:text-primary cursor-pointer"
                >
                  <Heading2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  title="Bold"
                  onClick={() => insertMarkdown("**", "**", "bold text")}
                  className="rounded p-1.5 text-muted transition-colors duration-150 hover:bg-elevated hover:text-primary cursor-pointer"
                >
                  <Bold className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  title="Inline code"
                  onClick={() => insertMarkdown("`", "`", "code")}
                  className="rounded p-1.5 text-muted transition-colors duration-150 hover:bg-elevated hover:text-primary cursor-pointer"
                >
                  <Code className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  title="Code block"
                  onClick={() =>
                    insertMarkdown("```cpp\n", "\n```", "// solution")
                  }
                  className="rounded p-1.5 text-muted transition-colors duration-150 hover:bg-elevated hover:text-primary cursor-pointer"
                >
                  <SquareCode className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  title="Bullet list"
                  onClick={() => insertMarkdown("- ", "", "List item")}
                  className="rounded p-1.5 text-muted transition-colors duration-150 hover:bg-elevated hover:text-primary cursor-pointer"
                >
                  <List className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  title="Link"
                  onClick={() =>
                    insertMarkdown("[", "](https://leetcode.com)", "Problem")
                  }
                  className="rounded p-1.5 text-muted transition-colors duration-150 hover:bg-elevated hover:text-primary cursor-pointer"
                >
                  <LinkIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <span className="mx-1 h-4 w-px bg-border-subtle" />
                <button
                  type="button"
                  onClick={handleInsertTemplate}
                  className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-canvas px-2 py-1 font-mono text-[11px] text-muted transition-colors duration-150 hover:border-border-strong hover:text-primary cursor-pointer"
                >
                  <FileText className="h-3 w-3" strokeWidth={1.75} />
                  Template
                </button>
              </>
            )}

            <span className="ml-2 font-mono text-[11px] tabular-nums text-muted">
              {content.length}/20000
            </span>
          </div>
        </div>

        <div
          className={`grid ${
            tab === "split"
              ? "divide-y divide-border-subtle lg:grid-cols-2 lg:divide-x lg:divide-y-0"
              : "grid-cols-1"
          }`}
        >
          {tab !== "preview" && (
            <textarea
              ref={textareaRef}
              required
              maxLength={20000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your interview experience in Markdown..."
              className="min-h-[380px] w-full resize-y bg-canvas p-4 font-mono text-xs leading-6 text-primary placeholder-muted/50 outline-none"
            />
          )}

          {tab !== "write" && (
            <div className="min-h-[380px] bg-surface p-4">
              {content.trim() ? (
                <MarkdownRenderer content={content} />
              ) : (
                <p className="font-mono text-xs text-muted">
                  Markdown preview appears here.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
