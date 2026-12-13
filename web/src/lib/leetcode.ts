/**
 * Extracts a LeetCode username from a plain handle, `lc/<handle>`, or a full
 * LeetCode profile URL such as `https://leetcode.com/u/ASIF_HUSSAIN677/`.
 */
export function normalizeLeetCodeHandle(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?leetcode\.com\/(?:u\/)?([^/?#]+)/i
  );
  if (urlMatch?.[1]) {
    return urlMatch[1].trim();
  }

  return trimmed.replace(/^lc\//i, "").trim();
}
