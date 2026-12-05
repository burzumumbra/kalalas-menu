export interface Item {
  id: string;
  name: string;
  price?: string;
  description?: string;
  note?: string;
}

export interface Group {
  id: string;
  title: string;
  items: Item[];
}

export interface Section {
  id: string;
  kicker?: string;
  title: string;
  navLabel?: string;
  note?: string;
  image?: string;
  printLayout?: 'list' | 'noprice' | 'grid2' | 'card';
  groups?: Group[];
  items?: Item[];
}

export interface Menu {
  brand: { name: string; nameShort?: string; tagline?: string; logo?: string; hostLogo?: string; hostName?: string; menuUrl?: string };
  contact: {
    address?: string; city?: string; phone?: string; phoneE164?: string;
    email?: string; whatsapp?: string; social?: string[];
  };
  sections: Section[];
  print: { panels: string[][]; showRibbon: boolean; ribbonText?: string; showQr: boolean };
}

export const PANEL_COUNT = 4;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const optStr = (v: unknown) => v === undefined || typeof v === 'string';

function checkItems(items: unknown, where: string, errors: string[]) {
  if (!Array.isArray(items)) { errors.push(`${where}: items debe ser una lista`); return; }
  items.forEach((it, i) => {
    if (!isObj(it) || typeof it.name !== 'string' || !it.name.trim()) errors.push(`${where}: el producto ${i + 1} no tiene nombre`);
    else if (![it.price, it.description, it.note].every(optStr)) errors.push(`${where}: "${it.name}" tiene campos inválidos`);
  });
}

/** Returns a list of problems (empty = valid). Messages are shown to the editor user. */
export function validateMenu(menu: unknown): string[] {
  const errors: string[] = [];
  if (!isObj(menu)) return ['El menú no es un objeto'];
  if (!isObj(menu.brand) || typeof menu.brand.name !== 'string') errors.push('Falta el nombre del negocio');
  if (!isObj(menu.contact)) errors.push('Falta la sección de contacto');
  if (!Array.isArray(menu.sections)) return [...errors, 'Faltan las secciones'];

  const ids = new Set<string>();
  for (const s of menu.sections) {
    if (!isObj(s) || typeof s.id !== 'string' || !/^[a-z0-9-]+$/.test(s.id)) { errors.push('Hay una sección con id inválido'); continue; }
    if (ids.has(s.id)) errors.push(`Id de sección repetido: ${s.id}`);
    ids.add(s.id);
    const where = typeof s.title === 'string' && s.title.trim() ? s.title : s.id;
    if (typeof s.title !== 'string' || !s.title.trim()) errors.push(`La sección "${s.id}" no tiene título`);
    if (![s.kicker, s.navLabel, s.note, s.image].every(optStr)) errors.push(`${where}: campos de texto inválidos`);
    if (typeof s.image === 'string' && s.image && !/^assets\/[\w\-./ ]+\.(png|jpe?g|webp)$/i.test(s.image)) errors.push(`${where}: ruta de foto inválida`);
    if (Array.isArray(s.groups)) {
      s.groups.forEach((g) => {
        if (!isObj(g) || typeof g.title !== 'string') errors.push(`${where}: grupo inválido`);
        else checkItems(g.items, `${where} › ${g.title || 'grupo'}`, errors);
      });
    } else checkItems(s.items, where, errors);
  }

  if (!isObj(menu.print) || !Array.isArray(menu.print.panels)) errors.push('Falta la distribución de impresión');
  else if (!menu.print.panels.every((p) => Array.isArray(p) && p.every((id) => typeof id === 'string'))) errors.push('Distribución de impresión inválida');
  return errors;
}
