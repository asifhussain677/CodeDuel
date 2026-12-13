"use client";

import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  function handleToggle() {
    const root = document.documentElement;
    const current = root.dataset.theme === "light" ? "light" : "dark";
    const next = current === "light" ? "dark" : "light";
    root.dataset.theme = next;
    root.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("codeduel-theme", next);
    } catch {
      // Ignore storage failures in restricted browsing modes
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label="Toggle color theme"
      title="Toggle dark / light theme"
      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle bg-surface text-muted transition-colors duration-150 hover:border-border-strong hover:bg-elevated hover:text-primary cursor-pointer"
    >
      <Sun className="theme-icon-sun h-4 w-4" strokeWidth={1.75} />
      <Moon className="theme-icon-moon h-4 w-4" strokeWidth={1.75} />
    </button>
  );
}

