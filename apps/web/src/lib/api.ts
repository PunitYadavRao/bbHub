export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  }
  return process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit & { nextRevalidate?: number } = {},
): Promise<T> {
  const { nextRevalidate, headers, ...rest } = init;
  const base = getApiBaseUrl().replace(/\/+$/, "");
  const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;

  const res = await fetch(url, {
    ...rest,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    ...(nextRevalidate !== undefined ? { next: { revalidate: nextRevalidate } } : {}),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const message = (errBody as { error?: string }).error ?? `API request failed (${res.status})`;
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export function timeAgo(iso: string): string {
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  return `${day}d`;
}
