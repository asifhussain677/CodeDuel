import { describe, expect, it } from "vitest";
import { getSafeHttpUrl, getSafeRedirectPath } from "@/lib/url";

describe("getSafeRedirectPath", () => {
  it("keeps valid relative paths and query strings", () => {
    expect(getSafeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(getSafeRedirectPath("/profile?tab=settings")).toBe(
      "/profile?tab=settings"
    );
    expect(getSafeRedirectPath("  /blogs/new  ")).toBe("/blogs/new");
  });

  it("rejects protocol-relative, backslash, and external URLs", () => {
    expect(getSafeRedirectPath("//evil.com")).toBe("/dashboard");
    expect(getSafeRedirectPath("/\\evil.com")).toBe("/dashboard");
    expect(getSafeRedirectPath("https://evil.com/phish")).toBe("/dashboard");
    expect(getSafeRedirectPath("javascript:alert(1)")).toBe("/dashboard");
  });

  it("falls back cleanly on empty or missing values", () => {
    expect(getSafeRedirectPath(null)).toBe("/dashboard");
    expect(getSafeRedirectPath(undefined)).toBe("/dashboard");
    expect(getSafeRedirectPath("")).toBe("/dashboard");
    expect(getSafeRedirectPath("", "/profile")).toBe("/profile");
  });
});

describe("getSafeHttpUrl", () => {
  it("accepts valid http and https URLs", () => {
    expect(getSafeHttpUrl("https://avatars.githubusercontent.com/u/1")).toBe(
      "https://avatars.githubusercontent.com/u/1"
    );
    expect(getSafeHttpUrl("  http://example.com/pic.png  ")).toBe(
      "http://example.com/pic.png"
    );
  });

  it("rejects javascript:, data:, vbscript:, and malformed URLs", () => {
    expect(getSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(getSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(getSafeHttpUrl("vbscript:msgbox(1)")).toBeNull();
    expect(getSafeHttpUrl("not a url")).toBeNull();
    expect(getSafeHttpUrl("")).toBeNull();
    expect(getSafeHttpUrl(null)).toBeNull();
  });
});
