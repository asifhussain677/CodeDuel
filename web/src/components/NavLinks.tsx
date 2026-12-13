"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ isLoggedIn }: { isLoggedIn: boolean }) {
  const pathname = usePathname();

  const items = [
    ...(isLoggedIn
      ? [
          {
            href: "/dashboard",
            label: "Arena",
            active:
              pathname.startsWith("/dashboard") || pathname.startsWith("/duel"),
          },
        ]
      : []),
    {
      href: "/blogs",
      label: "Discuss",
      active: pathname.startsWith("/blogs"),
    },
    ...(isLoggedIn
      ? [
          {
            href: "/profile",
            label: "Profile",
            active: pathname.startsWith("/profile"),
          },
        ]
      : []),
  ];

  return (
    <nav className="flex items-center gap-1">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`rounded-md px-2.5 py-1 text-xs transition-colors duration-150 ${
            item.active
              ? "bg-elevated font-semibold text-primary"
              : "font-medium text-muted hover:bg-surface hover:text-primary"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
