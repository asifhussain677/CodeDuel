const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const BLOG_TAG_PRESETS = [
  "interview-experience",
  "dsa",
  "system-design",
  "offer",
  "rejected",
  "oa",
  "behavioral",
  "internship",
] as const;

export const INTERVIEW_TEMPLATE = `## Overview
- **Status:** Offer / Rejected / Pending
- **Rounds:** 1 OA + 2 Technical + 1 Behavioral
- **Timeline:** ~3 weeks

## Round 1: Online Assessment
- 2 medium graph / DP problems in 90 minutes.

## Round 2: Technical Interview
- Discussed time/space tradeoffs and edge cases.

## Preparation & Tips
- Practice explaining complexity clearly while coding.`;

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}

export function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const tokens = raw.split(/[,\s]+/);

  for (const token of tokens) {
    const cleaned = token
      .trim()
      .replace(/^#+/, "")
      .toLowerCase()
      .replace(/[^a-z0-9-+]/g, "")
      .slice(0, 24);

    if (!cleaned) continue;
    seen.add(cleaned);
    if (seen.size >= 8) break;
  }

  return Array.from(seen);
}

export interface BlogValidationInput {
  title: string;
  content: string;
  company: string;
  role: string;
  tags: string;
}

export interface NormalizedBlogInput {
  title: string;
  content: string;
  company: string | null;
  role: string | null;
  tags: string[];
}

export function validateBlogInput(input: BlogValidationInput): {
  error: string | null;
  normalized: NormalizedBlogInput;
} {
  const title = input.title.trim();
  const content = input.content.trim();
  const companyTrimmed = input.company.trim();
  const roleTrimmed = input.role.trim();
  const tags = parseTagsInput(input.tags);

  const normalized: NormalizedBlogInput = {
    title,
    content,
    company: companyTrimmed ? companyTrimmed : null,
    role: roleTrimmed ? roleTrimmed : null,
    tags,
  };

  if (title.length < 3 || title.length > 160) {
    return {
      error: "Title must be between 3 and 160 characters.",
      normalized,
    };
  }

  if (content.length < 10) {
    return {
      error: "Post content must be at least 10 characters.",
      normalized,
    };
  }

  if (content.length > 20_000) {
    return {
      error: "Post content cannot exceed 20,000 characters.",
      normalized,
    };
  }

  if (companyTrimmed.length > 60) {
    return {
      error: "Company name cannot exceed 60 characters.",
      normalized,
    };
  }

  if (roleTrimmed.length > 60) {
    return {
      error: "Role cannot exceed 60 characters.",
      normalized,
    };
  }

  return { error: null, normalized };
}

export function stripMarkdownSnippet(
  markdown: string,
  maxLen = 160
): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/[*_~]+/g, "")
    .replace(/^[-*+]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();

  if (plain.length <= maxLen) {
    return plain;
  }

  return `${plain.slice(0, maxLen).trimEnd()}...`;
}

const BLOG_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function formatBlogDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return BLOG_DATE_FORMAT.format(new Date(ms));
}
