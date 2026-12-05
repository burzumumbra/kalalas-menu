// Trifold print renderer. Plain ES module: used by kalalas-menu-print.html
// (standalone, PDF generation) and by the local editor preview.

const CONTENT_PANELS = 4;

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// Editor preview only: photos picked in the browser but not published yet (path -> blob: URL).
let overrides = {};

// Only project-relative image paths are allowed into the page.
function safePath(path) {
  const p = String(path ?? '').trim();
  if (!p || p.includes('..') || !/^[\w\-./ ]+\.(png|jpe?g|webp)$/i.test(p)) return '';
  const local = overrides[p];
  if (typeof local === 'string' && local.startsWith(`blob:${location.origin}/`)) return local;
  return encodeURI(p);
}

export function sectionItems(section) {
  return section.groups ? section.groups.flatMap((g) => g.items ?? []) : (section.items ?? []);
}

/** Resolve which sections go in each of the 4 content panels, in menu order. */
export function resolvePanels(menu) {
  const sections = menu.sections ?? [];
  const byId = new Map(sections.map((s) => [s.id, s]));
  const order = new Map(sections.map((s, i) => [s.id, i]));
  let panels = menu.print?.panels;
  if (!Array.isArray(panels)) {
    panels = Array.from({ length: CONTENT_PANELS }, () => []);
    sections.forEach((s, i) => panels[Math.min(i, CONTENT_PANELS - 1)].push(s.id));
  }
  const seen = new Set();
  return Array.from({ length: CONTENT_PANELS }, (_, i) => (
    (panels[i] ?? [])
      .filter((id) => byId.has(id) && !seen.has(id) && seen.add(id))
      .sort((a, b) => order.get(a) - order.get(b))
      .map((id) => byId.get(id))
  ));
}

// Layouts: list (prices), noprice (one price for the whole section, said in its note),
// grid2 (two columns, no prices), card (compact tinted block).
function itemHtml(item, showPrice) {
  const detail = [item.description, item.note].filter(Boolean).join(' · ');
  const price = showPrice && item.price
    ? `<span class="dots"></span><span class="price">${esc(item.price)}</span>`
    : '';
  return `<div class="item">
    <div class="row"><span class="name">${esc(item.name)}</span>${price}</div>
    ${detail ? `<div class="d">${esc(detail)}</div>` : ''}
  </div>`;
}

function listHtml(items, layout) {
  const html = items.map((item) => itemHtml(item, layout === 'list')).join('');
  return layout === 'grid2' ? `<div class="grid2">${html}</div>` : html;
}

function cardHtml(section) {
  const items = sectionItems(section);
  const prices = [...new Set(items.map((i) => i.price).filter(Boolean))];
  const names = items.map((i) => esc(i.name)).join(' · ');
  return `<section class="sec card">
    <div class="cardText">
      <div class="cardTitle">${esc(section.title)}</div>
      ${names ? `<div class="cardNames">${names}</div>` : ''}
    </div>
    ${prices.length === 1 ? `<div class="pill">${esc(prices[0])}</div>` : ''}
  </section>`;
}

function sectionHtml(section) {
  if (section.printLayout === 'card') return cardHtml(section);
  const image = safePath(section.image);
  const layout = ['grid2', 'noprice'].includes(section.printLayout) ? section.printLayout : 'list';
  const body = section.groups
    ? section.groups.map((g) => (
        `<div class="grp">${g.title ? `<h3 class="grpHead">${esc(g.title)}</h3>` : ''}${listHtml(g.items ?? [], layout)}</div>`
      )).join('')
    : listHtml(section.items ?? [], layout);
  return `<section class="sec">
    ${section.kicker ? `<div class="kicker">${esc(section.kicker)}</div>` : ''}
    <h2 class="secTitle">${esc(section.title)}</h2>
    ${image ? `<div class="hero" style="background-image:url('${image}')"></div>` : ''}
    ${section.note ? `<div class="note">${esc(section.note)}</div>` : ''}
    <div class="secBody">${body}</div>
  </section>`;
}

function coverHtml(menu) {
  const brand = menu.brand ?? {};
  const logo = safePath(brand.logo);
  return `<div class="panel cover">
    ${logo ? `<img src="${logo}" alt="${esc(brand.name)}">` : `<div class="coverName">${esc(brand.name)}</div>`}
    ${brand.tagline ? `<div class="tag">${esc(brand.tagline)}</div>` : ''}
    <div class="coverLabel">Menú</div>
  </div>`;
}

function contactHtml(menu) {
  const brand = menu.brand ?? {};
  const c = menu.contact ?? {};
  const social = (c.social ?? []).filter(Boolean).map(esc).join(' · ');
  const address = [c.address, c.city].filter(Boolean).map(esc).join('<br>');
  const showQr = menu.print?.showQr !== false;
  const hostLogo = safePath(brand.hostLogo);
  const head = hostLogo
    ? `<img class="hostLogo" src="${hostLogo}" alt="${esc(brand.hostName)}">
       <div class="hostNote">${esc(brand.name)} es el cafetín del hostal</div>`
    : `<div class="brandName">${esc(brand.name)}</div>`;
  return `<div class="panel contact">
    ${head}
    <div class="bar"></div>
    ${address ? `<h2 class="lbl">¿Dónde estamos?</h2><div class="info">${address}</div>` : ''}
    ${c.phone ? `<div class="tel">Tel / WhatsApp · ${esc(c.phone)}</div>` : ''}
    ${c.email || social ? `<div class="small">${[esc(c.email), social].filter(Boolean).join('<br>')}</div>` : ''}
    ${showQr ? `<div class="qr-block"><img src="assets/qr-menu.png" alt="Código QR del menú digital"><div class="qr-lbl">Escaneá y mirá<br>el menú digital</div></div>` : ''}
  </div>`;
}

function ribbonHtml(menu) {
  if (menu.print?.showRibbon === false) return '';
  const c = menu.contact ?? {};
  const text = menu.print?.ribbonText || [c.address, c.city, c.phone].filter(Boolean).join(' · ');
  return `<div class="ribbon">
    ${menu.brand?.tagline ? `<div class="big">${esc(menu.brand.tagline)}</div>` : ''}
    ${text ? `<div class="sm">${esc(text)}</div>` : ''}
  </div>`;
}

function contentPanelHtml(sections, index, extra = '') {
  return `<div class="panel content" data-panel="${index}">${sections.map(sectionHtml).join('')}${extra}</div>`;
}

/**
 * Two A4 landscape sheets. Outside: panel 1 (inner flap) · contact (back) · cover (front, on the
 * right so it faces out once folded). Inside: panels 2-4 read left to right.
 */
export function renderSheets(menu) {
  const panels = resolvePanels(menu);
  return `<div class="sheet">
    ${contentPanelHtml(panels[0], 0)}${contactHtml(menu)}${coverHtml(menu)}
  </div>
  <div class="sheet">
    ${contentPanelHtml(panels[1], 1)}${contentPanelHtml(panels[2], 2)}${contentPanelHtml(panels[3], 3, ribbonHtml(menu))}
  </div>`;
}

// Shrink steps tried in order until a panel fits: [type scale, hero scale].
const FIT_STEPS = [[1, 1], [0.96, 1], [0.92, 1], [0.92, 0.7], [0.88, 0.7], [0.88, 0]];

function overflows(panel) {
  const limit = panel.getBoundingClientRect().bottom - parseFloat(getComputedStyle(panel).paddingBottom);
  let bottom = 0;
  for (const child of panel.children) bottom = Math.max(bottom, child.getBoundingClientRect().bottom);
  return bottom > limit + 0.5;
}

/** Fits each content panel into 210mm. Returns indexes (0-3) of panels that still overflow. */
export function fitPanels(root) {
  const overflow = [];
  for (const panel of root.querySelectorAll('.panel.content')) {
    let fits = false;
    for (const [fs, hero] of FIT_STEPS) {
      panel.style.setProperty('--fs', fs);
      panel.style.setProperty('--hs', hero);
      panel.classList.toggle('no-hero', hero === 0);
      if (!overflows(panel)) { fits = true; break; }
    }
    panel.classList.toggle('overflow', !fits);
    if (!fits) overflow.push(Number(panel.dataset.panel));
  }
  return overflow;
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = src;
  });
}

/** Render into `root`, wait for fonts + images, fit panels. Resolves with overflowing panel indexes. */
export async function mount(menu, root, images = {}) {
  window.__menuReady = false;
  overrides = images ?? {};
  root.innerHTML = renderSheets(menu);
  const heroes = (menu.sections ?? []).map((s) => safePath(s.image)).filter(Boolean);
  const imgs = [...root.querySelectorAll('img')].map((img) => (
    img.complete ? null : new Promise((r) => { img.onload = img.onerror = () => r(); })
  ));
  await Promise.all([document.fonts.ready, ...heroes.map(loadImage), ...imgs]);
  const overflow = fitPanels(root);
  window.__overflow = overflow;
  window.__menuReady = true;
  return overflow;
}
