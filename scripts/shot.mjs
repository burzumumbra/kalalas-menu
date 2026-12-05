// Dev helper: screenshots both trifold sheets and prints the fit scale of each panel.
// Usage: node scripts/shot.mjs <output-dir>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, resolve, sep, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(process.argv[2] ?? join(ROOT, 'out'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };

const server = createServer(async (req, res) => {
  try {
    const file = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!file.startsWith(ROOT + sep)) throw new Error('forbidden');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/kalalas-menu-print.html`);
  await page.waitForFunction(() => window.__menuReady === true);
  const fit = await page.evaluate(() => [...document.querySelectorAll('.panel.content')].map((p) => (
    `panel ${Number(p.dataset.panel) + 1}: letra ${p.style.getPropertyValue('--fs')}, foto ${p.style.getPropertyValue('--hs')}${p.classList.contains('overflow') ? ' NO CABE' : ''}`
  )));
  console.log(fit.join('\n'));
  const sheets = await page.$$('.sheet');
  for (let i = 0; i < sheets.length; i++) await sheets[i].screenshot({ path: join(outDir, `hoja-${i + 1}.png`) });
} finally {
  await browser.close();
  server.close();
}
