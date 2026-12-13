import Link from "next/link";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { SignOutButton } from "@/components/SignOutButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SoundToggle } from "@/components/SoundToggle";
import { NavLinks } from "@/components/NavLinks";

export async function Navbar() {
  const { user, profile } = await getCurrentUserWithProfile();
  const isLoggedIn = Boolean(user);

  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <div className="flex items-center gap-3 sm:gap-6">
          <Link
            href={isLoggedIn ? "/dashboard" : "/"}
            className="font-mono text-base font-semibold tracking-tight text-primary transition-colors duration-150 hover:opacity-80"
          >
            CodeDuel
          </Link>

          <NavLinks isLoggedIn={isLoggedIn} />
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <SoundToggle />
          <ThemeToggle />

          {isLoggedIn && profile ? (
            <>
              <Link
                href="/profile"
                className="hidden items-center gap-2 rounded-md px-2.5 py-1.5 font-mono text-sm transition-colors duration-150 hover:bg-surface sm:flex"
              >
                <span className="text-primary">@{profile.username}</span>
                <span className="font-semibold tabular-nums text-amber-accent">
                  {profile.rating}
                </span>
              </Link>
              <SignOutButton />
            </>
          ) : isLoggedIn ? (
            <SignOutButton />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-md px-3 py-1.5 text-sm font-medium text-muted transition-colors duration-150 hover:text-primary"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="rounded-md bg-accent px-3.5 py-1.5 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
