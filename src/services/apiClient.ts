import { auth } from '../lib/firebase';

/**
 * Centralized frontend HTTP client for NOVA AI backend API services.
 * Automatically attaches Firebase ID tokens when available without ever
 * embedding secret API keys in browser code.
 */

export async function getAuthHeaders(extraHeaders?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    ...(extraHeaders ?? {}),
  };

  try {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Non-fatal: backend handles unverified/optional token cleanly in Phase 1
  }

  return headers;
}

export async function parseApiError(response: Response, fallback: string): Promise<string> {
  try {
    const json = (await response.json()) as { error?: string; message?: string };
    return json.error || json.message || fallback;
  } catch {
    return fallback;
  }
}

export async function apiPostJson<TResponse>(
  path: string,
  body: unknown,
  options?: { signal?: AbortSignal; fallbackError?: string }
): Promise<TResponse> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const response = await fetch(path, {
    method: 'POST',
    headers,
    signal: options?.signal,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, options?.fallbackError ?? 'Request failed.'));
  }
  return (await response.json()) as TResponse;
}

export async function apiGetJson<TResponse>(
  path: string,
  options?: { signal?: AbortSignal; fallbackError?: string }
): Promise<TResponse> {
  const headers = await getAuthHeaders();
  const response = await fetch(path, {
    method: 'GET',
    headers,
    signal: options?.signal,
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, options?.fallbackError ?? 'Request failed.'));
  }
  return (await response.json()) as TResponse;
}
