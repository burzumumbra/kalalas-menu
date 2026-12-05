// Turns a logo on a flat light background into a cropped transparent PNG.
// Usage: node scripts/remove-bg.mjs <input.jpg|png> <output.png>
import { readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const [input, output] = process.argv.slice(2);
const mime = extname(input).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
const dataUrl = `data:${mime};base64,${(await readFile(resolve(input))).toString('base64')}`;

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  const png = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = image.data;

    // Background = median colour of a strip just inside the left edge.
    const samples = [[], [], []];
    for (let y = Math.floor(img.height * 0.1); y < img.height * 0.9; y += 7) {
      const i = (y * img.width + 12) * 4;
      for (let c = 0; c < 3; c++) samples[c].push(d[i + c]);
    }
    const bg = samples.map((s) => s.sort((a, b) => a - b)[s.length >> 1]);

    // Un-blend every pixel from that background: alpha is how far it is from it.
    let minX = img.width, minY = img.height, maxX = 0, maxY = 0;
    for (let i = 0; i < d.length; i += 4) {
      let alpha = 0;
      for (let c = 0; c < 3; c++) alpha = Math.max(alpha, 1 - d[i + c] / bg[c]);
      alpha = alpha < 0.06 ? 0 : Math.min(1, alpha * 1.05);
      if (alpha > 0) {
        for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, (d[i + c] - (1 - alpha) * bg[c]) / alpha));
        const p = i / 4, x = p % img.width, y = Math.floor(p / img.width);
        if (alpha > 0.3) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      }
      d[i + 3] = Math.round(alpha * 255);
    }
    ctx.putImageData(image, 0, 0);

    // Crop to the artwork, ignoring a 1% frame where scans often carry edge lines.
    const frame = Math.round(img.width * 0.01);
    minX = Math.max(minX, frame); minY = Math.max(minY, frame);
    maxX = Math.min(maxX, img.width - frame); maxY = Math.min(maxY, img.height - frame);
    const pad = 8;
    const out = document.createElement('canvas');
    out.width = maxX - minX + pad * 2;
    out.height = maxY - minY + pad * 2;
    out.getContext('2d').drawImage(canvas, minX, minY, maxX - minX, maxY - minY, pad, pad, maxX - minX, maxY - minY);
    return out.toDataURL('image/png');
  }, dataUrl);
  await writeFile(resolve(output), Buffer.from(png.split(',')[1], 'base64'));
  console.log(`listo: ${output}`);
} finally {
  await browser.close();
}
