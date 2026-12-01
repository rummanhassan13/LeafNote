/**
 * Search and social metadata for Pattay. Used by app/+html.tsx (page <head>) and the robots/sitemap routes.
 * Set EXPO_PUBLIC_SITE_URL (e.g. https://pattay.app) so canonical and share-card URLs are absolute.
 */
export const SITE = {
  name: 'Pattay',
  title: 'Pattay — AI plant care for every plant, in its spot',
  description:
    'Pattay is a free AI plant care app. Add your plants, tell it where each one lives, and get watering reminders, ' +
    'weather alerts and a morning brief tuned to your plants, your spot and today’s weather.',
  keywords: [
    'Pattay',
    'Pattay app',
    'plant care app',
    'AI plant care',
    'plant watering reminder',
    'houseplant care',
    'plant identifier',
    'garden weather alerts',
  ],
  themeColor: '#5B7553',
  ogImage: '/og-image.png',
} as const;

/** Public site origin without a trailing slash, or '' when unknown at build time. */
export function siteUrl(): string {
  return (process.env.EXPO_PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '');
}

/** Origin for server responses: EXPO_PUBLIC_SITE_URL, else the request's (proxy-aware) origin. */
export function requestOrigin(request: Request): string {
  const env = siteUrl();
  if (env) return env;
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? url.host;
  const proto = request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return `${proto}://${host}`;
}

/** schema.org description of the app (JSON-LD), so search engines know "Pattay" is this web app. */
export function structuredData(origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE.name,
    alternateName: 'Pattay plant care',
    url: origin || undefined,
    description: SITE.description,
    applicationCategory: 'LifestyleApplication',
    operatingSystem: 'Web, iOS, Android',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    image: origin ? `${origin}${SITE.ogImage}` : SITE.ogImage,
  };
}
