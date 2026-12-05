// Builds the brand kit in kit/ (logos, social media images, printables) and refreshes the two
// logo files the site uses. Everything is drawn from the originals in scripts/logo-src/ and menu.json.
// Usage: npm run kit   (needs Google Chrome, like the PDF generator)
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { DEEP, GREEN, hostalLogo, kalalasLogo } from './kit/logos.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KIT = `${ROOT}/kit`;
const LIME = '#E3F08A', PAPER = '#FBFCF6', BG = '#F4F7EA', INK = '#1E2A14';

const menu = JSON.parse(await readFile(`${ROOT}/menu.json`, 'utf8'));
const { brand, contact } = menu;
const menuUrl = brand.menuUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
const whatsapp = `WhatsApp ${contact.phone}`;
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const fontData = async (file) => `data:font/woff2;base64,${(await readFile(`${ROOT}/assets/fonts/${file}`)).toString('base64')}`;
const FONTS = `
  @font-face{font-family:Poppins;font-weight:400;src:url(${await fontData('poppins-latin-400-normal.woff2')});}
  @font-face{font-family:Poppins;font-weight:500;src:url(${await fontData('poppins-latin-500-normal.woff2')});}
  @font-face{font-family:Poppins;font-weight:600;src:url(${await fontData('poppins-latin-600-normal.woff2')});}
  @font-face{font-family:'DM Serif Display';font-weight:400;src:url(${await fontData('dm-serif-display-latin-400-normal.woff2')});}
  *{box-sizing:border-box;margin:0;}
  html,body{background:transparent;}
  body{font-family:Poppins,sans-serif;color:${INK};overflow:hidden;}
  .serif{font-family:'DM Serif Display',serif;font-weight:400;}
  svg{display:block;}
`;

const browser = await chromium.launch({ channel: 'chrome' });
const outputs = new Map(); // kit-relative path -> { bytes, size }

async function save(path, data, size) {
  const full = `${KIT}/${path}`;
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, data);
  outputs.set(path, { bytes: (await stat(full)).size, size });
}

/** Renders HTML at exactly w x h CSS pixels and returns a PNG. */
async function png(html, w, h, { transparent = false } = {}) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  try {
    await page.setContent(`<!DOCTYPE html><meta charset="utf-8"><style>${FONTS}body{width:${w}px;height:${h}px;}</style>${html}`);
    await page.evaluate(() => document.fonts.ready);
    return await page.screenshot({ omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } });
  } finally { await page.close(); }
}

async function pdf(html, widthMm, heightMm) {
  const page = await browser.newPage();
  try {
    await page.setContent(`<!DOCTYPE html><meta charset="utf-8"><style>${FONTS}@page{size:${widthMm}mm ${heightMm}mm;margin:0;}body{width:${widthMm}mm;height:${heightMm}mm;}</style>${html}`);
    await page.evaluate(() => document.fonts.ready);
    return await page.pdf({ width: `${widthMm}mm`, height: `${heightMm}mm`, printBackground: true, preferCSSPageSize: true });
  } finally { await page.close(); }
}

try {
  await rm(KIT + '/logos', { recursive: true, force: true });
  await rm(KIT + '/social', { recursive: true, force: true });
  await rm(KIT + '/print', { recursive: true, force: true });

  // ---------- vector artwork ----------
  const work = await browser.newPage();
  await work.addScriptTag({ content: await readFile(`${ROOT}/scripts/kit/trace.js`, 'utf8') });
  const K = await kalalasLogo(work, ROOT);
  const H = await hostalLogo(work, ROOT);

  // The menu QR as crisp squares (read back from the PNG the site already uses).
  const qrSrc = `data:image/png;base64,${(await readFile(`${ROOT}/assets/qr-menu.png`)).toString('base64')}`;
  const qr = await work.evaluate(async (src) => {
    const { kit } = window;
    const { data, width: w, height: h } = kit.pixels(await kit.load(src));
    const dark = (x, y) => data[(y * w + x) * 4] < 128;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (dark(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    let run = 0;
    while (dark(x0 + run, y0)) run++; // top edge of a finder pattern = 7 modules
    const module = run / 7, n = Math.round((x1 - x0 + 1) / module);
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!dark(Math.floor(x0 + (c + 0.5) * module), Math.floor(y0 + (r + 0.5) * module))) continue;
        let len = 1;
        while (c + len < n && dark(Math.floor(x0 + (c + len + 0.5) * module), Math.floor(y0 + (r + 0.5) * module))) len++;
        d += `M${c} ${r}h${len}v1h-${len}z`;
        c += len - 1;
      }
    }
    return { n, d };
  }, qrSrc);
  await work.close();
  const qrSvg = (attrs = '', fill = DEEP) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${qr.n + 4} ${qr.n + 4}" shape-rendering="crispEdges" role="img" aria-label="Código QR del menú"${attrs}><rect x="-2" y="-2" width="${qr.n + 4}" height="${qr.n + 4}" fill="#fff"/><path fill="${fill}" d="${qr.d}"/></svg>`;

  const sized = (w, h) => ` width="${w}" height="${h}"`;
  const css = (style) => ` style="${style}"`;

  // ---------- logos ----------
  const kTightH = Math.round(4000 * K.height / K.width);
  const hH = Math.round(4000 * H.height / H.width);
  const logoFiles = [
    ['logos/kalalas-logo', K.square(), 4096, 4096, false],
    ['logos/kalalas-logo-blanco', K.mark({ fill: '#fff' }), 4000, kTightH, true],
    ['logos/kalalas-logo-verde', K.mark({ fill: GREEN }), 4000, kTightH, true],
    ['logos/hostal-rincon-verde', H.colour(), 4000, hH, true],
    ['logos/hostal-rincon-verde-un-color', H.flat(DEEP), 4000, hH, true],
    ['logos/hostal-rincon-verde-blanco', H.flat('#fff'), 4000, hH, true],
  ];
  for (const [name, svg, w, h, transparent] of logoFiles) {
    await save(`${name}.svg`, svg, 'vector');
    await save(`${name}.png`, await png(svg.replace('<svg ', `<svg${sized(w, h)} `), w, h, { transparent }), `${w} × ${h}`);
  }

  // Files the menu pages load (same paths as before, so menu.json does not change).
  // Transparent, so it sits on the green of the pages and the PDF without a visible square.
  await writeFile(`${ROOT}/assets/kalalas-logo-jus.png`, await png(K.square({ background: '', attrs: sized(1200, 1200) }), 1200, 1200, { transparent: true }));
  const siteH = Math.round(1400 * H.height / H.width);
  await writeFile(`${ROOT}/assets/hostal-rincon-verde.png`, await png(H.colour(sized(1400, siteH)), 1400, siteH, { transparent: true }));

  // ---------- social media ----------
  const white = (px) => K.mark({ fill: '#fff', attrs: css(`width:${px}px;height:auto`) });
  const footer = (size) => `<p style="font-size:${size}px;font-weight:500;color:${LIME};text-align:center;line-height:1.5">${esc(contact.address)}<br>${esc(contact.city)} · ${esc(whatsapp)}</p>`;
  const qrCard = (px, radius = 40) => `<div style="background:#fff;border-radius:${radius}px;padding:${Math.round(px * 0.05)}px">${qrSvg(css(`width:${px}px;height:${px}px`))}</div>`;

  await save('social/perfil-1080.png', await png(
    `<body style="background:${GREEN};display:grid;place-items:center">${white(760)}</body>`, 1080, 1080), '1080 × 1080');

  await save('social/portada-facebook-1640x624.png', await png(
    `<body style="background:${GREEN};display:flex;align-items:center;justify-content:center;gap:90px;color:#fff">
      ${white(330)}
      <div style="display:flex;flex-direction:column;gap:14px;max-width:640px">
        <p style="font-size:22px;font-weight:600;letter-spacing:3px;text-transform:uppercase;color:${LIME}">Cafés · Batidos · Antojos</p>
        <p class="serif" style="font-size:76px;line-height:1.05">${esc(brand.tagline)}</p>
        <p style="font-size:22px;line-height:1.5;margin-top:6px">${esc(contact.address)}<br>${esc(contact.city)} · ${esc(whatsapp)}</p>
      </div>
    </body>`, 1640, 624), '1640 × 624');

  await save('social/post-menu-1080.png', await png(
    `<body style="background:${GREEN};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:70px 80px 64px">
      ${white(250)}
      <div style="display:flex;align-items:center;gap:48px">
        ${qrCard(300, 32)}
        <div style="display:flex;flex-direction:column;gap:14px">
          <p style="font-size:24px;font-weight:600;letter-spacing:3px;text-transform:uppercase;color:${LIME}">Menú digital</p>
          <p class="serif" style="font-size:88px;line-height:1">Mirá nuestro menú</p>
          <p style="font-size:24px;line-height:1.45;white-space:nowrap">Escaneá el código o entrá a<br><b style="font-weight:600">${esc(menuUrl)}</b></p>
        </div>
      </div>
      ${footer(24)}
    </body>`, 1080, 1080), '1080 × 1080');

  await save('social/historia-menu-1080x1920.png', await png(
    `<body style="background:${GREEN};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:56px;padding:250px 80px 270px;text-align:center">
      ${white(300)}
      <div style="display:flex;flex-direction:column;align-items:center;gap:18px">
        <p style="font-size:30px;font-weight:600;letter-spacing:4px;text-transform:uppercase;color:${LIME}">Menú digital</p>
        <p class="serif" style="font-size:104px;line-height:1;white-space:nowrap">Mirá nuestro menú</p>
      </div>
      <div style="display:flex;flex-direction:column;align-items:center;gap:24px">${qrCard(430, 44)}<p style="font-size:30px;font-weight:600">${esc(menuUrl)}</p></div>
      ${footer(28)}
    </body>`, 1080, 1920), '1080 × 1920');

  await save('social/plantilla-post-1080.png', await png(
    `<body style="background:${BG};display:flex;flex-direction:column;justify-content:flex-end">
      <div style="background:${GREEN};color:#fff;height:230px;border-radius:44px 44px 0 0;display:flex;align-items:center;gap:36px;padding:0 60px">
        ${white(160)}
        <div style="display:flex;flex-direction:column;gap:6px;margin-left:auto;text-align:right">
          <p class="serif" style="font-size:44px;line-height:1.1">${esc(brand.tagline)}</p>
          <p style="font-size:22px;font-weight:500;color:${LIME}">${esc(contact.city)} · ${esc(whatsapp)}</p>
        </div>
      </div>
    </body>`, 1080, 1080), '1080 × 1080');

  // ---------- print ----------
  // A5 layout in mm; the A6 version is the same sheet scaled down.
  const poster = (zoom) => `<body style="background:${PAPER}">
    <div style="width:148mm;height:210mm;zoom:${zoom};display:flex;flex-direction:column;align-items:center;text-align:center">
      <div style="align-self:stretch;background:${GREEN};border-radius:0 0 10mm 10mm;padding:8mm 0 7mm;display:grid;place-items:center">
        ${K.mark({ fill: '#fff', attrs: css('width:40mm;height:auto') })}
      </div>
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4mm;padding:0 14mm;min-height:0">
        <p style="font-size:3.6mm;font-weight:600;letter-spacing:.7mm;text-transform:uppercase;color:#5B7A1E">Menú digital</p>
        <p class="serif" style="font-size:11.5mm;line-height:1.04;color:${GREEN}">Escaneá y mirá<br>nuestro menú</p>
        <div style="border:.6mm solid ${GREEN};border-radius:6mm;padding:3mm;background:#fff">${qrSvg(css('width:58mm;height:58mm'))}</div>
        <p style="font-size:3.8mm;font-weight:500">${esc(menuUrl)}</p>
      </div>
      <div style="align-self:stretch;border-top:.3mm solid #B9C4A6;margin:0 14mm;padding:4mm 0 7mm;flex:none;display:flex;align-items:center;justify-content:center;gap:5mm">
        <p style="font-size:3.2mm;line-height:1.4;color:#56604B;text-align:right">El cafetín del</p>
        ${H.colour(css('width:32mm;height:auto'))}
      </div>
    </div>
  </body>`;
  await save('print/cartel-qr-a5.pdf', await pdf(poster(1), 148, 210), 'A5 · 148 × 210 mm');
  await save('print/cartel-qr-a6.pdf', await pdf(poster(105 / 148), 105, 148), 'A6 · 105 × 148 mm');
  // 148 x 210 mm at 300 dpi.
  const posterPx = poster(1).replace('zoom:1;', `zoom:${1748 / (148 * 96 / 25.4)};`);
  await save('print/cartel-qr.png', await png(posterPx, 1748, 2480), '1748 × 2480 · 300 ppp');
  await save('print/qr-menu.svg', qrSvg(), 'vector');
  await save('print/qr-menu.png', await png(qrSvg(sized(2000, 2000)), 2000, 2000), '2000 × 2000');

  // ---------- index for the kit page ----------
  const file = (path, label) => ({ path, label, ...outputs.get(path) });
  const logo = (title, base, tone, note) => ({ title, note, tone, preview: `${base}.svg`, files: [file(`${base}.svg`, 'SVG'), file(`${base}.png`, 'PNG')] });
  const image = (title, path, note, tone = 'paper') => ({ title, note, tone, preview: path, files: [file(path, 'PNG')] });
  const index = {
    brand: brand.name,
    host: brand.hostName,
    groups: [
      { id: 'kalalas', title: `Logo ${brand.name}`, lead: 'SVG para imprenta y rótulos (se agranda sin perder calidad). PNG para redes, documentos y WhatsApp.', items: [
        logo('Principal', 'logos/kalalas-logo', 'paper', 'Blanco sobre verde, con fondo.'),
        logo('Blanco', 'logos/kalalas-logo-blanco', 'green', 'Fondo transparente, para fondos oscuros o fotos.'),
        logo('Verde', 'logos/kalalas-logo-verde', 'paper', 'Fondo transparente, para fondos claros.'),
      ] },
      { id: 'hostal', title: `Logo ${brand.hostName}`, lead: 'Fondo transparente en todas las versiones.', items: [
        logo('A color', 'logos/hostal-rincon-verde', 'paper', 'Versión principal.'),
        logo('Un color', 'logos/hostal-rincon-verde-un-color', 'paper', 'Para sellos, bordados o una sola tinta.'),
        logo('Blanco', 'logos/hostal-rincon-verde-blanco', 'green', 'Para fondos oscuros o fotos.'),
      ] },
      { id: 'redes', title: 'Redes sociales', lead: 'Listos para subir. Los que llevan QR abren el menú digital.', items: [
        image('Foto de perfil', 'social/perfil-1080.png', 'Facebook, Instagram, TikTok, WhatsApp.'),
        image('Portada de Facebook', 'social/portada-facebook-1640x624.png', 'También sirve para encabezados.'),
        image('Publicación del menú', 'social/post-menu-1080.png', 'Cuadrada, con QR.'),
        image('Historia del menú', 'social/historia-menu-1080x1920.png', 'Vertical, con QR.'),
        image('Plantilla para publicaciones', 'social/plantilla-post-1080.png', 'Poné tu foto o texto arriba de la franja.'),
      ] },
      { id: 'impresion', title: 'Impresión', lead: 'Imprimir al 100%, sin "ajustar a la página".', items: [
        { title: 'Cartel QR para mesa o mostrador', note: 'A5 o A6. El PNG es para mandarlo por WhatsApp a la imprenta.', tone: 'paper', preview: 'print/cartel-qr.png',
          files: [file('print/cartel-qr-a5.pdf', 'PDF A5'), file('print/cartel-qr-a6.pdf', 'PDF A6'), file('print/cartel-qr.png', 'PNG')] },
        { title: 'Código QR del menú', note: `Abre ${menuUrl}`, tone: 'paper', preview: 'print/qr-menu.svg',
          files: [file('print/qr-menu.svg', 'SVG'), file('print/qr-menu.png', 'PNG')] },
      ] },
    ],
    colors: [
      { name: 'Verde Kalalas', hex: GREEN }, { name: 'Verde profundo', hex: DEEP }, { name: 'Lima', hex: LIME },
      { name: 'Hoja clara', hex: '#EEF4D8' }, { name: 'Papel', hex: PAPER }, { name: 'Tinta', hex: INK },
    ],
  };
  await writeFile(`${KIT}/kit.json`, JSON.stringify(index, null, 2) + '\n');

  for (const [path, { bytes, size }] of outputs) console.log(`${String(Math.round(bytes / 1024)).padStart(6)} KB  ${path}  (${size})`);
} finally {
  await browser.close();
}
