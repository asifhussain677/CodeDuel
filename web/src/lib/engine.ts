import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export function getEngineUrl(): string {
  return (process.env.NEXT_PUBLIC_ENGINE_URL || "http://localhost:4000")
    .trim()
    .replace(/\/+$/, "");
}

function getUnreachableEngineMessage(): string {
  const url = getEngineUrl();
  if (url.includes("localhost") || url.includes("127.0.0.1")) {
    return "Duel engine server is offline. Make sure server/ is running on port 4000.";
  }
  return "Unable to reach the duel engine server. It may be waking up — please try again in a few seconds.";
}

export interface EngineResponse<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

async function getValidAccessToken(
  forceRefresh = false
): Promise<string | null> {
  const supabase = createClient();

  if (forceRefresh) {
    const { data, error } = await supabase.auth.refreshSession();
    if (error || !data.session?.access_token) {
      return null;
    }
    return data.session.access_token;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const expiresAtMs = (session?.expires_at ?? 0) * 1000;
  const needsRefresh =
    !session?.access_token ||
    (expiresAtMs > 0 && expiresAtMs <= Date.now() + 30_000);

  if (needsRefresh) {
    const { data } = await supabase.auth.refreshSession();
    if (data.session?.access_token) {
      return data.session.access_token;
    }
  }

  return session?.access_token ?? null;
}

async function performEngineRequest<T>(
  path: string,
  method: "GET" | "POST",
  body: unknown,
  accessToken: string | null
): Promise<EngineResponse<T>> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  try {
    const res = await fetch(`${getEngineUrl()}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const parsed = (await res.json().catch(() => ({}))) as T & {
      error?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: parsed.error || `Request failed (${res.status})`,
      };
    }

    return {
      ok: true,
      status: res.status,
      data: parsed,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: getUnreachableEngineMessage(),
    };
  }
}

export async function engineFetch<T>(
  path: string,
  options?: {
    method?: "GET" | "POST";
    body?: unknown;
    requireAuth?: boolean;
  }
): Promise<EngineResponse<T>> {
  const method = options?.method ?? "GET";

  if (!options?.requireAuth) {
    return performEngineRequest<T>(path, method, options?.body, null);
  }

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      status: 500,
      error: "Supabase is not configured.",
    };
  }

  const token = await getValidAccessToken(false);
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: "Session expired. Please sign out and sign in again.",
    };
  }

  const firstAttempt = await performEngineRequest<T>(
    path,
    method,
    options?.body,
    token
  );

  if (firstAttempt.status !== 401) {
    return firstAttempt;
  }

  // Force one token refresh and retry once if the server rejected a stale token
  const refreshedToken = await getValidAccessToken(true);
  if (!refreshedToken) {
    return firstAttempt;
  }

  return performEngineRequest<T>(
    path,
    method,
    options?.body,
    refreshedToken
  );
}
