import { requestOrigin } from '@/seo';

/** /sitemap.xml — the public pages worth indexing. */
const PAGES = [
  { path: '/', priority: '1.0' },
  { path: '/onboarding', priority: '0.8' },
];

export function GET(request: Request): Response {
  const origin = requestOrigin(request);
  const urls = PAGES.map(
    (p) =>
      `  <url><loc>${origin}${p.path}</loc><changefreq>weekly</changefreq><priority>${p.priority}</priority></url>`,
  ).join('\n');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
