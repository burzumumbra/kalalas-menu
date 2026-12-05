// Renders the trifold print page to a 2-page A4 landscape PDF with headless Chrome.
// Used by the editor ("Generar PDF") and standalone: `npm run pdf`.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PDF_PATH = join(ROOT, 'out', 'kalalas-menu.pdf');

async function launch() {
  // Prefer the installed Google Chrome; fall back to a Playwright-managed Chromium.
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    try {
      return await chromium.launch();
    } catch {
      throw new Error('No se encontró Chrome. Instalá Google Chrome o corré: npx playwright install chromium');
    }
  }
}

/** @returns {Promise<{ path: string, overflow: number[] }>} */
export async function renderPdf(pageUrl, outPath = PDF_PATH) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(pageUrl, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__menuReady === true, null, { timeout: 30_000 });
    const overflow = await page.evaluate(() => window.__overflow ?? []);
    await mkdir(dirname(outPath), { recursive: true });
    await page.pdf({ path: outPath, preferCSSPageSize: true, printBackground: true });
    return { path: outPath, overflow };
  } finally {
    await browser.close();
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.woff2': 'font/woff2',
};

function staticServer() {
  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = normalize(join(ROOT, pathname));
      if (!file.startsWith(ROOT + sep)) throw new Error('forbidden');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await staticServer();
  try {
    const { port } = server.address();
    const { path, overflow } = await renderPdf(`http://127.0.0.1:${port}/kalalas-menu-print.html`);
    console.log(`PDF listo: ${path}`);
    if (overflow.length) {
      console.error(`Atención: el contenido no cabe en el panel ${overflow.map((i) => i + 1).join(', ')}.`);
      process.exitCode = 1;
    }
  } finally {
    server.close();
  }
}
