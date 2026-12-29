/**
 * Shared POST helper for the server-side idea actions that are not `ideasApi.ts` calls (UC13, #945):
 * `POST /ideas/{id}/{path}`. One place for the auth headers, the 401 bounce, JSON parsing and `ApiError`
 * construction, so `steps-check` and `description-check` do not each carry a copy. `ideasApi.ts` is closed (UC2).
 */
import { ApiError, getEndpoint, type ApiErrorDetails } from './ideasApi';

/**
 * POSTs `body` and returns the unwrapped `data` (or the bare JSON when the response is not enveloped).
 * Throws `ApiError` for every refusal (both server envelope shapes are normalized by `ApiError`).
 */
export async function postIdeaAction(id: string, path: string, body: Record<string, unknown> = {}): Promise<any> {
  const response = await fetch(await getEndpoint(`/${encodeURIComponent(id)}/${path}`), {
    method: 'POST',
    headers: window.SpookyAuth.buildHeaders(),
    body: JSON.stringify(body),
  });
  if (response.status === 401) {
    await window.SpookyAuth.redirectToLogin();
    throw new Error('Your session has expired. Redirecting to login…');
  }
  const isJson = response.headers.get('content-type')?.includes('application/json');
  const json = isJson ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    const message = json?.error || json?.message || `HTTP ${response.status}: ${response.statusText}`;
    const details = json?.details && typeof json.details === 'object' ? (json.details as ApiErrorDetails) : undefined;
    throw new ApiError(message, response.status, details);
  }
  return json && typeof json === 'object' && 'data' in json ? json.data : json;
}
