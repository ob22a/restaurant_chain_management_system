export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8090";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface RequestOptions extends RequestInit {
  idempotencyKey?: string;
  skipRefresh?: boolean;
}

export async function parseError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.message === "string" && body.message.trim()) {
      return body.message;
    }
  } catch {
    // The gateway may return an empty 401 body.
  }
  if (response.status === 401) {
    return "Please sign in again.";
  }
  return `Request failed (${response.status})`;
}

async function refreshSession(): Promise<boolean> {
  const response = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  return response.ok;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { idempotencyKey, skipRefresh, headers, ...rest } = options;
  const requestHeaders = new Headers(headers);
  if (!requestHeaders.has("Content-Type") && rest.body) {
    requestHeaders.set("Content-Type", "application/json");
  }
  if (idempotencyKey) {
    requestHeaders.set("Idempotency-Key", idempotencyKey);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    credentials: "include",
    headers: requestHeaders,
  });

  if (response.status === 401 && !skipRefresh && path !== "/api/v1/auth/refresh") {
    const refreshed = await refreshSession();
    if (refreshed) {
      return apiRequest<T>(path, { ...options, skipRefresh: true });
    }
  }

  if (!response.ok) {
    throw new ApiError(response.status, await parseError(response));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export function formatEtb(amount: number): string {
  return `${amount.toFixed(2)} ETB`;
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}
