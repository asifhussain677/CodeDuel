"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-muted transition-colors duration-150 hover:border-border-strong hover:bg-elevated hover:text-primary disabled:opacity-50 cursor-pointer"
    >
      <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
      {loading ? "Signing out" : "Sign out"}
    </button>
  );
}
