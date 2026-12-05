// One-off: renders an HTML composition to a PNG at 3x (used to re-letter the café logo subtitle).
// Usage: node scripts/make-logo.mjs <file.html> <out.png>
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const [input, output] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 3 });
  await page.goto(pathToFileURL(resolve(input)).href);
  console.log('color:', await page.evaluate(() => window.ready));
  await (await page.$('#box')).screenshot({ path: resolve(output) });
} finally {
  await browser.close();
}
