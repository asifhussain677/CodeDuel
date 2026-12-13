"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getSafeHttpUrl } from "@/lib/url";
import { Avatar } from "@/components/Avatar";
import type { Profile } from "@/types/database";

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

export function EditProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [username, setUsername] = useState(profile.username);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanUsername = username.trim();
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setError(
        "Handle must be 3–24 characters using letters, numbers, or underscores."
      );
      return;
    }

    const cleanAvatar = avatarUrl.trim();
    const safeAvatar = cleanAvatar ? getSafeHttpUrl(cleanAvatar) : null;
    if (cleanAvatar && (!safeAvatar || safeAvatar.length > 500)) {
      setError(
        "Avatar URL must be a valid http:// or https:// URL (max 500 chars)."
      );
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();

      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          username: cleanUsername,
          avatar_url: safeAvatar,
          bio: bio.trim(),
        })
        .eq("id", profile.id);

      if (updateError) {
        if (
          updateError.code === "23505" &&
          updateError.message.includes("username")
        ) {
          setError("That handle is already taken.");
        } else {
          setError(updateError.message);
        }
        return;
      }

      setSuccess("Saved.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-primary">Account</h2>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-verdict-wa/40 bg-verdict-wa/10 p-3 text-xs text-verdict-wa">
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-verdict-ac/40 bg-verdict-ac/10 p-3 text-xs text-verdict-ac">
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
        <div>
          <label
            htmlFor="profile-username"
            className="mb-1.5 block text-xs font-medium text-muted"
          >
            Handle
          </label>
          <input
            id="profile-username"
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 font-mono text-sm text-primary outline-none transition-colors duration-150 focus:border-border-strong"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <label
              htmlFor="profile-avatar"
              className="font-medium text-muted"
            >
              Avatar URL
            </label>
            <span className="text-muted/70">Optional</span>
          </div>
          <div className="flex items-center gap-3">
            <Avatar
              username={username.trim() || profile.username}
              avatarUrl={avatarUrl}
              size="md"
            />
            <input
              id="profile-avatar"
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://avatars.githubusercontent.com/u/..."
              className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <label htmlFor="profile-bio" className="font-medium text-muted">
              Bio
            </label>
            <span className="font-mono tabular-nums text-muted/70">
              {bio.length}/500
            </span>
          </div>
          <textarea
            id="profile-bio"
            rows={3}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Graphs, DP, and systems interviews."
            className="w-full rounded-md border border-border-subtle bg-surface px-3 py-2 text-sm text-primary placeholder-muted/50 outline-none transition-colors duration-150 focus:border-border-strong"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
          ) : (
            <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          {saving ? "Saving..." : "Save changes"}
        </button>
      </form>
    </section>
  );
}
