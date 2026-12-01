#!/usr/bin/env node
/**
 * Regenerates every Pattay brand bitmap from one SVG mark: three leaves fanning from one point
 * (sage, cream, clay — "pattay" means leaves) on forest green. Leaf veins are cut out with a mask,
 * so transparent and single-colour variants stay correct. Renders with Playwright's Chromium (already
 * installed for the e2e tests; this script never downloads a browser).
 *
 *   node scripts/generate-icons.mjs
 *
 * Outputs (PNG):
 *   public/icons/icon-192.png, icon-512.png      PWA "any" icons (full-bleed forest green)
 *   public/icons/maskable-512.png                PWA maskable (mark inside the 80 % safe zone)
 *   public/icons/apple-touch-icon.png            180, full-bleed (iOS rounds it)
 *   public/og-image.png                          1200×630 share card (Open Graph / Twitter)
 *   assets/images/icon.png                       1024 app icon (iOS + fallback)
 *   assets/images/favicon.png                    48, rounded tile, mark enlarged for legibility
 *   assets/images/splash-icon.png                1024 rounded tile on transparent
 *   assets/images/android-icon-foreground.png    1024 mark on transparent (adaptive safe zone)
 *   assets/images/android-icon-background.png    1024 solid forest green
 *   assets/images/android-icon-monochrome.png    1024 white mark on transparent (themed icons)
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const FOREST = '#2F4A35';
const PAPER = '#F5F3EC';
const SAGE = '#A9BFA0';
const CLAY = '#C7744A';

let maskId = 0;

/**
 * The mark in a 1024 box, centred on (512, 512). Drawn at 2× the 512-unit design whose leaves pivot on
 * (256, 400) and span y 116–404 (bbox centre ≈ (256, 268)). `scale` shrinks it around the centre
 * (1 ≈ mark spans 60 % of the box). `mono` paints every leaf one colour (themed/monochrome icons).
 */
function mark({ scale = 1, mono = null } = {}) {
  const id = `veins${maskId++}`;
  const t = `translate(512 512) scale(${scale * 2}) translate(-256 -268)`;
  const leafPath = 'M256 400 C 196 330, 196 190, 256 116 C 316 190, 316 330, 256 400 Z';
  const leaves = [
    [-38, SAGE],
    [38, CLAY],
    [0, PAPER],
  ];
  const vein = (rot) =>
    `<path transform="rotate(${rot} 256 400)" d="M256 392 L256 140" stroke="#000" stroke-width="7" stroke-linecap="round"/>`;
  return `
  <defs>
    <mask id="${id}" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="5000" height="5000">
      <rect x="-2000" y="-2000" width="5000" height="5000" fill="#fff"/>
      ${leaves.map(([r]) => vein(r)).join('')}
    </mask>
  </defs>
  <g transform="${t}">
    <g mask="url(#${id})">
      ${leaves.map(([r, c]) => `<path transform="rotate(${r} 256 400)" d="${leafPath}" fill="${mono ?? c}"/>`).join('')}
    </g>
    <circle cx="256" cy="404" r="12" fill="${mono ?? PAPER}"/>
  </g>`;
}

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${(1024 * w) / h} 1024">${body}</svg>`;

const fullBleed = (opts) => `<rect width="1024" height="1024" fill="${FOREST}" />${mark(opts)}`;
const tile = (opts) => `<rect width="1024" height="1024" rx="232" fill="${FOREST}" />${mark(opts)}`;

const fraunces = readFileSync(
  join(ROOT, 'node_modules/@expo-google-fonts/fraunces/600SemiBold/Fraunces_600SemiBold.ttf'),
).toString('base64');

/** 1200×630 share card: mark on the left, wordmark and promise on the right. */
const ogImage = `<!doctype html><html><head><style>
  @font-face { font-family: Fraunces; src: url(data:font/ttf;base64,${fraunces}); }
  body { margin: 0; }
  .card { width: 1200px; height: 630px; background: ${FOREST}; display: flex; align-items: center; gap: 56px;
    padding: 0 96px; box-sizing: border-box; color: ${PAPER}; font-family: Fraunces, Georgia, serif; }
  .name { font-size: 132px; line-height: 1; letter-spacing: -2px; }
  .line { font: 34px/1.35 system-ui, -apple-system, sans-serif; color: #DCE5D5; margin-top: 22px; max-width: 640px; }
</style></head><body><div class="card">
  <svg xmlns="http://www.w3.org/2000/svg" width="330" height="330" viewBox="0 0 1024 1024">${mark({ scale: 1.45 })}</svg>
  <div><div class="name">Pattay</div>
  <div class="line">The right care for each plant, in its spot, in today’s weather.</div></div>
</div></body></html>`;

const TARGETS = [
  { out: 'public/icons/icon-192.png', size: 192, body: fullBleed({ scale: 0.98 }) },
  { out: 'public/icons/icon-512.png', size: 512, body: fullBleed({ scale: 0.98 }) },
  { out: 'public/icons/maskable-512.png', size: 512, body: fullBleed({ scale: 0.85 }) },
  { out: 'public/icons/apple-touch-icon.png', size: 180, body: fullBleed({ scale: 0.98 }) },
  { out: 'assets/images/icon.png', size: 1024, body: fullBleed({ scale: 0.98 }) },
  { out: 'assets/images/favicon.png', size: 48, body: tile({ scale: 1.35 }), transparent: true },
  { out: 'assets/images/splash-icon.png', size: 1024, body: tile({ scale: 1.15 }), transparent: true },
  {
    out: 'assets/images/android-icon-foreground.png',
    size: 1024,
    body: mark({ scale: 0.95 }),
    transparent: true,
  },
  {
    out: 'assets/images/android-icon-background.png',
    size: 1024,
    body: `<rect width="1024" height="1024" fill="${FOREST}" />`,
  },
  {
    out: 'assets/images/android-icon-monochrome.png',
    size: 1024,
    body: mark({ scale: 0.95, mono: '#FFFFFF' }),
    transparent: true,
  },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const t of TARGETS) {
    await page.setViewportSize({ width: t.size, height: t.size });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${svg(t.size, t.size, t.body)}</body></html>`,
    );
    const file = join(ROOT, t.out);
    mkdirSync(dirname(file), { recursive: true });
    await page.locator('svg').screenshot({ path: file, omitBackground: !!t.transparent });
    console.log(`✓ ${t.out} (${t.size}×${t.size})`);
  }
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(ogImage);
  await page.locator('.card').screenshot({ path: join(ROOT, 'public/og-image.png') });
  console.log('✓ public/og-image.png (1200×630)');
} finally {
  await browser.close();
}
