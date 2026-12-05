'use client';

import Script from 'next/script';

interface GoogleAnalyticsProps {
  measurementId: string | null;
}

export function GoogleAnalytics({ measurementId }: GoogleAnalyticsProps) {
  if (!measurementId) return null;

  // Strip sensitive token/refresh query params before reporting page_location to GA4.
  const initScript = `
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    (function() {
      var cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('token');
      cleanUrl.searchParams.delete('refresh');
      gtag('config', '${measurementId}', {
        anonymize_ip: true,
        page_location: cleanUrl.toString()
      });
    })();
  `;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics-init" strategy="afterInteractive">
        {initScript}
      </Script>
    </>
  );
}
