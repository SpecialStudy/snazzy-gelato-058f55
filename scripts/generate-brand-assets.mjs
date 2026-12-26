/**
 * Generates the HUMAN brand assets from the supplied originals in brand/.
 *
 * Sources (never modified):
 *   brand/human-icon.png      — supplied symbol (black on white)
 *   brand/human-wordmark.jpg  — supplied wordmark (symbol as the H + "uman")
 *
 * Outputs:
 *   public/brand/*            — transparent black/white symbol + wordmark variants
 *   public/icons/*            — PWA, maskable, Apple/iOS icons
 *   src/app/icon.png, apple-icon.png, favicon.ico
 *   android/app/src/main/res/** — launcher icons (legacy, round, adaptive foreground/background)
 *                                 and splash screens (portrait/landscape, day/night)
 *
 * Run: node scripts/generate-brand-assets.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const SRC_ICON = path.join(ROOT, 'brand/human-icon.png');
const SRC_WORDMARK = path.join(ROOT, 'brand/human-wordmark.jpg');

const DARK_BG = '#08070d';
const DARK_BG_2 = '#120e22';
const PURPLE = '#7c5cff';
const PURPLE_2 = '#a855f7';

async function ensureDir(file) {
  await fs.mkdir(path.dirname(file), { recursive: true });
}

/** Trim a light-background raster to its ink bounding box and return RGBA PNG data. */
async function trimInk(input, threshold = 200, pad = 4) {
  const { data, info } = await sharp(input)
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * channels;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error(`No ink found in ${input}`);
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(width - 1, maxX + pad);
  const y1 = Math.min(height - 1, maxY + pad);
  // Build a crisp transparent cutout: ink pixels become alpha based on darkness.
  const outW = x1 - x0 + 1;
  const outH = y1 - y0 + 1;
  const rgba = Buffer.alloc(outW * outH * 4);
  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      const si = ((y + y0) * width + (x + x0)) * channels;
      const lum = 0.299 * data[si] + 0.587 * data[si + 1] + 0.114 * data[si + 2];
      const alpha = Math.max(0, Math.min(255, Math.round(((245 - lum) / 220) * 255)));
      const di = (y * outW + x) * 4;
      rgba[di] = 255;
      rgba[di + 1] = 255;
      rgba[di + 2] = 255;
      rgba[di + 3] = alpha;
    }
  }
  return sharp(rgba, { raw: { width: outW, height: outH, channels: 4 } }).png().toBuffer();
}

/** Recolour a transparent white cutout to black or white. */
async function recolour(png, colour) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [r, g, b] = colour;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

function glowSvg(w, h, radius) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <radialGradient id="glow" cx="72%" cy="24%" r="72%">
      <stop offset="0%" stop-color="${PURPLE_2}" stop-opacity="0.55"/>
      <stop offset="42%" stop-color="${PURPLE}" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="${PURPLE}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="16%" cy="90%" r="70%">
      <stop offset="0%" stop-color="${PURPLE}" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="${PURPLE}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#151122"/>
      <stop offset="55%" stop-color="${DARK_BG_2}"/>
      <stop offset="100%" stop-color="${DARK_BG}"/>
    </linearGradient>
    <clipPath id="clip"><rect width="${w}" height="${h}" rx="${radius}"/></clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="${w}" height="${h}" fill="url(#base)"/>
    <rect width="${w}" height="${h}" fill="url(#glow)"/>
    <rect width="${w}" height="${h}" fill="url(#glow2)"/>
    <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="${Math.max(0, radius - 0.5)}" fill="none" stroke="#ffffff" stroke-opacity="0.08"/>
  </g>
</svg>`);
}

/** Build a composed icon: dark rounded (or full-bleed) tile + glow + white symbol. */
async function composeIcon(symbolWhite, size, { radius = 0.22, symbolRatio = 0.5, opaque = false } = {}) {
  const r = Math.round(size * radius);
  const tile = await sharp(glowSvg(size, size, r)).png().toBuffer();
  const target = Math.round(size * symbolRatio);
  const symbol = await sharp(symbolWhite)
    .resize({ width: target, height: target, fit: 'inside' })
    .png()
    .toBuffer();
  const meta = await sharp(symbol).metadata();
  const left = Math.round((size - meta.width) / 2);
  const top = Math.round((size - meta.height) / 2);
  const composed = await sharp(tile)
    .composite([{ input: symbol, left, top }])
    .png()
    .toBuffer();
  if (opaque) {
    return sharp(composed).flatten({ background: DARK_BG }).png().toBuffer();
  }
  return composed;
}

async function write(file, buffer) {
  await ensureDir(file);
  await fs.writeFile(file, buffer);
}

/** Build a .ico containing PNG-encoded 16/32/48 entries. */
async function makeIco(pngBuffers) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngBuffers.length, 4);
  const entries = [];
  let offset = 6 + pngBuffers.length * 16;
  for (const { size, png } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...pngBuffers.map((b) => b.png)]);
}

async function main() {
  const symbolWhiteCutout = await trimInk(SRC_ICON, 160, 6);
  const symbolWhite = await recolour(symbolWhiteCutout, [255, 255, 255]);
  const symbolBlack = await recolour(symbolWhiteCutout, [8, 7, 13]);

  // Wordmark: crop the wordmark band (excluding excess whitespace) but keep the ™ mark.
  // The supplied image is 1280x720 with the wordmark centered around y≈300–460.
  const wordmarkWhiteCutout = await trimInk(SRC_WORDMARK, 150, 24);
  const wordmarkWhite = await recolour(wordmarkWhiteCutout, [255, 255, 255]);
  const wordmarkBlack = await recolour(wordmarkWhiteCutout, [8, 7, 13]);

  const brandDir = path.join(ROOT, 'public/brand');
  await write(path.join(brandDir, 'human-symbol-white.png'), symbolWhite);
  await write(path.join(brandDir, 'human-symbol-black.png'), symbolBlack);
  await write(path.join(brandDir, 'human-wordmark-white.png'), wordmarkWhite);
  await write(path.join(brandDir, 'human-wordmark-black.png'), wordmarkBlack);

  // A 3x symbol for crisp in-app use (512px tall max).
  await write(
    path.join(brandDir, 'human-symbol-white-lg.png'),
    await sharp(symbolWhite).resize({ height: 512, fit: 'inside' }).png().toBuffer(),
  );
  await write(
    path.join(brandDir, 'human-symbol-black-lg.png'),
    await sharp(symbolBlack).resize({ height: 512, fit: 'inside' }).png().toBuffer(),
  );

  // ---- Web / PWA icons -----------------------------------------------------
  const iconsDir = path.join(ROOT, 'public/icons');
  await write(path.join(iconsDir, 'icon-192.png'), await composeIcon(symbolWhite, 192, { radius: 0.22, symbolRatio: 0.52 }));
  await write(path.join(iconsDir, 'icon-512.png'), await composeIcon(symbolWhite, 512, { radius: 0.22, symbolRatio: 0.52 }));
  await write(
    path.join(iconsDir, 'maskable-512.png'),
    await composeIcon(symbolWhite, 512, { radius: 0, symbolRatio: 0.44, opaque: true }),
  );
  await write(
    path.join(iconsDir, 'apple-touch-icon.png'),
    await composeIcon(symbolWhite, 180, { radius: 0, symbolRatio: 0.54, opaque: true }),
  );
  // iOS App Store icon: 1024x1024, opaque, no pre-rounded corners.
  await write(
    path.join(iconsDir, 'ios-1024.png'),
    await composeIcon(symbolWhite, 1024, { radius: 0, symbolRatio: 0.52, opaque: true }),
  );
  // Favicon: simple dark rounded tile with the white symbol, readable at 16px.
  await write(path.join(iconsDir, 'favicon-32.png'), await composeIcon(symbolWhite, 32, { radius: 0.2, symbolRatio: 0.62 }));
  await write(path.join(iconsDir, 'favicon-48.png'), await composeIcon(symbolWhite, 48, { radius: 0.2, symbolRatio: 0.62 }));
  await write(
    path.join(iconsDir, 'favicon.ico'),
    await makeIco([
      { size: 16, png: await composeIcon(symbolWhite, 16, { radius: 0.2, symbolRatio: 0.66 }) },
      { size: 32, png: await composeIcon(symbolWhite, 32, { radius: 0.2, symbolRatio: 0.62 }) },
      { size: 48, png: await composeIcon(symbolWhite, 48, { radius: 0.2, symbolRatio: 0.62 }) },
    ]),
  );

  // Next.js App Router metadata files.
  await write(path.join(ROOT, 'src/app/icon.png'), await composeIcon(symbolWhite, 64, { radius: 0.22, symbolRatio: 0.58 }));
  await write(
    path.join(ROOT, 'src/app/apple-icon.png'),
    await composeIcon(symbolWhite, 180, { radius: 0, symbolRatio: 0.54, opaque: true }),
  );
  await write(
    path.join(ROOT, 'src/app/favicon.ico'),
    await fs.readFile(path.join(iconsDir, 'favicon.ico')),
  );

  // ---- Splash / login preview asset (1280x720) -----------------------------
  const splashW = 1280;
  const splashH = 720;
  const splashWordmark = await sharp(wordmarkWhite).resize({ width: Math.round(splashW * 0.36), fit: 'inside' }).png().toBuffer();
  const splashWmMeta = await sharp(splashWordmark).metadata();
  const splashTag = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${splashW}" height="${splashH}">
    <text x="50%" y="${Math.round(splashH / 2 + splashWmMeta.height / 2 + 58)}" text-anchor="middle" fill="#c9c2e8" fill-opacity="0.78" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="24" letter-spacing="1.2">Work Smarter. Achieve More.</text>
  </svg>`);
  await write(
    path.join(ROOT, 'public/brand/human-splash.png'),
    await sharp(glowSvg(splashW, splashH, 0))
      .composite([
        { input: splashTag, left: 0, top: 0 },
        {
          input: splashWordmark,
          left: Math.round((splashW - splashWmMeta.width) / 2),
          top: Math.round(splashH / 2 - splashWmMeta.height / 2 - 8),
        },
      ])
      .png()
      .toBuffer(),
  );

  // ---- Android launcher icons ----------------------------------------------
  const resDir = path.join(ROOT, 'android/app/src/main/res');
  const densities = {
    ldpi: { legacy: 36, round: 36, fg: 81 },
    mdpi: { legacy: 48, round: 48, fg: 108 },
    hdpi: { legacy: 72, round: 72, fg: 162 },
    xhdpi: { legacy: 96, round: 96, fg: 216 },
    xxhdpi: { legacy: 144, round: 144, fg: 324 },
    xxxhdpi: { legacy: 192, round: 192, fg: 432 },
  };

  for (const [density, sizes] of Object.entries(densities)) {
    const dir = path.join(resDir, `mipmap-${density}`);
    // Legacy launcher: rounded dark tile (transparent outside corners).
    await write(
      path.join(dir, 'ic_launcher.png'),
      await composeIcon(symbolWhite, sizes.legacy, { radius: 0.22, symbolRatio: 0.54 }),
    );
    // Round launcher: circle mask.
    const roundTile = await composeIcon(symbolWhite, sizes.round, { radius: 0.5, symbolRatio: 0.54 });
    const circleMask = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${sizes.round}" height="${sizes.round}"><circle cx="${sizes.round / 2}" cy="${sizes.round / 2}" r="${sizes.round / 2}" fill="#fff"/></svg>`,
    );
    await write(
      path.join(dir, 'ic_launcher_round.png'),
      await sharp(roundTile)
        .composite([{ input: circleMask, blend: 'dest-in' }])
        .png()
        .toBuffer(),
    );
    // Adaptive foreground: transparent 108dp canvas, white symbol inside the 66dp safe zone.
    const fgSize = sizes.fg;
    const fgSymbol = await sharp(symbolWhite)
      .resize({ width: Math.round(fgSize * 0.36), fit: 'inside' })
      .png()
      .toBuffer();
    const fgMeta = await sharp(fgSymbol).metadata();
    await write(
      path.join(dir, 'ic_launcher_foreground.png'),
      await sharp({
        create: { width: fgSize, height: fgSize, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .composite([
          {
            input: fgSymbol,
            left: Math.round((fgSize - fgMeta.width) / 2),
            top: Math.round((fgSize - fgMeta.height) / 2),
          },
        ])
        .png()
        .toBuffer(),
    );
    // Adaptive background: full-bleed dark base with purple glow.
    await write(
      path.join(dir, 'ic_launcher_background.png'),
      await sharp(glowSvg(fgSize, fgSize, 0)).png().toBuffer(),
    );
  }

  // ---- Android splash screens ---------------------------------------------
  const splashFiles = [
    ['drawable/splash.png', 320, 480],
    ['drawable-land-hdpi/splash.png', 800, 480],
    ['drawable-land-ldpi/splash.png', 320, 240],
    ['drawable-land-mdpi/splash.png', 480, 320],
    ['drawable-land-night-hdpi/splash.png', 800, 480],
    ['drawable-land-night-ldpi/splash.png', 320, 240],
    ['drawable-land-night-mdpi/splash.png', 480, 320],
    ['drawable-land-night-xhdpi/splash.png', 1280, 720],
    ['drawable-land-night-xxhdpi/splash.png', 1600, 960],
    ['drawable-land-night-xxxhdpi/splash.png', 1920, 1280],
    ['drawable-land-xhdpi/splash.png', 1280, 720],
    ['drawable-land-xxhdpi/splash.png', 1600, 960],
    ['drawable-land-xxxhdpi/splash.png', 1920, 1280],
    ['drawable-night/splash.png', 320, 240],
    ['drawable-port-hdpi/splash.png', 480, 800],
    ['drawable-port-ldpi/splash.png', 240, 320],
    ['drawable-port-mdpi/splash.png', 320, 480],
    ['drawable-port-night-hdpi/splash.png', 480, 800],
    ['drawable-port-night-ldpi/splash.png', 240, 320],
    ['drawable-port-night-mdpi/splash.png', 320, 480],
    ['drawable-port-night-xhdpi/splash.png', 720, 1280],
    ['drawable-port-night-xxhdpi/splash.png', 960, 1600],
    ['drawable-port-night-xxxhdpi/splash.png', 1280, 1920],
    ['drawable-port-xhdpi/splash.png', 720, 1280],
    ['drawable-port-xxhdpi/splash.png', 960, 1600],
    ['drawable-port-xxxhdpi/splash.png', 1280, 1920],
  ];
  const minDim = 240;
  for (const [rel, w, h] of splashFiles) {
    const shortSide = Math.min(w, h);
    const wmWidth = Math.round(shortSide * 0.62);
    const wm = await sharp(wordmarkWhite).resize({ width: wmWidth, fit: 'inside' }).png().toBuffer();
    const wmMeta = await sharp(wm).metadata();
    const pad = 12;
    const tagSize = Math.max(11, Math.round(shortSide * 0.035));
    const tag = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><text x="50%" y="${Math.round(h / 2 + wmMeta.height / 2 + pad + tagSize)}" text-anchor="middle" fill="#c9c2e8" fill-opacity="0.8" font-family="sans-serif" font-size="${tagSize}">Work Smarter. Achieve More.</text></svg>`,
    );
    const composed = await sharp(glowSvg(w, h, 0))
      .composite([
        { input: tag, left: 0, top: 0 },
        {
          input: wm,
          left: Math.round((w - wmMeta.width) / 2),
          top: Math.round(h / 2 - wmMeta.height / 2 - tagSize * 0.6),
        },
      ])
      .png()
      .toBuffer();
    await write(path.join(resDir, rel), composed);
    void minDim;
  }

  console.log('HUMAN brand assets generated.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
