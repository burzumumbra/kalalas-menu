import { render } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { Group, Item, Menu, Section } from './schema';
import { PANEL_COUNT, validateMenu } from './schema';
import { HOSTED, REPO, checkToken, clearToken, getToken, imageOverrides, imageUrl, loadMenu, saveMenu, setToken, uploadImage } from './store';

const PRINT_URL = '../kalalas-menu-print.html?preview=1';
let printFrame: HTMLIFrameElement | null = null; // the preview, which is also what gets printed when hosted
const PANEL_LABELS = ['Panel 1 · Hoja 1 (solapa)', 'Panel 2 · Hoja 2 (adentro)', 'Panel 3 · Hoja 2 (adentro)', 'Panel 4 · Hoja 2 (adentro)'];

const newId = () => crypto.randomUUID().slice(0, 8);
const newItem = (): Item => ({ id: newId(), name: '' });

function move<T>(list: T[], index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
}

function panelOf(menu: Menu, sectionId: string) {
  return menu.print.panels.findIndex((p) => p.includes(sectionId));
}

/** Fill in anything a hand-edited menu.json may be missing so the editor can rely on it. */
function normalize(menu: Menu): Menu {
  menu.brand ??= { name: '' };
  menu.contact ??= {};
  menu.sections ??= [];
  for (const s of menu.sections) {
    for (const g of s.groups ?? []) { g.id ??= newId(); for (const it of g.items) it.id ??= newId(); }
    for (const it of s.items ?? []) it.id ??= newId();
    if (!s.groups && !s.items) s.items = [];
  }
  menu.print ??= { panels: [], showRibbon: true, showQr: true };
  const panels = Array.isArray(menu.print.panels) ? menu.print.panels : [];
  menu.print.panels = Array.from({ length: PANEL_COUNT }, (_, i) => panels[i] ?? []);
  menu.print.showRibbon ??= true;
  menu.print.showQr ??= true;
  return menu;
}

/** Downscale a photo in the browser before saving it into the project. */
async function prepareImage(file: File, maxWidth: number): Promise<Blob> {
  const keepAlpha = file.type === 'image/png';
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => (blob ? resolve(blob) : reject(new Error('No se pudo procesar la imagen'))),
    keepAlpha ? 'image/png' : 'image/jpeg', 0.86,
  ));
}

async function upload(file: File, name: string, maxWidth: number): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Formato no soportado. Usá JPG, PNG o WebP.');
  return uploadImage(await prepareImage(file, maxWidth), name);
}

type Update = (fn: (menu: Menu) => void) => void;

function Text(props: { label: string; value?: string; onInput: (v: string) => void; area?: boolean; placeholder?: string }) {
  const common = { value: props.value ?? '', placeholder: props.placeholder, onInput: (e: Event) => props.onInput((e.target as HTMLInputElement).value) };
  return (
    <label class="field">
      <span>{props.label}</span>
      {props.area ? <textarea rows={2} {...common} /> : <input type="text" {...common} />}
    </label>
  );
}

function Photo(props: { label: string; path?: string; name: string; maxWidth: number; logo?: boolean; removable?: boolean; onChange: (path: string) => void; onError: (msg: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e: Event) => {
    const el = e.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    setBusy(true);
    try { props.onChange(await upload(file, props.name, props.maxWidth)); }
    catch (err) { props.onError((err as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div class="field">
      <span>{props.label}</span>
      <div class="photo">
        <div class={`thumb${props.logo ? ' logo' : ''}`} style={props.path ? { backgroundImage: `url("${imageUrl(props.path)}")` } : undefined} />
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
        <button class="btn small" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Subiendo…' : props.path ? 'Cambiar' : 'Subir foto'}</button>
        {props.path && (!props.logo || props.removable) && <button class="btn small danger" onClick={() => props.onChange('')}>Quitar</button>}
      </div>
    </div>
  );
}

function ItemRow(props: { item: Item; index: number; count: number; edit: (fn: (items: Item[]) => void) => void }) {
  const { item, index, edit } = props;
  const set = (key: 'name' | 'price' | 'description' | 'note') => (e: Event) => {
    const value = (e.target as HTMLInputElement).value;
    edit((items) => { if (value) items[index][key] = value; else if (key === 'name') items[index].name = ''; else delete items[index][key]; });
  };
  const label = item.name || 'producto';
  return (
    <div class="itemrow">
      <div class="line">
        <input class="name" type="text" placeholder="Nombre" aria-label="Nombre del producto" value={item.name} onInput={set('name')} />
        <input class="price" type="text" placeholder="C$" aria-label={`Precio de ${label}`} value={item.price ?? ''} onInput={set('price')} />
        <button class="btn icon" title="Subir" aria-label={`Subir ${label}`} disabled={index === 0} onClick={() => edit((items) => move(items, index, -1))}>↑</button>
        <button class="btn icon" title="Bajar" aria-label={`Bajar ${label}`} disabled={index === props.count - 1} onClick={() => edit((items) => move(items, index, 1))}>↓</button>
        <button class="btn icon danger" title="Eliminar" aria-label={`Eliminar ${label}`} onClick={() => { if (!item.name || confirm(`¿Eliminar "${item.name}"?`)) edit((items) => { items.splice(index, 1); }); }}>✕</button>
      </div>
      <div class="line">
        <input class="small" type="text" placeholder="Descripción (opcional)" aria-label={`Descripción de ${label}`} value={item.description ?? ''} onInput={set('description')} />
        <input class="small" type="text" placeholder="Nota (opcional)" aria-label={`Nota de ${label}`} value={item.note ?? ''} onInput={set('note')} />
      </div>
    </div>
  );
}

function ItemList(props: { items: Item[]; edit: (fn: (items: Item[]) => void) => void }) {
  return (
    <div>
      {props.items.map((item, i) => <ItemRow key={item.id} item={item} index={i} count={props.items.length} edit={props.edit} />)}
      <button class="btn ghost small" onClick={() => props.edit((items) => { items.push(newItem()); })}>+ Agregar producto</button>
    </div>
  );
}

function SectionCard(props: { menu: Menu; section: Section; index: number; open: boolean; toggle: () => void; overflow: boolean; update: Update; onError: (msg: string) => void }) {
  const { menu, section, index, update } = props;
  const edit = (fn: (s: Section, m: Menu) => void) => update((m) => fn(m.sections[index], m));
  const panel = panelOf(menu, section.id);
  const count = section.groups ? section.groups.reduce((n, g) => n + g.items.length, 0) : section.items?.length ?? 0;

  const setPanel = (value: number) => update((m) => {
    m.print.panels = m.print.panels.map((p) => p.filter((id) => id !== section.id));
    if (value >= 0) m.print.panels[value].push(section.id);
  });
  const remove = () => {
    if (!confirm(`¿Eliminar la sección "${section.title}" y sus ${count} productos?`)) return;
    update((m) => {
      m.sections.splice(index, 1);
      m.print.panels = m.print.panels.map((p) => p.filter((id) => id !== section.id));
    });
  };

  return (
    <div class={`card${props.overflow ? ' flag' : ''}`}>
      <header>
        <button class="title" aria-expanded={props.open} onClick={props.toggle}>{props.open ? '▾' : '▸'} {section.title || 'Sin título'}</button>
        <span class="meta">{count} prod. · {panel < 0 ? 'no se imprime' : `panel ${panel + 1}`}</span>
        <button class="btn icon" title="Subir sección" aria-label={`Subir sección ${section.title}`} disabled={index === 0} onClick={() => update((m) => move(m.sections, index, -1))}>↑</button>
        <button class="btn icon" title="Bajar sección" aria-label={`Bajar sección ${section.title}`} disabled={index === menu.sections.length - 1} onClick={() => update((m) => move(m.sections, index, 1))}>↓</button>
      </header>
      {props.open && (
        <div class="body">
          {props.overflow && <div class="banner error" style={{ marginTop: '10px', marginBottom: 0 }}>El panel {panel + 1} no cabe en la hoja. Quitá texto, o mové una sección a otro panel.</div>}
          <div class="grid-2">
            <Text label="Título" value={section.title} onInput={(v) => edit((s) => { s.title = v; })} />
            <Text label="Frase arriba del título" value={section.kicker} onInput={(v) => edit((s) => { s.kicker = v; })} />
          </div>
          <Text label="Aviso destacado (opcional)" value={section.note} onInput={(v) => edit((s) => { if (v) s.note = v; else delete s.note; })} />
          <div class="grid-2">
            <label class="field">
              <span>Ubicación en el impreso</span>
              <select value={String(panel)} onChange={(e) => setPanel(Number((e.target as HTMLSelectElement).value))}>
                {PANEL_LABELS.map((label, i) => <option value={String(i)}>{label}</option>)}
                <option value="-1">No imprimir</option>
              </select>
            </label>
            <label class="field">
              <span>Formato de la lista</span>
              <select value={section.printLayout ?? 'list'} onChange={(e) => edit((s) => { s.printLayout = (e.target as HTMLSelectElement).value as Section['printLayout']; })}>
                <option value="list">Lista con precios</option>
                <option value="noprice">Lista sin precios (precio único en la nota)</option>
                <option value="grid2">2 columnas (sin precios)</option>
                <option value="card">Tarjeta compacta</option>
              </select>
            </label>
          </div>
          <Photo label="Foto de la sección" path={section.image} name={section.id} maxWidth={1400} onChange={(path) => edit((s) => { s.image = path; })} onError={props.onError} />

          <h3 class="sub">Productos</h3>
          {section.groups ? (
            <div>
              {section.groups.map((group, gi) => (
                <div class="group" key={group.id}>
                  <div class="ghead">
                    <input type="text" placeholder="Nombre del grupo" aria-label="Nombre del grupo" value={group.title} onInput={(e) => edit((s) => { s.groups![gi].title = (e.target as HTMLInputElement).value; })} />
                    <button class="btn icon" aria-label={`Subir grupo ${group.title}`} disabled={gi === 0} onClick={() => edit((s) => move(s.groups!, gi, -1))}>↑</button>
                    <button class="btn icon" aria-label={`Bajar grupo ${group.title}`} disabled={gi === section.groups!.length - 1} onClick={() => edit((s) => move(s.groups!, gi, 1))}>↓</button>
                    <button class="btn icon danger" aria-label={`Eliminar grupo ${group.title}`} onClick={() => { if (!group.items.length || confirm(`¿Eliminar el grupo "${group.title}" y sus ${group.items.length} productos?`)) edit((s) => { s.groups!.splice(gi, 1); }); }}>✕</button>
                  </div>
                  <ItemList items={group.items} edit={(fn) => edit((s) => fn(s.groups![gi].items))} />
                </div>
              ))}
              <div class="row-actions">
                <button class="btn small" onClick={() => edit((s) => { s.groups!.push({ id: newId(), title: '', items: [] } as Group); })}>+ Agregar grupo</button>
                <button class="btn small" onClick={() => edit((s) => { s.items = s.groups!.flatMap((g) => g.items); delete s.groups; })}>Quitar grupos</button>
              </div>
            </div>
          ) : (
            <div>
              <ItemList items={section.items ?? []} edit={(fn) => edit((s) => { s.items ??= []; fn(s.items); })} />
              <div class="row-actions">
                <button class="btn small" onClick={() => edit((s) => { s.groups = [{ id: newId(), title: 'Grupo 1', items: s.items ?? [] }]; delete s.items; })}>Dividir en grupos</button>
              </div>
            </div>
          )}

          <div class="row-actions">
            <button class="btn small danger" onClick={remove}>Eliminar sección</button>
          </div>
        </div>
      )}
    </div>
  );
}

function TextsTab(props: { menu: Menu; update: Update; onError: (msg: string) => void }) {
  const { menu, update } = props;
  return (
    <div>
      <div class="card"><div class="body" style={{ borderTop: 0 }}>
        <h3 class="sub" style={{ marginTop: '8px' }}>Negocio</h3>
        <Text label="Nombre" value={menu.brand.name} onInput={(v) => update((m) => { m.brand.name = v; })} />
        <Text label="Nombre corto" value={menu.brand.nameShort} onInput={(v) => update((m) => { m.brand.nameShort = v; })} />
        <Text label="Eslogan" value={menu.brand.tagline} onInput={(v) => update((m) => { m.brand.tagline = v; })} />
        <Photo label="Logo (portada)" logo path={menu.brand.logo} name="logo" maxWidth={1000} onChange={(path) => update((m) => { m.brand.logo = path; })} onError={props.onError} />
        <Photo label="Logo del hostal (panel de contacto)" logo removable path={menu.brand.hostLogo} name="hostal" maxWidth={1200} onChange={(path) => update((m) => { m.brand.hostLogo = path; })} onError={props.onError} />
      </div></div>
      <div class="card"><div class="body" style={{ borderTop: 0 }}>
        <h3 class="sub" style={{ marginTop: '8px' }}>Contacto</h3>
        <Text label="Dirección" area value={menu.contact.address} onInput={(v) => update((m) => { m.contact.address = v; })} />
        <Text label="Ciudad" value={menu.contact.city} onInput={(v) => update((m) => { m.contact.city = v; })} />
        <div class="grid-2">
          <Text label="Teléfono / WhatsApp" value={menu.contact.phone} onInput={(v) => update((m) => { m.contact.phone = v; })} />
          <Text label="Correo" value={menu.contact.email} onInput={(v) => update((m) => { m.contact.email = v; })} />
        </div>
        <Text label="Redes (separadas por coma)" value={(menu.contact.social ?? []).join(', ')} onInput={(v) => update((m) => { m.contact.social = v.split(',').map((s) => s.trimStart()); })} />
        <label class="check"><input type="checkbox" checked={menu.print.showQr} onChange={(e) => update((m) => { m.print.showQr = (e.target as HTMLInputElement).checked; })} /> Mostrar código QR del menú digital</label>
      </div></div>
      <div class="card"><div class="body" style={{ borderTop: 0 }}>
        <h3 class="sub" style={{ marginTop: '8px' }}>Cinta verde (panel 4)</h3>
        <label class="check"><input type="checkbox" checked={menu.print.showRibbon} onChange={(e) => update((m) => { m.print.showRibbon = (e.target as HTMLInputElement).checked; })} /> Mostrar cinta con eslogan y dirección</label>
        {menu.print.showRibbon && <Text label="Texto de la cinta" area value={menu.print.ribbonText} placeholder="Dirección · ciudad · teléfono" onInput={(v) => update((m) => { m.print.ribbonText = v; })} />}
      </div></div>
    </div>
  );
}

function Preview(props: { menu: Menu; onFit: (overflow: number[]) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(0.5);
  const latest = useRef(props.menu);
  latest.current = props.menu;

  useEffect(() => {
    printFrame = frame.current;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'ready') setReady(true);
      if (e.data?.type === 'fit') props.onFit(e.data.overflow ?? []);
    };
    addEventListener('message', onMessage);
    return () => removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => frame.current?.contentWindow?.postMessage({ type: 'menu', menu: latest.current, images: imageOverrides() }, location.origin), 120);
    return () => clearTimeout(timer);
  }, [ready, props.menu]);

  useEffect(() => {
    const el = stage.current!;
    const observer = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / 1180)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div class="stage" ref={stage}>
      <div class="scaler" style={{ transform: `scale(${scale})`, width: '1180px', height: `${1670 * scale}px` }}>
        <iframe ref={frame} src={PRINT_URL} title="Vista previa del menú impreso" />
      </div>
    </div>
  );
}

function App() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<'sections' | 'texts'>('sections');
  const [open, setOpen] = useState<string | null>(null);
  const [overflow, setOverflow] = useState<number[]>([]);
  const [busy, setBusy] = useState<'' | 'save' | 'pdf'>('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; lines: string[] } | null>(null);

  const fail = (lines: string[] | string) => setNotice({ kind: 'error', lines: Array.isArray(lines) ? lines : [lines] });

  const [connected, setConnected] = useState(() => HOSTED && !!getToken());
  const [tokenDraft, setTokenDraft] = useState('');

  useEffect(() => {
    (async () => {
      try { setMenu(normalize(await loadMenu())); }
      catch (err) {
        if (!HOSTED || !getToken()) { fail((err as Error).message); return; }
        // Stored token no longer works: fall back to the published menu and ask for a new one.
        clearToken();
        setConnected(false);
        try { setMenu(normalize(await loadMenu())); fail((err as Error).message); }
        catch (err2) { fail((err2 as Error).message); }
      }
    })();
  }, []);

  const connect = async (e: Event) => {
    e.preventDefault();
    const token = tokenDraft.trim();
    if (!token) return;
    setBusy('save');
    try {
      setToken(token);
      await checkToken();
      if (!dirty) setMenu(normalize(await loadMenu()));
      setConnected(true);
      setTokenDraft('');
      setNotice({ kind: 'ok', lines: ['Editor conectado. Ya podés publicar cambios.'] });
    } catch (err) {
      clearToken();
      fail((err as Error).message);
    } finally { setBusy(''); }
  };

  const disconnect = () => {
    if (!confirm('¿Olvidar el token en este navegador? Para publicar vas a tener que pegarlo otra vez.')) return;
    clearToken();
    setConnected(false);
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update: Update = useCallback((fn) => {
    setMenu((current) => {
      if (!current) return current;
      const next = structuredClone(current);
      fn(next);
      return next;
    });
    setDirty(true);
    setNotice(null);
  }, []);

  const save = async (): Promise<boolean> => {
    if (!menu) return false;
    const errors = validateMenu(menu);
    if (errors.length) { fail(errors); return false; }
    await saveMenu(menu);
    setDirty(false);
    return true;
  };

  const onSave = async () => {
    setBusy('save');
    try { if (await save()) setNotice({ kind: 'ok', lines: [HOSTED ? 'Publicado. El menú digital y el PDF del trifold se actualizan en 1 o 2 minutos.' : 'Cambios guardados en menu.json.'] }); }
    catch (err) { fail((err as Error).message); }
    finally { setBusy(''); }
  };

  const onPdf = async () => {
    if (HOSTED) {
      // No server here: the browser prints the preview. "Guardar como PDF" in the print dialog gives the file.
      if (overflow.length) fail(`El contenido no cabe en el panel ${overflow.map((i) => i + 1).join(', ')}: se va a ver cortado.`);
      else setNotice({ kind: 'ok', lines: ['En el diálogo: destino "Guardar como PDF", A4 horizontal, márgenes "Ninguno", escala 100%, gráficos de fondo activados. Al imprimir: doble cara, voltear por el borde corto.'] });
      printFrame?.contentWindow?.focus();
      printFrame?.contentWindow?.print();
      return;
    }
    setBusy('pdf');
    try {
      if (dirty && !(await save())) return;
      const res = await fetch('/api/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await res.json();
      if (!res.ok) { fail(body.errors ?? ['No se pudo generar el PDF']); return; }
      const link = document.createElement('a');
      link.href = `/api/pdf?t=${Date.now()}`;
      link.download = 'kalalas-menu.pdf';
      link.click();
      if (body.overflow?.length) fail(`PDF generado, pero el contenido no cabe en el panel ${body.overflow.map((i: number) => i + 1).join(', ')}: se va a ver cortado.`);
      else setNotice({ kind: 'ok', lines: ['PDF generado: out/kalalas-menu.pdf. Imprimir a doble cara, A4 horizontal, escala 100%, voltear por el borde corto.'] });
    } catch (err) { fail((err as Error).message); }
    finally { setBusy(''); }
  };

  const addSection = () => {
    const id = `seccion-${newId()}`;
    update((m) => {
      m.sections.push({ id, title: 'Nueva sección', kicker: '', navLabel: 'Nueva sección', image: '', printLayout: 'list', items: [] });
      m.print.panels[PANEL_COUNT - 1].push(id);
    });
    setOpen(id);
  };

  if (!menu) {
    return <div class="side">{notice ? <div class="banner error">{notice.lines.join(' ')}</div> : 'Cargando…'}</div>;
  }

  const unplaced = menu.sections.filter((s) => panelOf(menu, s.id) < 0);

  return (
    <div class="app">
      <div class="topbar">
        <h1>{menu.brand.nameShort || 'Menú'} · Editor de menú impreso</h1>
        <span class={`status${dirty ? ' dirty' : ''}`} role="status">{dirty ? (HOSTED ? '● Cambios sin publicar' : '● Cambios sin guardar') : (HOSTED ? 'Sin cambios pendientes' : 'Todo guardado')}</span>
        {HOSTED
          ? <button class="btn primary" disabled={!dirty || !!busy || !connected} title={connected ? undefined : 'Conectá el editor con un token para publicar'} onClick={onSave}>{busy === 'save' ? 'Publicando…' : 'Publicar'}</button>
          : <button class="btn primary" disabled={!dirty || !!busy} onClick={onSave}>{busy === 'save' ? 'Guardando…' : 'Guardar'}</button>}
        <button class="btn accent" disabled={!!busy} onClick={onPdf}>{HOSTED ? 'Imprimir / PDF' : busy === 'pdf' ? 'Generando…' : 'Generar PDF'}</button>
      </div>
      <div class="main">
        <div class="side">
          {notice && (
            <div class={`banner ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
              {notice.lines.length === 1 ? notice.lines[0] : <ul>{notice.lines.map((l) => <li>{l}</li>)}</ul>}
            </div>
          )}
          {HOSTED && !connected && (
            <form class="card connect" onSubmit={connect}>
              <div class="body" style={{ borderTop: 0 }}>
                <h3 class="sub" style={{ marginTop: '8px' }}>Conectar para publicar</h3>
                <p class="hint">Podés editar y ver la vista previa sin conectar. Para publicar, pegá un token de GitHub con permiso <b>Contents: Read and write</b> sobre <b>{REPO.owner}/{REPO.repo}</b>. Se guarda solo en este navegador.</p>
                <label class="field">
                  <span>Token de GitHub</span>
                  <input type="password" autocomplete="off" spellcheck={false} placeholder="github_pat_…" value={tokenDraft} onInput={(e) => setTokenDraft((e.target as HTMLInputElement).value)} />
                </label>
                <div class="row-actions"><button class="btn primary" type="submit" disabled={!tokenDraft.trim() || !!busy}>Conectar</button></div>
              </div>
            </form>
          )}
          {HOSTED && connected && (
            <p class="hint linked">Conectado a {REPO.owner}/{REPO.repo} · <button class="link" onClick={disconnect}>Olvidar token</button></p>
          )}
          {overflow.length > 0 && <div class="banner warn">El contenido no cabe en el panel {overflow.map((i) => i + 1).join(', ')} (marcado en rojo en la vista previa).</div>}
          {unplaced.length > 0 && <div class="banner warn">No se imprimen: {unplaced.map((s) => s.title).join(', ')}.</div>}

          <div class="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'sections'} onClick={() => setTab('sections')}>Secciones y productos</button>
            <button role="tab" aria-selected={tab === 'texts'} onClick={() => setTab('texts')}>Textos y contacto</button>
          </div>

          {tab === 'sections' ? (
            <div>
              {menu.sections.map((section, i) => (
                <SectionCard
                  key={section.id} menu={menu} section={section} index={i}
                  open={open === section.id} toggle={() => setOpen(open === section.id ? null : section.id)}
                  overflow={overflow.includes(panelOf(menu, section.id))}
                  update={update} onError={fail}
                />
              ))}
              <button class="btn ghost" onClick={addSection}>+ Agregar sección</button>
            </div>
          ) : (
            <TextsTab menu={menu} update={update} onError={fail} />
          )}
        </div>
        <Preview menu={menu} onFit={setOverflow} />
      </div>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
