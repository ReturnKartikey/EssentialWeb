import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const COOKIE_NAME = 'nothing_session';

function getEnvSecretKey(): string | null {
  const envSecret = (process.env.SESSION_SECRET || process.env.NOTHING_SESSION_SECRET)?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  return null;
}

export async function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;

  // 1. Static files, fonts, assets, and Next.js / public API endpoints
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/proxy') ||
    pathname.startsWith('/api/link-preview') ||
    pathname.startsWith('/fonts') ||
    pathname.startsWith('/icon') ||
    pathname.startsWith('/apple-icon') ||
    pathname.startsWith('/apple-touch-icon') ||
    pathname.startsWith('/favicon') ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/googlece7863a336cf1f63.html' ||
    pathname.startsWith('/opengraph-image') ||
    pathname.startsWith('/twitter-image') ||
    pathname === '/manifest.json' ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.jpg') ||
    pathname.endsWith('.webp') ||
    pathname.endsWith('.svg') ||
    pathname.endsWith('.ico') ||
    pathname.endsWith('.woff2') ||
    pathname.endsWith('.woff') ||
    pathname.endsWith('.js') ||
    pathname.endsWith('.css')
  ) {
    return NextResponse.next();
  }

  // 2. Check session JWT cookie
  const sessionCookie = req.cookies.get(COOKIE_NAME)?.value;
  let isAuthenticated = false;
  let isCryptographicallyVerified = false;

  if (sessionCookie) {
    const envSecret = getEnvSecretKey();
    if (envSecret) {
      try {
        const encodedKey = new TextEncoder().encode(envSecret);
        const { payload } = await jwtVerify(sessionCookie, encodedKey, {
          algorithms: ['HS256'],
        });
        if (payload && payload.uuid && payload.token) {
          isAuthenticated = true;
          isCryptographicallyVerified = true;
        }
      } catch {
        isAuthenticated = false;
      }
    } else {
      console.warn(
        '[Security] SESSION_SECRET env var is not configured (>= 16 chars required); rejecting unverified session cookie.'
      );
      isAuthenticated = false;
    }
  }

  // 3. User is NOT authenticated
  if (!isAuthenticated) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized. Please sign in.' },
        { status: 401 }
      );
    }

    if (pathname !== '/login') {
      const loginUrl = req.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.search = '';
      return NextResponse.redirect(loginUrl);
    }

    return NextResponse.next();
  }

  // 4. User IS authenticated
  if (pathname === '/login' && searchParams.has('expired')) {
    const res = NextResponse.next();
    res.cookies.delete(COOKIE_NAME);
    return res;
  }

  if (
    pathname === '/login' &&
    (searchParams.has('token') ||
      searchParams.has('refresh') ||
      searchParams.has('qr') ||
      searchParams.has('switch') ||
      searchParams.has('force'))
  ) {
    return NextResponse.next();
  }

  if (pathname === '/login' && isCryptographicallyVerified) {
    const dashboardUrl = req.nextUrl.clone();
    dashboardUrl.pathname = '/';
    dashboardUrl.search = '';
    return NextResponse.redirect(dashboardUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
