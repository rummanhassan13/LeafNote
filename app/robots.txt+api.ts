import { requestOrigin } from '@/seo';

/** /robots.txt — built per request so the sitemap URL matches the domain (Vercel URL or custom). */
export function GET(request: Request): Response {
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    'Disallow: /auth/',
    '',
    `Sitemap: ${requestOrigin(request)}/sitemap.xml`,
    '',
  ].join('\n');
  return new Response(body, {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
