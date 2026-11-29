/**
 * Universal fetcher for Nothing Cloud API.
 * On the server, executes upstream requests directly; in the browser, routes through
 * the authenticated same-origin /api/proxy endpoint which injects the HttpOnly session token.
 */
export async function nothingFetch(
  targetUrl: string,
  options: RequestInit = {}
): Promise<Response> {
  const isServer = typeof window === 'undefined';

  if (isServer) {
    return fetch(targetUrl, options);
  }

  const proxyUrl = `/api/proxy?url=${encodeURIComponent(targetUrl)}`;
  const res = await fetch(proxyUrl, {
    ...options,
    credentials: 'same-origin',
  });

  if (
    res.headers.get('X-Session-Expired') === '1' ||
    (res.status === 401 && targetUrl.includes('nothingtech.link'))
  ) {
    window.dispatchEvent(new CustomEvent('essential:session-expired'));
  }

  return res;
}

