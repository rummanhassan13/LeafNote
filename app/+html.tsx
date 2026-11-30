import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

import { palettes } from '@/ui/tokens';

/**
 * Root HTML for every web page (rendered in Node at export / request time; no
 * DOM access here). Adds the PWA manifest, theme colours, iOS home-screen
 * metadata and the service-worker registration.
 *
 * Service worker: registered on window load in production builds only. In
 * development (`expo start`) it is skipped unless the URL has `?sw=1`; `?sw=0`
 * unregisters it anywhere (escape hatch for a stuck cache).
 */
const LIGHT = palettes.light;
const DARK = palettes.dark;

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const swScript = `(function () {
  if (!('serviceWorker' in navigator)) return;
  var q = location.search;
  if (/[?&]sw=0(&|$)/.test(q)) {
    navigator.serviceWorker.getRegistrations().then(function (rs) { rs.forEach(function (r) { r.unregister(); }); });
    return;
  }
  if (!${IS_PRODUCTION} && !/[?&]sw=1(&|$)/.test(q)) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
  });
})();`;

const bodyStyle = `
body { background-color: ${LIGHT.paper}; color: ${LIGHT.ink}; }
@media (prefers-color-scheme: dark) {
  body { background-color: ${DARK.paper}; color: ${DARK.ink}; }
}`;

export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <meta name="description" content="The right care for each plant, in its spot, in today's weather." />

        {/* PWA */}
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content={LIGHT.moss} media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content={DARK.paper} media="(prefers-color-scheme: dark)" />
        <meta name="color-scheme" content="light dark" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Leafnote" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />

        {/* Make ScrollView behave like native (no body scrolling). */}
        <ScrollViewStyleReset />
        <style id="leafnote-body" dangerouslySetInnerHTML={{ __html: bodyStyle }} />

        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
        <script id="leafnote-sw" dangerouslySetInnerHTML={{ __html: swScript }} />
      </body>
    </html>
  );
}
