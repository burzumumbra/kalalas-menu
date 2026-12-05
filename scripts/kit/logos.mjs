// Rebuilds both logos as vector artwork from the low-resolution originals in scripts/logo-src/.
// Runs in a Chrome page (see build-kit.mjs); returns SVG building blocks.
import { readFile } from 'node:fs/promises';

const dataUrl = async (path, mime) => `data:${mime};base64,${(await readFile(path)).toString('base64')}`;

export const GREEN = '#31610D';
export const DEEP = '#1E3D08';

/** Café logo: white artwork on the brand green. Square, 4524 units (12x the 377px original). */
export async function kalalasLogo(page, root) {
  const src = await dataUrl(`${root}/scripts/logo-src/kalalas-original.jpg`, 'image/jpeg');
  const font = await dataUrl(`${root}/assets/fonts/poppins-latin-600-normal.woff2`, 'font/woff2');
  const parts = await page.evaluate(async ({ src, font }) => {
    const { kit } = window;
    const UNIT = 12;
    const img = await kit.load(src);
    const { data, width: w, height: h } = kit.pixels(img);

    // Coverage = how far each pixel is from the green background towards white.
    const lum = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const bg = lum((345 * w + 30) * 4);
    const cover = new Float32Array(w * h);
    for (let i = 0; i < cover.length; i++) cover[i] = Math.max(0, Math.min(1, (lum(i * 4) - bg) / (250 - bg)));

    // The underline: wide solid rows between the wordmark and the old subtitle.
    const rowCount = (y) => { let n = 0; for (let x = 0; x < w; x++) if (cover[y * w + x] > 0.5) n++; return n; };
    const barRows = [];
    for (let y = 270; y < 298; y++) if (rowCount(y) > w * 0.5) barRows.push(y);
    const top = barRows[0], bottom = barRows.at(-1), mid = (top + bottom) >> 1;
    let sum = 0, moment = 0;
    for (let x = 0; x < w; x++) { const c = cover[mid * w + x]; sum += c; moment += c * (x + 0.5); }
    const barW = sum, barX = moment / sum - barW / 2;
    sum = 0; moment = 0;
    const cx = Math.round(barX + barW / 2);
    for (let y = top - 3; y <= bottom + 3; y++) { const c = cover[y * w + cx]; sum += c; moment += c * (y + 0.5); }
    const barH = sum, barY = moment / sum - barH / 2;

    // Symbol + wordmark: everything above the underline (the first rows carry a stray edge line).
    for (let y = 0; y < h; y++) {
      if (y >= 4 && y < top - 3) continue;
      cover.fill(0, y * w, (y + 1) * w);
    }
    const art = kit.outline(kit.maskCanvas(cover, w, h), { unit: UNIT, fieldScale: 6, blur: 2.4, tol: 0.1, minArea: 4, iso: 0.4 });

    // Subtitle, set in Poppins SemiBold exactly as in the current logo (30px at top 302 of 377).
    const face = new FontFace('KitPoppins', `url(${font})`, { weight: '600' });
    document.fonts.add(await face.load());
    const size = 30 * UNIT, y0 = 296 * UNIT, baseline = (302 + 30 * 1.05) * UNIT;
    const text = kit.canvas(w * UNIT, 60 * UNIT);
    const ctx = text.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, text.width, text.height);
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${size}px KitPoppins`;
    ctx.textAlign = 'center';
    ctx.fillText('Jus & Café', (barX + barW / 2) * UNIT, baseline - y0); // centred on the underline
    const sub = kit.outline(text, { unit: 1, fieldScale: 1, blur: 0, tol: 0.2, minArea: 20, dy: y0 });

    const r = (v) => +(v * UNIT).toFixed(1);
    const bar = { x: r(barX), y: r(barY), w: r(barW), h: r(barH) };
    const box = [
      Math.min(art.box[0], sub.box[0], bar.x), Math.min(art.box[1], sub.box[1]),
      Math.max(art.box[2], sub.box[2], bar.x + bar.w), Math.max(art.box[3], sub.box[3]),
    ];
    return { size: w * UNIT, art: art.d, sub: sub.d, bar, box };
  }, { src, font });

  const { size, art, sub, bar, box } = parts;
  const shapes = `<path fill-rule="evenodd" d="${art}"/><rect x="${bar.x}" y="${bar.y}" width="${bar.w}" height="${bar.h}"/><path fill-rule="evenodd" d="${sub}"/>`;
  const label = ' role="img" aria-label="Kalalas Jus &amp; Café"';
  // The original sits a little off-centre in its square; centre it.
  const dx = +((size - box[0] - box[2]) / 2).toFixed(1), dy = +((size - box[1] - box[3]) / 2).toFixed(1);
  const pad = 120;
  const tight = [Math.floor(box[0] - pad), Math.floor(box[1] - pad), Math.ceil(box[2] - box[0] + pad * 2), Math.ceil(box[3] - box[1] + pad * 2)];
  return {
    size,
    width: tight[2],
    height: tight[3],
    /** The logo as designed: artwork on a square of `background`. */
    square: ({ fill = '#fff', background = GREEN, attrs = '' } = {}) => (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"${label}${attrs}>${background ? `<rect width="${size}" height="${size}" fill="${background}"/>` : ''}<g fill="${fill}" transform="translate(${dx} ${dy})">${shapes}</g></svg>`
    ),
    /** Artwork only, transparent background, trimmed. */
    mark: ({ fill = '#fff', attrs = '' } = {}) => (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${tight.join(' ')}"${label}${attrs}><g fill="${fill}">${shapes}</g></svg>`
    ),
  };
}

/** Hostel logo: crisp traced outline; the greens come from the original, softened and clipped to it. */
export async function hostalLogo(page, root) {
  const src = await dataUrl(`${root}/scripts/logo-src/hostal-original.png`, 'image/png');
  const out = await page.evaluate(async ({ src }) => {
    const { kit } = window;
    const UNIT = 4;
    const img = await kit.load(src);
    const w = img.naturalWidth, h = img.naturalHeight;
    const { data } = kit.pixels(img);
    const cover = new Float32Array(w * h);
    for (let i = 0; i < cover.length; i++) cover[i] = data[i * 4 + 3] / 255;
    const { d, box } = kit.outline(kit.maskCanvas(cover, w, h), { unit: UNIT, fieldScale: 3, blur: 1.5, tol: 0.1, minArea: 3 });

    // Colour layer: spread the artwork's own colours outwards so the clipped edge never shows a fringe.
    const c = kit.canvas(w, h);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = 'destination-over';
    for (const radius of [1, 2, 3, 5, 8, 12, 20, 32]) {
      ctx.filter = `blur(${radius}px)`;
      ctx.drawImage(img, 0, 0);
    }
    ctx.filter = 'none';
    const image = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < image.data.length; i += 4) {
      if (image.data[i + 3] < 4) image.data.set([62, 96, 40], i);
      image.data[i + 3] = 255;
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.putImageData(image, 0, 0);
    // Even out the grain and the darker rim the original has along its edges.
    ctx.filter = 'blur(2.5px)';
    ctx.drawImage(c, 0, 0);
    ctx.filter = 'none';
    return { d, box, w: w * UNIT, h: h * UNIT, colour: c.toDataURL('image/jpeg', 0.93) };
  }, { src });

  const pad = 60;
  const [x0, y0, x1, y1] = out.box;
  const view = [Math.floor(x0 - pad), Math.floor(y0 - pad), Math.ceil(x1 - x0 + pad * 2), Math.ceil(y1 - y0 + pad * 2)];
  const open = (attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${view.join(' ')}" role="img" aria-label="Hostal Rincón Verde"${attrs}>`;
  return {
    width: view[2],
    height: view[3],
    colour: (attrs = '') => `${open(attrs)}<defs><clipPath id="hrv"><path clip-rule="evenodd" d="${out.d}"/></clipPath></defs><image clip-path="url(#hrv)" width="${out.w}" height="${out.h}" preserveAspectRatio="none" href="${out.colour}" xlink:href="${out.colour}"/></svg>`,
    flat: (fill, attrs = '') => `${open(attrs)}<path fill="${fill}" fill-rule="evenodd" d="${out.d}"/></svg>`,
  };
}
