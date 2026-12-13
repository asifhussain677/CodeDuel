import { getSafeHttpUrl } from "@/lib/url";

interface AvatarProps {
  username: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES = {
  sm: "h-7 w-7 text-[11px]",
  md: "h-9 w-9 text-xs",
  lg: "h-14 w-14 text-base",
};

export function Avatar({ username, avatarUrl, size = "md" }: AvatarProps) {
  const initials = username.slice(0, 2).toUpperCase();
  const sizeClass = SIZE_CLASSES[size];
  const safeAvatarUrl = getSafeHttpUrl(avatarUrl);

  if (safeAvatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={safeAvatarUrl}
        alt={`${username} avatar`}
        className={`${sizeClass} rounded-full object-cover border border-border-strong bg-elevated shrink-0`}
      />
    );
  }

  return (
    <div
      aria-label={`${username} avatar`}
      className={`${sizeClass} rounded-full bg-elevated text-primary font-mono font-semibold flex items-center justify-center border border-border-strong shrink-0`}
    >
      {initials}
    </div>
  );
}
