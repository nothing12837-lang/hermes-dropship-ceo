'use client';

import { useEffect, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import Script from 'next/script';
import { trackPageView, trackSessionPing, resolveSafeGaMeasurementId } from '@/lib/telemetry/dataLayer';

function TelemetryNavigationTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (pathname && !pathname.startsWith('/admin')) {
      const url = searchParams?.toString() ? `${pathname}?${searchParams.toString()}` : pathname;
      trackPageView(url);
    }
  }, [pathname, searchParams]);

  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin')) return;
    let count = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && count < 5) {
        count += 1;
        trackSessionPing(pathname);
      }
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [pathname]);

  return null;
}

export function TelemetryProvider() {
  const gtmId = process.env.NEXT_PUBLIC_GTM_ID;
  const gaId = resolveSafeGaMeasurementId(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);
  const metaPixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID;

  // Initialize dataLayer on client mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dataLayer = window.dataLayer || [];
    }
  }, []);

  return (
    <>
      <Suspense fallback={null}>
        <TelemetryNavigationTracker />
      </Suspense>

      {/* Google Analytics 4 Direct Measurement (when GTM container is absent) */}
      {gaId && !gtmId && (
        <>
          <Script
            id="ga4-gtag-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `window.dataLayer = window.dataLayer || [];
window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
if(!window._reGaInited){window._reGaInited=true;window.gtag('js', new Date());window.gtag('config', '${gaId}', { send_page_view: false });}`,
            }}
          />
          <Script
            id="ga4-gtag-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
            strategy="afterInteractive"
          />
        </>
      )}

      {/* Google Tag Manager Container Injection */}
      {gtmId && (
        <>
          <Script
            id="gtm-script"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${gtmId}');`,
            }}
          />
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${gtmId}`}
              height="0"
              width="0"
              style={{ display: 'none', visibility: 'hidden' }}
            />
          </noscript>
        </>
      )}

      {/* Meta Pixel Script Injection */}
      {metaPixelId && (
        <>
          <Script
            id="meta-pixel-script"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `!function(f,b,e,v,n,t,s)
{if(!f.fbq){n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];}
if(!b.getElementById('re-fbevents-js')){t=b.createElement(e);t.id='re-fbevents-js';t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s);}}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
if(!window._reMetaPixelInited){window._reMetaPixelInited=true;fbq('init','${metaPixelId}');}`,
            }}
          />
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              height="1"
              width="1"
              style={{ display: 'none' }}
              src={`https://www.facebook.com/tr?id=${metaPixelId}&ev=PageView&noscript=1`}
              alt=""
            />
          </noscript>
        </>
      )}
    </>
  );
}
