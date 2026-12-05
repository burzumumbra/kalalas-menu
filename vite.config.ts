import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { localApi } from './editor/server';

// Hosted editor only: the page may talk to this site and the GitHub API, nothing else.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' blob: data:",
  "connect-src 'self' https://api.github.com",
  "frame-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function hostedCsp(): Plugin {
  return {
    name: 'kalalas-hosted-csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`),
  };
}

// `npm run dev`: local editor that writes files on this computer (editor/server.ts).
// `npm run build`: static editor for GitHub Pages that saves through the GitHub API (editor/store.ts).
// The public pages (index.html, qr.html, print page) are plain files copied by scripts/build-site.mjs.
export default defineConfig({
  base: './',
  plugins: [preact(), localApi(), hostedCsp()],
  build: {
    outDir: '_site',
    assetsDir: 'editor/assets',
    rollupOptions: { input: 'editor/index.html' },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    open: process.env.NO_OPEN ? false : '/editor/',
    watch: {
      // Data and generated files must not trigger page reloads while editing.
      ignored: ['**/menu.json', '**/menu.backup.json', '**/out/**', '**/assets/uploads/**', '**/_site/**'],
    },
  },
});
