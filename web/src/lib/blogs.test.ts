import { describe, expect, it } from "vitest";
import {
  isValidUuid,
  parseTagsInput,
  stripMarkdownSnippet,
  validateBlogInput,
} from "./blogs";

describe("isValidUuid", () => {
  it("validates UUID strings cleanly", () => {
    expect(isValidUuid("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
    expect(isValidUuid("not-a-uuid")).toBe(false);
    expect(isValidUuid("")).toBe(false);
  });
});

describe("parseTagsInput", () => {
  it("normalizes, deduplicates, strips hashes, and caps at 8 tags", () => {
    const parsed = parseTagsInput(
      "#DSA, System-Design  offer #dsa c++ a b c d e f"
    );
    expect(parsed).toEqual([
      "dsa",
      "system-design",
      "offer",
      "c++",
      "a",
      "b",
      "c",
      "d",
    ]);
  });
});

describe("validateBlogInput", () => {
  it("normalizes valid inputs and rejects out-of-range title/content", () => {
    const ok = validateBlogInput({
      title: "  Google L4 Interview Experience  ",
      content: "  Round 1 was graphs and DP. Very fair interview overall. ",
      company: "  Google ",
      role: "   ",
      tags: "#offer, dsa",
    });
    expect(ok.error).toBeNull();
    expect(ok.normalized).toEqual({
      title: "Google L4 Interview Experience",
      content: "Round 1 was graphs and DP. Very fair interview overall.",
      company: "Google",
      role: null,
      tags: ["offer", "dsa"],
    });

    const badTitle = validateBlogInput({
      title: "ab",
      content: "Valid body content with enough length.",
      company: "",
      role: "",
      tags: "",
    });
    expect(badTitle.error).toContain("Title");

    const badContent = validateBlogInput({
      title: "Valid Title",
      content: "Too short",
      company: "",
      role: "",
      tags: "",
    });
    expect(badContent.error).toContain("10 characters");
  });
});

describe("stripMarkdownSnippet", () => {
  it("strips markdown syntax into a clean single-line excerpt", () => {
    const snippet = stripMarkdownSnippet(
      "## Overview\nSolved [Two Sum](https://leetcode.com/problems/two-sum/) using `HashMap` and **O(n)** time.\n```ts\nconst x = 1;\n```"
    );
    expect(snippet).toBe(
      "Overview Solved Two Sum using HashMap and O(n) time."
    );
  });
});
