// Where the editor reads and writes the menu.
//  - Local (npm run dev): the Vite server's /api, which writes files on this computer.
//  - Hosted (GitHub Pages build): the GitHub API, using an access token kept in this browser.
import type { Menu } from './schema';

export const HOSTED = !import.meta.env.DEV;

const TOKEN_KEY = 'kalalas-editor-token';
const BRANCH = 'main';

/** owner/repo come from the Pages address (owner.github.io/repo/), with this repo as fallback. */
function repoInfo() {
  const host = location.hostname;
  const first = location.pathname.split('/').filter(Boolean)[0];
  if (host.endsWith('.github.io') && first) return { owner: host.split('.')[0], repo: first };
  return { owner: 'burzumumbra', repo: 'kalalas-menu' };
}
export const REPO = repoInfo();

// ---------- token (hosted) ----------
export function getToken(): string {
  try { return localStorage.getItem(TOKEN_KEY) ?? ''; } catch { return ''; }
}
export function setToken(token: string) {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* private window: token lasts for this visit only */ }
  memoryToken = token;
}
export function clearToken() {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* nothing stored */ }
  memoryToken = '';
}
let memoryToken = getToken();

async function gh<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${memoryToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (res.status === 401) throw new Error('El token no es válido o ya venció. Generá uno nuevo y conectá otra vez.');
  if (res.status === 403 || res.status === 404) throw new Error('El token no tiene permiso de escritura sobre este repositorio (Contents: Read and write).');
  if (res.status === 409 || res.status === 422) throw new Error('Alguien más publicó cambios mientras editabas. Recargá la página y repetí tus cambios.');
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}. Probá de nuevo en un momento.`);
  return res.json() as Promise<T>;
}

/** Confirms the token can write to the repo. Throws with a readable message otherwise. */
export async function checkToken(): Promise<void> {
  const repo = await gh<{ permissions?: { push?: boolean } }>('');
  if (!repo.permissions?.push) throw new Error('El token puede leer pero no escribir. Dale permiso "Contents: Read and write".');
}

// ---------- encoding helpers ----------
function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function base64ToUtf8(b64: string): string {
  const binary = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(blob);
  });
}

// ---------- images ----------
// Hosted: a new photo only exists in this browser until it is published with the menu.
interface Pending { blob: Blob; url: string; published: boolean }
const pending = new Map<string, Pending>();

/** URL to show an image path in the editor itself. */
export function imageUrl(path: string): string {
  return pending.get(path)?.url ?? `../${encodeURI(path)}`;
}
/** path → blob URL for photos not yet on the site, handed to the print preview. */
export function imageOverrides(): Record<string, string> {
  return Object.fromEntries([...pending].map(([path, p]) => [path, p.url]));
}

export async function uploadImage(blob: Blob, name: string): Promise<string> {
  if (!HOSTED) {
    const res = await fetch(`/api/upload?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
    const body = await res.json();
    if (!res.ok) throw new Error(body.errors?.join(' ') ?? 'No se pudo subir la foto');
    return body.path;
  }
  const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[blob.type];
  if (!ext) throw new Error('Formato no soportado. Usá JPG, PNG o WebP.');
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const hash = [...new Uint8Array(digest)].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'foto';
  const path = `assets/uploads/${slug}-${hash}.${ext}`;
  if (!pending.has(path)) pending.set(path, { blob, url: URL.createObjectURL(blob), published: false });
  return path;
}

// ---------- menu ----------
let menuSha: string | null = null; // version of menu.json this editing session started from

export async function loadMenu(): Promise<Menu> {
  if (!HOSTED) {
    const res = await fetch('/api/menu');
    if (!res.ok) throw new Error('No se pudo leer menu.json');
    return res.json();
  }
  if (memoryToken) {
    // Straight from the repo: the public site can lag a minute behind the last publish.
    const file = await gh<{ content: string; sha: string }>(`/contents/menu.json?ref=${BRANCH}`);
    menuSha = file.sha;
    return JSON.parse(base64ToUtf8(file.content));
  }
  const res = await fetch('../menu.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('No se pudo leer el menú publicado');
  return res.json();
}

/** Local: writes menu.json. Hosted: one commit with menu.json plus any new photos it uses. */
export async function saveMenu(menu: Menu): Promise<void> {
  const text = JSON.stringify(menu, null, 2) + '\n';
  if (!HOSTED) {
    const res = await fetch('/api/menu', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: text });
    if (!res.ok) throw new Error(((await res.json()).errors ?? ['No se pudo guardar']).join(' '));
    return;
  }
  if (!memoryToken) throw new Error('Conectá el editor con un token de GitHub para publicar.');

  const current = await gh<{ sha: string }>(`/contents/menu.json?ref=${BRANCH}`);
  if (menuSha && current.sha !== menuSha) {
    throw new Error('Alguien más publicó cambios mientras editabas. Recargá la página y repetí tus cambios.');
  }

  const head = await gh<{ object: { sha: string } }>(`/git/ref/heads/${BRANCH}`);
  const commit = await gh<{ tree: { sha: string } }>(`/git/commits/${head.object.sha}`);
  const blob = (content: string, encoding: 'utf-8' | 'base64') => (
    gh<{ sha: string }>('/git/blobs', { method: 'POST', body: JSON.stringify({ content, encoding }) })
  );

  const photos = [...pending].filter(([path, p]) => !p.published && text.includes(`"${path}"`));
  const entries = [{ path: 'menu.json', sha: (await blob(text, 'utf-8')).sha }];
  for (const [path, p] of photos) entries.push({ path, sha: (await blob(await blobToBase64(p.blob), 'base64')).sha });

  const tree = await gh<{ sha: string }>('/git/trees', {
    method: 'POST',
    body: JSON.stringify({ base_tree: commit.tree.sha, tree: entries.map((e) => ({ ...e, mode: '100644', type: 'blob' })) }),
  });
  const next = await gh<{ sha: string }>('/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message: 'Actualiza el menú desde el editor', tree: tree.sha, parents: [head.object.sha] }),
  });
  // Not forced: if main moved since we read it, GitHub rejects this and nothing is overwritten.
  await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: next.sha }) });

  menuSha = entries[0].sha;
  for (const [, p] of photos) p.published = true;
}
