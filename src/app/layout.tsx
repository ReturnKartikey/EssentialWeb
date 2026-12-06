import type { Metadata, Viewport } from 'next';
import { Inter, Newsreader, Space_Grotesk } from 'next/font/google';
import { GoogleAnalytics } from '@/components/GoogleAnalytics';
import { getGaMeasurementId, getSiteUrl } from '@/lib/site-config';
import './globals.css';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const newsreader = Newsreader({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  variable: '--font-newsreader',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-inter',
  display: 'swap',
});

const siteUrl = getSiteUrl();
const gaMeasurementId = getGaMeasurementId();

const TAB_TITLE = 'Essential Space Web';
const APP_TITLE = 'Essential Space Web — Monochrome Companion for Nothing Phone';
const APP_DESCRIPTION =
  'Unofficial open-source desktop and mobile web companion for Nothing Phone Essential Space. Sync notes, screenshots, voice memos, events, tasks, and collections with offline-first IndexedDB.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: TAB_TITLE,
    template: '%s | Essential Space Web',
  },
  description: APP_DESCRIPTION,
  applicationName: 'Essential Space Web',
  keywords: [
    'Nothing Essential Space',
    'Essential Space Web',
    'Nothing Phone web client',
    'Nothing OS companion',
    'Essential Space desktop',
    'Essential Space notes',
    'Nothing Cloud sync',
  ],
  authors: [{ name: 'Kartikey Negi', url: 'https://github.com/ReturnKartikey/EssentialWeb' }],
  creator: 'Kartikey Negi',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: siteUrl,
    siteName: 'Essential Space Web',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'Essential Space Web — Monochrome Companion for Nothing Phone',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    images: ['/twitter-image'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1,
    },
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Essential Web',
  },
};

export const viewport: Viewport = {
  themeColor: '#000000',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
};

const softwareJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Essential Space Web',
  applicationCategory: 'ProductivityApplication',
  operatingSystem: 'Web, Windows, macOS, Linux, Android, iOS',
  url: siteUrl,
  description: APP_DESCRIPTION,
  license: 'https://www.apache.org/licenses/LICENSE-2.0',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
  author: {
    '@type': 'Person',
    name: 'Kartikey Negi',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${spaceGrotesk.variable} ${newsreader.variable} ${inter.variable}`}
    >
      <head>
        <link
          rel="preload"
          href="/fonts/MaterialSymbolsOutlined.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(softwareJsonLd).replace(/</g, '\\u003c'),
          }}
        />
      </head>
      <body className="min-h-screen bg-canvas font-body-md text-body-md text-text-primary antialiased selection:bg-text-primary selection:text-canvas">
        {children}
        <GoogleAnalytics measurementId={gaMeasurementId} />
      </body>
    </html>
  );
}
