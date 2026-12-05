// One-off, idempotent: adds the fields the print generator needs to menu.json.
// Everything added is ignored by the online menu (index.html).
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const file = new URL('../menu.json', import.meta.url);
const menu = JSON.parse(await readFile(file, 'utf8'));
const newId = () => randomUUID().slice(0, 8);

for (const section of menu.sections) {
  section.image ??= '';
  section.printLayout ??= section.id === 'smoothies' ? 'grid2' : 'list';
  for (const group of section.groups ?? []) {
    group.id ??= newId();
    for (const item of group.items) item.id ??= newId();
  }
  for (const item of section.items ?? []) item.id ??= newId();
}

menu.print ??= {};
if (!Array.isArray(menu.print.panels)) {
  // 4 content panels: #1 sits on sheet 1 next to cover + contact, #2-4 are sheet 2.
  const panels = [[], [], [], []];
  menu.sections.forEach((s, i) => panels[Math.min(i, 3)].push(s.id));
  menu.print.panels = panels;
}
menu.print.showRibbon ??= true;
menu.print.ribbonText ??= 'Iglesia El Calvario, 2 c. y 20 vrs al sur · León · 7724-5618';
menu.print.showQr ??= true;

await writeFile(file, JSON.stringify(menu, null, 2) + '\n');
console.log('menu.json migrado.');
