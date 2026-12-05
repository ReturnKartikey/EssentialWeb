import dns from 'node:dns/promises';
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import {
  isPrivateOrLocalHostname,
  isSafeHttpUrl,
  validateExternalPreviewUrl,
} from '@/lib/security';

export const runtime = 'nodejs';

async function resolvesToPrivateIp(hostname: string): Promise<boolean> {
  if (isPrivateOrLocalHostname(hostname)) return true;
  try {
    const records = await dns.lookup(hostname, { all: true });
    return records.some((r) => isPrivateOrLocalHostname(r.address));
  } catch {
    return false;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'),
    ];
    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match?.[1]) {
        return decodeHtmlEntities(match[1]);
      }
    }
  }
  return undefined;
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rawUrl = req.nextUrl.searchParams.get('url');
  const validated = validateExternalPreviewUrl(rawUrl);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  let currentUrl = validated.url;

  try {
    let upstream: Response | null = null;
    for (let hop = 0; hop <= 3; hop++) {
      if (await resolvesToPrivateIp(currentUrl.hostname)) {
        return NextResponse.json({ error: 'Private or local network hosts are blocked' }, { status: 403 });
      }
      upstream = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': 'EssentialSpaceWeb/1.0 (+https://essential-space.local)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location) break;
        const resolved = new URL(location, currentUrl).toString();
        const nextValidation = validateExternalPreviewUrl(resolved);
        if (!nextValidation.ok) {
          return NextResponse.json({ error: nextValidation.error }, { status: 403 });
        }
        currentUrl = nextValidation.url;
        continue;
      }
      break;
    }

    if (!upstream || !upstream.ok) {
      return NextResponse.json({
        title: currentUrl.hostname,
        siteName: currentUrl.hostname,
        url: currentUrl.toString(),
      });
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      return NextResponse.json({
        title: currentUrl.hostname,
        siteName: currentUrl.hostname,
        url: currentUrl.toString(),
      });
    }

    const reader = upstream.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      let bytes = 0;
      while (bytes < 512 * 1024) {
        const { value, done } = await reader.read();
        if (done || !value) break;
        bytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (html.includes('</head>')) break;
      }
      reader.cancel().catch(() => {});
    }

    const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title =
      extractMetaContent(html, ['og:title', 'twitter:title']) ||
      (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : undefined) ||
      currentUrl.hostname;

    const description = extractMetaContent(html, [
      'og:description',
      'twitter:description',
      'description',
    ]);

    const siteName =
      extractMetaContent(html, ['og:site_name']) || currentUrl.hostname;

    const rawImage = extractMetaContent(html, ['og:image', 'twitter:image']);
    let safeImage: string | undefined;
    if (rawImage) {
      try {
        const resolvedImage = new URL(rawImage, currentUrl).toString();
        if (isSafeHttpUrl(resolvedImage)) {
          safeImage = resolvedImage;
        }
      } catch {
        safeImage = undefined;
      }
    }

    return NextResponse.json(
      {
        title,
        description,
        image: safeImage,
        siteName,
        url: currentUrl.toString(),
      },
      { headers: { 'Cache-Control': 'private, max-age=300' } }
    );
  } catch {
    return NextResponse.json({
      title: currentUrl.hostname,
      siteName: currentUrl.hostname,
      url: currentUrl.toString(),
    });
  }
}
