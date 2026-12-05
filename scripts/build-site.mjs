// Copies the public, no-build pages next to the built editor so `_site/` is the whole GitHub Pages site.
import { execFileSync } from 'node:child_process';
import { cp, writeFile } from 'node:fs/promises';

const OUT = '_site';
for (const path of ['index.html', 'qr.html', 'kalalas-menu-print.html', 'menu.json', 'render', 'assets', 'kit']) {
  await cp(path, `${OUT}/${path}`, { recursive: true });
}
await writeFile(`${OUT}/.nojekyll`, '');
// One download with the whole brand kit.
execFileSync('zip', ['-r', '-q', 'kalalas-kit.zip', 'logos', 'social', 'print'], { cwd: `${OUT}/kit` });
console.log(`Sitio listo en ${OUT}/`);
