import type { Env } from './types';
import { handleProxy } from './handlers/proxy';
import { handleLinkPreview } from './handlers/link-preview';
import { handleAuthLogin } from './handlers/auth-login';

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // API Routing
    if (url.pathname === '/api/proxy' || url.pathname.startsWith('/api/proxy/')) {
      return handleProxy(request, env);
    }

    if (url.pathname === '/api/link-preview' || url.pathname.startsWith('/api/link-preview/')) {
      return handleLinkPreview(request, env);
    }

    if (url.pathname === '/api/auth/login' || url.pathname.startsWith('/api/auth/login/')) {
      return handleAuthLogin(request, env);
    }

    // Serve static assets from Next.js export (./out)
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};

export default worker;
