// Copies the public, no-build pages next to the built editor so `_site/` is the whole GitHub Pages site.
import { cp, writeFile } from 'node:fs/promises';

const OUT = '_site';
for (const path of ['index.html', 'qr.html', 'kalalas-menu-print.html', 'menu.json', 'render', 'assets']) {
  await cp(path, `${OUT}/${path}`, { recursive: true });
}
await writeFile(`${OUT}/.nojekyll`, '');
console.log(`Sitio listo en ${OUT}/`);
