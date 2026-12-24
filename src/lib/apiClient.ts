const ACTIVE_USER_ID_KEY = 'nutripiano_active_user_id';

let activeUserId: string | null = null;
let sessionToken: string | null = null;

export function getStoredUserId(): string | null {
  try {
    const val = window.localStorage.getItem(ACTIVE_USER_ID_KEY);
    return val && /^[a-zA-Z0-9_-]{1,48}$/.test(val) ? val : null;
  } catch {
    return null;
  }
}

export function setActiveSession(userId: string | null, token: string | null): void {
  activeUserId = userId;
  sessionToken = token;
  try {
    if (userId) {
      window.localStorage.setItem(ACTIVE_USER_ID_KEY, userId);
    } else {
      window.localStorage.removeItem(ACTIVE_USER_ID_KEY);
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function updateSessionToken(token: string | null): void {
  sessionToken = token;
}

export function getActiveUserId(): string | null {
  return activeUserId;
}

export function getAuthHeaders(extra?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {};
  if (extra) {
    const normalized = new Headers(extra);
    normalized.forEach((value, key) => {
      headers[key] = value;
    });
  }
  if (activeUserId) {
    headers['X-User-Id'] = activeUserId;
  }
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  return headers;
}

export class ApiError extends Error {
  status: number;
  requirePin?: boolean;
  userNotFound?: boolean;

  constructor(message: string, status: number, opts?: { requirePin?: boolean; userNotFound?: boolean }) {
    super(message);
    this.status = status;
    this.requirePin = opts?.requirePin;
    this.userNotFound = opts?.userNotFound;
  }
}

export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const hasBody = options?.body !== undefined;
  const headers = getAuthHeaders({
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...(options?.headers ?? {}),
  });

  const res = await fetch(url, {
    ...options,
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    requirePin?: boolean;
    userNotFound?: boolean;
  };
  if (!res.ok) {
    throw new ApiError(
      data.error || 'Errore di comunicazione con il server.',
      res.status,
      { requirePin: data.requirePin, userNotFound: data.userNotFound }
    );
  }
  return data as T;
}
