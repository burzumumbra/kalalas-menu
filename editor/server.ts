// Local API for the editor, mounted on the Vite dev server (127.0.0.1 only).
// Reads/writes menu.json, stores uploaded photos, renders the PDF.
import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { copyFile, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { validateMenu } from './schema';
// @ts-ignore plain JS module shared with the CLI
import { renderPdf, PDF_PATH } from '../scripts/build-pdf.mjs';

const MAX_JSON = 1024 * 1024;
const MAX_IMAGE = 6 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) { reject(new HttpError(413, 'Archivo demasiado grande')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function localApi(): Plugin {
  return {
    name: 'kalalas-local-api',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root;
      const menuFile = join(root, 'menu.json');
      let pdfJob: Promise<unknown> | null = null;

      server.middlewares.use('/api', async (req, res) => {
        try {
          // Only this machine's browser, talking to this server, may use the API.
          // (Blocks other sites from writing files through the user's browser.)
          const host = (req.headers.host ?? '').replace(/:\d+$/, '');
          if (host !== '127.0.0.1' && host !== 'localhost') throw new HttpError(403, 'Host no permitido');
          const origin = req.headers.origin;
          if (origin && origin !== `http://${req.headers.host}`) throw new HttpError(403, 'Origen no permitido');

          const url = new URL(req.url ?? '/', 'http://local');
          const route = `${req.method} ${url.pathname}`;
          const type = (req.headers['content-type'] ?? '').split(';')[0].trim();

          if (route === 'GET /menu') {
            return json(res, 200, JSON.parse(await readFile(menuFile, 'utf8')));
          }

          if (route === 'PUT /menu') {
            if (type !== 'application/json') throw new HttpError(415, 'Se esperaba JSON');
            const menu = JSON.parse((await readBody(req, MAX_JSON)).toString('utf8'));
            const errors = validateMenu(menu);
            if (errors.length) return json(res, 422, { errors });
            await copyFile(menuFile, join(root, 'menu.backup.json')).catch(() => {});
            await writeFile(menuFile, JSON.stringify(menu, null, 2) + '\n');
            return json(res, 200, { ok: true });
          }

          if (route === 'POST /upload') {
            const ext = IMAGE_TYPES[type];
            if (!ext) throw new HttpError(415, 'Formato no soportado (usar JPG, PNG o WebP)');
            const data = await readBody(req, MAX_IMAGE);
            if (!data.length) throw new HttpError(400, 'Archivo vacío');
            const slug = (url.searchParams.get('name') ?? 'foto').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'foto';
            const hash = createHash('sha256').update(data).digest('hex').slice(0, 8);
            const dir = join(root, 'assets', 'uploads');
            await mkdir(dir, { recursive: true });
            const name = `${slug}-${hash}.${ext}`;
            await writeFile(join(dir, name), data);
            return json(res, 200, { path: `assets/uploads/${name}` });
          }

          if (route === 'POST /pdf') {
            if (type !== 'application/json') throw new HttpError(415, 'Se esperaba JSON');
            if (pdfJob) throw new HttpError(409, 'Ya se está generando un PDF');
            const { port } = server.httpServer!.address() as AddressInfo;
            pdfJob = renderPdf(`http://127.0.0.1:${port}/kalalas-menu-print.html`);
            try {
              const { overflow } = (await pdfJob) as { overflow: number[] };
              return json(res, 200, { ok: true, overflow });
            } finally {
              pdfJob = null;
            }
          }

          if (route === 'GET /pdf') {
            const data = await readFile(PDF_PATH).catch(() => { throw new HttpError(404, 'Todavía no hay PDF generado'); });
            res.writeHead(200, {
              'Content-Type': 'application/pdf',
              'Content-Disposition': 'attachment; filename="kalalas-menu.pdf"',
              'Cache-Control': 'no-store',
            });
            return res.end(data);
          }

          throw new HttpError(404, 'No encontrado');
        } catch (err) {
          const status = err instanceof HttpError ? err.status : err instanceof SyntaxError ? 400 : 500;
          if (status === 500) server.config.logger.error(String((err as Error)?.stack ?? err));
          json(res, status, { errors: [(err as Error).message || 'Error'] });
        }
      });
    },
  };
}
