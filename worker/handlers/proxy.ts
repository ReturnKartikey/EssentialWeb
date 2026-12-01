import type { Env } from '../types';
import { getWorkerCorsHeaders, verifyWorkerOrigin } from '../security';

const ALLOWED_HOSTS = new Set([
  'essential-space.nothingtech.link',
  'account-c2-api.nothingtech.link',
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
  'essential-space-gcs-europe-west3.storage.googleapis.com',
  'identitytoolkit.googleapis.com',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'set-cookie',
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
]);

export async function handleProxy(req: Request, env: Env): Promise<Response> {
  const corsHeaders = getWorkerCorsHeaders(
    req,
    env,
    'GET, POST, PUT, DELETE, OPTIONS, PATCH',
    'Authorization, Content-Type, timestamp, auth, X-Trace-Id, X-Target-Url, Accept'
  );

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  if (!verifyWorkerOrigin(req, env)) {
    return new Response(JSON.stringify({ error: 'Cross-site request rejected' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('authorization')?.trim() || '';
  if (!authHeader.startsWith('Bearer ') && !authHeader.startsWith('Firebase ')) {
    return new Response(JSON.stringify({ error: 'Authentication required' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(req.url);
  const targetUrl = url.searchParams.get('url') || req.headers.get('x-target-url');

  if (!targetUrl) {
    return new Response(
      JSON.stringify({ error: 'Missing target URL (?url= or X-Target-Url)' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return new Response(
      JSON.stringify({ error: 'Invalid target URL' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  if (parsedUrl.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
    return new Response(
      JSON.stringify({ error: `Forbidden target: ${parsedUrl.hostname}` }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  // Forward specific headers
  const forwardHeaders = new Headers();
  const allowedHeaders = [
    'authorization',
    'content-type',
    'timestamp',
    'auth',
    'x-trace-id',
    'accept',
  ];

  for (const h of allowedHeaders) {
    const val = req.headers.get(h);
    if (val) forwardHeaders.set(h, val);
  }

  let body: BodyInit | null = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    body = await req.arrayBuffer();
  }

  try {
    const upstreamRes = await fetch(parsedUrl.toString(), {
      method: req.method,
      headers: forwardHeaders,
      body,
      redirect: 'manual',
    });

    const responseBody = await upstreamRes.arrayBuffer();
    const responseHeaders = new Headers(corsHeaders);
    upstreamRes.headers.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
        responseHeaders.set(key, value);
      }
    });
    responseHeaders.set('Cache-Control', 'no-store');

    return new Response(responseBody, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Upstream fetch failed';
    return new Response(
      JSON.stringify({ error: message }),
      { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}
