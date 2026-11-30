#!/usr/bin/env node
/**
 * Regenerates every Leafnote brand bitmap from one SVG mark: a sprout (stem,
 * a broad leaf and a small one) growing from a ruled "note" line, drawn in
 * paper on moss. Renders with Playwright's Chromium (already installed for the
 * e2e tests; this script never downloads a browser).
 *
 *   node scripts/generate-icons.mjs
 *
 * Outputs (PNG):
 *   public/icons/icon-192.png, icon-512.png      PWA "any" icons (full-bleed moss)
 *   public/icons/maskable-512.png                PWA maskable (mark inside the 80 % safe zone)
 *   public/icons/apple-touch-icon.png            180, full-bleed (iOS rounds it)
 *   assets/images/icon.png                       1024 app icon (iOS + fallback)
 *   assets/images/favicon.png                    48, rounded tile, heavier strokes
 *   assets/images/splash-icon.png                1024 rounded tile on transparent
 *   assets/images/android-icon-foreground.png    1024 mark on transparent (adaptive safe zone)
 *   assets/images/android-icon-background.png    1024 solid moss
 *   assets/images/android-icon-monochrome.png    1024 white mark on transparent (themed icons)
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const MOSS = '#5B7553';
const MOSS_DEEP = '#4A6343';
const PAPER = '#F5F3EC';

/**
 * The mark, drawn in a 1024 box and centred on (512, 512). `scale` shrinks it
 * around the centre (1 = mark spans ~62 % of the box); `stroke` is in box units.
 */
function mark({ color = PAPER, scale = 1, stroke = 44, midrib = true } = {}) {
  // The drawing's bounding box centre is ≈ (536, 516); recentre it on (512, 512).
  const t = `translate(512 512) scale(${scale}) translate(-536 -516)`;
  return `
  <g transform="${t}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">
    <!-- stem -->
    <path d="M512 742 C512 650 506 580 520 500" />
    <!-- broad leaf (right) with midrib -->
    <path d="M520 500 C548 392 628 318 742 290 C752 404 690 494 588 520 C562 526 538 520 520 500 Z" />
    ${midrib ? '<path d="M545 495 C600 452 646 404 688 352" />' : ''}
    <!-- small leaf (left) -->
    <path d="M510 598 C486 528 418 482 330 476 C340 560 400 614 476 618 C490 619 502 612 510 598 Z" />
    <!-- the note line it grows from -->
    <path d="M372 742 L652 742" />
  </g>`;
}

const svg = (size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`;

const fullBleed = (opts) => `
  <defs>
    <radialGradient id="g" cx="35%" cy="25%" r="85%">
      <stop offset="0" stop-color="${MOSS}" />
      <stop offset="1" stop-color="${MOSS_DEEP}" />
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#g)" />${mark(opts)}`;

const tile = (opts) => `
  <rect x="0" y="0" width="1024" height="1024" rx="232" fill="${MOSS}" />${mark(opts)}`;

const TARGETS = [
  { out: 'public/icons/icon-192.png', size: 192, body: fullBleed({ scale: 1, stroke: 50 }) },
  { out: 'public/icons/icon-512.png', size: 512, body: fullBleed({ scale: 1 }) },
  { out: 'public/icons/maskable-512.png', size: 512, body: fullBleed({ scale: 0.9 }) },
  { out: 'public/icons/apple-touch-icon.png', size: 180, body: fullBleed({ scale: 0.95, stroke: 50 }) },
  { out: 'assets/images/icon.png', size: 1024, body: fullBleed({ scale: 0.95 }) },
  {
    out: 'assets/images/favicon.png',
    size: 48,
    body: tile({ scale: 1.12, stroke: 78, midrib: false }),
    transparent: true,
  },
  { out: 'assets/images/splash-icon.png', size: 1024, body: tile({ scale: 1 }), transparent: true },
  {
    out: 'assets/images/android-icon-foreground.png',
    size: 1024,
    body: mark({ scale: 0.9, stroke: 46 }),
    transparent: true,
  },
  {
    out: 'assets/images/android-icon-background.png',
    size: 1024,
    body: `<rect width="1024" height="1024" fill="${MOSS}" />`,
  },
  {
    out: 'assets/images/android-icon-monochrome.png',
    size: 1024,
    body: mark({ color: '#FFFFFF', scale: 0.9, stroke: 46 }),
    transparent: true,
  },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const t of TARGETS) {
    await page.setViewportSize({ width: t.size, height: t.size });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${svg(t.size, t.body)}</body></html>`,
    );
    const file = join(ROOT, t.out);
    mkdirSync(dirname(file), { recursive: true });
    await page.locator('svg').screenshot({ path: file, omitBackground: !!t.transparent });
    console.log(`✓ ${t.out} (${t.size}×${t.size})`);
  }
} finally {
  await browser.close();
}
