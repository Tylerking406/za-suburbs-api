import { UpstreamError } from '../lib/errors.js';

export type FetchFn = typeof fetch;

export async function fetchJson<T>(
  service: string,
  url: string,
  init: RequestInit & { userAgent: string; timeoutMs: number; fetchFn?: FetchFn },
): Promise<T> {
  const { userAgent, timeoutMs, fetchFn = fetch, ...rest } = init;
  let res: Response;
  try {
    res = await fetchFn(url, {
      ...rest,
      headers: { 'User-Agent': userAgent, Accept: 'application/json', ...(rest.headers ?? {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new UpstreamError(service, `request failed: ${(err as Error).message}`);
  }
  if (!res.ok) throw new UpstreamError(service, `HTTP ${res.status}`);
  return (await res.json()) as T;
}
