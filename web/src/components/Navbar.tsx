import Link from "next/link";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { SignOutButton } from "@/components/SignOutButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NavLinks } from "@/components/NavLinks";

export async function Navbar() {
  const { user, profile } = await getCurrentUserWithProfile();
  const isLoggedIn = Boolean(user);

  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex h-12 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-5">
          <Link
            href={isLoggedIn ? "/dashboard" : "/"}
            className="font-mono text-sm font-semibold tracking-tight text-primary transition-colors duration-150 hover:opacity-80"
          >
            CodeDuel
          </Link>

          <NavLinks isLoggedIn={isLoggedIn} />
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />

          {isLoggedIn && profile ? (
            <>
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-md px-2 py-1 font-mono text-xs transition-colors duration-150 hover:bg-surface"
              >
                <span className="text-primary">@{profile.username}</span>
                <span className="tabular-nums text-amber-accent">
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
                className="rounded-md px-2.5 py-1 text-xs font-medium text-muted transition-colors duration-150 hover:text-primary"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="rounded-md bg-accent px-3 py-1 text-xs font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover"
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
